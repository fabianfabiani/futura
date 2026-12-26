// Statistics from fresh exchange ticks only. Never synthesize prices, trades or fills.
const KEY = 'fs-observed-moves-v1';
export function readObserved() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
export function observeMoves() {
  const symbols = new Map();
  let results = readObserved(),
    dirty = false;
  function flush() {
    if (!dirty) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(results));
      dirty = false;
    } catch {}
  }
  function accept({ symbol, price, exchangeTime: t }, now = Date.now()) {
    if (!Number.isSafeInteger(t) || t < now - 10000 || t > now + 1500 || !(Number.isFinite(price) && price > 0))
      return;
    let s = symbols.get(symbol);
    if (s && s.at >= t) return;
    if (!s || t - s.at > 15000) {
      s = { lows: [], watch: {}, last: {} };
      symbols.set(symbol, s);
    }
    s.at = t;
    while (s.lows.length && t - s.lows[0].t > 300000) s.lows.shift();
    while (s.lows.length && s.lows.at(-1).price >= price) s.lows.pop();
    s.lows.push({ price, t });
    const change = 100 * (price / s.lows[0].price - 1);
    for (const threshold of [5, 10, 15, 20]) {
      const event = s.watch[threshold];
      if (event) {
        const elapsed = t - event.at;
        const outcome =
          elapsed > 3600000
            ? 'timeout'
            : price >= event.start * 1.1 - 1e-14
              ? 'up'
              : price <= event.start * 0.95
                ? 'down'
                : null;
        if (outcome) {
          results = [{ ...event, price, ended: t, outcome }, ...results.slice(0, 9999)];
          dirty = true;
          delete s.watch[threshold];
        }
      }
      if (change + 1e-9 >= threshold && (s.last[threshold] ?? 0) < threshold && !s.watch[threshold]) {
        s.watch[threshold] = { symbol, threshold, at: t, start: price };
      }
      s.last[threshold] = change;
    }
  }
  return {
    accept,
    flush,
    reset() {
      symbols.clear();
      flush();
    },
  };
}
export function aggregateReal(cycles, links, observations, { start, end }, symbol) {
  const groups = new Map(),
    moves = new Map(),
    seen = new Set();
  const entries = new Map(links.map((r) => [r.symbol + ':' + r.id, r]));
  const ids = new Map(links.filter((r) => r.orderId != null).map((r) => [r.symbol + ':' + r.orderId, r]));
  const inPeriod = (s, t) => (!symbol || s === symbol) && t >= start && t < end;
  for (const c of cycles) {
    if (!inPeriod(c.symbol, c.closedAt) || c.net == null || !Number.isFinite(Number(c.net))) continue;
    const key = c.symbol + ':' + c.id;
    const info = entries.get(key) || ids.get(c.symbol + ':' + c.fills?.[0]?.orderId);
    if (!info || seen.has(info.id)) continue;
    seen.add(info.id);
    const id = info.profileId + (info.momentum ? '-momentum' : '-reversal');
    const row = groups.get(id) || {
      id,
      name: info.name + (info.momentum ? ' · Momentum LONG' : ''),
      net: 0,
      total: 0,
      wins: 0,
    };
    row.net += Number(c.net);
    row.total++;
    if (Number(c.net) > 0) row.wins++;
    groups.set(id, row);
  }
  for (const e of observations) {
    if (
      !inPeriod(e.symbol, e.at) ||
      !['up', 'down', 'timeout'].includes(e.outcome) ||
      !(e.price > 0 && e.start > 0 && e.ended > e.at)
    )
      continue;
    const r = moves.get(e.threshold) || { threshold: e.threshold, up: 0, down: 0, timeout: 0 };
    r[e.outcome]++;
    moves.set(e.threshold, r);
  }
  return { groups: [...groups.values()], moves: [...moves.values()].sort((a, b) => a.threshold - b.threshold) };
}
