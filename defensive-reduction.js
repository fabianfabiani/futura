'use strict';
const { randomUUID } = require('crypto');
const defaults = {
  enabled: false,
  activation: 30,
  levels: [
    { bounce: 5, percent: 10 },
    { bounce: 10, percent: 15 },
    { bounce: 15, percent: 25 },
  ],
};
function validateDefense(config) {
  if (config?.enabled === false) return { ...defaults, enabled: false };
  if (typeof config?.enabled !== 'boolean' || !Array.isArray(config.levels) || config.levels.length !== 3)
    throw Error('Revisá los tres niveles de reducción.');
  function percent(value) {
    const s = String(value).trim().replace(',', '.');
    if (!/^\d{1,2}(\.\d{1,4})?$/.test(s) || !(Number(s) > 0))
      throw Error('Usá porcentajes mayores a 0 y menores a 100 (hasta 4 decimales).');
    return Number(s);
  }
  const levels = config.levels.map((l) => ({ bounce: percent(l.bounce), percent: percent(l.percent) }));
  if (levels.some((l, i) => i && l.bounce <= levels[i - 1].bounce))
    throw Error('Los retrocesos deben ser crecientes.');
  return { enabled: config.enabled, activation: percent(config.activation), levels };
}
const identity = (p) => ({
  quantity: String(p.quantity),
  entryPrice: String(p.entryPrice),
  updateTime: Number(p.updateTime),
});
const same = (a, b) =>
  a && b && ['quantity', 'entryPrice', 'updateTime'].every((k) => String(a[k]) === String(b[k]));
const active = (g) => !['FINISHED', 'CANCELED'].includes(g.status);
function settled(g, p) {
  return (
    !active(g) &&
    !g.rebasePending &&
    same(g.expected, p) &&
    (g.status !== 'CANCELED' || g.cancelReason === 'USER_REQUEST') &&
    g.levels?.length > 0 &&
    g.levels.every((l) => {
      if (l.amendment) return false;
      if (l.status === 'SKIPPED' && !l.sentAt) return g.cancelReason === 'USER_REQUEST';
      if (g.executionMode !== 'EXCHANGE') return l.status === 'FILLED' && l.applied === true;
      return (
        (l.exchangeStatus === 'CANCELED' || (l.exchangeStatus === 'FILLED' && Number(l.executedQty) > 0)) &&
        Number(l.appliedQty || 0) === Number(l.executedQty || 0)
      );
    })
  );
}
// A row belongs to one observed position. Only a reconciled grid or our own
// confirmed reduction is allowed to rebind that identity automatically.
function createDefense({ store, binding, grids, history, now, canSend, skipInherited }) {
  let state;
  const marks = new Map(),
    retry = new Map();
  function load() {
    const scope = binding()?.fingerprint;
    if (!scope) {
      state = null;
      return null;
    }
    if (scope !== state?.scope) {
      marks.clear();
      retry.clear();
      const saved = store.get();
      state =
        saved?.scope === scope
          ? structuredClone(saved)
          : { scope, revision: randomUUID(), config: defaults, rows: {} };
    }
    return state;
  }
  function persist() {
    try {
      store.set(structuredClone(state));
    } catch (e) {
      state = null;
      throw e;
    }
  }
  function view({ symbol } = {}) {
    const s = load(),
      row = s?.rows[symbol];
    return {
      revision: s?.revision,
      config: symbol ? row?.config || { ...(s?.config || defaults), enabled: false } : s?.config || defaults,
      status: row?.status,
      done: row?.done || 0,
      extreme: row?.extreme,
      error: row?.error,
    };
  }
  function reset(row, status) {
    row.status = status;
    row.extreme = null;
    row.since = now();
    marks.delete(row.symbol);
  }
  function gate(row, p, all, records) {
    const relevant = all.filter((g) => g.symbol === row.symbol);
    const g =
      relevant.find(active) ||
      relevant.find((g) => g.id === row.gridId) ||
      relevant.find((g) => same(g.expected, p) || same(g.basePosition, row.position));
    const changed = !same(row.position, p);
    if (
      g &&
      (same(g.basePosition, row.position) ||
        same(g.expected, row.position) ||
        g.id === row.gridId ||
        (active(g) &&
          same(row.position, p) &&
          Math.sign(Number(g.basePosition?.quantity)) === Math.sign(Number(p.quantity)) &&
          Number(p.updateTime) >= Number(g.basePosition.updateTime)))
    ) {
      row.gridId = g.id;
      if (same(g.expected, p)) row.position = identity(p);
    }
    const entry = records
      .filter((r) => r.symbol === row.symbol && r.action === 'OPEN' && Number(r.executedQty) > 0)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    const waiting =
      records.some((r) => r.symbol === row.symbol && (r.workingLimit || r.reconciliationPending)) ||
      (entry?.gridIntent &&
        !entry.gridIntentCanceled &&
        !entry.gridId &&
        !relevant.some((g) => g.sourceEntryId === entry.id));
    if (waiting || (row.gridId && !g) || (g && !settled(g, p))) return 'WAIT_GRID';
    if (!same(row.position, p)) return 'CHANGED';
    if (changed || row.status === 'WAIT_GRID' || row.status === 'CHANGED') return 'READY';
    return '';
  }
  function sync(positions, apply = false) {
    const s = load();
    if (!s || (!s.config.enabled && !Object.keys(s.rows).length)) return;
    const old = JSON.stringify(s.rows),
      all = grids(),
      records = history();
    for (const symbol of Object.keys(s.rows)) {
      if (!positions.some((p) => p.symbol === symbol) && !s.rows[symbol].pending) {
        delete s.rows[symbol];
        marks.delete(symbol);
        retry.delete(symbol);
      }
    }
    for (const p of positions) {
      const { symbol } = p;
      if (!Number(p.quantity) || !(Number(p.entryPrice) > 0) || !(Number(p.updateTime) > 0)) continue;
      let row = s.rows[symbol];
      if (!row) {
        if (!s.config.enabled || skipInherited?.(symbol)) continue;
        row = s.rows[symbol] = { symbol, position: identity(p), config: s.config, inherited: true, done: 0 };
        reset(row, 'READY');
      }
      if (row.pending) continue;
      const status = gate(row, p, all, records);
      if (apply) {
        row.config = s.config;
        row.inherited = true;
        if (row.status !== 'REVIEW') reset(row, row.done >= row.config.levels.length ? 'DONE' : 'READY');
      }
      if (!row.config.enabled) {
        if (row.status !== 'OFF') reset(row, 'OFF');
      } else if (row.status === 'REVIEW' || row.status === 'DONE') continue;
      else if (status && row.status !== status) reset(row, status);
    }
    if (old !== JSON.stringify(s.rows)) persist();
  }
  function configure(input, positions) {
    const s = load();
    if (!s || s.revision !== input.revision)
      throw Error('Cambió la cuenta o la configuración. Volvé a abrir la ventana.');
    const previous = input.symbol ? s.rows[input.symbol]?.config : s.config;
    const config =
      input.config?.enabled === false
        ? { ...(previous || defaults), enabled: false }
        : validateDefense(input.config);
    const symbol = input.symbol;
    if (symbol) {
      const p = positions.find((p) => p.symbol === symbol);
      if (!same(input.expectedPosition, p)) throw Error('Cambió la posición. Volvé a abrir Configurar.');
      const old = s.rows[symbol];
      if (old?.pending) throw Error('Reducción pendiente de confirmar.');
      const row = (s.rows[symbol] = {
        symbol,
        position: identity(p),
        config,
        inherited: false,
        done: old?.done || 0,
      });
      reset(row, !config.enabled ? 'OFF' : row.done >= config.levels.length ? 'DONE' : 'READY');
    } else {
      s.config = config;
      for (const p of positions) {
        const old = s.rows[p.symbol];
        if (!old)
          s.rows[p.symbol] = {
            symbol: p.symbol,
            position: identity(p),
            config: { ...config, enabled: false },
            inherited: true,
            done: 0,
            status: 'OFF',
          };
        else if (!config.enabled && old.inherited) old.config = { ...old.config, enabled: false };
      }
    }
    s.revision = randomUUID();
    sync(positions, !symbol && input.applyOpen === true);
    persist();
    return view(input);
  }
  function fresh(tick, row) {
    return (
      tick &&
      Number.isSafeInteger(tick.eventTime) &&
      tick.eventTime >= Math.max(row.since, row.position.updateTime) &&
      now() - tick.eventTime <= 5000 &&
      tick.eventTime <= now() + 1000 &&
      Number.isFinite(Number(tick.price)) &&
      Number(tick.price) > 0
    );
  }
  function accept(tick) {
    const row = state?.rows[tick.symbol];
    if (
      !row ||
      !row.config.enabled ||
      !['READY', 'TRACKING'].includes(row.status) ||
      !fresh(tick, row) ||
      tick.eventTime <= (marks.get(tick.symbol)?.eventTime || row.lastEvent || 0)
    )
      return;
    marks.set(tick.symbol, tick);
    const price = Number(tick.price),
      avg = Number(row.position.entryPrice),
      sign = Math.sign(Number(row.position.quantity));
    if (!row.extreme && sign * (avg - price) * 100 + 1e-10 < avg * row.config.activation) return;
    if (!row.extreme || sign * (price - row.extreme) < 0) {
      row.extreme = price;
      row.lastEvent = tick.eventTime;
      row.status = 'TRACKING';
      persist();
    }
  }
  function due(row) {
    const tick = marks.get(row.symbol),
      level = row.config.levels[row.done];
    if (!row.config.enabled || row.status !== 'TRACKING' || !level || !fresh(tick, row) || !row.extreme)
      return false;
    const price = Number(tick.price),
      sign = Math.sign(Number(row.position.quantity));
    return (
      sign * (price - Number(row.position.entryPrice)) < 0 &&
      sign * (price - row.extreme) * 100 + 1e-10 >= level.bounce * row.extreme
    );
  }
  async function run(send) {
    const s = load();
    if (!s) return;
    const row = Object.values(s.rows).find((r) => due(r) && now() >= (retry.get(r.symbol) || 0));
    if (!row) return;
    const { symbol, position } = row;
    const guard = () => {
      if (load() !== s || !due(row) || gate(row, position, grids(), history()) || !canSend(symbol))
        throw Error('Esperando precio, grid o protecciones.');
    };
    guard.reserve = (entry) => {
      guard();
      row.pending = entry.id;
      row.status = 'PENDING';
      delete row.error;
      entry.defenseStep = row.done + 1;
      persist();
    };
    try {
      guard();
      await send(
        {
          symbol,
          action: 'REDUCE',
          percent: String(row.config.levels[row.done].percent),
          expectedPosition: position,
        },
        guard,
      );
    } catch (e) {
      if (state !== s || row.pending) return;
      retry.set(symbol, now() + 15000);
      if (row.error !== e.message) {
        row.error = e.message;
        persist();
      }
    }
  }
  // A confirmed flat or fresh OPEN ends any prior cycle, even between polls.
  function cycle(entry, record) {
    if (
      !['CLOSE', 'OPEN'].includes(entry.action) ||
      record.status !== 'FILLED' ||
      !(Number(record.executedQty) > 0)
    )
      return;
    const s = load(),
      row = s?.rows[entry.symbol];
    if (
      !row ||
      row.pending ||
      row.position.updateTime >= entry.createdAt ||
      entry.reconciliationPending ||
      entry.workingLimit
    )
      return;
    delete s.rows[entry.symbol];
    marks.delete(entry.symbol);
    retry.delete(entry.symbol);
    persist();
  }
  function result(entry, record, p) {
    if (!entry.defenseStep) return;
    const row = load()?.rows[entry.symbol];
    if (row?.pending !== entry.id) return;
    delete row.pending;
    if (p && record.status === 'FILLED' && Number(record.executedQty) === Number(entry.quantity)) {
      row.position = identity(p);
      row.done = entry.defenseStep;
      delete row.gridId;
      row.status = row.done === row.config.levels.length ? 'DONE' : 'TRACKING';
      row.since = now();
      marks.delete(entry.symbol);
    } else {
      if (Number(record.executedQty) > 0) row.done = entry.defenseStep;
      row.status = 'REVIEW';
      row.error = 'Revisá la ejecución y las protecciones antes de reactivar.';
    }
    persist();
  }
  return { view, configure, sync, accept, run, result, cycle };
}
module.exports = { createDefense, validateDefense, settled };
