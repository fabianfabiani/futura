const { randomUUID } = require('node:crypto');
const S = 10n ** 18n;
function decimal(value) {
  if (!/^-?\d+(\.\d{1,18})?$/.test(String(value))) throw Error('Dato decimal DCA inválido.');
  const negative = String(value).startsWith('-');
  const [whole, fraction = ''] = String(value).replace(/^-/, '').split('.');
  const n = BigInt(whole) * S + BigInt(fraction.padEnd(18, '0'));
  return negative ? -n : n;
}
function matches(row, position) {
  if (!position) return false;
  try {
    return position.symbol === row.symbol && Number(position.updateTime) === row.positionVersion &&
      decimal(position.entryPrice) === decimal(row.entryPrice) &&
      decimal(position.quantity) === decimal(row.initialQuantity) * (row.direction === 'LONG' ? 1n : -1n);
  } catch { return false; }
}
function createDcaState({ store, now = Date.now }) {
  const list = () => structuredClone(store.get());
  function save(row) {
    const others = list().filter(r => r.id !== row.id);
    store.set([row, ...others.filter(r => r.status !== 'CANCELED'), ...others.filter(r => r.status === 'CANCELED').slice(0, 100)]);
    return structuredClone(row);
  }
  function register(plan) {
    if (list().some(r => r.symbol === plan.symbol && r.status !== 'CANCELED')) throw Error('Ya hay un plan guardado para este par. Cancelalo antes de reemplazarlo.');
    if (!Number.isSafeInteger(plan.positionVersion) || plan.positionVersion <= 0 ||
        !['LONG', 'SHORT'].includes(plan.direction) || !Array.isArray(plan.levels) || !plan.levels.length ||
        decimal(plan.initialQuantity) <= 0n || decimal(plan.entryPrice) <= 0n) throw Error('No se pudo vincular el plan con una posición válida.');
    return save({ ...structuredClone(plan), id: randomUUID(), status: 'WATCHING', executionEnabled: false,
      createdAt: now(), checkedAt: null, lastMarkPrice: null,
      levels: plan.levels.map(l => ({ ...l, status: 'WAITING', firstReachedAt: null })),
      message: 'Plan guardado en observación. No envía órdenes.' });
  }
  function observe(positions) {
    if (!Array.isArray(positions)) throw Error('No se pudieron verificar las posiciones del plan.');
    for (const row of list().filter(r => r.status === 'WATCHING')) {
      const position = positions.find(p => p.symbol === row.symbol);
      if (!matches(row, position)) {
        save({ ...row, status: 'REVIEW', checkedAt: now(), message: 'La posición cambió o cerró. Cancelá este plan y calculá uno nuevo.' });
        continue;
      }
      let price;
      try { price = decimal(position.markPrice); } catch { continue; }
      if (price <= 0n) continue;
      const levels = row.levels.map(level => {
        const reached = row.direction === 'LONG' ? price <= decimal(level.price) : price >= decimal(level.price);
        return { ...level, status: reached ? 'REACHED' : 'WAITING',
          firstReachedAt: reached ? (level.firstReachedAt ?? now()) : level.firstReachedAt };
      });
      save({ ...row, levels, checkedAt: now(), lastMarkPrice: position.markPrice,
        message: 'Observación por consulta de cuenta; los niveles alcanzados no son ejecuciones.' });
    }
  }
  function cancel(id) {
    const row = list().find(r => r.id === id);
    if (!row) throw Error('Plan DCA no encontrado.');
    return row.status === 'CANCELED' ? row : save({ ...row, status: 'CANCELED', message: 'Plan cancelado. No se modificaron órdenes ni protecciones.' });
  }
  return { list, register, observe, cancel };
}
module.exports = { createDcaState, matches };
