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
  const active = move >= 0 && activation > 0 && armed;
  const percent = active ? 100 : goal > 0 ? Math.min(100, Math.abs(move) / goal * 100) : null;
  return { positive: move >= 0, percent, active, target: move >= 0 ? activation > 0 ? 'activación trailing' : 'TP' : 'SL' };
}
export function resultBar(p) {
  const progress = targetProgress(p);
  const positive = progress ? progress.positive : Number(p.pnl || 0) >= 0;
  const width = progress ? (progress.percent ?? 0) / 2 : 0;
  return { positive, width, left: positive ? 50 : 50 - width };
}
export default function PositionResult({ position: p, compact=false, title = 'Resultado / ROE; barra de progreso hacia TP, SL o trailing' }) {
  const { positive, width, left } = resultBar(p);
  const progress = targetProgress(p);
  const barTitle = !progress ? 'Sin precio de marca disponible' : progress.active ? 'Trailing activo: activación alcanzada; la posición todavía puede estar abierta.' : progress.percent == null ? `Sin ${progress.target} configurado para medir el recorrido.` : `${displayMoney(progress.percent)}% del recorrido hacia ${progress.target}; centro = precio promedio. No es ROE.`;
  const color = positive ? 'success.main' : 'error.main';
  const caption = progress?.percent == null ? '—' : `${Math.round(progress.percent)}%${progress.active ? ' · activo' : ''}`;
  return <Box sx={{minWidth:compact?238:220,lineHeight:1.2}} title={title}>
    <Typography variant="caption" sx={{fontSize:12,lineHeight:1.3}} color={Number(p.pnl || 0) >= 0 ? 'success.main' : 'error.main'}>{displayMoney(p.pnl)} USDT · ROE {p.roe == null ? '—' : displayMoney(p.roe)}%</Typography>
    <Box title={barTitle} aria-label={barTitle} sx={{display:'flex',alignItems:'center',gap:.75,mt:.3}}>
    <Typography component="span" aria-hidden={positive?true:undefined} sx={{fontSize:12,fontWeight:600,width:34,flexShrink:0,color}}>{!positive?caption:'\u00a0'}</Typography>
    <Box role="progressbar" aria-label={barTitle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress?.percent ?? undefined} sx={{position:'relative',height:7,width:112,flexShrink:0,bgcolor:'action.hover',borderRadius:1,overflow:'hidden'}}>
      <Box sx={{ position: 'absolute', left: `${left}%`, width: `${width}%`, height: '100%', bgcolor: color }} />
      <Box sx={{ position: 'absolute', left: '50%', height: '100%', width: '1px', bgcolor: 'text.secondary' }} />
    </Box>
    {positive&&<Typography component="span" sx={{fontSize:12,fontWeight:600,color}}>{caption}</Typography>}
    </Box>
  </Box>;
}
