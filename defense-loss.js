'use strict';
// Exact units for quantities, wallet, PnL, commissions and funding. Price × quantity uses scale².
const S = 10n ** 18n,
  DAY = 86400000;
function amount(v) {
  const text = String(v);
  if (!/^-?\d+(\.\d{1,18})?$/.test(text)) throw Error('Valor de Binance sin verificar.');
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  return (BigInt(whole) * S + BigInt(fraction.padEnd(18, '0'))) * (text.startsWith('-') ? -1n : 1n);
}
const abs = (n) => (n < 0n ? -n : n);
function fmt(v) {
  const q = abs(v);
  return (
    (v < 0n ? '-' : '') +
    String(q / S) +
    ('.' + String(q % S).padStart(18, '0')).replace(/0+$/, '').replace(/\.$/, '')
  );
}
const scalePercent = (n) => BigInt(Math.round(Number(n) * 10000));
function planSize(row, step, lossStep) {
  const c = row.config;
  const size = abs(amount(row.position.quantity)),
    base = row.base ? amount(row.base) : size;
  if (size > base || !base) throw Error('La cantidad de referencia cambió. Revisá la posición.');
  const used = base - size;
  const target = (n) => (base * n) / 1000000n;
  const max = target(scalePercent(c.limit));
  const b = step ? used + target(scalePercent(c.levels[step - 1].percent)) : used;
  const q = lossStep
    ? target(c.lossLevels.slice(0, lossStep).reduce((a, l) => a + scalePercent(l.percent), 0n))
    : 0n;
  const goal = b > q ? b : q;
  const qty = (goal > max ? max : goal) - used;
  return {
    qty: fmt(qty > 0n ? qty : 0n),
    base: fmt(base),
    used: fmt(used),
    full: used >= max,
    atLimit: goal >= max,
  };
}
function lossValue(position, price, net) {
  return amount(net) * S + (amount(price) - amount(position.entryPrice)) * amount(position.quantity);
}
function lossLevel(row, price, net) {
  if (!row.capital || net == null) return 0;
  const pnl = lossValue(row.position, price, net);
  let step = 0;
  for (const [i, l] of row.config.lossLevels.entries())
    if (-pnl * 1000000n >= amount(row.capital) * S * scalePercent(l.loss)) step = i + 1;
  return step;
}
// Walk backwards until the most recent flat boundary. A truncated page, position reversal,
// mixed currency, or missing acknowledged reduction must not be treated as zero costs.
async function readLossLedger(client, symbol, p, latestOrder, check = () => true, previous) {
  const end = client.serverNow(),
    cut = end - 84 * DAY;
  let start,
    net = 0n,
    left = amount(p.quantity),
    known = !latestOrder,
    calls = 0;
  const sign = left > 0n ? 1n : -1n;
  const seen = new Set();
  async function read(path, a, b, extra = {}) {
    if (!check() || ++calls > 40) throw Error('Esperando el historial de la posición.');
    const res = await client.signed(path, { symbol, startTime: a, endTime: b, limit: 1000, ...extra });
    if (
      !Array.isArray(res) ||
      res.length >= 1000 ||
      res.some((r) => r.symbol !== symbol || !Number.isSafeInteger(r.time) || r.time < a || r.time > b)
    )
      throw Error('Historial del par incompleto.');
    return res;
  }
  // The caller invalidates this cache on every change to the Binance position identity.
  // Recheck recent funding with an overlap to pick up late postings without rereading all fills.
  const reuse = previous && previous.start >= cut && end >= previous.at && end - previous.at <= 120000;
  if (reuse) {
    start = previous.start;
    net = amount(previous.trading);
    known = true;
  }
  for (let b = end; start === undefined && b >= cut; ) {
    const a = Math.max(cut, b - 6 * DAY + 1);
    const trades = await read('/fapi/v1/userTrades', a, b);
    trades.sort((x, y) => y.time - x.time || (BigInt(x.id) < BigInt(y.id) ? 1 : -1));
    for (const t of trades) {
      if (
        !['BUY', 'SELL'].includes(t.side) ||
        t.positionSide !== 'BOTH' ||
        amount(t.qty) <= 0n ||
        !Number.isSafeInteger(Number(t.id)) ||
        seen.has(String(t.id))
      )
        throw Error('Ejecución del par sin verificar.');
      seen.add(String(t.id));
      if (String(t.orderId) === String(latestOrder)) known = true;
      if (t.commissionAsset !== 'USDT' && amount(t.commission) !== 0n)
        throw Error('C en espera. Hay comisiones fuera de USDT.');
      left -= (t.side === 'BUY' ? 1n : -1n) * amount(t.qty);
      net += amount(t.realizedPnl) - amount(t.commission);
      if (sign * left < 0n) throw Error('No se pudo separar la reversión de posición.');
      if (!left) {
        if (amount(t.realizedPnl) !== 0n) throw Error('Apertura sin verificar.');
        start = t.time;
        break;
      }
    }
    b = a - 1;
  }
  if (!known || start === undefined) throw Error('Falta conciliar el ciclo de la posición.');
  const trading = fmt(net),
    funding = new Map(reuse ? previous.funding : []);
  const ids = new Set();
  for (let a = reuse ? Math.max(start, previous.at - 600000) : start; a <= end; a += 6 * DAY) {
    const rows = await read('/fapi/v1/income', a, Math.min(end, a + 6 * DAY - 1), {
      incomeType: 'FUNDING_FEE',
    });
    for (const r of rows) {
      if (
        r.asset !== 'USDT' ||
        r.incomeType !== 'FUNDING_FEE' ||
        r.tranId == null ||
        ids.has(String(r.tranId))
      )
        throw Error('Funding del par sin verificar.');
      ids.add(String(r.tranId));
      funding.set(String(r.tranId), r.income);
    }
  }
  for (const value of funding.values()) net += amount(value);
  return { net: fmt(net), at: end, start, trading, funding: [...funding] };
}
module.exports = { S, amount, abs, fmt, lossLevel, lossValue, planSize, readLossLedger };
