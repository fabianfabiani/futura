const prefix = 'fs-chart-view-v1:';
export function saveViewport(key, range, candles, priceRange, autoScale) {
  if (!range || !candles.length || !Number.isFinite(range.from) || !Number.isFinite(range.to)) return;
  try { localStorage.setItem(prefix + key, JSON.stringify({range, anchor: candles[candles.length-1].time, index: candles.length-1, priceRange, autoScale})); } catch {}
}
export function readViewport(key, candles) {
  try {
    const saved = JSON.parse(localStorage.getItem(prefix + key));
    if (!saved || !candles.length || !Number.isFinite(saved.range?.from) || !Number.isFinite(saved.range?.to) || saved.range.to <= saved.range.from) return null;
    const index = candles.findIndex(c => c.time === saved.anchor);
    if (index < 0) return null;
    const offset = index - saved.index;
    return {...saved, range: {from:saved.range.from+offset,to:saved.range.to+offset}};
  } catch { return null; }
}
