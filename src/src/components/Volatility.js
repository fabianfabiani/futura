import React, { useMemo, useState } from 'react';
import { Alert, Button, LinearProgress, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography,
  ToggleButton, ToggleButtonGroup, Box } from '@mui/material';
import { useMarket } from '../context/MarketContext';
import { HISTORY_VISIBLE_MS } from '../services/historyCache';

export default function Volatility() {
  const { market, history, historyStatus, historyRetryAt, historyProgress, retryHistory, status } = useMarket();
  const [period, setPeriod] = useState('24');
  const rows = useMemo(() => Object.values(market).map(tick => {
    let change = tick.change24h;
    if (period !== '24') {
      const entry = history[tick.symbol];
      const age = Date.now() - (entry?.times?.['h' + period] || entry?.at || 0);
      const reference = age < HISTORY_VISIBLE_MS ? entry?.['h' + period] : null;
      change = reference ? ((tick.price - reference) / reference) * 100 : null;
    }
    return { ...tick, selectedChange: change };
  }).filter(row => row.selectedChange !== null && Number.isFinite(row.selectedChange))
    .sort((a, b) => b.selectedChange - a.selectedChange).slice(0, 10), [market, history, period]);
  return <Paper sx={{ p: 2 }}>
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <Typography variant="h5">Top 10 volatilidad</Typography>
      <ToggleButtonGroup exclusive size="small" value={period} onChange={(_, value) => value && setPeriod(value)}>
        <ToggleButton value="1">1 h</ToggleButton><ToggleButton value="4">4 h</ToggleButton>
        <ToggleButton value="12">12 h</ToggleButton><ToggleButton value="24">24 h</ToggleButton>
      </ToggleButtonGroup>
    </Box>
    {period !== '24' && <Box sx={{ my: 2 }}>
      <Typography variant="body2">
        Referencias de {period} h disponibles para {Object.keys(market).filter(symbol =>
          history[symbol]?.['h' + period] > 0 && Date.now() - (history[symbol]?.times?.['h' + period] || history[symbol]?.at || 0) < HISTORY_VISIBLE_MS).length} de {Object.keys(market).length} pares con precios.
        {' '}La primera carga puede tardar varios minutos; las referencias se conservan al recargar.
      </Typography>
      {historyStatus === 'loading' && <>
        <LinearProgress variant={historyProgress.total ? 'determinate' : 'indeterminate'}
          value={historyProgress.total ? historyProgress.done / historyProgress.total * 100 : 0} sx={{ my: 1 }} />
        <Typography variant="caption">Carga: {historyProgress.done} de {historyProgress.total} pares revisados.</Typography>
      </>}
      <Button size="small" onClick={retryHistory} disabled={historyStatus === 'loading' ||
        (historyStatus === 'limited' && Date.now() < historyRetryAt)}>Actualizar historial</Button>
    </Box>}
    {status !== 'connected' && <Alert severity="warning" sx={{ my: 1 }}>
      Esperando precios en vivo. La conexión se reintenta automáticamente; los datos anteriores pueden estar desactualizados.
    </Alert>}
    {period !== '24' && historyStatus !== 'ready' && <Alert severity="info" sx={{ my: 1 }}>
      {historyStatus === 'limited'
        ? 'Binance limitó temporalmente las consultas históricas. Se reintentarán a las ' + new Date(historyRetryAt).toLocaleTimeString() + '. Los precios en vivo siguen por una conexión independiente.'
        : historyStatus === 'loading'
        ? 'Cargando referencias históricas. El ranking se completa progresivamente.'
        : 'Algunas referencias históricas no se pudieron cargar. Se reintentarán automáticamente.'}
    </Alert>}
    <Table size="small"><TableHead><TableRow>
      <TableCell>#</TableCell><TableCell>Par</TableCell><TableCell>Precio</TableCell>
      <TableCell>Cambio</TableCell><TableCell>Volumen 24 h</TableCell>
    </TableRow></TableHead><TableBody>
      {rows.map((row, index) => <TableRow key={row.symbol}>
        <TableCell>{index + 1}</TableCell><TableCell>{row.symbol}</TableCell><TableCell>{row.price}</TableCell>
        <TableCell sx={{ fontWeight: 700 }}>{row.selectedChange >= 0 ? '+' : ''}{row.selectedChange.toFixed(2)}%</TableCell>
        <TableCell>{row.volume24h.toLocaleString(undefined, { maximumFractionDigits: 0 })}</TableCell>
      </TableRow>)}
      {!rows.length && <TableRow><TableCell colSpan={5}>
        {Object.keys(market).length ? 'Esperando referencias para este período…' : 'Esperando los primeros precios de Binance…'}
      </TableCell></TableRow>}
    </TableBody></Table>
  </Paper>;
}
