import React from 'react';
import { Box, Typography } from '@mui/material';
import { displayMoney } from '../services/displayNumbers';
export function targetProgress(p) {
  const average = Number(p.averagePrice), mark = Number(p.markPrice ?? p.currentPrice);
  if (!(average > 0 && mark > 0)) return null;
  const direction = p.side === 'SHORT' ? -1 : 1;
  const move = (mark / average - 1) * direction * 100;
  const prices = kind => (p.orders || []).filter(o => kind === 'TP' ? /TAKE_PROFIT/.test(o.type) : /^STOP/.test(o.type)).map(o => Number(o.triggerPrice) || Number(o.price)).filter(n => n > 0);
  const tp = Number(p.tpPrice) || prices('TP')[0];
  const sl = Number(p.slPrice) || prices('SL')[0];
  const trailing = p.trailingState && !['STOPPED','FINISHED'].includes(p.trailingState.status) ? p.trailingState : null;
  const activation = trailing ? Number(trailing.activationPercent ?? trailing.tpPercent) : p.strategy?.trailingEnabled ? Number(p.strategy.trailingActivationPercent) : 0;
  const armed = trailing ? ['ACTIVE','TRIGGERED','CLOSING'].includes(trailing.status) : !!p.trailingActive;
  const goal = move >= 0 ? (activation > 0 ? activation : (tp / average - 1) * direction * 100) : -(sl / average - 1) * direction * 100;
  const percent = move >= 0 && activation > 0 && armed ? 100 : goal > 0 ? Math.min(100, Math.abs(move) / goal * 100) : 0;
  return { positive: move >= 0, percent, target: move >= 0 ? activation > 0 ? 'activación trailing' : 'TP' : 'SL' };
}
export function resultBar(p) {
  const progress = targetProgress(p);
  const positive = progress ? progress.positive : Number(p.pnl || 0) >= 0;
  const width = progress ? progress.percent / 2 : Math.min(50, Math.abs(Number(p.roe || 0)) / 2);
  return { positive, width, left: positive ? 50 : 50 - width };
}
export default function PositionResult({ position: p, title = 'Resultado / ROE; barra de progreso hacia TP, SL o trailing' }) {
  const { positive, width, left } = resultBar(p);
  const progress = targetProgress(p);
  const barTitle = progress ? `${displayMoney(progress.percent)}% del recorrido hacia ${progress.target}; centro = precio promedio.` : 'Sin precio de marca disponible';
  const color = positive ? 'success.main' : 'error.main';
  return <Box sx={{ width: 135 }} title={title}>
    <Typography variant="caption" color={Number(p.pnl || 0) >= 0 ? 'success.main' : 'error.main'}>{displayMoney(p.pnl)} USDT · ROE {p.roe == null ? '—' : displayMoney(p.roe)}%</Typography>
    <Box title={barTitle} aria-label={barTitle} sx={{ position: 'relative', height: 7, bgcolor: 'action.hover', borderRadius: 1 }}>
      <Box sx={{ position: 'absolute', left: `${left}%`, width: `${width}%`, height: '100%', bgcolor: color }} />
      <Box sx={{ position: 'absolute', left: '50%', height: '100%', width: '1px', bgcolor: 'text.secondary' }} />
    </Box>
    {progress && <Typography variant="caption" color="text.secondary">{progress.target === 'activación trailing' ? 'Trailing' : progress.target} · {displayMoney(progress.percent)}%</Typography>}
  </Box>;
}
