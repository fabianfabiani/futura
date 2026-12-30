import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

const fmt = (v, n = 2) => (v == null ? '—' : Number(v).toLocaleString('es-AR', { maximumFractionDigits: n }));
const time = (v) => new Date(v).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 1.5 };
const card = { p: 2, display: 'grid', gap: 1.6, minWidth: 0, gridTemplateColumns: 'minmax(0,1fr)' };
const decimal = (v) => String(v).trim().replace(',', '.');
const pairsOf = (v) => [
  ...new Set(
    v
      .toUpperCase()
      .split(/[,\s;]+/)
      .filter(Boolean)
      .map((s) => (s.endsWith('USDT') ? s : s + 'USDT')),
  ),
];
const green = '#32d5a3';
const funding = (source) => (source === 'reserve' ? 'Reservas de Capital' : 'Saldo libre Spot');
const name = (mode) => (mode === 'rebound' ? 'Retroceso y recuperación' : 'Impulso alcista');
function table(headers, content) {
  return (
    <TableContainer>
      <Table
        size="small"
        sx={{ '& td, & th': { whiteSpace: 'nowrap', py: 1, px: 1.2 }, '& th': { color: 'text.secondary' } }}
      >
        <TableHead>
          <TableRow>
            {headers.map((h) => (
              <TableCell key={h}>{h}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>{content}</TableBody>
      </Table>
    </TableContainer>
  );
}
function field(label, k, v, min, max, change, disabled = false, places = 2) {
  const str = decimal(v);
  const valid =
    (places === 0 ? /^\d+$/ : new RegExp('^\\d+(\\.\\d{1,' + places + '})?$')).test(str) &&
    +str >= min &&
    +str <= max &&
    (places !== 0 || Number.isInteger(+str));
  return (
    <TextField
      key={k}
      label={label}
      InputLabelProps={{ shrink: true }}
      size="small"
      value={v}
      inputProps={{ inputMode: 'decimal' }}
      disabled={disabled}
      onChange={(e) => change(k, e.target.value)}
      error={!!str && !valid}
      helperText={str && !valid ? 'De ' + min + ' a ' + max + ' · ' + places + ' decimales' : ''}
    />
  );
}
function Filters({ f, set, disabled }) {
  return (
    <Box sx={grid}>
      <TextField
        select
        size="small"
        label="Señal"
        SelectProps={{ renderValue: (mode) => (mode === 'rebound' ? 'Recuperación' : 'Impulso alcista') }}
        value={f.mode}
        disabled={disabled}
        onChange={(e) => set('mode', e.target.value)}
      >
        {['rebound', 'momentum'].map((k) => (
          <MenuItem key={k} value={k}>
            {name(k)}
          </MenuItem>
        ))}
      </TextField>
      {field('Vol. mín. 24 h (M USDT)', 'minVolume', f.minVolume, 0.01, 1000000, set, disabled)}
      {field(
        f.mode === 'rebound' ? 'Retroceso mín. 24 h (%)' : 'Suba mín. 24 h (%)',
        'move',
        f.move,
        0.01,
        f.mode === 'rebound' ? 99.99 : 10000,
        set,
        disabled,
      )}
      {field('Suba mín. 15 min (%)', 'rise', f.rise, 0.01, 1000, set, disabled)}
      {field('Vol. relativo mín. (×)', 'relative', f.relative, 0.01, 1000, set, disabled)}
    </Box>
  );
}
const filterNumbers = (f) =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === 'mode' ? v : Number(decimal(v))]));
function draftOf(s) {
  return { ...s.config, pairs: s.config.pairs.join(', ') };
}
function normalized(d) {
  return {
    ...d,
    pairs: pairsOf(d.pairs),
    amount: decimal(d.amount),
    limit: decimal(d.limit),
    keep: decimal(d.keep),
    cooldown: +decimal(d.cooldown),
    tolerance: +decimal(d.tolerance),
    filters: filterNumbers(d.filters),
  };
}
function validate(c, spent) {
  const f = c.filters;
  if (
    !Object.entries(f).every(
      ([k, n]) =>
        k === 'mode' ||
        (Number.isFinite(n) &&
          n >= 0.01 &&
          n <= ({ move: f.mode === 'rebound' ? 99.99 : 10000, minVolume: 1000000 }[k] || 1000) &&
          Math.round(n * 100) / 100 === n),
    )
  )
    return 'Revisá los filtros de la señal.';
  if (!c.pairs.length || c.pairs.length > 12 || c.pairs.some((s) => !/^[A-Z0-9]{1,20}USDT$/.test(s)))
    return 'Elegí entre 1 y 12 pares Spot USDT.';
  if (
    ![c.amount, c.limit, c.keep].every((v) => /^\d{1,12}(\.\d{1,8})?$/.test(v)) ||
    +c.amount <= 0 ||
    +c.limit - Number(spent) + 1e-9 < +c.amount
  )
    return 'El tope acumulado debe cubrir las compras anteriores más una compra nueva. Revisá los importes.';
  if (
    !Number.isInteger(c.cooldown) ||
    c.cooldown < 1 ||
    c.cooldown > 8760 ||
    !(c.tolerance >= 0.01 && c.tolerance <= 5) ||
    Math.round(c.tolerance * 100) / 100 !== c.tolerance
  )
    return 'Revisá la espera y el desvío.';
  return '';
}
export default function Spot({ tab, account, go }) {
  const api = window.binanceDemo;
  const [s, update] = useState(null),
    [draft, edit] = useState(null),
    [preview, previewFilters] = useState(null),
    [result, show] = useState(null),
    [err, fail] = useState(''),
    [waiting, wait] = useState(false),
    [dialog, ask] = useState(null),
    [matches, filter] = useState(false);
  const explore = tab === 'Oportunidades Spot';
  useEffect(() => {
    let live = true,
      id;
    async function read() {
      try {
        const r = await api.spotState();
        if (!r.ok || r.data.account !== account) throw Error(r.error || 'Esperando la cuenta Spot.');
        if (live) {
          update((old) => (old?.revision > r.data.revision ? old : r.data));
          edit((old) => old || draftOf(r.data));
        }
      } catch (e) {
        if (live) fail(e.message);
      } finally {
        if (live) id = setTimeout(read, 4000);
      }
    }
    read();
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [api, account]);
  if (!s || !draft) return <Typography>{err || 'Consultando Spot…'}</Typography>;
  const c = normalized(draft),
    locked = s.enabled || !!s.pending || waiting;
  const set = (k, v) => {
    edit({ ...draft, [k]: v });
    fail('');
  };
  const activeFilters = explore && s.enabled && preview ? preview : draft.filters;
  const change = (k, v) => {
    if (s.enabled && explore) previewFilters({ ...activeFilters, [k]: v });
    else set('filters', { ...draft.filters, [k]: v });
    show(null);
  };
  async function request(payload) {
    fail('');
    wait(true);
    try {
      if (payload.search) {
        const r = await api.spotSearch({ filters: filterNumbers(activeFilters), pairs: c.pairs });
        if (!r.ok) throw Error(r.error);
        show(r.data);
        filter(false);
      } else {
        const r = await api.spotSave({ account, revision: s.revision, ...payload });
        if (!r.ok) throw Error(r.error);
        update(r.data);
        if (!payload.refresh) {
          edit(draftOf(r.data));
          previewFilters(null);
          show(null);
        }
      }
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const choose = (symbol) => {
    const list = c.pairs.includes(symbol) ? c.pairs.filter((p) => p !== symbol) : [...c.pairs, symbol];
    set('pairs', list.join(', '));
  };
  const spent = s.spent[c.source];
  const valid = validate(c, spent);
  const hits = result?.rows.filter((r) => !r.missing.length).length;
  return (
    <>
      <Stack direction="row" gap={1.3} alignItems="center" flexWrap="wrap">
        <Chip
          color={s.enabled ? 'success' : 'default'}
          size="small"
          label={s.enabled ? 'Compras activas' : 'Compras pausadas'}
        />
        <Typography variant="body2" color="text.secondary">
          {s.status || 'Solo Spot USDT · Sin apalancamiento'}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {s.enabled && (
          <Button color="warning" onClick={() => request({ pause: true })}>
            Pausar compras
          </Button>
        )}
      </Stack>
      {err && (
        <Alert severity="error" onClose={() => fail('')}>
          {err}
        </Alert>
      )}
      {s.pending && (
        <Alert severity="warning">
          {s.pending.symbol} · En verificación desde {time(s.pending.at)} · {s.pending.clientId}. Se
          consultará en Binance sin volver a comprar.
        </Alert>
      )}
      {explore ? (
        <Paper variant="outlined" sx={card}>
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            <Typography variant="h6">Buscador de oportunidades</Typography>
            <Box sx={{ flex: 1 }} />
            <Button onClick={() => go('Compras Spot')}>Pares elegidos · {c.pairs.length}</Button>
            <Button variant="contained" onClick={() => request({ search: true })} disabled={waiting}>
              {waiting ? 'Buscando…' : 'Buscar ahora'}
            </Button>
          </Stack>
          <Filters f={activeFilters} set={change} disabled={waiting} />
          {s.enabled && (
            <Typography variant="caption">
              Los cambios del buscador no alteran las compras activas. Pausá las compras para modificar la
              estrategia.
            </Typography>
          )}
          <Typography variant="body2" color="text.secondary">
            {activeFilters.mode === 'rebound'
              ? 'Retroceso desde el máximo de 24 h.'
              : 'Variación positiva en 24 h.'}{' '}
            Se compara el volumen de la última vela cerrada de 15 min con el promedio de las 20 anteriores. El
            precio debe sostener el cierre.
          </Typography>
          {!result ? (
            <Typography sx={{ p: 2, textAlign: 'center' }}>
              Buscar revisa el mercado Spot y analiza hasta 30 candidatos por volumen más tus pares. No envía
              órdenes.
            </Typography>
          ) : (
            <>
              <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
                <Typography color={hits ? green : 'text.primary'} fontWeight={600}>
                  {hits} señales · {result.rows.length} analizados de {result.universe} pares
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {time(result.at)}
                </Typography>
                <Box sx={{ flex: 1 }} />
                <Button size="small" onClick={() => filter(!matches)}>
                  {matches ? 'Ver todos' : 'Solo señales'}
                </Button>
              </Stack>
              {result.skipped.length > 0 && (
                <Typography variant="caption">Sin datos válidos · {result.skipped.join(', ')}</Typography>
              )}
              {result.rows.length > 0 && (!matches || hits > 0) ? (
                table(
                  [
                    'Par',
                    'Precio',
                    '24 h',
                    'Retroceso',
                    '15 min',
                    'Vol. rel.',
                    'Vol. 24 h',
                    'Señal o filtro faltante',
                    'Lista',
                  ],
                  result.rows
                    .filter((r) => !matches || !r.missing.length)
                    .map((r) => (
                      <TableRow key={r.symbol} hover>
                        <TableCell>
                          <b>{r.symbol}</b>
                        </TableCell>
                        <TableCell>{fmt(r.last, 8)}</TableCell>
                        <TableCell>{fmt(r.day)} %</TableCell>
                        <TableCell>{fmt(r.drawdown)} %</TableCell>
                        <TableCell>{fmt(r.rise)} %</TableCell>
                        <TableCell>{fmt(r.relative)}×</TableCell>
                        <TableCell>{fmt(r.volume / 1e6)} M</TableCell>
                        <TableCell sx={{ color: r.missing.length ? 'text.secondary' : green }}>
                          {r.missing.join(' · ') || 'Cumple'}
                        </TableCell>
                        <TableCell>
                          <Button
                            size="small"
                            disabled={locked || (!c.pairs.includes(r.symbol) && c.pairs.length >= 12)}
                            onClick={() => choose(r.symbol)}
                          >
                            {c.pairs.includes(r.symbol) ? 'Quitar' : '+ Elegir'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    )),
                )
              ) : (
                <Typography>No hay pares que cumplan la selección actual.</Typography>
              )}
            </>
          )}
        </Paper>
      ) : (
        <>
          <Paper variant="outlined" sx={card}>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
              <Typography variant="h6">Compra automática en Spot</Typography>
              <Box sx={{ flex: 1 }} />
              <Button disabled={waiting || s.busy || !!s.pending} onClick={() => request({ refresh: true })}>
                Consultar saldo
              </Button>
            </Stack>
            <Box sx={grid}>
              {[
                ['Reservado por Capital', s.total],
                ['Usado · ' + funding(c.source), spent],
                ['Último saldo libre Spot', s.free],
              ].map(([label, v]) => (
                <Box key={label} sx={{ p: 1.4, bgcolor: 'action.hover', borderRadius: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography variant="h6">{fmt(v, 8)} USDT</Typography>
                </Box>
              ))}
            </Box>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'minmax(210px,1fr) 2fr' },
                gap: 1.5,
              }}
            >
              <TextField
                select
                size="small"
                label="Fuente de USDT"
                value={c.source}
                disabled={locked}
                onChange={(e) => {
                  const source = e.target.value;
                  edit({ ...draft, source, amount: '', limit: s.limits[source] });
                  fail('');
                }}
              >
                {['reserve', 'spot'].map((k) => (
                  <MenuItem key={k} value={k}>
                    {funding(k)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Pares autorizados"
                size="small"
                value={draft.pairs}
                placeholder="Ingresá símbolos separados por comas o elegilos en el buscador"
                onChange={(e) => set('pairs', e.target.value)}
                disabled={locked}
              />
            </Box>
            <Filters f={draft.filters} set={change} disabled={locked} />
            <Box sx={grid}>
              {field('Por compra (USDT)', 'amount', draft.amount, 0.00000001, 999999999999, set, locked, 8)}
              {field('Tope acumulado (USDT)', 'limit', draft.limit, 0.00000001, 999999999999, set, locked, 8)}
              {field('Conservar libres (USDT)', 'keep', draft.keep, 0, 999999999999, set, locked, 8)}
              {field('Espera por par (horas)', 'cooldown', draft.cooldown, 1, 8760, set, locked, 0)}
              {field('Desvío máx. del cierre (%)', 'tolerance', draft.tolerance, 0.01, 5, set, locked)}
            </Box>
            <Typography variant="body2" color="text.secondary">
              Como máximo una orden por cierre de 15 minutos, priorizando el volumen relativo. El tope incluye
              las compras de esta fuente en esta PC y no se reinicia al pausar. No hay ventas automáticas.
            </Typography>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
              {!s.enabled && (
                <Button
                  variant="contained"
                  disabled={locked || s.busy}
                  onClick={() => (valid ? fail(valid) : ask(c))}
                >
                  Revisar y activar
                </Button>
              )}
              <Button onClick={() => go('Oportunidades Spot')}>Ver oportunidades</Button>
              {s.enabled && s.available != null && (
                <Typography variant="body2">
                  Disponible según la última consulta · {fmt(s.available, 8)} USDT
                </Typography>
              )}
            </Stack>
          </Paper>
          <Paper sx={card} variant="outlined">
            <Typography fontWeight={600}>Historial de compras Spot</Typography>
            {s.history.length ? (
              table(
                [
                  'Fecha',
                  'Par',
                  'Fuente',
                  'Señal',
                  'Cantidad bruta',
                  'Gasto USDT',
                  'Límite',
                  'Resultado',
                  'Orden',
                ],
                s.history.map((h) => (
                  <TableRow key={h.clientId}>
                    <TableCell>{time(h.at)}</TableCell>
                    <TableCell>{h.symbol}</TableCell>
                    <TableCell>{funding(h.source)}</TableCell>
                    <TableCell>{name(h.mode)}</TableCell>
                    <TableCell>{fmt(h.executed, 8)}</TableCell>
                    <TableCell>{fmt(h.cost, 8)}</TableCell>
                    <TableCell>{fmt(h.price, 8)}</TableCell>
                    <TableCell>
                      {h.status === 'FILLED'
                        ? 'Completa'
                        : +h.executed > 0
                          ? 'Parcial'
                          : h.status === 'REJECTED'
                            ? 'Rechazada'
                            : 'Sin ejecución'}
                    </TableCell>
                    <TableCell>{h.orderId}</TableCell>
                  </TableRow>
                )),
              )
            ) : (
              <Typography color="text.secondary" variant="body2">
                Todavía no hay órdenes Spot de esta instalación.
              </Typography>
            )}
          </Paper>
        </>
      )}
      <Dialog open={!!dialog} onClose={() => ask(null)}>
        <DialogTitle>Autorizar compras reales recurrentes</DialogTitle>
        {dialog && (
          <DialogContent>
            <Stack gap={1.5}>
              <Typography>
                {funding(dialog.source)} · {name(dialog.filters.mode)} · {dialog.pairs.join(', ')}
              </Typography>
              <Typography>
                Hasta <b>{dialog.amount} USDT por orden</b>, con un tope acumulado de {dialog.limit} USDT. Ya
                usados {spent} USDT. Se conservarán {dialog.keep} USDT libres. Los importes son brutos, sin
                comisiones.
              </Typography>
              <Typography>
                Volumen de 24 h ≥ {dialog.filters.minVolume} M USDT ·{' '}
                {dialog.filters.mode === 'rebound' ? 'retroceso' : 'suba'} ≥ {dialog.filters.move} % · suba de
                15 min ≥ {dialog.filters.rise} % · volumen ≥ {dialog.filters.relative}×.
              </Typography>
              <Typography>
                Orden limitada de ejecución inmediata con desvío máximo de {dialog.tolerance} % sobre el
                cierre. Espera de {dialog.cooldown} h por par. La parte sin ejecutar se cancela.
              </Typography>
              <Alert severity="warning">
                {dialog.source === 'reserve'
                  ? 'Usa USDT hasta el acumulado reservado menos las compras con esa fuente.'
                  : 'Puede usar cualquier USDT libre, incluso depósitos y reservas, sin esperar transferencias de Capital.'}{' '}
                Binance no separa esos fondos de otros depósitos. Usá una sola PC. Sigue activo al reiniciar
                en REAL, aunque pauses las transferencias o las entradas de Futuros. Podés perder el capital
                invertido.
              </Alert>
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => ask(null)}>Cancelar</Button>
          <Button
            color="warning"
            variant="contained"
            onClick={() => {
              ask(null);
              request({ confirm: true, config: dialog });
            }}
          >
            Activar compras reales
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
