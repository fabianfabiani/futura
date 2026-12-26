import { initialStrategy, alertFilters, validatedStrategies } from './strategyProfiles';
import { DEFAULT_TRADING_SETTINGS } from './gridMath';
import { automaticConfig } from './automaticConfig';
import { eligible } from './scannerWarmup';
import { aggregateReal, observeMoves, readObserved } from './observedMoves';
import { cacheReference, loadHistoryCache } from './historyCache';
const symbol = 'BTCUSDT',
  base = {
    ...DEFAULT_TRADING_SETTINGS,
    mode: 'REAL',
    gridEnabled: false,
    sizeUnit: 'MARGIN_USDT',
    entryMargin: 80,
  };
const profile = {
  id: '2',
  name: 'Alerta 2',
  enabled: true,
  threshold: 10,
  minPrice: 0,
  minVolume: 0,
  whitelist: '',
  ...alertFilters({ entryLogic: 'MOMENTUM', maxVolume: 15000000, windowMinutes: 5 }),
};
test('Momentum reserves by filters, demands its own budget and emits a distinct REAL configuration', () => {
  expect(eligible(profile, { symbol, price: 1, volume24h: 14000000 })).toBe(true);
  expect(eligible(profile, { symbol, price: 1, volume24h: 16000000 })).toBe(false);
  expect(() => automaticConfig(base, [profile])).toThrow(/estrategia/);
  const draft = {
    ...base,
    strategyOverrides: { 2: { ...initialStrategy(profile, base), kind: 'MOMENTUM', walletPercent: '1.5' } },
  };
  const s = validatedStrategies(draft, [profile]);
  const config = automaticConfig({ ...base, strategyOverrides: s }, [profile]);
  expect(config.profiles[0]).toMatchObject({
    direction: 'UP',
    limit: 1,
    skipDefense: true,
    blockAfterClose: true,
    strategy: { grid: null, budget: { unit: 'PERCENT', amount: '1.5' }, marginType: 'ISOLATED', leverage: 1 },
  });
  expect(config.budget.amount).toBe('80');
  expect(() => alertFilters({ ...profile, maxVolume: 0 })).toThrow();
});
test('2d to 4d keep separate independently expiring prices', () => {
  localStorage.clear();
  cacheReference(symbol, 48, 50);
  cacheReference(symbol, 72, 70);
  cacheReference(symbol, 96, 4, Date.now() - 30 * 60000);
  expect(loadHistoryCache()[symbol]).toMatchObject({ h48: 50, h72: 70 });
  expect(loadHistoryCache()[symbol].h96).toBeUndefined();
});
test('Statistics use observed ticks only, reset gaps and only count matched closed cycles once', () => {
  localStorage.clear();
  const obs = observeMoves(),
    t = Date.now();
  const tick = (price, offset) => obs.accept({ symbol, price, exchangeTime: t + offset }, t + offset);
  tick(100, 0);
  tick(111, 1000);
  tick(125, 19000);
  obs.flush();
  expect(readObserved()).toEqual([]);
  tick(100, 20000);
  tick(111, 21000);
  tick(125, 22000);
  obs.flush();
  const c = { symbol, id: 'c', closedAt: t, net: 3 },
    link = { symbol, id: 'c', profileId: 'p', name: 'Alerta' };
  const result = aggregateReal(
    [c, c, { ...c, id: 'other' }],
    [link],
    readObserved(),
    { start: t - 1, end: t + 50000 },
    symbol,
  );
  expect(result.groups[0]).toMatchObject({ wins: 1, total: 1, net: 3 });
  expect(result.moves).toEqual([
    { threshold: 5, up: 1, down: 0, timeout: 0 },
    { threshold: 10, up: 1, down: 0, timeout: 0 },
  ]);
});
