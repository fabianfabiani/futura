'use strict';
const { money, fmt } = require('./capital');
const { symbolOf } = require('./spot-client');
const interval = 900000,
  unit = 100000000n;
const defaults = { mode: 'rebound', minVolume: 10, move: 5, rise: 0.5, relative: 1.5 };
function filters(input) {
  if (!['rebound', 'momentum'].includes(input?.mode)) throw Error('Filtro Spot inválido.');
  const out = { mode: input.mode };
  for (const [k, min, max] of [
    ['minVolume', 0.01, 1000000],
    ['move', 0.01, 10000],
    ['rise', 0.01, 1000],
    ['relative', 0.01, 1000],
  ]) {
    const x = input[k];
    if (!Number.isFinite(x) || x < min || x > max || Math.round(x * 100) / 100 !== x)
      throw Error('Revisá los filtros de Spot. Se admiten dos decimales.');
    out[k] = x;
  }
  if (out.mode === 'rebound' && out.move >= 100) throw Error('El retroceso debe ser menor que 100 %.');
  return out;
}
function supported(s) {
  return (
    s?.status === 'TRADING' &&
    s.isSpotTradingAllowed === true &&
    s.quoteAsset === 'USDT' &&
    s.orderTypes?.includes('LIMIT') &&
    /^[A-Z0-9]{1,20}USDT$/.test(s.symbol)
  );
}
function indicator(t, bars, at, f) {
  const last = Number(t.lastPrice),
    high = Number(t.highPrice),
    day = Number(t.priceChangePercent),
    volume = Number(t.quoteVolume);
  const end = Math.floor(at / interval) * interval - 1;
  if (
    ![high, last, day, volume, t.closeTime].every(Number.isFinite) ||
    last <= 0 ||
    high < last ||
    volume < 0 ||
    Math.abs(t.closeTime - at) > 120000
  )
    throw Error('Ticker Spot desactualizado.');
  const closed = bars.filter((b) => b[6] <= end).slice(-21);
  if (
    closed.length !== 21 ||
    closed.some(
      (b, i) =>
        b[6] !== end - (20 - i) * interval ||
        b[0] !== b[6] - interval + 1 ||
        ![b[1], b[4], b[7]].every((x) => Number.isFinite(+x) && +x >= 0) ||
        +b[1] <= 0 ||
        +b[4] <= 0,
    )
  )
    throw Error('Velas incompletas.');
  const b = closed.at(-1),
    avg = closed.slice(0, -1).reduce((a, r) => a + Number(r[7]), 0) / 20;
  if (!(avg > 0)) throw Error('Volumen sin referencia.');
  const drawdown = ((high - last) * 100) / high,
    relative = Number(b[7]) / avg,
    rise = ((b[4] - b[1]) * 100) / b[1];
  const missing = [];
  if (volume < f.minVolume * 1e6) missing.push('Vol. 24 h');
  if (f.mode === 'rebound' ? drawdown < f.move : day < f.move)
    missing.push(f.mode === 'rebound' ? 'Retroceso' : 'Suba 24 h');
  if (rise < f.rise) missing.push('Suba 15 min');
  if (relative < f.relative) missing.push('Vol. relativo');
  if (last < Number(b[4])) missing.push('Perdió el cierre');
  return { symbol: t.symbol, day, volume, drawdown, rise, relative, last, close: String(b[4]), end, missing };
}
// Only inspect full candle history for the most liquid candidates and the explicit watchlist.
async function scan(client, input, pairs = [], only = false) {
  const f = filters(input),
    at = await client.sync();
  const [meta, all] = await Promise.all([client.info(), client.tickers()]);
  const symbols = new Set(meta.symbols.filter(supported).map((s) => s.symbol));
  const ticks = all.filter(
    (t) => symbols.has(t.symbol) && Number(t.lastPrice) > 0 && Number(t.highPrice) > 0,
  );
  const watch = new Set(pairs.map(symbolOf));
  const selected = ticks
    .filter(
      (t) =>
        !watch.has(t.symbol) &&
        +t.quoteVolume >= f.minVolume * 1e6 &&
        (f.mode === 'rebound' ? ((t.highPrice - t.lastPrice) * 100) / t.highPrice : +t.priceChangePercent) >=
          f.move,
    )
    .sort((a, b) => b.quoteVolume - a.quoteVolume);
  const batch = [...ticks.filter((t) => watch.has(t.symbol)), ...(only ? [] : selected.slice(0, 30))];
  const rows = [],
    skipped = pairs.filter((p) => !batch.some((t) => t.symbol === p));
  let offset = 0;
  async function worker() {
    while (offset < batch.length) {
      const t = batch[offset++];
      const bars = await client.bars(t.symbol);
      try {
        rows.push(indicator(t, bars, at, f));
      } catch {
        skipped.push(t.symbol);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (
    client.serverNow() - at > 60000 ||
    Math.floor(client.serverNow() / interval) !== Math.floor(at / interval)
  )
    throw Error('Actualizando el cierre de 15 minutos. Volvé a buscar.');
  rows.sort(
    (a, b) =>
      a.missing.length - b.missing.length || b.relative - a.relative || a.symbol.localeCompare(b.symbol),
  );
  return { at, rows, skipped, universe: symbols.size, filters: f, only };
}
function orderPlan(row, info, book, amount, tolerance) {
  if (!supported(info) || info.symbol !== row.symbol || book?.symbol !== row.symbol)
    throw Error('Par Spot no habilitado.');
  const read = (k) => info.filters.find((f) => f.filterType === k);
  const lot = read('LOT_SIZE'),
    price = read('PRICE_FILTER'),
    notional = read('NOTIONAL') || read('MIN_NOTIONAL');
  if (!lot || !price || !notional) throw Error('Faltan filtros de Binance.');
  const tick = money(price.tickSize),
    step = money(lot.stepSize),
    ask = money(book.askPrice),
    ref = money(row.close);
  if (tick <= 0n || step <= 0n || ask <= 0n || ref <= 0n || ask < ref)
    throw Error('El precio ya no sostiene la señal.');
  const max = ((ref * (10000n + BigInt(Math.round(tolerance * 100)))) / 10000n / tick) * tick;
  const limit = (ask / tick) * tick;
  if (
    limit !== ask ||
    limit > max ||
    limit < money(price.minPrice) ||
    (money(price.maxPrice) > 0n && limit > money(price.maxPrice))
  )
    throw Error('Precio fuera de la tolerancia.');
  const qty = ((amount * unit) / limit / step) * step,
    cost = qty * limit;
  if (
    qty <= 0n ||
    qty < money(lot.minQty) ||
    qty > money(lot.maxQty) ||
    cost < money(notional.minNotional) * unit ||
    (notional.maxNotional && cost > money(notional.maxNotional) * unit)
  )
    throw Error('El importe no cumple el lote o el mínimo/máximo de Binance.');
  return { symbol: row.symbol, price: fmt(limit), quantity: fmt(qty) };
}
module.exports = { defaults, interval, filters, supported, indicator, scan, orderPlan };
