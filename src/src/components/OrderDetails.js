import { displayPrice, displayMoney } from '../services/displayNumbers';
import React from 'react';
import { Button, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { orderDetails, distancePercent } from '../services/orderDetails';
const format = n => n != null && Number.isFinite(Number(n)) ? Number(n).toLocaleString('es-AR', { maximumFractionDigits: 8 }) : '—';
export default function OrderDetails({ position, historical, cancel, rows }) {
  const reference = historical ? position.exitPrice : position.currentPrice;
  return <>
    {historical && <Typography variant="caption">Registro al cierre{position.closeReason === 'PARCIAL' ? ' parcial · ejecuciones de entrada originales' : ''}. Distancias respecto del precio de salida.</Typography>}
    <Table size="small" aria-label={`Órdenes de ${position.symbol}`}>
      <TableHead><TableRow>{['Orden', 'Lado / tipo', 'Estado', 'Precio orden', historical ? 'Dist. salida' : 'Dist. actual', 'Cantidad', 'Ejecutada', 'Completado', 'Importe USDT', 'Margen', 'Precio ejecución', 'Comisiones', 'Hora', ''].map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
      <TableBody>{(rows || orderDetails(position)).map(o => {
        const distance = distancePercent(o.price, reference);
        const state = o.status === 'FILLED' ? 'Ejecutada' : o.status === 'CANCELED' ? 'Cancelada' : o.status === 'EXPIRED' ? 'Vencida' : o.status === 'REJECTED' ? 'Rechazada' : o.status === 'UNFILLED' ? 'Sin ejecución' : o.status === 'SKIPPED' ? 'Cancelada' : o.status === 'REVIEW' || o.status === 'UNKNOWN' ? 'Por verificar' : o.status === 'SETTLING' ? 'Conciliando' : o.status === 'SENDING' ? 'Enviando' : o.percent > 0 ? 'Parcial' : 'Pendiente';
        return <TableRow key={o.id}>
          <TableCell>{o.label}</TableCell><TableCell>{o.side||'—'}{o.type?` · ${o.type}`:''}</TableCell><TableCell sx={{ color: o.status === 'FILLED' ? 'success.main' : o.status === 'CANCELED' ? 'text.secondary' : 'warning.main' }}>{state}</TableCell>
          <TableCell>{displayPrice(o.price)}</TableCell><TableCell>{distance === null ? '—' : `${distance > 0 ? '+' : ''}${distance.toFixed(2)}%`}</TableCell>
          <TableCell>{o.closePosition ? 'Cierre completo' : format(o.quantity)}</TableCell><TableCell>{format(o.filled)}</TableCell><TableCell>{o.percent == null ? '—' : `${o.percent.toFixed(0)}%`}</TableCell>
          <TableCell>{displayMoney(o.notional)}</TableCell><TableCell>{displayMoney(o.initialMargin ?? (o.notional != null && position.leverage > 0 ? o.notional / position.leverage : null))}</TableCell><TableCell>{displayPrice(o.executionPrice)}</TableCell>
          <TableCell>{o.fees?Object.entries(o.fees).map(([asset,fee])=>`${displayMoney(fee)} ${asset}`).join(' · '):o.commission!=null?`${displayMoney(o.commission)} ${o.commissionAsset||'USDT'}`:'—'}</TableCell><TableCell>{o.time?new Date(o.time).toLocaleString('es-AR'):'—'}</TableCell>
          <TableCell>{!historical && cancel && o.status === 'PENDING' && <Button size="small" onClick={() => cancel(position.id, o.id)}>Cancelar</Button>}</TableCell>
        </TableRow>;
      })}</TableBody>
    </Table>
  </>;
}
