'use strict';
const { skip } = require('./momentum');
// Fill IDs belong to one account. Aliases, manual orders and unconfirmed
// attempts must never be matched to closed trades by time or symbol alone.
function createStrategyTracker({ store, scope, now = Date.now }) {
  let id, state;
  function read() {
    const key = scope();
    if (key !== id || !state) {
      id = key;
      state = (key && store.get('strategy-' + id, null)) || { live: {}, blocked: {}, released: {}, links: [] };
    }
    return state;
  }
  function save() {
    if (!id || scope() !== id) {
      state = null;
      throw Error('Falta confirmar la cuenta de la estrategia.');
    }
    try {
      store.set('strategy-' + id, state);
    } catch (e) {
      state = null;
      throw e;
    }
  }
  function record(entry) {
    if (entry.action !== 'OPEN' || !entry.alertProfile || !(Number(entry.executedQty) > 0) || !entry.id) return;
    const s = read(),
      p = entry.alertProfile;
    if (s.links.some((r) => r.id === entry.id)) return;
    const info = {
      id: entry.id,
      orderId: entry.orderId,
      symbol: entry.symbol,
      profileId: p.id,
      name: p.name,
      momentum: p.momentum,
      at: entry.createdAt,
    };
    s.links = [info, ...s.links.slice(0, 4999)];
    s.live[entry.symbol] = { ...info, block: p.block, skipDefense: p.skipDefense, observedAt: now() };
    save();
  }
  function sync(positions) {
    if (!Array.isArray(positions)) return;
    const s = read();
    let changed = false;
    for (const r of Object.values(s.live)) {
      if (positions.some((p) => p.symbol === r.symbol && Number(p.quantity) !== 0)) {
        if (r.flatAt) {
          delete r.flatAt;
          changed = true;
        }
        continue;
      }
      if (!r.flatAt) {
        r.flatAt = now();
        changed = true;
        continue;
      }
      if (now() - r.flatAt < 1000) continue;
      if (r.block) s.blocked[r.symbol] = { id: r.id, at: now(), name: r.name };
      delete s.live[r.symbol];
      changed = true;
    }
    if (changed) save();
  }
  function guard(profile, signal) {
    const s = read();
    if (s.blocked[signal.symbol] || signal.timestamp <= (s.released[signal.symbol] || 0))
      skip('Par en No automático tras cerrar la posición.');
    if (s.live[signal.symbol]?.block) skip('Esperando confirmación del cierre y bloqueo del par.');
    if (profile.limit && Object.values(s.live).filter((r) => r.profileId === profile.id).length >= profile.limit)
      skip('Máximo de posiciones de esta alerta alcanzado.');
  }
  function view({ details } = {}) {
    const s = read();
    return { blocked: s.blocked, ...(details ? { links: s.links } : {}) };
  }
  function release({ symbol, token }) {
    const s = read();
    if (!token || s.blocked[symbol]?.id !== token) throw Error('El bloqueo cambió. Volvé a revisar el par.');
    delete s.blocked[symbol];
    s.released[symbol] = now();
    save();
    return view();
  }
  return { record, sync, guard, view, release, skipDefense: (symbol) => !!read().live[symbol]?.skipDefense };
}
module.exports = { createStrategyTracker };
