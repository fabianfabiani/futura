'use strict';
const symbolRE = /^[\p{L}\p{N}]{1,40}USDT$/u;
const skip = (msg) => {
  throw Object.assign(Error(msg), { automaticSkip: true });
};
function limits(p) {
  const maxVolume = Number(p.maxVolume || 0),
    maxPrice = Number(p.maxPrice || 0);
  if (
    ![maxVolume, maxPrice].every((n) => Number.isFinite(n) && n >= 0) ||
    (maxPrice && maxPrice < Number(p.minPrice)) ||
    (maxVolume && maxVolume < Number(p.minVolume))
  )
    throw Error('Máximos de mercado inválidos.');
  if (!p.momentum) return { maxPrice, maxVolume };
  const { rvol, buyShare, slippage, expiry, breakout, unrestricted } = p.momentum;
  const watchSymbols = String(p.momentum.watchSymbols || '')
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (
    p.exclusiveSymbol ||
    !p.strategy ||
    p.direction !== 'UP' ||
    !Number.isInteger(+p.windowMinutes) ||
    p.windowMinutes < 1 ||
    p.windowMinutes > 60 ||
    ![rvol, buyShare, slippage, expiry].every(Number.isFinite) ||
    rvol < 0 ||
    rvol > 10000 ||
    buyShare < 0 ||
    buyShare > 100 ||
    slippage < 0.01 ||
    slippage > 5 ||
    !Number.isInteger(expiry) ||
    expiry < 1 ||
    expiry > 15 ||
    typeof breakout !== 'boolean' ||
    watchSymbols.length > 1000 ||
    watchSymbols.some((s) => !symbolRE.test(s)) ||
    (!watchSymbols.length && !maxPrice && !maxVolume && unrestricted !== true)
  )
    throw Error('Revisá el perfil Momentum LONG.');
  return { maxPrice, maxVolume, momentum: { rvol, buyShare, slippage, expiry, breakout, watchSymbols } };
}
function matches(p, a) {
  return (
    (!p.maxPrice || a.price <= p.maxPrice) &&
    (!p.maxVolume || a.volume24h <= p.maxVolume) &&
    (!p.momentum?.watchSymbols.length || p.momentum.watchSymbols.includes(a.symbol)) &&
    (p.whitelist.includes(a.symbol) || (a.price >= p.minPrice && a.volume24h >= p.minVolume))
  );
}
function owner(profiles, a) {
  const choices = profiles.filter((p) => p.momentum && !p.onlyShort.includes(a.symbol));
  return choices.find((p) => p.momentum.watchSymbols.includes(a.symbol)) || choices.find((p) => matches(p, a));
}
// The last minute can be incomplete. Its actual volume is never extrapolated.
function measure(rows, n, now) {
  const minute = Math.floor(now / 60000) * 60000,
    windows = Math.min(12, Math.floor(480 / n) - 1);
  const size = n * (windows + 1),
    data = rows?.slice(-size);
  if (!Number.isInteger(n) || n < 1 || n > 60 || !Array.isArray(data) || data.length !== size)
    skip('Momentum sin historial continuo.');
  let recent = 0,
    prior = 0,
    buy = 0,
    high = 0;
  for (let i = 0; i < data.length; i++) {
    const r = data[i],
      t = minute - (size - 1 - i) * 60000,
      v = Number(r?.[7]),
      b = Number(r?.[10]),
      h = Number(r?.[2]);
    if (
      !Array.isArray(r) ||
      r[0] !== t ||
      r[6] !== t + 59999 ||
      r[7] == null ||
      r[10] == null ||
      ![v, b, h].every(Number.isFinite) ||
      h <= 0 ||
      v < 0 ||
      b < 0 ||
      b > v + 1e-7
    )
      skip('Velas de Momentum incompletas.');
    if (i >= size - n) {
      recent += v;
      buy += b;
    } else prior += v;
    if (i >= size - n - 1 && i < size - 1) high = Math.max(high, h);
  }
  if (!(recent > 0 && prior > 0)) skip('Volumen insuficiente para calcular Momentum.');
  return { rvol: (recent * windows) / prior, buyShare: (100 * buy) / recent, high };
}
function checkTime(a, m, now, serverNow) {
  if (
    !Number.isSafeInteger(a.exchangeTime) ||
    serverNow - a.exchangeTime > m.expiry * 1000 ||
    a.exchangeTime > serverNow + 1000 ||
    now - a.timestamp > m.expiry * 1000
  )
    skip('Se venció la señal Momentum.');
}
function priceCheck(p, a, price, metrics) {
  if (!Number.isFinite(price) || price <= 0 || Math.abs(price / a.price - 1) * 100 > p.momentum.slippage + 1e-9)
    skip('Momentum fuera del desvío permitido.');
  if (price < (a.price * (1 + p.threshold / 100)) / (1 + a.change / 100) - 1e-12)
    skip('La subida perdió el umbral de Momentum.');
  if (p.momentum.breakout && price <= metrics.high) skip('El precio no supera el máximo anterior.');
}
async function confirmation(client, p, a) {
  const n = p.windowMinutes;
  const [rows, ticker] = await Promise.all([
    client.momentumBars(a.symbol, Math.min(480, 13 * n)),
    client.dayTicker(a.symbol),
  ]);
  const metrics = measure(rows, n, client.serverNow());
  const price = Number(ticker.lastPrice),
    volume24h = Number(ticker.quoteVolume);
  if (ticker.symbol !== a.symbol || !Number.isFinite(volume24h) || !matches(p, { ...a, price, volume24h }))
    skip('El par salió de los filtros de Momentum.');
  if (metrics.rvol < p.momentum.rvol) skip('Volumen relativo inferior al mínimo de Momentum.');
  if (metrics.buyShare < p.momentum.buyShare) skip('Presión compradora inferior al mínimo de Momentum.');
  priceCheck(p, a, price, metrics);
  return metrics;
}
function bookCheck(book, p, a, metrics, quantity, now) {
  if (
    !Number.isSafeInteger(book?.T) ||
    now - book.T > 2500 ||
    book.T > now + 1000 ||
    !Array.isArray(book.asks) ||
    !Array.isArray(book.bids) ||
    !(quantity > 0)
  )
    skip('Libro de órdenes sin confirmar.');
  const ask = Number(book.asks[0]?.[0]),
    bid = Number(book.bids[0]?.[0]);
  if (!(bid > 0 && ask > bid) || (100 * (ask - bid)) / ask > p.momentum.slippage)
    skip('Spread excesivo para Momentum.');
  priceCheck(p, a, ask, metrics);
  const evaluate = (rows, sign) => {
    let left = Number(quantity),
      cost = 0,
      last = 0;
    for (const r of rows) {
      const price = Number(r?.[0]),
        amount = Number(r?.[1]);
      if (![price, amount].every((x) => Number.isFinite(x) && x > 0) || (last && sign * (price - last) < 0))
        skip('Libro de órdenes inconsistente.');
      const take = Math.min(left, amount);
      cost += take * price;
      left -= take;
      last = price;
      if (left <= Number(quantity) * 1e-12) break;
    }
    if (left > Number(quantity) * 1e-12) skip('Profundidad insuficiente para Momentum.');
    return cost / Number(quantity);
  };
  const entry = evaluate(book.asks, 1),
    exit = evaluate(book.bids, -1);
  if ((100 * (entry - exit)) / entry > p.momentum.slippage + 1e-9)
    skip('Impacto estimado excesivo para Momentum.');
  priceCheck(p, a, entry, metrics);
  return { entry, exit };
}
module.exports = { limits, matches, owner, measure, checkTime, confirmation, bookCheck, skip };
