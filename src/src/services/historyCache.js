const PREFIX = 'fs-history-v1-';
export const HISTORY_FRESH_MS = 5 * 60000;
export const HISTORY_VISIBLE_MS = 15 * 60000;

export function readSymbolHistory(symbol) {
  try { return JSON.parse(localStorage.getItem(PREFIX + symbol)) || {}; }
  catch { return {}; }
}

export function cacheReference(symbol, hours, price, at = Date.now()) {
  const item = readSymbolHistory(symbol);
  item['h' + hours] = price;
  item.times = { ...item.times, ['h' + hours]: at };
  item.at = at;
  try { localStorage.setItem(PREFIX + symbol, JSON.stringify(item)); } catch { /* Optional cache. */ }
}

export function loadHistoryCache() {
  const history = {};
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(PREFIX)) continue;
      const symbol = key.slice(PREFIX.length);
      const item = readSymbolHistory(symbol);
      const fresh = { ...item };
      for (const hours of [1, 4, 12, 48, 72, 96]) {
        const field = 'h' + hours;
        if (!item.times?.[field] || Date.now() - item.times[field] > HISTORY_VISIBLE_MS) delete fresh[field];
      }
      if ([1, 4, 12, 48, 72, 96].some(hours => fresh['h' + hours] > 0)) history[symbol] = fresh;
    }
  } catch { /* Start with an empty cache if storage is unavailable. */ }
  return history;
}
