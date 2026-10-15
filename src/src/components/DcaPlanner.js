import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';

export default function DcaPlanner({ symbol, busy, onPreview, onSave }) {
  const [form, setForm] = useState({ count: '3', stepPercent: '1', factor: '1', firstNotional: '20' });
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const version = useRef(0);
  useEffect(() => () => { version.current++; }, []);
  const change = (key, value) => { version.current++; setForm(f => ({ ...f, [key]: value })); setPlan(null); setError(''); };
  const calculate = async () => {
    const request = ++version.current;
    setLoading(true); setPlan(null); setError('');
    try {
      const result = await onPreview({ symbol, ...form, count: Number(form.count) });
      if (version.current === request) setPlan(result);
    } catch (e) { if (version.current === request) setError(e.message); }
    finally { setLoading(false); }
  };
  return <Paper sx={{ p: 2, display: 'grid', gap: 2 }}>
    <Typography variant="h6">Plan DCA · {symbol}</Typography>
    <Typography>Cálculo de reentradas desde el precio de entrada actual. No envía órdenes ni reserva saldo.</Typography>
    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
      {Object.entries({ count: 'Reentradas', stepPercent: 'Distancia por nivel (%)', factor: 'Factor de importe', firstNotional: 'Primera reentrada (USDT nominales)' }).map(([key, label]) =>
        <TextField key={key} label={label} value={form[key]} onChange={e => change(key, e.target.value.replace(',', '.'))} />)}
    </Box>
    <Button disabled={busy || loading} onClick={calculate}>Calcular plan DCA</Button>
    {error && <Alert severity="error">{error}</Alert>}
    {plan && <>
      <Typography>{plan.direction} · {plan.leverage}x · margen adicional estimado: {plan.estimatedMargin} USDT · comisiones de entrada: {plan.estimatedFees} USDT · total: {plan.estimatedRequired} USDT · disponible: {plan.available} USDT</Typography>
      {plan.warnings.map(warning => <Alert severity="warning" key={warning}>{warning}</Alert>)}
      <TableContainer><Table size="small"><TableHead><TableRow>
        {['Nivel', 'Precio', 'Cantidad adicional', 'Nominal USDT', 'Nueva entrada promedio', 'Cantidad acumulada'].map(label => <TableCell key={label}>{label}</TableCell>)}
      </TableRow></TableHead><TableBody>{plan.levels.map(level => <TableRow key={level.index}>
        {[level.index, level.price, level.quantity, level.notional, level.averagePrice, level.cumulativeQuantity].map((value, i) => <TableCell key={i}>{value}</TableCell>)}
      </TableRow>)}</TableBody></Table></TableContainer>
      {onSave && <Button disabled={busy || loading} onClick={() => {
        setPlan(null); onSave({ symbol, ...form, count: Number(form.count) });
      }}>Guardar plan en observación (sin órdenes)</Button>}
      <Typography variant="body2">Estimación al {new Date(plan.receivedAt).toLocaleTimeString()}. Supone ejecución completa en esos precios; excluye deslizamiento, financiación y comisión de salida. El SL y TP actuales no se modifican. La ejecución automática DCA aún no está habilitada.</Typography>
    </>}
  </Paper>;
}

