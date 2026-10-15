import React from 'react';
import { TableCell, Typography } from '@mui/material';
import PositionResult from './PositionResult';
import { displayPrice, displayMoney } from '../services/displayNumbers';
import { orderDetails } from '../services/orderDetails';
export const pendingHeaders = ['Par','Pendientes','Cantidad ejecutada','Promedio','Estado',''];
export const positionHeaders = ['Par / lado','Cantidad / USDT','Entrada / equilibrio','Marca / distancia','Liquidación','Margen / riesgo','Entradas / comisiones','TP / SL · Trailing','Resultado / ROE',''];
const quantity = n => n == null ? '—' : Number(n).toLocaleString('es-AR',{maximumFractionDigits:8});
const sub = (text, title) => <Typography variant="caption" display="block" title={title}>{text}</Typography>;
export default function PositionCells({ position:p, real=false, symbolControl, actions }) {
 const mark = real ? p.currentPrice : (p.markPrice ?? p.currentPrice);
 const distance = p.averagePrice > 0 && mark > 0 ? (mark / p.averagePrice - 1) * (p.side === 'SHORT' ? -1 : 1) * 100 : null;
 const orders = real ? [] : orderDetails(p);
 const protect = kind => real ? (p.orders||[]).filter(o=>kind==='TP'?/TAKE_PROFIT/.test(o.type):/^STOP/.test(o.type)).map(o=>displayPrice(Number(o.triggerPrice)||Number(o.price))).join(' · ') || '—' : (p[kind==='TP'?'tpPrice':'slPrice']>0 ? displayPrice(p[kind==='TP'?'tpPrice':'slPrice']) : '—');
 const margin = real ? p.initialMargin : p.usedInitialMargin;
 const notional = real ? (p.notional == null ? null : Math.abs(p.notional)) : (mark > 0 ? p.quantity * mark : p.executedNotional);
 const trail = real ? ({WAITING:`Espera ${displayMoney(p.trailingState?.activationPercent ?? p.trailingState?.tpPercent)}%`,ACTIVE:`Activo ${displayMoney(p.trailingState?.callbackPercent)}%`,TRIGGERED:'Cerrando',CLOSING:'Cerrando',REVIEW:'Revisar'}[p.trailingState?.status]||'—') : !p.strategy?.trailingEnabled ? '—' : p.trailingActive ? `Activo ${displayMoney(p.trailingCallbackPercent)}%` : `Espera ${displayMoney(p.strategy.trailingActivationPercent)}%`;
 return <>
  <TableCell>{symbolControl}{sub(<span style={{color:p.side==='LONG'?'#0ecb81':'#f6465d'}}>{p.side} · {p.leverage ?? '—'}x · {p.marginType || p.strategy?.marginType || '—'}</span>)}</TableCell>
  <TableCell>{quantity(p.quantity)}{sub(`${displayMoney(notional)} USDT`, 'Valor de la posición al precio de marca; en SIM se usa el último precio si no hay marca.')}</TableCell>
  <TableCell>{displayPrice(p.averagePrice)}{sub(`Eq. ${real && p.breakEvenPrice>0 ? displayPrice(p.breakEvenPrice) : '—'}`,real?'Equilibrio informado por Binance':'SIM no calcula el precio de equilibrio de Binance.')}</TableCell>
  <TableCell>{displayPrice(mark)}{sub(distance===null?'—':`${distance>0?'+':''}${displayMoney(distance)}%`, 'Distancia desde la entrada hasta la marca, ajustada al lado, sin apalancamiento ni comisiones.')}</TableCell>
  <TableCell title={real?'Liquidación informada por Binance':'No disponible: SIM no reproduce el motor de liquidación de Binance.'}>{real && p.liquidationPrice>0 ? displayPrice(p.liquidationPrice) : '—'}</TableCell>
  <TableCell>{displayMoney(margin)} USDT{sub(real && p.marginRatio!=null?`${displayMoney(p.marginRatio)}%`:'—','Mantenimiento / garantía. En CROSS corresponde a toda la cuenta. No disponible en SIM.')}</TableCell>
  <TableCell>{real?'—':`${orders.filter(o=>o.status==='FILLED').length}/${orders.length}`}{sub(real?'Com. —':`Com. ≈ ${displayMoney((p.entryFees||0)+(p.closingFee||0))} USDT`,real?'Comisiones por ejecución disponibles en Ejecuciones; no se atribuyen a la posición sin conciliación.':'Comisiones de entrada y cierre estimado.')}</TableCell>
  <TableCell>{sub(`TP ${protect('TP')}`)}{sub(`SL ${protect('SL')}`)}{sub(`Trailing: ${trail}`)}</TableCell>
  <TableCell><PositionResult position={p} title={real?'PnL abierto Binance, sin descontar comisiones. ROE sobre margen inicial.':'Resultado neto estimado SIM, incluidas comisiones.'}/>{sub(real?'Abierto':'Neto estimado')}</TableCell>
  <TableCell>{actions}</TableCell>
 </>;
}
