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
  return {
    closedHistoryKeys() { return Object.keys(closed); },
    getClosedHistoryEntry(key) { return structuredClone(closed[key]); },
    get(key, fallback) {
      const value = key === 'closedHistoryCache' ? closed : state[key];
      return structuredClone(value === undefined ? fallback : value);
    },
    set(key, value) {
      if (key === 'closedHistoryCache') {
        const next = structuredClone(value);
        history.store = {data: next}; closed = next; return;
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
