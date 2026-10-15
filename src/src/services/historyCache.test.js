import { cacheReference, loadHistoryCache, readSymbolHistory, HISTORY_VISIBLE_MS } from './historyCache';

beforeEach(() => { localStorage.clear(); });

test('history survives a new reader without losing other periods', () => {
  cacheReference('BTCUSDT', 1, 100);
  cacheReference('BTCUSDT', 4, 95);
  cacheReference('BTCUSDT', 12, 90);
  expect(loadHistoryCache().BTCUSDT).toMatchObject({ h1: 100, h4: 95, h12: 90 });
  expect(readSymbolHistory('BTCUSDT').times.h1).toBeGreaterThan(0);
});

test('expired periods cannot masquerade as current historical data', () => {
  cacheReference('BTCUSDT', 1, 100, Date.now() - HISTORY_VISIBLE_MS - 1000);
  cacheReference('BTCUSDT', 4, 95);
  expect(loadHistoryCache().BTCUSDT.h1).toBeUndefined();
  expect(loadHistoryCache().BTCUSDT.h4).toBe(95);
});
