export function rsi(candles, period = 14) {
  if (!Number.isInteger(period) || period < 2 || candles.length <= period) return [];
  let gain = 0, loss = 0;
  const result = [];
  for (let i = 1; i < candles.length; i++) {
    const delta = candles[i].close - candles[i - 1].close;
    if (i <= period) { gain += Math.max(0, delta) / period; loss += Math.max(0, -delta) / period; }
    else { gain = (gain * (period - 1) + Math.max(0, delta)) / period; loss = (loss * (period - 1) + Math.max(0, -delta)) / period; }
    if (i >= period) result.push({ time: candles[i].time, value: gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss) });
  }
  return result;
}

function sma(points, period) {
  const result = []; let sum = 0;
  points.forEach((p, i) => {
    sum += p.value;
    if (i >= period) sum -= points[i - period].value;
    if (i >= period - 1) result.push({ time: p.time, value: sum / period });
  });
  return result;
}

export function stochastic(candles, period = 14, smooth = 3, signal = 3) {
  if (![period, smooth, signal].every(p => Number.isInteger(p) && p > 0)) return { k: [], d: [] };
  const raw = [];
  for (let i = period - 1; i < candles.length; i++) {
    const window = candles.slice(i - period + 1, i + 1);
    const low = Math.min(...window.map(c => c.low)), high = Math.max(...window.map(c => c.high));
    raw.push({ time: candles[i].time, value: high === low ? 50 : 100 * (candles[i].close - low) / (high - low) });
  }
  const k = sma(raw, smooth);
  return { k, d: sma(k, signal) };
}
