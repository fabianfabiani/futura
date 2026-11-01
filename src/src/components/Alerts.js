import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTrading } from '../context/TradingContext';
import { Typography, Paper, Table, TableBody, TableCell, TableHead, TableRow, Button, Box } from '@mui/material';
import { useMarket } from '../context/MarketContext';
import { alpha } from '@mui/material/styles';

export default function Alerts() {
  const navigate = useNavigate();
  const { setSelectedSymbol } = useTrading();
  const { alerts, setAlerts, scanning, status, profiles, lastUpdate, scannerDiagnostics:diagnostics={} } = useMarket();
  return <Paper sx={{ p: 2 }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 2 }}>
      <Typography variant="body2" color="text.secondary">{(profiles || []).filter(p => p.enabled).map(p => `${p.name}: ${p.threshold}% / ${p.windowMinutes} min`).join(' · ') || 'Sin alertas ON'}</Typography>
      {scanning && status !== 'connected' && <Typography variant="caption" color="warning.main" role="status">Esperando conexión</Typography>}
      {!!alerts.length && <Button sx={{ ml: 'auto' }} onClick={() => setAlerts([])}>Limpiar</Button>}
    </Box>
    <Box role="status" sx={{mb:1,fontSize:13,color:'text.secondary'}}>
      Última actualización: {lastUpdate?new Date(lastUpdate).toLocaleTimeString():'sin datos'} · Pares elegibles: {diagnostics.eligible||0} · Descartados por precio/volumen: {diagnostics.discarded||0}
      {scanning&&<> · Precarga: {diagnostics.loaded||0} pares listos / {diagnostics.pending||0} perfiles pendientes</>}
      {' · '}Reconexiones: {diagnostics.resets||0}{diagnostics.reason&&' · '+diagnostics.reason}
      {!!diagnostics.lastError&&<Typography variant="body2" color="warning.main">Precarga incompleta: {diagnostics.lastError} Los pares sin histórico siguen desde los precios recibidos en vivo.</Typography>}
    </Box>
    <Table size="small"><TableHead><TableRow>
      <TableCell>Alerta</TableCell><TableCell>Fecha</TableCell><TableCell>Tipo</TableCell><TableCell>Par</TableCell>
      <TableCell>Cambio %</TableCell><TableCell>Volumen 24 h</TableCell>
    </TableRow></TableHead><TableBody>
      {alerts.map(alert => <TableRow key={alert.id} sx={theme => ({
        backgroundColor: alpha(theme.palette[alert.type === 'LONG' ? 'success' : 'error'].main, 0.06),
        '& td:first-of-type': { borderLeft: '3px solid', borderLeftColor: alert.type === 'LONG' ? 'success.main' : 'error.main' }
      })}>
        <TableCell>{alert.profileName || 'Alerta 1'}</TableCell><TableCell>{new Date(alert.timestamp).toLocaleString()}</TableCell>
        <TableCell sx={{ fontWeight: 700, color: alert.type === 'LONG' ? 'success.light' : 'error.light' }}>{alert.type}</TableCell><TableCell><Button onClick={() => { setSelectedSymbol(alert.symbol); navigate('/'); }}>{alert.symbol}</Button></TableCell>
        <TableCell>{alert.change.toFixed(2)}%</TableCell>
        <TableCell>{alert.volume24h.toLocaleString(undefined, { maximumFractionDigits: 0 })} USDT</TableCell>
      </TableRow>)}
    </TableBody></Table>
  </Paper>;
}
