// One owner (Electron main) serves reads from memory. Order intentions still
// reach the atomic disk writer before their caller may send anything.
function createOperationalStore({journal, history}) {
  let state = journal.store;
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw Error('Registro operativo inválido.');
  // Import first, then detach: interruption at either write is recoverable.
  // Credentials and all financial journals remain in one atomic transaction.
  if (Object.hasOwn(state, 'closedHistoryCache')) {
    history.store = {data: state.closedHistoryCache};
    const next = {...state}; delete next.closedHistoryCache;
    journal.store = next; state = next;
  }
  let closed = history.get('data', {});
  let historyViews = new Map();
  return {
    select(key, predicate) { return structuredClone((state[key] || []).filter(predicate)); },
    getClosedHistoryMeta(key) { const e=closed[key];return e?{savedAt:e.savedAt,generation:e.generation,revision:e.revision}:undefined; },
    setClosedHistoryEntry(key,value) { const next={...closed,[key]:structuredClone(value)};history.store={data:next};closed=next;historyViews.clear(); },
    closedHistoryPage(prefix,input={}) {
      if(!historyViews.has(prefix)){
        const data=Object.entries(closed).filter(([k])=>k.startsWith(prefix)).map(([,v])=>v.data);
        historyViews.set(prefix,{realized:data.flatMap(d=>d.realized||require('./realized-ledger').realizedRows(d.executions,d.cycles)).sort((a,b)=>b.closedAt-a.closedAt),cycles:data.flatMap(d=>d.cycles||[]).sort((a,b)=>b.closedAt-a.closedAt),limitReached:data.some(d=>d.limitReached)});
      }
      const view=historyViews.get(prefix),selected=input.view==='realized'?view.realized:view.cycles,total=selected.length;
      if(input.limit!==15)return structuredClone(view);
      const requested=Number.isSafeInteger(input.offset)&&input.offset>=0?input.offset:0,offset=Math.min(requested,Math.max(0,Math.ceil(total/15)-1)*15);
      return {view:input.view,total,offset,limit:15,realizedTotal:view.realized.length,realized:structuredClone(view.realized.slice(offset,offset+15)),limitReached:view.limitReached,cycles:structuredClone(view.cycles.slice(offset,offset+15))};
    },
    closedHistoryKeys() { return Object.keys(closed); },
    getClosedHistoryEntry(key) { return structuredClone(closed[key]); },
    get(key, fallback) {
      const value = key === 'closedHistoryCache' ? closed : state[key];
      return structuredClone(value === undefined ? fallback : value);
    },
    set(key, value) {
      if (key === 'closedHistoryCache') {
        const next = structuredClone(value);
        history.store = {data: next}; closed = next; historyViews.clear(); return;
      }
      const changes = typeof key === 'string' ? {[key]: value} : key;
      if (!changes || Object.hasOwn(changes, 'closedHistoryCache')) throw Error('Transacción de registro inválida.');
      const next = {...state, ...structuredClone(changes)};
      journal.store = next; // Publish memory only after durable write succeeds.
      state = next;
    }
  };
}
module.exports = {createOperationalStore};
