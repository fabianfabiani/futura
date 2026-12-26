import React, { useState, useEffect } from 'react';
import { Box, FormControlLabel, Switch, TextField, Typography, Checkbox } from '@mui/material';

const labels = {
  WAIT_GRID: 'Esperando grid',
  READY: 'Esperando activación',
  TRACKING: 'Siguiendo el extremo',
  CHANGED: 'Posición modificada · revisar',
  PENDING: 'Confirmando reducción',
  REVIEW: 'Revisar ejecución',
  DONE: 'Completada',
};

export function useDefense(active, symbol) {
  const [saved, setSaved] = useState(null),
    [draft, setDraft] = useState(null),
    [apply, setApply] = useState(false),
    [error, setError] = useState('');
  const dirty = apply || !!(draft && JSON.stringify(draft) !== JSON.stringify(saved?.config));
  useEffect(() => {
    if (!active || dirty || !window.binanceDemo?.defenseState) return;
    let live = true;
    const read = async () => {
      try {
        const r = await window.binanceDemo.defenseState({ symbol });
        if (!live) return;
        if (!r.ok) throw Error(r.error);
        setSaved(r.data);
        setDraft(r.data?.config);
        setError('');
      } catch (e) {
        if (live) setError(e.message);
      }
    };
    read();
    const timer = setInterval(read, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [active, symbol, dirty]);
  const discard = () => {
    setDraft(saved?.config);
    setApply(false);
  };
  async function save(expectedPosition) {
    if (!dirty) return;
    const r = await window.binanceDemo.configureDefense({
      symbol,
      expectedPosition,
      config: draft,
      applyOpen: apply,
      revision: saved.revision,
    });
    if (!r.ok) throw Error(r.error);
    setSaved(r.data);
    setDraft(r.data.config);
    setApply(false);
  }
  const field = (label, value, change) => (
    <TextField
      size="small"
      label={label}
      value={value}
      inputProps={{ inputMode: 'decimal' }}
      onChange={(e) => change(e.target.value)}
    />
  );
  const control = error ? (
    <Typography color="error">{error}</Typography>
  ) : !draft ? null : (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <FormControlLabel
          control={
            <Switch
              disabled={!saved.revision}
              checked={draft.enabled}
              onChange={(_, enabled) => {
                setDraft({ ...draft, enabled });
                setApply(false);
              }}
            />
          }
          label="Reducción defensiva"
        />
        {symbol && draft.enabled && (
          <Typography variant="caption" color="text.secondary">
            {labels[saved.status]}
            {saved.done ? ' · ' + saved.done + '/3' : ''}
          </Typography>
        )}
        {!symbol && draft.enabled && (
          <FormControlLabel
            control={<Checkbox size="small" checked={apply} onChange={(_, v) => setApply(v)} />}
            label="Aplicar también a todas las posiciones abiertas"
          />
        )}
      </Box>
      {!saved.revision && (
        <Typography variant="caption">Conectá la cuenta REAL para configurar la reducción.</Typography>
      )}
      {draft.enabled && (
        <>
          <Typography display="block" variant="caption" color="text.secondary">
            {!symbol ? 'Nuevas posiciones REAL. ' : ''}Después del grid, sigue el precio de marca en contra del
            promedio. Cada cierre se calcula sobre el saldo de la posición. Requiere Futura conectada.
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0,1fr) repeat(2,minmax(0,1fr))',
              gap: 1.25,
              mt: 1.5,
            }}
          >
            <Box sx={{ gridRow: '1/4' }}>
              {field('Activación adversa %', draft.activation, (activation) => setDraft({ ...draft, activation }))}
            </Box>
            {draft.levels.map((l, i) =>
              ['bounce', 'percent'].map((k) => (
                <React.Fragment key={i + k}>
                  {field((k === 'bounce' ? 'Retroceso ' : 'Cerrar ') + (i + 1) + ' %', l[k], (v) =>
                    setDraft({
                      ...draft,
                      levels: draft.levels.map((item, n) => (n === i ? { ...item, [k]: v } : item)),
                    }),
                  )}
                </React.Fragment>
              )),
            )}
          </Box>
          {saved.error && (
            <Typography variant="caption" color="warning.main">
              {saved.error}
            </Typography>
          )}
        </>
      )}
    </Box>
  );
  return { dirty, save, discard, control };
}
