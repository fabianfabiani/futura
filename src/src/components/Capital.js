import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Paper,
  Typography,
  Stack,
  Chip,
  LinearProgress,
  Alert,
  Checkbox,
  FormControlLabel,
  Switch,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableContainer,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import Spot from './Spot';
import { RateContext } from './CapitalRate';
import { Link } from 'react-router-dom';
import { useTrading } from '../context/TradingContext';
import { useMarket } from '../context/MarketContext';
import { ownStrategy } from '../services/strategyProfiles';
import { migrateSizing } from '../services/tradeSizing';

const green = '#32d5a3',
  blue = '#54afff';
const num = (v, n = 2) =>
  Number(v).toLocaleString('es-AR', { maximumFractionDigits: n, minimumFractionDigits: n });
const cash = (v) => (v == null ? '—' : num(v) + ' USDT');
const pct = (v) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 8 }) + ' %';
const date = (t) => new Date(t).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
export function selectable(settings, profiles) {
  const rows = [];
  function add(key, name, s) {
    if (s?.sizeUnit === 'BALANCE_MARGIN_PERCENT' && Number(s.walletPercent) > 0)
      rows.push({ key, name, base: Number(s.walletPercent) });
  }
  add('general', 'Estrategia general', migrateSizing(settings));
  for (const p of profiles || []) {
    if (p.exclusiveSymbol) {
      const budget = p.strategy?.budget;
      if (budget?.unit === 'PERCENT') rows.push({ key: p.id, name: p.name, base: Number(budget.amount) });
    } else add(p.id, p.name, ownStrategy(settings, p));
  }
  return rows;
}
export function CapitalBridge({ children }) {
  const [rates, setRates] = useState([]);
  const { settings } = useTrading(),
    { profiles } = useMarket();
  const real = settings.mode === 'REAL';
  const signature = JSON.stringify(real ? selectable(settings, profiles) : []);
  useEffect(() => {
    const api = window.binanceDemo;
    if (!api?.capitalPulse) return;
    let live = true;
    const send = () =>
      api
        .capitalPulse({ real, strategies: JSON.parse(signature) })
        .then((r) => {
          if (live && r?.ok) setRates(r.data || []);
        })
        .catch(() => {});
    window.addEventListener('capital-updated', send);
    send();
    const id = real ? setInterval(send, 15000) : null;
    return () => {
      live = false;
      window.removeEventListener('capital-updated', send);
      clearInterval(id);
      api.capitalPulse({ real: false }).catch(() => {});
    };
  }, [signature, real]);
  return <RateContext.Provider value={real ? rates : []}>{children}</RateContext.Provider>;
}
function Card({ label, value, note, color }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, flex: 1, minWidth: 195 }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="h5" sx={{ color, fontWeight: 700, my: 0.5, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {note}
      </Typography>
    </Paper>
  );
}
function Chart({ rows, field, title, color }) {
  const [hover, select] = useState(null);
  const values = rows.map((r) => Number(r[field]));
  const min = Math.min(...values),
    max = Math.max(...values);
  const t0 = rows[0]?.at,
    t1 = rows.at(-1)?.at;
  const x = (i) => 6 + (488 * (rows[i].at - t0)) / (t1 - t0 || 1),
    y = (i) => (min === max ? 72 : 130 - (116 * (values[i] - min)) / (max - min));
  const index =
    hover == null
      ? rows.length - 1
      : rows.reduce((best, r, i) => (Math.abs(x(i) - hover) < Math.abs(x(best) - hover) ? i : best), 0);
  const points = rows.map((r, i) => x(i) + ',' + y(i)).join(' ');
  return (
    <Paper variant="outlined" sx={{ flex: 1, minWidth: 270, p: 2 }}>
      <Typography fontWeight={600}>{title}</Typography>
      {rows.length < 2 ? (
        <Typography sx={{ py: 6 }} color="text.secondary">
          El gráfico aparecerá con dos mediciones reales.
        </Typography>
      ) : (
        <>
          <Stack direction="row" justifyContent="space-between" sx={{ mt: 1 }}>
            <Typography variant="body2" color={color}>
              {cash(values[index])}
            </Typography>
            <Typography variant="caption">{date(rows[index].at)}</Typography>
          </Stack>
          <svg
            role="img"
            aria-label={title}
            viewBox="0 0 500 142"
            width="100%"
            onPointerLeave={() => select(null)}
            onPointerMove={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              select(((e.clientX - b.left) * 500) / b.width);
            }}
          >
            {[14, 43, 72, 101, 130].map((h) => (
              <path key={h} d={'M6 ' + h + 'H494'} stroke="currentColor" opacity=".12" />
            ))}
            <polygon points={'6,138 ' + points + ' 494,138'} fill={color} opacity=".09" />
            <polyline points={points} stroke={color} strokeWidth="2.5" fill="none" />
            <path d={'M' + x(index) + ' 6V138'} stroke={color} opacity=".5" strokeDasharray="4 3" />
            <circle cx={x(index)} cy={y(index)} r="4" fill={color} />
          </svg>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption">{date(t0)}</Typography>
            <Typography variant="caption">{date(t1)}</Typography>
          </Stack>
        </>
      )}
    </Paper>
  );
}
function Rates({ rows }) {
  return (
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            {['Estrategia', 'Base configurada', 'Actual', 'Próximo objetivo'].map((t) => (
              <TableCell key={t}>{t}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell>{r.name}</TableCell>
              <TableCell>{pct(r.base)}</TableCell>
              <TableCell sx={{ color: blue }}>{pct(r.current)}</TableCell>
              <TableCell>{pct(r.next)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
function Summary({ data: d }) {
  const progress = d.goal > 0 ? Math.min(100, Math.max(0, (d.net / d.goal) * 100)) : 0;
  return (
    <>
      <Stack direction="row" useFlexGap flexWrap="wrap" gap={1.5}>
        <Card
          label="Capital en Futuros"
          value={cash(d.wallet)}
          note={d.cursor ? 'Conciliado · ' + date(d.cursor) : 'Sin base registrada'}
        />
        <Card
          label="Transferido a Spot"
          value={cash(d.total)}
          color={green}
          note="Total histórico de esta instalación"
        />
        <Card
          label="Ganancia neta del tramo"
          value={cash(d.started ? d.net : null)}
          color={d.net < 0 ? 'error.main' : blue}
          note="Incluye comisiones y funding USDT"
        />
        <Card
          label="Próxima reserva estimada"
          value={cash(d.started ? d.estimate : null)}
          note={pct(d.config.share) + ' de la ganancia al cumplir el objetivo'}
        />
      </Stack>
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack direction="row" justifyContent="space-between">
          <Typography fontWeight={600}>Objetivo de rentabilidad · {pct(d.config.goal)}</Typography>
          <Typography color="primary">{pct(Math.round(progress * 10) / 10)}</Typography>
        </Stack>
        <LinearProgress variant="determinate" value={progress} sx={{ my: 1.5, height: 9, borderRadius: 2 }} />
        <Typography variant="body2" color="text.secondary">
          {d.started
            ? 'Base ' +
              cash(d.base) +
              ' · Meta ' +
              cash(d.target) +
              ' · Faltan ' +
              cash(Math.max(0, d.goal - d.net))
            : 'La medición empieza al activar Capital y tener la cuenta libre de posiciones y órdenes.'}
        </Typography>
      </Paper>
      <Stack direction="row" useFlexGap flexWrap="wrap" gap={1.5}>
        <Chart title="Saldo de Futuros" field="wallet" rows={d.samples} color={blue} />
        <Chart title="Reservas acumuladas" field="total" rows={d.samples} color={green} />
      </Stack>
      {!!d.strategies.length && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography fontWeight={600}>Presupuesto por operación</Typography>
          <Rates rows={d.strategies} />
        </Paper>
      )}
    </>
  );
}
function History({ rows }) {
  if (!rows.length)
    return (
      <Paper variant="outlined" sx={{ p: 3 }}>
        Todavía no hay transferencias confirmadas por Capital en esta PC.
      </Paper>
    );
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table>
        <TableHead>
          <TableRow>
            {[
              'Fecha local',
              'Ganancia neta',
              'A Spot',
              'Futuros tras reservar',
              'Porcentaje por estrategia',
              'ID Binance',
            ].map((h) => (
              <TableCell key={h}>{h}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.tranId}>
              <TableCell>{date(r.confirmedAt)}</TableCell>
              <TableCell>{cash(r.net)}</TableCell>
              <TableCell sx={{ color: green }}>{num(r.amount, 8)}</TableCell>
              <TableCell>{cash(r.after)}</TableCell>
              <TableCell>
                {!r.changes.length
                  ? '—'
                  : r.changes.map((c) => (
                      <div key={c.key}>
                        {c.name} · {pct(c.before)} → {pct(c.value)}
                      </div>
                    ))}
              </TableCell>
              <TableCell>{r.tranId}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
const fields = [
  ['goal', 'Objetivo neto (%)', 0.01, 1000],
  ['share', 'Ganancia a Spot (%)', 0.01, 100],
  ['step', 'Reducción (puntos porcentuales)', 0, 100],
  ['floor', 'Porcentaje mínimo (%)', 0.0001, 100],
];
const parse = (v) => (String(v).trim() === '' ? NaN : Number(String(v).trim().replace(',', '.')));
function Editor({ data: d, save, saving }) {
  const [draft, set] = useState(d.config);
  const [rows, setRows] = useState(() =>
    d.strategies.map((r) => ({ ...r, checked: d.config.strategies.includes(r.key) })),
  );
  const [reviewed, review] = useState(false);
  const [reset, setReset] = useState(false);
  const [confirm, ask] = useState(false);
  const valid = (key, min, max) =>
    parse(draft[key]) >= min &&
    parse(draft[key]) <= max &&
    Math.round(parse(draft[key]) * 10000) / 10000 === parse(draft[key]);
  const selected = rows.filter((r) => r.checked);
  const disabled =
    d.busy ||
    saving ||
    !!d.pending ||
    (!reviewed && !!d.hold) ||
    fields.some((f) => !valid(f[0], f[2], f[3])) ||
    selected.some((r) => !(parse(r.current) > 0 && parse(r.current) <= 100));
  function submit() {
    ask(false);
    save({
      config: {
        enabled: draft.enabled,
        strategies: selected.map((r) => r.key),
        ...Object.fromEntries(fields.map(([k]) => [k, parse(draft[k])])),
      },
      rates: selected.map((r) => ({ key: r.key, value: parse(r.current) })),
      reviewed,
      confirm: draft.enabled,
    });
  }
  const change = (key, props) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...props } : r)));
  return (
    <Paper variant="outlined" sx={{ p: 2.5, display: 'grid', gap: 2 }}>
      <FormControlLabel
        control={<Switch checked={draft.enabled} onChange={(_, enabled) => set({ ...draft, enabled })} />}
        label="Gestión automática de capital REAL"
      />
      <Typography variant="body2" color="text.secondary">
        Al cumplir el objetivo, Capital espera hasta que no haya posiciones ni órdenes. Transfiere USDT de
        Futuros a Spot y aplica la reducción al confirmarse. Usá una sola PC para gestionar esta cuenta.
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 2 }}>
        {fields.map(([key, label, min, max]) => (
          <TextField
            key={key}
            size="small"
            label={label}
            inputProps={{ inputMode: 'decimal' }}
            value={draft[key]}
            onChange={(e) => set({ ...draft, [key]: e.target.value })}
            error={!valid(key, min, max)}
            helperText={!valid(key, min, max) ? min + ' a ' + max + ' · hasta 4 decimales' : ''}
          />
        ))}
      </Box>
      <Box>
        <Typography fontWeight={600}>Estrategias que reducen su porcentaje</Typography>
        <Typography color="text.secondary" variant="body2">
          Solo figuran presupuestos en porcentaje del disponible. El valor actual se usa en nuevas entradas
          automáticas. Cambiar la base en Configuración reemplaza el ajuste. Al desmarcar una estrategia
          vuelve a su base. Pausar conserva los porcentajes actuales.
        </Typography>
      </Box>
      {!rows.length && (
        <Typography variant="body2">
          No hay estrategias porcentuales. Podés usar solo la reserva en Spot.
        </Typography>
      )}
      {rows.map((r) => (
        <Stack direction="row" key={r.key} alignItems="center" useFlexGap flexWrap="wrap" gap={2}>
          <FormControlLabel
            sx={{ minWidth: 200 }}
            control={<Checkbox checked={r.checked} onChange={(_, checked) => change(r.key, { checked })} />}
            label={r.name}
          />
          <Typography variant="body2" color="text.secondary">
            Base {pct(r.base)}
          </Typography>
          <TextField
            size="small"
            sx={{ width: 156 }}
            label="Actual (%)"
            disabled={!r.checked}
            value={r.current}
            onChange={(e) => change(r.key, { current: e.target.value })}
            error={r.checked && !(parse(r.current) > 0 && parse(r.current) <= 100)}
          />
          {r.checked && Number.isFinite(parse(r.current)) && (
            <Typography variant="body2">
              Próximo ·{' '}
              {pct(
                Math.min(
                  parse(r.current),
                  Math.max(
                    parse(draft.floor) || 0,
                    Math.round((parse(r.current) - (parse(draft.step) || 0)) * 10000) / 10000,
                  ),
                ),
              )}
            </Typography>
          )}
        </Stack>
      ))}
      {d.hold && (
        <FormControlLabel
          control={<Checkbox checked={reviewed} onChange={(_, v) => review(v)} />}
          label={
            d.hold.includes('externa')
              ? 'Revisé la salida en Binance. Conservar las pérdidas pendientes y excluir la ganancia positiva anterior de futuras reservas.'
              : 'Revisé el rechazo y quiero reanudar las comprobaciones.'
          }
        />
      )}
      <Stack direction="row" alignItems="center" gap={2}>
        <Button
          variant="contained"
          disabled={disabled}
          onClick={() => (draft.enabled ? ask(true) : submit())}
        >
          Guardar cambios
        </Button>
        <Button component={Link} to="/operation-settings">
          Estrategia
        </Button>
      </Stack>
      {!d.config.enabled && d.started && !d.pending && !d.expectedDebit && (
        <Box>
          <Button size="small" onClick={() => setReset(true)}>
            Establecer nueva base
          </Button>
          <Dialog open={reset} onClose={() => setReset(false)}>
            <DialogTitle>Iniciar otro período de medición</DialogTitle>
            <DialogContent>
              Usá esta opción si el historial ya no se puede conciliar. El saldo actual de Futuros pasará a
              ser la referencia. Se descartan las ganancias sin distribuir y los movimientos no conciliados
              del período anterior. Las pérdidas ya registradas quedan pendientes de recuperar. Se conserva el
              historial de transferencias y Capital sigue pausado.
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setReset(false)}>Cancelar</Button>
              <Button
                disabled={saving || d.busy}
                onClick={() => {
                  setReset(false);
                  save({ rebase: true, ack: true });
                }}
              >
                Confirmar nueva base
              </Button>
            </DialogActions>
          </Dialog>
        </Box>
      )}
      <Dialog open={confirm} onClose={() => ask(false)}>
        <DialogTitle>Confirmar gestión automática REAL</DialogTitle>
        <DialogContent>
          <Typography>
            Al alcanzar {pct(parse(draft.goal))} de ganancia neta, FuturaSignals transferirá{' '}
            {pct(parse(draft.share))} de la ganancia en USDT de Futuros a Spot en la misma cuenta. La regla se
            repite mientras esté activa en modo REAL, incluso después de reiniciar.
          </Typography>
          <Typography sx={{ mt: 2 }}>
            La reducción es de {parse(draft.step)} puntos por objetivo para{' '}
            {selected.map((r) => r.name).join(', ') || 'ninguna estrategia'}. Se requiere el permiso de
            transferencia universal. Esta autorización solo transfiere USDT.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => ask(false)}>Cancelar</Button>
          <Button variant="contained" disabled={disabled} onClick={submit}>
            Confirmar y guardar
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
export default function Capital() {
  const { settings } = useTrading();
  const real = settings.mode === 'REAL';
  const [data, update] = useState(null),
    [error, fail] = useState(''),
    [tab, go] = useState('Resumen'),
    [saving, toggle] = useState(false);
  const api = window.binanceDemo;
  useEffect(() => {
    if (!real || !api?.capitalState) {
      update(null);
      return;
    }
    let live = true,
      timer;
    async function load() {
      try {
        const r = await api.capitalState();
        if (!r.ok) throw Error(r.error);
        if (live) update(r.data);
      } catch (e) {
        if (live) fail(e.message);
      } finally {
        if (live) timer = setTimeout(load, 3500);
      }
    }
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, real]);
  async function save(input) {
    fail('');
    toggle(true);
    try {
      const r = await api.capitalSave({ ...input, account: data.account, version: data.version });
      if (!r.ok) throw Error(r.error);
      update(r.data);
      window.dispatchEvent(new Event('capital-updated'));
      go('Resumen');
    } catch (e) {
      fail(e.message);
    } finally {
      toggle(false);
    }
  }
  if (!real || !api?.capitalState || !data || data.unavailable)
    return (
      <Box sx={{ p: 3 }}>
        <Typography variant="h5">Capital</Typography>
        <Typography sx={{ mt: 2 }}>
          {!real
            ? 'Disponible en modo REAL. En SIM las transferencias están inactivas.'
            : !api?.capitalState
              ? 'Abrí el portable actualizado.'
              : error || data?.unavailable || 'Consultando cuenta…'}
        </Typography>
      </Box>
    );
  const d = data;
  return (
    <Box
      sx={{
        mx: 'auto',
        maxWidth: 1200,
        py: 2,
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: 'minmax(0,1fr)',
      }}
    >
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        <Typography variant="h5" fontWeight={700}>
          Capital
        </Typography>
        <Chip
          size="small"
          label={
            'Transferencias · ' +
            (d.hold
              ? 'En revisión'
              : d.pending
                ? 'Pendiente'
                : d.config.enabled
                  ? d.started
                    ? 'Activas'
                    : 'Esperando base'
                  : 'Pausadas')
          }
          color={d.hold || d.pending ? 'warning' : d.config.enabled ? 'success' : 'default'}
        />
        {d.spotStatus && (
          <Chip
            size="small"
            color={
              d.spotStatus === 'Activas' ? 'success' : d.spotStatus === 'Pendiente' ? 'warning' : 'default'
            }
            onClick={() => go('Compras Spot')}
            label={'Compras Spot · ' + d.spotStatus}
          />
        )}
        <Box sx={{ flex: 1 }} />
        {d.config.enabled && (
          <Button disabled={saving} color="warning" onClick={() => save({ pause: true })}>
            Pausar transferencias
          </Button>
        )}
      </Stack>
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {['Resumen', 'Configuración', 'Historial', 'Oportunidades Spot', 'Compras Spot'].map((label) => (
          <Button
            size="small"
            key={label}
            variant={tab === label ? 'contained' : 'text'}
            onClick={() => {
              fail('');
              go(label);
            }}
          >
            {label}
          </Button>
        ))}
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {d.pending && (
        <Alert severity="warning">
          Pendiente de verificar en Binance · {num(d.pending.amount, 8)} USDT · {date(d.pending.at)}. No se
          reenviará.
        </Alert>
      )}
      {d.hold && <Alert severity="warning">{d.hold} Revisá Configuración de Capital.</Alert>}
      {!d.hold && d.status && (
        <Typography variant="body2" color="text.secondary">
          {d.status}
        </Typography>
      )}
      {(tab === 'Oportunidades Spot' || tab === 'Compras Spot') && (
        <Spot key={d.account} account={d.account} tab={tab} go={go} />
      )}
      {tab === 'Resumen' && <Summary data={d} />}
      {tab === 'Configuración' && (
        <Editor key={d.account + ':' + d.version} data={d} save={save} saving={saving} />
      )}
      {tab === 'Historial' && <History rows={d.history} />}
    </Box>
  );
}
