import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Table, TableHead, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import { displayPrice, displayMoney } from '../services/displayNumbers';
export default function RealExecutions({ symbol, readExecutions }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let canceled = false;
    setBusy(true); setError('');
    Promise.resolve().then(() => readExecutions(symbol)).then(result => {
      if (!canceled) setData(result);
    }).catch(e => { if (!canceled) setError(e.message || 'No se pudieron consultar las ejecuciones.'); })
      .finally(() => { if (!canceled) setBusy(false); });
    return () => { canceled = true; };
  }, [symbol, readExecutions, refresh]);
  const visible = data?.symbol === symbol ? data : null;
  return <Box sx={{ p: 1 }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Typography variant="body2">{symbol} · Ejecuciones de los últimos 7 días</Typography><Button disabled={busy} onClick={() => setRefresh(n => n+1)}>{busy ? 'Consultando…' : 'Actualizar ejecuciones'}</Button></Box>
    <Typography variant="caption">Cada fila es una ejecución. Resultado realizado antes de comisiones; no incluye funding ni representa una posición completa.</Typography>
    {error && <Alert severity="warning">{error}{visible ? ' · Datos anteriores; no se actualizaron.' : ''}</Alert>}
    {visible?.limitReached && <Alert severity="info">Se alcanzó el límite de 1.000 ejecuciones. Esta lista puede estar incompleta.</Alert>}
    {visible && <><Typography variant="caption" display="block">Consulta: {new Date(visible.receivedAt).toLocaleString('es-AR')}</Typography><Table size="small"><TableHead><TableRow>{['Fecha', 'Par', 'Compra / venta', 'Precio', 'Cantidad', 'Comisión', 'Resultado realizado (USDT)', 'Orden'].map(t => <TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>
      {visible.executions.map(e => <TableRow key={e.id}><TableCell>{new Date(e.time).toLocaleString('es-AR')}</TableCell><TableCell>{e.symbol}</TableCell><TableCell>{e.side === 'BUY' ? 'Compra' : 'Venta'}</TableCell><TableCell>{displayPrice(e.price)}</TableCell><TableCell>{Number(e.quantity).toLocaleString('es-AR', { maximumFractionDigits: 8 })}</TableCell><TableCell>{displayMoney(e.commission)} {e.commissionAsset}</TableCell><TableCell sx={{ color: Number(e.realizedPnl) < 0 ? 'error.main' : Number(e.realizedPnl) > 0 ? 'success.main' : 'text.secondary' }}>{displayMoney(e.realizedPnl)}</TableCell><TableCell>{e.orderId}</TableCell></TableRow>)}
    </TableBody></Table>{!visible.executions.length && <Typography variant="caption">Sin ejecuciones para este par en el período consultado.</Typography>}</>}
  </Box>;
}
