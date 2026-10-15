import React, { useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
export function measurement(a, b) { return a > 0 && Number.isFinite(b) ? { difference: b-a, percent: (b/a-1)*100 } : null; }
export default function ChartRuler({ api, enabled, onDone, candles = [] }) {
  const [points, setPoints] = useState(null);
  const overlay = useRef(null);
  const [cursor, setCursor] = useState(null);
  useEffect(() => {
    if (enabled || !points) return undefined;
    const timer = setInterval(() => {
      const view = api.current; if (!view) return;
      const scale = view.chart.timeScale();
      const locate = p => ({ ...p, x: p.time ? scale.timeToCoordinate(p.time) : scale.logicalToCoordinate(p.bar), y: view.candle.priceToCoordinate(p.price) });
      const a = locate(points.a), b = locate(points.b);
      if (a.x !== null && b.x !== null && a.y !== null && b.y !== null && (a.x !== points.a.x || a.y !== points.a.y || b.x !== points.b.x || b.y !== points.b.y)) setPoints({ a, b });
    }, 100);
    return () => clearInterval(timer);
  }, [api, enabled, points]);
  useEffect(() => {
    if (enabled || !points) return undefined;
    const clear = () => { setPoints(null); setCursor(null); };
    // Capture phase has already passed for the click that completed the measurement.
    document.addEventListener('click', clear, true);
    document.addEventListener('contextmenu', clear, true);
    return () => { document.removeEventListener('click', clear, true); document.removeEventListener('contextmenu', clear, true); };
  }, [enabled, points]);
  useEffect(() => { if (enabled) setPoints(null); setCursor(null); }, [enabled]);
  useEffect(() => { const clear = e => { if (e.key === 'Escape') { setPoints(null); setCursor(null); if (enabled) onDone?.(); } }; window.addEventListener('keydown', clear); return () => window.removeEventListener('keydown', clear); }, [enabled, onDone]);
  if (!enabled && !points) return null;
  const point = e => {
    const view = api.current; if (!view) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width-view.chart.priceScale('right').width(), e.clientX-rect.left));
    const y = Math.max(0, Math.min(view.chart.panes()[0].getHeight(), e.clientY-rect.top));
    const price = view.candle.coordinateToPrice(y), bar = view.chart.timeScale().coordinateToLogical(x);
    return price > 0 && bar !== null ? { x, y, price, bar, time: candles[Math.round(bar)]?.time } : null;
  };
  const selected = points?.a.time && points?.b.time ? candles.filter(c => c.time >= Math.min(points.a.time, points.b.time) && c.time <= Math.max(points.a.time, points.b.time)) : points ? candles.slice(Math.max(0, Math.ceil(Math.min(points.a.bar, points.b.bar))), Math.floor(Math.max(points.a.bar, points.b.bar)) + 1) : [];
  const volume = selected.reduce((sum, c) => sum + Number(c.volume || 0), 0);
  const seconds = points?.a.time && points?.b.time ? Math.abs(points.b.time-points.a.time) : points && candles.length > 1 ? Math.abs(Math.round(points.b.bar-points.a.bar)) * (candles[1].time-candles[0].time) : 0;
  const duration = seconds >= 86400 ? `${(seconds/86400).toFixed(1)} días` : seconds >= 3600 ? `${(seconds/3600).toFixed(1)} h` : `${Math.round(seconds/60)} min`;
  const result = points && measurement(points.a.price, points.b.price), color = result?.percent >= 0 ? '#2962ff' : '#f6465d';
  return <Box ref={overlay} aria-label="Regla: clic inicial y clic final" sx={{ position: 'absolute', inset: 0, zIndex: 6, cursor: 'crosshair', touchAction: 'none', pointerEvents: enabled ? 'auto' : 'none' }}
    onContextMenu={e => { e.preventDefault(); setPoints(null); setCursor(null); onDone?.(); }}
    onClick={e => { const p = point(e); if (!p) return; if (!points) setPoints({ a: p, b: p }); else { setPoints({ ...points, b: p }); onDone?.(); } }}
    onPointerMove={e => { const b = point(e); setCursor(b); if (b) setPoints(old => old && ({ ...old, b })); }}
    onPointerLeave={() => setCursor(null)}>
    {enabled && cursor && <svg width="100%" height="100%" style={{ position: 'absolute', pointerEvents: 'none' }}>
      <line x1="0" y1={cursor.y} x2="100%" y2={cursor.y} stroke="#95a2b6" strokeDasharray="4 4" />
      <line x1={cursor.x} y1="0" x2={cursor.x} y2="100%" stroke="#95a2b6" strokeDasharray="4 4" />
      <text x="99%" y={Math.max(14, cursor.y - 5)} textAnchor="end" fill="#ffffff" fontSize="12">{cursor.price.toLocaleString('es-AR', { maximumFractionDigits: 8 })}</text>
    </svg>}
    {result && <>
      <svg width="100%" height="100%" style={{ position: 'absolute', pointerEvents: 'none' }}>
        <rect x={Math.min(points.a.x, points.b.x)} y={Math.min(points.a.y, points.b.y)} width={Math.abs(points.b.x-points.a.x)} height={Math.abs(points.b.y-points.a.y)} fill={color} fillOpacity=".12" stroke={color} />
        <line x1={points.a.x} y1={points.a.y} x2={points.b.x} y2={points.b.y} stroke={color} />
      </svg>
      <Box role="status" sx={{ position: 'absolute', left: Math.max(4, Math.min(points.a.x, points.b.x)), top: Math.max(4, Math.min(points.a.y, points.b.y) - 66), bgcolor: color, color: '#fff', px: 1, py: .4, borderRadius: 1, fontSize: 12, pointerEvents: 'none' }}>
        {result.percent >= 0 ? '+' : ''}{result.percent.toFixed(2)}% · {result.difference.toLocaleString('es-AR', { maximumFractionDigits: 8 })} USDT · {Math.abs(Math.round(points.b.bar-points.a.bar))} velas · {duration}<br />Vol. {volume.toLocaleString('es-AR', { maximumFractionDigits: 2 })}
      </Box>
    </>}
  </Box>;
}
