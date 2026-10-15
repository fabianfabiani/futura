import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import Field from './EditableField';
import useTradingEngine from '../context/useTradingEngine';
export default function PositionControls({ position, engine: suppliedEngine }) {
  const engine = useTradingEngine(suppliedEngine);
  const { adjustPosition: adjustSimulation, closePosition: closeSimulation } = engine.actions;
  const [amount, setAmount] = useState('');
  const [percent, setPercent] = useState(25);
  return <Box sx={{ borderTop: '1px solid', borderColor: 'divider', mt: 1, pt: 1 }}>
    <Typography variant="subtitle2" sx={{ mb: 1 }}>Gestionar {position.symbol} · {position.side}</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 1, alignItems: 'start' }}>
      <Field size="small" type="number" label="Aporte USDT" value={amount} onChange={e => setAmount(e.target.value)} inputProps={{ min: 0.00000001 }} />
      <Button variant="outlined" disabled={!(Number(amount) > 0)} onClick={() => adjustSimulation(position.id, 'ADD', amount)}>Sumar {position.side}</Button>
      <Field size="small" type="number" label="Reducir %" value={percent} onChange={e => setPercent(e.target.value)} inputProps={{ min: 0.00000001, max: 100 }} />
      <Button color="warning" variant="outlined" onClick={() => adjustSimulation(position.id, 'REDUCE', percent)}>Reducir SIM</Button>
    </Box>
    <Button size="small" color="error" sx={{ mt: 1 }} onClick={() => closeSimulation(position.id, 'MANUAL')}>Cerrar posición</Button>
  </Box>;
}
