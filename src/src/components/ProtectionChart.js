import ChartFrame from './ChartFrame';
import { displayPrice } from '../services/displayNumbers';
import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';

export default function ProtectionChart({ position, group, receivedAt, busy, onMove }) {
  const [points, setPoints] = useState([]);
  const [draft, setDraft] = useState(null);
  const drag = useRef(null);
  const waiting = useRef(false);
  const svg = useRef(null);
  const mark = Number(position.markPrice), entry = Number(position.entryPrice);
  const fingerprint = JSON.stringify(group?.legs.map(l => [l.params.clientAlgoId, l.status, l.params.triggerPrice]));
  useEffect(() => { if (!waiting.current) { drag.current = null; setDraft(null); } }, [fingerprint]);
  useEffect(() => {
    if (mark > 0 && Number.isFinite(mark)) setPoints(old => [...old.filter(p => p.at !== receivedAt), { at: receivedAt, price: mark }].slice(-120));
  }, [mark, receivedAt]);
  const change = group?.change;
  const pendingChange = change && !['CONFIRMED', 'FAILED'].includes(change.phase);
  const levels = (group?.legs || []).map(leg => ({ kind: leg.kind, price: Number(leg.params.triggerPrice), status: leg.status, id: leg.params.clientAlgoId }));
  const values = [entry, mark, ...points.map(p => p.price), ...levels.map(l => l.price), Number(change?.params.triggerPrice)].filter(p => p > 0 && Number.isFinite(p));
  const low = Math.min(...values), high = Math.max(...values), pad = Math.max((high - low) * 0.2, high * 0.005);
  const min = drag.current?.min ?? low - pad, max = drag.current?.max ?? high + pad;
  const y = price => 20 + (max - price) / (max - min) * 280;
  const percent = price => `${((price / entry - 1) * (Number(position.quantity) > 0 ? 100 : -100)).toFixed(2)}%`;
  const label = displayPrice;
  const movable = level => Number(group?.tickSize) > 0 && !busy && !waiting.current && !pendingChange && (level.status === 'NEW' || (level.status === 'CANCELED' && change?.phase === 'FAILED'));
  function atPointer(event) {
    const bounds = svg.current.getBoundingClientRect();
    const yy = Math.min(300, Math.max(20, (event.clientY - bounds.top) / bounds.height * 340));
    const value = max - (yy - 20) / 280 * (max - min);
    const step = Number(group.tickSize || '0.00000001');
    const digits = (String(group.tickSize || '0.00000001').split('.')[1] || '').length;
    return (Math.max(step, Math.round(value / step) * step)).toFixed(Math.min(18, digits));
  }
  function begin(event, level) {
    if (!movable(level) || (event.button !== undefined && event.button !== 0)) return;
    event.preventDefault(); drag.current = { ...level, min, max, pointerId: event.pointerId, startY: event.clientY, moved: false };
    setDraft({ ...level, price: String(level.price) });
    svg.current.setPointerCapture?.(event.pointerId);
  }
  function move(event) {
    if (!drag.current || event.pointerId !== drag.current.pointerId) return;
    if (Math.abs(event.clientY - drag.current.startY) >= 3) drag.current.moved = true;
    setDraft({ ...drag.current, price: atPointer(event) });
  }
  async function end(event) {
    if (!drag.current || event.pointerId !== drag.current.pointerId) return;
    const chosen = drag.current, price = atPointer(event);
    drag.current = null;
    svg.current.releasePointerCapture?.(event.pointerId);
    if (!chosen.moved || Number(price) === chosen.price || busy) { setDraft(null); return; }
    waiting.current = true; setDraft({ ...chosen, price });
    try { await onMove({ kind: chosen.kind, clientAlgoId: chosen.id, price }); }
    finally { waiting.current = false; setDraft(null); }
  }
  return <ChartFrame title={'Protecciones · '+position.symbol}>{({expanded,control})=><Box sx={{ p: 2, bgcolor: '#101722', borderRadius: 2,...(expanded?{height:'100%',display:'flex',flexDirection:'column'}:{}) }}>{control}
    <Typography variant="h6">{position.symbol} · SL / TP en el gráfico</Typography>
    <Typography variant="body2">Arrastrá una línea y soltá para enviar el cambio. Precio de marca por consultas de cuenta; última consulta: {new Date(receivedAt).toLocaleTimeString()}.</Typography>
    <Typography variant="body2">Mover un nivel cancela y recrea esa protección: puede haber un intervalo sin ella. El TP fijo es independiente del trailing.</Typography>
    <svg ref={svg} viewBox="0 0 900 340" preserveAspectRatio="none" width="100%" height="340" aria-label="Gráfico editable de SL y TP"
      style={{ touchAction: 'none', userSelect: 'none',...(expanded?{flex:1,minHeight:220}:{}) }} onPointerMove={move} onPointerUp={end}
      onPointerCancel={() => { drag.current = null; setDraft(null); }}
      onLostPointerCapture={() => { if (drag.current) { drag.current = null; setDraft(null); } }}>
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="12" x2="895" y1={20 + i * 70} y2={20 + i * 70} stroke="#293343" />
        <text x="12" y={16 + i * 70} fill="#a0adbf" fontSize="11">{label(max - i / 4 * (max - min))}</text></g>)}
      {points.length > 1 && <polyline fill="none" stroke="#29b6f6" strokeWidth="2" points={points.map((p, i) => `${20 + i / (points.length - 1) * 600},${y(p.price)}`).join(' ')} />}
      <line x1="12" x2="895" y1={y(entry)} y2={y(entry)} stroke="#42a5f5" strokeDasharray="3 4" />
      <text x="640" y={y(entry) - 5} fill="#42a5f5" fontSize="12">Entrada {label(entry)}</text>
      {levels.map(level => <g key={level.id} role="button" aria-label={`Mover ${level.kind}`} aria-disabled={!movable(level)}
        onPointerDown={event => begin(event, level)} style={{ cursor: movable(level) ? 'ns-resize' : 'default' }}>
        <line x1="12" x2="895" y1={y(level.price)} y2={y(level.price)} stroke={level.kind === 'SL' ? '#ef5350' : '#66bb6a'} strokeWidth="2" strokeDasharray={level.status === 'NEW' ? undefined : '5 5'} />
        <line x1="12" x2="895" y1={y(level.price)} y2={y(level.price)} stroke="transparent" strokeWidth="22" />
        <text x="640" y={y(level.price) - 5} fill={level.kind === 'SL' ? '#ef5350' : '#66bb6a'} fontSize="12">{level.kind} {label(level.price)} ({percent(level.price)}) · {level.status}</text>
      </g>)}
      {(draft || pendingChange) && (() => {
        const price = Number(draft?.price || change.params.triggerPrice);
        return <g><line x1="12" x2="895" y1={y(price)} y2={y(price)} stroke="#ffc857" strokeDasharray="6 4" />
          <text x="400" y={y(price) - 7} fill="#ffc857" fontSize="12">Propuesto {label(price)} ({percent(price)}) · pendiente</text></g>;
      })()}
    </svg>
    {change && <Typography color={change.phase === 'CONFIRMED' ? 'success.main' : 'warning.main'}>
      Cambio {change.kind}: {change.oldPrice} → {change.params.triggerPrice} · {change.phase} {change.error}
    </Typography>}
  </Box>}</ChartFrame>;
}
