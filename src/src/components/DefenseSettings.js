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

const extra = {
  recovery: true,
  loss: false,
  limit: 60,
  waitGrid: true,
  lossLevels: [
    { loss: 1, percent: 20 },
    { loss: 2, percent: 20 },
    { loss: 3, percent: 20 },
  ],
};
const pct = (v) => Number(String(v).trim().replace(',', '.'));
const valid = (v) => /^\d{1,2}([.,]\d{1,4})?$/.test(String(v).trim()) && pct(v) > 0;
const format = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 4 });
function levelValid(rows, k) {
  return rows.every((l, i) => valid(l.percent) && valid(l[k]) && (!i || pct(l[k]) > pct(rows[i - 1][k])));
}
export function useDefense(active, symbol) {
  const [saved, setSaved] = useState(null),
    [draft, setDraft] = useState(null),
    [apply, setApply] = useState(false),
    [error, setError] = useState('');
  const d = { ...extra, ...draft };
  const invalid =
    d.enabled &&
    (!(d.recovery || d.loss) ||
      !valid(d.limit) ||
      !valid(d.activation) ||
      !levelValid(d.levels, 'bounce') ||
      !levelValid(d.lossLevels, 'loss'));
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
    if (invalid) throw Error('Revisá las modalidades de reducción, sus niveles y el límite compartido.');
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
  const update = (changes) => setDraft({ ...d, ...changes });
  const field = (label, value, change, wrong = false) => (
    <TextField
      fullWidth
      size="small"
      label={label}
      value={value}
      inputProps={{ inputMode: 'decimal' }}
      error={!valid(value) || wrong}
      helperText={!valid(value) ? '0,0001 a 99,9999' : wrong ? 'Debe ser mayor al anterior' : ''}
      onChange={(e) => change(e.target.value)}
    />
  );
  function toggleMode(key, enabled) {
    const next = { [key]: enabled };
    if (!enabled && key === 'recovery') {
      if (!valid(d.activation)) next.activation = saved.config.activation;
      if (!levelValid(d.levels, 'bounce')) next.levels = saved.config.levels;
    }
    if (!enabled && key === 'loss' && !levelValid(d.lossLevels, 'loss'))
      next.lossLevels = saved.config.lossLevels || extra.lossLevels;
    update(next);
  }
  const mode = (key, title, list, trigger, done) => {
    const rows = d[list],
      enabled = d[key];
    return (
      <Box sx={{ p: 1.1, minWidth: 0, bgcolor: 'action.hover', borderRadius: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <FormControlLabel
            sx={{ mr: 0, '& .MuiTypography-root': { fontSize: 14, fontWeight: 600 } }}
            label={title}
            control={<Switch size="small" checked={enabled} onChange={(_, v) => toggleMode(key, v)} />}
          />
          {symbol && enabled && <Typography variant="caption">{done || 0}/3</Typography>}
        </Box>
        {enabled && (
          <>
            {key === 'recovery' ? (
              <Box sx={{ mt: 1 }}>
                {field('Activación adversa %', d.activation, (activation) => update({ activation }))}
              </Box>
            ) : (
              <Typography
                variant="caption"
                display="block"
                color="text.secondary"
                sx={{ mt: 1, minHeight: 40 }}
              >
                Pérdida neta del par como % del saldo de referencia.
              </Typography>
            )}
            <Box
              sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 1.1, mt: 1.4 }}
            >
              {rows.map((l, i) =>
                [trigger, 'percent'].map((k) => (
                  <React.Fragment key={i + k}>
                    {field(
                      (k === 'bounce' ? 'Rebote' : k === 'loss' ? 'Pérdida' : 'Cerrar') +
                        ' ' +
                        (i + 1) +
                        ' %',
                      l[k],
                      (v) => update({ [list]: rows.map((a, n) => (n === i ? { ...a, [k]: v } : a)) }),
                      k === trigger && i > 0 && pct(l[k]) <= pct(rows[i - 1][k]),
                    )}
                  </React.Fragment>
                )),
              )}
            </Box>
          </>
        )}
      </Box>
    );
  };
  const legacy = saved?.config?.enabled && saved.config.limit == null && draft?.limit == null;
  const control = error ? (
    <Typography color="error">{error}</Typography>
  ) : !draft ? null : (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <FormControlLabel
          label="Reducción defensiva"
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
        />
        {draft.enabled && symbol && (
          <Typography variant="caption" color="text.secondary">
            {labels[saved.status]}
            {saved.reduced > 0 ? ' · Reducido ' + format(saved.reduced) + ' %' : ''}
          </Typography>
        )}
        {!symbol && d.enabled && (
          <FormControlLabel
            control={<Checkbox size="small" checked={apply} onChange={(_, v) => setApply(v)} />}
            label="Aplicar también a todas las posiciones abiertas"
          />
        )}
      </Box>
      {!saved.revision && (
        <Typography variant="caption">Conectá la cuenta REAL para configurar la reducción.</Typography>
      )}
      {d.enabled && (
        <>
          {legacy && (
            <Typography variant="caption" color="warning.main" display="block">
              B anterior sobre el remanente. Al editar se usará la cantidad de referencia y el límite
              conjunto.
            </Typography>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 1, mb: 1.25 }}>
            <Box sx={{ maxWidth: 174 }}>
              {field('Límite conjunto %', d.limit, (limit) => update({ limit }))}
            </Box>
            <FormControlLabel
              sx={{ mr: 0, '& .MuiTypography-root': { fontSize: 13 } }}
              label="Esperar a que finalice el grid"
              control={
                <Checkbox
                  size="small"
                  checked={d.waitGrid}
                  onChange={(_, waitGrid) => update({ waitGrid })}
                />
              }
            />
          </Box>
          {!d.waitGrid && (
            <Typography variant="caption" color="warning.main" display="block">
              Una señal cancelará las reentradas pendientes del grid antes de evaluar el cierre.
            </Typography>
          )}
          <Box
            sx={{
              display: 'grid',
              gap: 1,
              gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))',
            }}
          >
            {mode('recovery', 'B · Recuperación', 'levels', 'bounce', saved.done)}
            {mode('loss', 'C · Pérdida acumulada', 'lossLevels', 'loss', saved.lossDone)}
          </Box>
          {!d.recovery && !d.loss && (
            <Typography color="error" variant="caption">
              Activá B, C o ambas.
            </Typography>
          )}
          {symbol && d.loss && saved.capital && (
            <Typography variant="caption" display="block">
              Referencia {format(saved.capital)} USDT
              {saved.net != null ? ' · Resultado ' + format(saved.net) + ' USDT' : ''}
            </Typography>
          )}
          <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 0.5 }}>
            {legacy
              ? 'Se mantiene el cálculo anterior hasta editar.'
              : 'Cada cierre usa la cantidad de referencia. C descuenta lo ya reducido por B.'}{' '}
            Requiere la app conectada.
          </Typography>
          {saved.error && (
            <Typography variant="caption" color="warning.main">
              {saved.error}
            </Typography>
          )}
        </>
      )}
    </Box>
  );
  return { dirty, save, discard, control, invalid };
}
