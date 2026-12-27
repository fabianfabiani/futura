import { candidateAlert } from './candidateAlert';
import { encodeAlerts, decodeAlerts, mergeAlerts } from './portableAlerts';
const config = {
  symbol: 'BTCUSDT',
  signalMode: 'DIRECTIONAL_WINDOW',
  mode: 'SHORT',
  windowMinutes: 30,
  moveMin: 1,
  minPrice: 0,
  minVolume: 1e8,
  orders: 5,
  step: 1.5,
  factor: 1.8,
  budget: 50,
  leverage: 2,
  tp: 0,
  sl: 10,
  trailing: 0.65,
  callback: 0.1,
  maxHours: 12,
};
const first = {
  ...candidateAlert(config, 'r', { unit: 'PERCENT', amount: '2.5' }),
  enabled: true,
  id: 'original',
  onlyShort: 'BTCUSDT',
  secret: 'not-exported',
  soundEnabled: false,
};
const other = candidateAlert({ ...config, symbol: 'ETHUSDT' }, 'b');
test('transfer preserves the edited budget and exits, never credentials, IDs or automatic activation', () => {
  const text = encodeAlerts([first, other]);
  expect(text).not.toMatch(/not-exported|original/);
  const previous = [{ id: 'legacy' }, other];
  const next = mergeAlerts(previous, text, ['BTCUSDT', 'ETHUSDT']);
  expect(next).toHaveLength(3);
  expect(next[1]).toBe(other);
  expect(next[2]).toMatchObject({
    strategy: first.strategy,
    onlyShort: 'BTCUSDT',
    direction: 'UP',
    enabled: false,
    soundEnabled: false,
    exclusiveSymbol: 'BTCUSDT',
  });
  expect(next[2].id).not.toBe(first.id);
  expect(() => mergeAlerts(next, text, ['BTCUSDT'])).toThrow();
  expect(mergeAlerts([], text, ['ETHUSDT'])).toHaveLength(1);
});
test('invalid or unsupported input is rejected before writing any rules', () => {
  const file = JSON.parse(encodeAlerts([first, other]));
  expect(() => decodeAlerts('{}')).toThrow();
  expect(() => encodeAlerts([first, first])).toThrow();
  for (const change of [
    { leverage: 999 },
    { orders: 2.5 },
    { sl: 0 },
    { mode: 'INVALID' },
    { entryStrategy: 'VOLATILITY_CONTINUATION' },
    { technicalFilters: { ema: { enabled: true } } },
  ]) {
    const copy = JSON.parse(JSON.stringify(file));
    Object.assign(copy.alerts[1].config, change);
    expect(() => decodeAlerts(JSON.stringify(copy))).toThrow();
  }
});
