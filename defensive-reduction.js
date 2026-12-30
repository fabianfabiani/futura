'use strict';
const { randomUUID } = require('crypto');
const { S, amount, abs, fmt, lossLevel, lossValue, planSize } = require('./defense-loss');
const defaults = {
  enabled: false,
  activation: 30,
  levels: [
    { bounce: 5, percent: 10 },
    { bounce: 10, percent: 15 },
    { bounce: 15, percent: 25 },
  ],
  recovery: true,
  loss: false,
  lossLevels: [
    { loss: 1, percent: 20 },
    { loss: 2, percent: 20 },
    { loss: 3, percent: 20 },
  ],
  limit: 60,
  waitGrid: true,
};
function validateDefense(config) {
  if (config?.enabled === false) return { ...defaults, enabled: false };
  if (config?.enabled !== true) throw Error('Revisá la reducción defensiva.');
  function percent(v) {
    const s = String(v).trim().replace(',', '.');
    if (!/^\d{1,2}(\.\d{1,4})?$/.test(s) || Number(s) <= 0)
      throw Error('Usá porcentajes mayores a 0 y menores a 100 (hasta 4 decimales).');
    return Number(s);
  }
  function levels(rows, key) {
    if (!Array.isArray(rows) || rows.length !== 3) throw Error('Revisá los tres niveles de reducción.');
    const steps = rows.map((r) => ({ [key]: percent(r?.[key]), percent: percent(r?.percent) }));
    if (steps.some((l, i) => i && l[key] <= steps[i - 1][key]))
      throw Error(
        key === 'loss' ? 'Las pérdidas deben ser crecientes.' : 'Los retrocesos deben ser crecientes.',
      );
    return steps;
  }
  const b = {
    enabled: true,
    activation: percent(config.activation),
    levels: levels(config.levels, 'bounce'),
  };
  if (['recovery', 'loss', 'lossLevels', 'limit', 'waitGrid'].every((k) => config[k] === undefined)) return b;
  if (
    ['recovery', 'loss', 'waitGrid'].some((k) => typeof config[k] !== 'boolean') ||
    !(config.recovery || config.loss)
  )
    throw Error('Elegí B, C o ambas modalidades.');
  return {
    ...b,
    limit: percent(config.limit),
    recovery: config.recovery,
    loss: config.loss,
    waitGrid: config.waitGrid,
    lossLevels: levels(config.lossLevels, 'loss'),
  };
}
function complete(row) {
  const c = row.config;
  return row.capped || ((c.recovery === false || row.done >= 3) && (!c.loss || row.lossDone >= 3));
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
function createDefense({
  store,
  binding,
  grids,
  history,
  now,
  canSend,
  skipInherited,
  readLedger,
  cancelGrid,
  canCancel,
}) {
  let state,
    refreshing = false;
  const marks = new Map(),
    retry = new Map(),
    ledgers = new Map();
  const eligible = (r) => r.config.enabled && ['READY', 'TRACKING'].includes(r.status);
  const key = (r) => JSON.stringify([r.position, r.lastOrder]);
  function ledger(r) {
    const v = ledgers.get(r.symbol);
    return v &&
      v.key === key(r) &&
      now() >= v.at &&
      now() - v.at < 90000 &&
      Math.floor(now() / 3600000) === Math.floor(v.at / 3600000)
      ? v
      : null;
  }
  async function refresh() {
    const s = load();
    if (!readLedger || !s || refreshing) return;
    const rows = Object.values(s.rows).filter((r) => {
      const v = ledgers.get(r.symbol);
      return (
        eligible(r) &&
        r.config.loss &&
        r.capital &&
        !(r.lossDone >= 3) &&
        (!v || v.key !== key(r) || now() >= v.next || (!v.error && !ledger(r)))
      );
    });
    const row = rows.sort(
      (a, b) => (ledgers.get(a.symbol)?.next || 0) - (ledgers.get(b.symbol)?.next || 0),
    )[0];
    if (!row) return;
    refreshing = true;
    const k = key(row);
    const valid = () =>
      s === state && s.rows[row.symbol] === row && eligible(row) && row.config.loss && key(row) === k;
    try {
      const old = ledgers.get(row.symbol);
      const data = await readLedger(
        row.symbol,
        row.position,
        row.lastOrder,
        valid,
        old?.key === k && !old.error ? old : undefined,
      );
      if (valid()) ledgers.set(row.symbol, { ...data, key: k, next: now() + 60000 });
    } catch (e) {
      if (valid())
        ledgers.set(row.symbol, { key: k, error: e.message, next: Math.max(now() + 15000, e.retryAt || 0) });
    } finally {
      refreshing = false;
    }
  }
  function load() {
    const scope = binding()?.fingerprint;
    if (!scope) {
      state = null;
      return null;
    }
    if (scope !== state?.scope) {
      marks.clear();
      ledgers.clear();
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
    const config = symbol
      ? row?.config || { ...(s?.config || defaults), enabled: false }
      : s?.config || defaults;
    const info = row && config.loss ? ledger(row) : null;
    const tick = marks.get(symbol);
    return {
      revision: s?.revision,
      config: config.enabled ? config : { ...defaults, ...config },
      status: row?.status,
      done: row?.done || 0,
      lossDone: row?.lossDone || 0,
      extreme: row?.extreme,
      capital: row?.capital,
      base: row?.base,
      reduced: row?.base
        ? Number(((amount(row.base) - abs(amount(row.position.quantity))) * 1000000n) / amount(row.base)) /
          10000
        : 0,
      net: info && fresh(tick, row) ? fmt(lossValue(row.position, tick.price, info.net) / S) : undefined,
      error:
        row?.error ||
        (row && config.loss && eligible(row) && !info && !(row.lossDone >= 3)
          ? row.capital
            ? ledgers.get(symbol)?.error || 'C · Verificando el resultado del ciclo.'
            : 'C · Esperando saldo USDT de referencia.'
          : undefined),
    };
  }
  function reset(row, status) {
    if (status !== 'REVIEW') delete row.error;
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
    const early =
      g &&
      row.config.waitGrid === false &&
      row.gridId === g.id &&
      g.status === 'ACTIVE' &&
      same(g.expected, p) &&
      !g.rebasePending &&
      !g.stopRequested &&
      g.levels?.length > 0 &&
      g.levels.every(
        (l) =>
          !l.amendment &&
          (g.executionMode === 'EXCHANGE'
            ? ['NEW', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED'].includes(l.exchangeStatus) &&
              Number(l.appliedQty || 0) === Number(l.executedQty || 0)
            : l.status === 'WAITING' || (l.status === 'FILLED' && l.applied)),
      );
    if (waiting || (row.gridId && !g) || (g && !early && !settled(g, p))) return 'WAIT_GRID';
    if (row.base && abs(amount(p.quantity)) > amount(row.base)) return 'CHANGED';
    if (!same(row.position, p)) return 'CHANGED';
    if (changed || row.status === 'WAIT_GRID' || row.status === 'CHANGED') return 'READY';
    return '';
  }
  function sync(positions, apply = false, wallet) {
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
        ledgers.delete(symbol);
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
        if (row.status !== 'REVIEW') {
          row.capped = false;
          reset(row, complete(row) ? 'DONE' : 'READY');
        }
      }
      if (row.config.enabled && row.config.loss && !row.capital && Number(wallet) > 0)
        row.capital = String(wallet);
      if (!row.config.enabled) {
        if (row.status !== 'OFF') reset(row, 'OFF');
      } else if (row.status === 'REVIEW' || row.status === 'DONE') continue;
      else if (status && row.status !== status) reset(row, status);
    }
    if (old !== JSON.stringify(s.rows)) persist();
  }
  function configure(input, positions, wallet) {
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
        lossDone: old?.lossDone || 0,
        capital: old?.capital,
        base: old?.base,
        lastOrder: old?.lastOrder,
      });
      reset(row, !config.enabled ? 'OFF' : complete(row) ? 'DONE' : 'READY');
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
    sync(positions, !symbol && input.applyOpen === true, wallet);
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
    if (row.config.recovery === false || row.done >= 3) return;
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
      c = row.config;
    if (!eligible(row) || !fresh(tick, row)) return null;
    const price = Number(tick.price),
      sign = Math.sign(Number(row.position.quantity)),
      level = c.levels[row.done];
    const b =
      c.recovery !== false &&
      row.extreme &&
      level &&
      sign * (price - Number(row.position.entryPrice)) < 0 &&
      sign * (price - row.extreme) * 100 + 1e-10 >= level.bounce * row.extreme
        ? row.done + 1
        : 0;
    const loss = c.loss ? lossLevel(row, tick.price, ledger(row)?.net) : 0;
    const l = loss > (row.lossDone || 0) ? loss : 0;
    if (!b && !l) return null;
    if (c.limit == null) return { b, l };
    return { b, l, ...planSize(row, b, l) };
  }
  async function run(send) {
    const s = load();
    if (!s) return;
    // Give each pair a turn. A failed preflight on one must not starve the rest.
    const row = Object.values(s.rows).find((r) => now() >= (retry.get(r.symbol) || 0) && due(r));
    if (!row) return;
    const { symbol, position } = row,
      plan = due(row);
    if (!plan) return;
    const check = (cancel = false) => {
      const current = due(row);
      if (
        load() !== s ||
        s.rows[symbol] !== row ||
        !current ||
        current.b !== plan.b ||
        current.l !== plan.l ||
        current.qty !== plan.qty ||
        gate(row, position, grids(), history()) ||
        !(cancel ? canCancel?.(symbol) : canSend(symbol))
      )
        throw Error('Esperando precio, grid o protecciones.');
    };
    const guard = () => check();
    if (plan.qty) guard.defenseQuantity = plan.qty;
    guard.reserve = (entry) => {
      guard();
      if (plan.qty && amount(entry.quantity) > amount(plan.qty))
        throw Error('El lote supera la reducción permitida.');
      row.base = plan.base || row.base || fmt(abs(amount(position.quantity)));
      row.pending = entry.id;
      row.status = 'PENDING';
      delete row.error;
      entry.defenseStep = plan.b || plan.l;
      entry.defensePlan = { b: plan.b, loss: plan.l, atLimit: plan.atLimit === true };
      persist();
    };
    try {
      if (plan.qty === '0') {
        if (gate(row, position, grids(), history())) return;
        row.lossDone = Math.max(row.lossDone || 0, plan.l);
        row.capped = plan.full;
        if (complete(row)) row.status = 'DONE';
        persist();
        return;
      }
      const g = grids().find((g) => g.symbol === symbol && active(g));
      if (g && row.config.waitGrid === false) {
        check(true);
        if (g.id !== row.gridId || !same(g.expected, position))
          throw Error('Esperando conciliación del grid.');
        await cancelGrid(g, position, () => check(true));
        const after = grids().find((item) => item.id === g.id);
        row.status = after && settled(after, position) ? (row.extreme ? 'TRACKING' : 'READY') : 'WAIT_GRID';
        row.since = now();
        marks.delete(symbol);
        persist();
        return;
      }
      guard();
      await send(
        {
          symbol,
          action: 'REDUCE',
          percent: String(
            plan.b ? row.config.levels[plan.b - 1].percent : row.config.lossLevels[plan.l - 1].percent,
          ),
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
    const plan = entry.defensePlan || { b: entry.defenseStep, loss: 0 };
    const filled = amount(record.executedQty) > 0n;
    const matched =
      p &&
      filled &&
      Math.sign(Number(p.quantity)) === Math.sign(Number(row.position.quantity)) &&
      abs(amount(p.quantity)) + amount(record.executedQty) === abs(amount(row.position.quantity));
    if (filled) {
      row.done = Math.max(row.done || 0, plan.b);
      row.lossDone = Math.max(row.lossDone || 0, plan.loss);
      row.lastOrder = record.orderId == null ? undefined : String(record.orderId);
      if (matched) row.position = identity(p);
      delete row.gridId;
      ledgers.delete(entry.symbol);
    }
    if (matched && record.status === 'FILLED' && amount(record.executedQty) === amount(entry.quantity)) {
      row.capped = plan.atLimit === true;
      row.status = complete(row) ? 'DONE' : row.extreme ? 'TRACKING' : 'READY';
      row.since = now();
      marks.delete(entry.symbol);
    } else {
      row.status = 'REVIEW';
      row.error = 'Revisá la ejecución y las protecciones antes de reactivar.';
    }
    persist();
  }
  return { view, configure, sync, accept, run, result, cycle, refresh };
}
module.exports = { createDefense, validateDefense, settled, defaults };
