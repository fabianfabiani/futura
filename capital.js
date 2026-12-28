'use strict';
// Amounts stay in 1e-8 USDT. Percentages have four decimal places.
const SCALE = 100000000n,
  HUNDRED = 1000000n,
  DAY = 86400000;
const defaults = { enabled: false, goal: 5, share: 30, step: 0.1, floor: 3, strategies: ['general'] };
function money(v) {
  const s = String(v);
  if (!/^-?\d{1,20}(\.\d{1,8})?$/.test(s)) throw Error('Importe de Binance inválido.');
  const [a, b = ''] = s.replace('-', '').split('.');
  return (BigInt(a) * SCALE + BigInt(b.padEnd(8, '0'))) * (s.startsWith('-') ? -1n : 1n);
}
function fmt(v) {
  if (v < 0n) return '-' + fmt(-v);
  return String(v / SCALE) + ('.' + String(v % SCALE).padStart(8, '0')).replace(/0+$/, '').replace(/\.$/, '');
}
function rate(n) {
  return BigInt(Math.round(n * 10000));
}
function verifyConfig(input) {
  if (
    !input ||
    typeof input.enabled !== 'boolean' ||
    !Array.isArray(input.strategies) ||
    input.strategies.length > 1000 ||
    input.strategies.some((s) => typeof s !== 'string' || !s || s.length > 240)
  )
    throw Error('Selección de estrategias inválida.');
  const c = { enabled: input.enabled, strategies: [...new Set(input.strategies)] };
  for (const [key, min, max] of [
    ['goal', 0.01, 1000],
    ['share', 0.01, 100],
    ['step', 0, 100],
    ['floor', 0.0001, 100],
  ]) {
    const x = input[key];
    if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max || Number(rate(x)) / 10000 !== x)
      throw Error('Revisá los porcentajes de Capital. Admiten hasta cuatro decimales.');
    c[key] = x;
  }
  return c;
}
function amounts(s) {
  const base = money(s.base),
    net = money(s.net);
  const goal = (base * rate(s.config.goal) + HUNDRED - 1n) / HUNDRED;
  const share = ((net > goal ? net : goal) * rate(s.config.share)) / HUNDRED;
  return { goal, share, ready: base > 0n && net >= goal && share > 0n };
}
function effective(s, key, original) {
  const record = s?.rates?.find((r) => r.key === key);
  return record && record.base === original ? record.value : original;
}
function nextRate(c, value) {
  if (value <= c.floor || !c.step) return value;
  return Math.max(c.floor, Number(rate(value) - rate(c.step)) / 10000);
}
function adjusted(s, key, config) {
  if (!s || config.budget?.unit !== 'PERCENT' || config.riskUSDT) return config;
  const before = Number(config.budget.amount),
    after = effective(s, key, before);
  return after === before ? config : { ...config, budget: { unit: 'PERCENT', amount: String(after) } };
}
function blank() {
  return {
    config: { ...defaults },
    rates: [],
    base: '0',
    net: '0',
    wallet: null,
    cursor: null,
    history: [],
    samples: [],
    total: '0',
    started: null,
    pending: null,
    hold: null,
  };
}
function view(s, strategies, status) {
  const { goal, share } = amounts(s);
  return {
    ...s,
    goal: fmt(goal),
    target: fmt(money(s.base) + goal),
    estimate: fmt(share),
    status,
    strategies: strategies.map((r) => {
      const current = effective(s, r.key, r.base);
      return { ...r, current, next: s.config.strategies.includes(r.key) ? nextRate(s.config, current) : current };
    }),
  };
}
const profits = new Set([
  'REALIZED_PNL',
  'COMMISSION',
  'FUNDING_FEE',
  'COMMISSION_REBATE',
  'INSURANCE_CLEAR',
  'DELIVERED_SETTELMENT',
  'DELIVERED_SETTLEMENT',
]);
// Inclusive, disjoint intervals avoid page drift when many fills share a timestamp.
async function income(client, start, end) {
  const seen = new Set(),
    rows = [];
  if (end - start > 85 * DAY)
    throw Error('Historial fuera del período verificable. Revisá el saldo antes de establecer una nueva base.');
  let calls = 0;
  async function read(a, b) {
    if (++calls > 40) throw Error('Demasiados movimientos para conciliar en una revisión.');
    const batch = await client.signed('/fapi/v1/income', { startTime: a, endTime: b, limit: 1000 });
    if (!Array.isArray(batch)) throw Error('Historial incompleto.');
    if (batch.length >= 1000) {
      if (a === b) throw Error('Movimientos simultáneos sin resolver.');
      const mid = Math.floor((a + b) / 2);
      await read(a, mid);
      await read(mid + 1, b);
      return;
    }
    for (const r of batch) {
      if (
        !Number.isSafeInteger(r.time) ||
        r.time < a ||
        r.time > b ||
        !r.asset ||
        !r.incomeType ||
        r.tranId == null
      )
        throw Error('Movimiento sin identificar.');
      const key = r.incomeType + ':' + r.tranId;
      if (seen.has(key)) throw Error('Movimiento duplicado. Se volverá a verificar.');
      seen.add(key);
      if (r.asset !== 'USDT') {
        if (profits.has(r.incomeType) && money(r.income) !== 0n)
          throw Error('Hay resultados o comisiones en otra moneda. Se requiere revisar la base USDT.');
        continue;
      }
      money(r.income);
      rows.push(r);
    }
  }
  for (let a = start; a <= end; a += 6 * DAY) await read(a, Math.min(end, a + 6 * DAY - 1));
  return rows;
}
function settle(s, rows, wallet, until) {
  let base = money(s.base),
    net = money(s.net),
    outflow = false,
    debit = s.expectedDebit;
  for (const r of rows) {
    const value = money(r.income);
    if (
      debit &&
      r.incomeType === 'TRANSFER' &&
      value === -money(debit.amount) &&
      Math.abs(r.time - debit.at) < 120000
    ) {
      debit = null;
      continue;
    }
    if (profits.has(r.incomeType)) net += value;
    else {
      base += value;
      if (value < 0n) outflow = true;
    }
  }
  if (debit) throw Error('Esperando el débito de la transferencia en Futuros.');
  if (base + net !== wallet) throw Error('El saldo y los movimientos aún no coinciden. Se verificará de nuevo.');
  if (base <= 0n) throw Error('La base de capital debe ser positiva.');
  return {
    ...s,
    expectedDebit: null,
    base: fmt(base),
    net: fmt(net),
    wallet: fmt(wallet),
    cursor: until,
    hold: outflow ? 'Se detectó una salida externa. Revisá el historial de Binance antes de continuar.' : s.hold,
  };
}
function sample(s) {
  const item = { at: s.expectedDebit?.at ?? s.cursor, wallet: s.wallet, total: s.total };
  const series = s.samples.slice();
  // Use fixed hour buckets so frequent readings cannot overwrite every previous hour.
  const hour = (ms) => Math.floor(ms / 3600000);
  if (series.length > 1 && hour(series.at(-1).at) === hour(item.at)) series.pop();
  series.push(item);
  return { ...s, samples: series.slice(-2160) };
}
function prepare(s, strategies, at) {
  const { ready, share } = amounts(s);
  if (!ready || s.pending || s.hold || !s.config.enabled) throw Error('Objetivo pendiente de verificación.');
  const changes = strategies
    .filter((r) => s.config.strategies.includes(r.key))
    .map((r) => {
      const before = effective(s, r.key, r.base);
      return { ...r, before, value: nextRate(s.config, before) };
    });
  return { ...s, pending: { at, amount: fmt(share), net: s.net, wallet: s.wallet, changes, tranId: null } };
}
function complete(s, receipt) {
  const p = s.pending;
  if (
    !receipt ||
    receipt.status !== 'CONFIRMED' ||
    !receipt.tranId ||
    receipt.type !== 'UMFUTURE_MAIN' ||
    receipt.asset !== 'USDT' ||
    money(receipt.amount) !== money(p.amount) ||
    !Number.isSafeInteger(receipt.timestamp) ||
    receipt.timestamp < p.at - 2000 ||
    receipt.timestamp > p.at + 120000 ||
    (p.tranId && String(receipt.tranId) !== p.tranId) ||
    s.history.some((r) => r.tranId === String(receipt.tranId))
  )
    throw Error('Transferencia pendiente de conciliación.');
  const wallet = money(p.wallet) - money(p.amount);
  // Keep the pre-dispatch cursor. The corresponding debit must appear in Futures income before advancing it.
  const event = { ...p, tranId: String(receipt.tranId), confirmedAt: receipt.timestamp, after: fmt(wallet) };
  return {
    ...s,
    pending: null,
    expectedDebit: { at: receipt.timestamp, amount: p.amount },
    net: '0',
    base: fmt(wallet),
    wallet: fmt(wallet),
    total: fmt(money(s.total) + money(p.amount)),
    history: [event, ...s.history],
    rates: [...s.rates.filter((r) => !p.changes.some((c) => c.key === r.key)), ...p.changes],
  };
}
module.exports = {
  defaults,
  blank,
  verifyConfig,
  view,
  adjusted,
  settle,
  prepare,
  complete,
  income,
  money,
  fmt,
  amounts,
  sample,
};
