import React, { useState } from 'react';
import {
  Popover,
  Stack,
  TextField,
  MenuItem,
  RadioGroup,
  FormControlLabel,
  Radio,
  Checkbox,
  Typography,
  Divider,
} from '@mui/material';
import { eligible } from '../services/scannerWarmup';
import { pairs, sideFor } from '../services/pairRules';

const applicable = (profiles, symbol) =>
  profiles.filter((p) => p.enabled && (!p.exclusiveSymbol || p.exclusiveSymbol === symbol));
export function pairBadge(profiles = [], manual, symbol, tick) {
  if (pairs(manual).includes(symbol))
    return (
      <Typography component="span" variant="caption" color="warning.main">
        no auto
      </Typography>
    );
  let rows = applicable(profiles, symbol);
  if (rows.some((p) => p.exclusiveSymbol)) rows = rows.filter((p) => p.exclusiveSymbol);
  const owner =
    tick &&
    rows.find(
      (p) =>
        p.entryLogic === 'MOMENTUM' &&
        sideFor(p, symbol) !== 'SHORT' &&
        (pairs(p.watchSymbols).includes(symbol) || eligible(p, tick)),
    );
  if (owner)
    return (
      <Typography
        component="span"
        variant="caption"
        fontWeight={700}
        color="success.main"
        title={owner.name + ' · reservado para Momentum LONG'}
      >
        MOM LONG
      </Typography>
    );
  const sides = rows.map((p) => sideFor(p, symbol));
  if (!sides.some(Boolean)) return null;
  const side = new Set(sides).size === 1 ? sides[0] : '';
  return (
    <Typography
      component="span"
      variant="caption"
      fontWeight={700}
      color={side === 'LONG' ? 'success.main' : side ? 'error.main' : 'info.main'}
      title={rows.map((p, i) => p.name + ' · ' + (sides[i] || 'Normal')).join('\n')}
    >
      {side ? 'solo ' + side.toLowerCase() : 'por alerta'}
    </Typography>
  );
}

export default function PairMenu({ anchor, close, profiles = [], manual, updatePair }) {
  const [id, setId] = useState('');
  const [error, setError] = useState('');
  const { symbol, top, left } = anchor;
  const targets = profiles.filter(
    (p) => (!id || p.id === id) && (!p.exclusiveSymbol || p.exclusiveSymbol === symbol),
  );
  const sides = targets.map((p) => sideFor(p, symbol));
  const listed = targets.filter((p) => pairs(p.whitelist).includes(symbol)).length;
  const blocked = pairs(manual).includes(symbol);
  const selected = targets.find((p) => p.id === id && p.entryLogic === 'MOMENTUM');
  const change = async (mode) => {
    try {
      await updatePair(symbol, id, mode);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <Popover open onClose={close} anchorReference="anchorPosition" anchorPosition={{ top, left }}>
      <Stack spacing={1} sx={{ p: 2, width: 235 }}>
        <Typography fontWeight="bold">{symbol}</Typography>
        <TextField
          label="Alerta"
          select
          size="small"
          value={id || '*'}
          onChange={(e) => setId(e.target.value === '*' ? '' : e.target.value)}
        >
          <MenuItem value="*">Todas las alertas</MenuItem>
          {profiles
            .filter((p) => !p.exclusiveSymbol || p.exclusiveSymbol === symbol)
            .map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name}
                {p.enabled ? '' : ' (inactiva)'}
              </MenuItem>
            ))}
        </TextField>
        {selected && (
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={pairs(selected.watchSymbols).includes(symbol)}
                onChange={(_, v) => change(v ? 'RESERVE' : 'UNRESERVE')}
              />
            }
            label="Incluir en pares reservados"
          />
        )}
        <RadioGroup
          value={new Set(sides).size > 1 ? 'mixed' : sides[0] || ''}
          onChange={(e) => change(e.target.value)}
        >
          {['', 'LONG', 'SHORT'].map((side) => (
            <FormControlLabel
              key={side}
              disabled={!targets.length || blocked}
              value={side}
              control={<Radio size="small" />}
              label={side ? 'Solo ' + side : 'Normal'}
            />
          ))}
        </RadioGroup>
        <FormControlLabel
          disabled={!targets.length}
          control={
            <Checkbox
              size="small"
              checked={!!listed && listed === targets.length}
              indeterminate={!!listed && listed < targets.length}
              onChange={(_, v) => change(v ? 'ADD' : 'REMOVE')}
            />
          }
          label="Lista blanca"
        />
        <Divider />
        <FormControlLabel
          control={<Checkbox size="small" checked={blocked} onChange={(_, v) => change(v ? 'MANUAL' : 'AUTO')} />}
          label="No automático (global)"
        />
        {error && (
          <Typography color="error" variant="caption">
            {error}
          </Typography>
        )}
      </Stack>
    </Popover>
  );
}
