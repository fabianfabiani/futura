import { rsi, stochastic } from './chartIndicators';
const candles = closes => closes.map((close, i) => ({ time: i + 1, close, high: close + 1, low: close - 1 }));

test('RSI Wilder agrees with a reference sequence after its warmup', () => {
  const values = [44.34,44.09,44.15,43.61,44.33,44.83,45.10,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28,46.00,46.03,46.41,46.22,45.64];
  const result = rsi(candles(values));
  expect(result[0].time).toBe(15);
  expect(result[0].value).toBeCloseTo(70.464, 2);
  expect(result[1].value).toBeCloseTo(66.25, 2);
  expect(result).toHaveLength(6);
});
test('flat and one-direction markets produce finite oscillator values', () => {
  expect(rsi(candles(Array(20).fill(10)))[0].value).toBe(50);
  expect(rsi(candles(Array.from({ length: 20 }, (_, i) => 20 + i)))[0].value).toBe(100);
  expect(rsi(candles(Array.from({ length: 20 }, (_, i) => 40 - i)))[0].value).toBe(0);
  const flat = Array.from({ length: 20 }, (_, i) => ({ time: i, close: 10, high: 10, low: 10 }));
  expect(stochastic(flat).d[0].value).toBe(50);
});
test('stochastic smooths K then D with independent warmups', () => {
  const result = stochastic(candles([2, 3, 4, 5, 6, 7]), 3, 2, 2);
  expect(result.k[0]).toEqual({ time: 4, value: 75 });
  expect(result.d[0]).toEqual({ time: 5, value: 75 });
  expect(stochastic(candles([2]), 14)).toEqual({ k: [], d: [] });
});
