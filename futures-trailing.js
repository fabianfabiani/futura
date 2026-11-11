const SCALE = 10n ** 18n;
const HUNDRED = 100n * SCALE;
function decimal(value) {
  if (!/^\d+(\.\d{1,18})?$/.test(String(value))) throw Error('Decimal de trailing inválido.');
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(18, '0'));
}
function format(value) {
  return `${value / SCALE}.${String(value % SCALE).padStart(18, '0')}`.replace(/\.?0+$/, '');
}
function validateTrailing(input) {
  const activation = decimal(input.activationPercent ?? input.tpPercent), callback = decimal(input.callbackPercent);
  if (activation <= 0n || activation >= HUNDRED || callback <= 0n || callback >= activation) {
    throw Error('La activación debe estar entre 0 y 100%; el callback debe ser positivo y menor que la activación.');
  }
  return { ...(input.activationPercent !== undefined ? { activationPercent: String(input.activationPercent) } : {}), tpPercent: String(input.tpPercent), callbackPercent: String(input.callbackPercent) };
}
function evaluateTrailing(row, priceText) {
  const price = decimal(priceText), entry = decimal(row.entryPrice);
  if (!price || !entry) throw Error('Precio inválido.');
  const long = row.direction === 'LONG';
  const activation = decimal(row.activationPercent ?? row.tpPercent), callback = decimal(row.callbackPercent);
  const reached = long ? price * HUNDRED >= entry * (HUNDRED + activation) : price * HUNDRED <= entry * (HUNDRED - activation);
  if (row.status === 'WAITING' && !reached) return { ...row };
  if (!['WAITING', 'ACTIVE'].includes(row.status)) return { ...row };
  const previous = row.bestPrice ? decimal(row.bestPrice) : price;
  const best = long ? (price > previous ? price : previous) : (price < previous ? price : previous);
  const stopProduct = best * (HUNDRED + (long ? -callback : callback));
  const triggered = long ? price * HUNDRED <= stopProduct : price * HUNDRED >= stopProduct;
  return { ...row, bestPrice: format(best), stopPrice: format(stopProduct / HUNDRED), status: triggered ? 'TRIGGERED' : 'ACTIVE' };
}
function samePosition(row, position) {
  return !!position && (Number(position.quantity) > 0 ? 'LONG' : 'SHORT') === row.direction &&
    Number(position.quantity) === Number(row.quantity) && Number(position.entryPrice) === Number(row.entryPrice) &&
    Number(position.updateTime) === row.positionVersion;
}
function createTrailing({ store, now = Date.now }) {
  const observed = new Map();
  const list = () => store.get().map(row => ({...row, lastEvent: Math.max(row.lastEvent || 0, observed.get(row.id) || 0)}));
  function save(row) {
    const others = list().filter(r => r.id !== row.id);
    store.set([row, ...others.filter(r => !['FINISHED', 'STOPPED'].includes(r.status)),
      ...others.filter(r => ['FINISHED', 'STOPPED'].includes(r.status)).slice(0, 100)]);
  }
  function sync(groups, positions) {
    for(const row of list()){
      if(['FINISHED','STOPPED','CLOSING'].includes(row.status))continue;
      const position=positions.find(p=>p.symbol===row.symbol);
      const group=groups.find(g=>g.id===row.id);
      if(!position||group?.closed){save({...row,status:'FINISHED',message:'Ciclo finalizado; no hay posición pendiente.'});}
    }
    const current = new Map(list().map(row => [row.id, row]));
    for (const group of groups.filter(g => !g.closed && g.settings.trailing)) {
      let row = current.get(group.id);
      const position = positions.find(p => p.symbol === group.symbol);
      if (!row && !group.closed && group.legs.every(l => l.status === 'NEW')) {
        row = { id: group.id, symbol: group.symbol, direction: group.direction, quantity: group.quantity,
          entryPrice: group.entryPrice, positionVersion: Number(group.positionVersion),
          ...validateTrailing(group.settings), status: 'WAITING', bestPrice: null, stopPrice: null, lastEvent: 0, message: '' };
        if (!Number.isSafeInteger(row.positionVersion) || row.positionVersion <= 0 || !samePosition(row, position)) {
          row.status = 'REVIEW'; row.message = 'No se pudo vincular el trailing a la posición actual.';
        }
        save(row);
      }
      // A transient snapshot mismatch can recover only on the identical cycle.
      // Never clear a sent/triggered close or silently adopt a resized position.
      if(row?.status==='REVIEW'&&!row.closeId&&!row.triggeredAt&&
          ['No se pudo vincular el trailing a la posición actual.','La posición cambió; trailing detenido para revisión.'].includes(row.message)&&
          samePosition(row,position)&&samePosition({...group,positionVersion:Number(group.positionVersion)},position)&&
          group.legs.every(l=>l.status==='NEW')&&(!group.change||['CONFIRMED','FAILED'].includes(group.change.phase))){
        row={...row,status:row.bestPrice?'ACTIVE':'WAITING',message:'Posición y protecciones verificadas; trailing recuperado.'};save(row);
      }
      if (!row || ['FINISHED', 'STOPPED', 'CLOSING', 'REVIEW'].includes(row.status)) continue;
      if (!position || group.closed) { row.status = 'FINISHED'; row.message = 'La posición o su protección finalizaron.'; save(row); }
      else if (!samePosition(row, position)) { row.status = 'REVIEW'; row.message = 'La posición cambió; trailing detenido para revisión.'; save(row); }
    }
  }
  function accept({ symbol, price, eventTime }) {
    if (!Number.isSafeInteger(eventTime) || now() - eventTime > 5000 || eventTime - now() > 1000) return;
    for (const row of list().filter(r => r.symbol === symbol && ['WAITING', 'ACTIVE'].includes(r.status))) {
      if (eventTime <= row.lastEvent || eventTime < row.positionVersion) continue;
      const updated = evaluateTrailing(row, price);
      // Only the observation timestamp changed: retain it in memory. Activation,
      // best price, stop and trigger transitions are always persisted immediately.
      if (updated.status === row.status && updated.bestPrice === row.bestPrice && updated.stopPrice === row.stopPrice) {
        observed.set(row.id, eventTime); continue;
      }
      save({ ...updated, lastEvent: eventTime, ...(updated.status==='TRIGGERED'?{triggeredAt:eventTime,triggerObservedAt:now(),triggerPrice:price}:{}), message: updated.status === 'TRIGGERED' ? 'Retroceso alcanzado; cierre pendiente.' : '' });
      observed.set(row.id, eventTime);
    }
  }
  function update(id, fields) {
    const row = list().find(r => r.id === id);
    if (row) save({ ...row, ...fields });
  }
  function finishOrder(entry, order) {
    const full = order.status === 'FILLED' && Number(order.executedQty) === Number(entry.quantity);
    update(entry.trailingId, { status: full ? 'FINISHED' : 'REVIEW', message: full ? 'Cierre trailing ejecutado.' : 'El cierre no fue completo. Revisá la posición y la orden.', closeId: entry.id });
  }
  function configure(group,position,enabled,settings) {
    const previous=list().find(r=>r.id===group.id);
    const keep=previous&&['WAITING','ACTIVE'].includes(previous.status)&&samePosition(previous,position);
    save({...(keep?previous:{}),id:group.id,symbol:position.symbol,direction:Number(position.quantity)>0?'LONG':'SHORT',quantity:position.quantity,entryPrice:position.entryPrice,positionVersion:Number(position.updateTime),...settings,status:enabled?(keep?previous.status:'WAITING'):'STOPPED',bestPrice:keep?previous.bestPrice:null,stopPrice:keep?previous.stopPrice:null,lastEvent:keep?previous.lastEvent:0,message:enabled?'Configuración actualizada.':'Trailing detenido por el usuario.'});
  }
  return { list, sync, accept, update, finishOrder, configure,
    symbols: () => [...new Set(list().filter(r => ['WAITING', 'ACTIVE'].includes(r.status)).map(r => r.symbol))],
    triggered: () => list().filter(r => r.status === 'TRIGGERED'||r.status==='REVIEW'&&r.triggeredAt&&!r.closeId&&Number.isFinite(r.retryAfter)&&r.retryAfter<=now()) };
}
module.exports = { validateTrailing, evaluateTrailing, samePosition, createTrailing };
