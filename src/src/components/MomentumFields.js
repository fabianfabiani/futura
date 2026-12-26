import React from 'react';
import { Box, FormControlLabel, Switch } from '@mui/material';
import TextField from './EditableField';
import { momentumDefaults, momentumPreset, numericLimits } from '../services/strategyProfiles';

export default function MomentumFields({ draft, setDraft, feedback = () => ({}) }) {
  const previous = React.useRef({});
  const m = draft.entryLogic === 'MOMENTUM';
  const change = (key, value) => setDraft((old) => ({ ...old, [key]: value }));
  const number = (key, label, scale = 1) => (
    <TextField
      key={draft.entryLogic + '-' + key}
      size="small"
      allowEmpty={key === 'maxPrice' || key === 'maxVolume'}
      label={label}
      type="number"
      validateOnChange
      {...numericLimits(key)}
      {...feedback(key)}
      value={
        draft[key] === undefined
          ? (momentumDefaults[key] ?? '')
          : scale === 1
            ? draft[key]
            : draft[key]
              ? Number(draft[key]) / scale
              : ''
      }
      onChange={(e) => change(key, scale === 1 ? e.target.value : Number(e.target.value) * scale)}
    />
  );
  const toggle = (key, label, checked) => (
    <FormControlLabel
      label={label}
      control={<Switch size="small" checked={checked} onChange={(_, v) => change(key, v)} />}
    />
  );
  return (
    <>
      <TextField
        size="small"
        select
        label="Estrategia de entrada"
        SelectProps={{ native: true }}
        value={m ? 'MOMENTUM' : 'REVERSAL'}
        onChange={(e) => {
          const entryLogic = e.target.value;
          previous.current[m ? 'MOMENTUM' : 'REVERSAL'] = draft;
          const saved = previous.current[entryLogic];
          const values = saved
            ? Object.fromEntries(Object.keys(momentumPreset).map((k) => [k, saved[k]]))
            : entryLogic === 'MOMENTUM'
              ? momentumPreset
              : { direction: 'BOTH' };
          setDraft((old) => ({ ...old, ...values, entryLogic }));
        }}
      >
        <option value="REVERSAL">Reversión</option>
        <option value="MOMENTUM">Momentum LONG</option>
      </TextField>
      {number('maxPrice', 'Precio máximo (opcional)')}
      {number('maxVolume', 'Vol. máx. 24 h (M USDT)', 1000000)}
      {m && (
        <Box sx={{ display: 'grid', gap: 1.5 }}>
          <TextField
            multiline
            size="small"
            label="Pares reservados (opcional)"
            placeholder="BTCUSDT, ETHUSDT"
            value={draft.watchSymbols || ''}
            onChange={(e) => change('watchSymbols', e.target.value)}
            helperText="Si indicás pares, solo se evalúan esos pares. La reserva bloquea otras entradas automáticas antes de la subida."
            {...feedback('watchSymbols')}
          />
          {!draft.watchSymbols &&
            !Number(draft.maxPrice) &&
            !Number(draft.maxVolume) &&
            toggle('unrestricted', 'Permitir reserva sin máximos', !!draft.unrestricted)}
          {number('rvol', 'Volumen relativo mínimo (×)')}
          {number('buyShare', 'Compras agresivas mínimas (%)')}
          {number('slippage', 'Desvío máximo estimado (%)')}
          {number('expiry', 'Vigencia de la señal (s)')}
          {toggle('breakout', 'Superar máximo anterior', draft.breakout !== false)}
        </Box>
      )}
    </>
  );
}
