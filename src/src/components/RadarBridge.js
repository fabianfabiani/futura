import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import RadarIcon from '@mui/icons-material/Radar';
import {
  Box,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useNews } from '../context/NewsContext';
import { useRealAccount } from '../context/RealAccountContext';
import { useTrading } from '../context/TradingContext';
import { control, radarSettings } from '../services/radar';
const Context = createContext({});
export function RadarBridge({ children }) {
  const [brief, setBrief] = useState({});
  const news = useNews(),
    ref = useRef(news);
  ref.current = news;
  const { account } = useRealAccount(),
    trading = useTrading();
  const real = trading.settings.mode === 'REAL';
  const symbols = (rows) =>
    [
      ...new Set((rows || []).map((r) => r.symbol).filter((s) => /^[\p{L}\p{N}]{1,40}(USDT|USDC)$/u.test(s))),
    ].sort();
  const summary = JSON.stringify({
    positions: symbols(real ? account?.positions?.filter((p) => Number(p.quantity) !== 0) : trading.positions),
    orders: symbols(real ? account?.openOrders : []),
  });
  useEffect(() => {
    control('account', JSON.parse(summary));
  }, [summary]);
  useEffect(
    () =>
      window.futuraRadar?.listen(({ type, value }) => {
        if (type === 'brief') setBrief(value);
        if (type === 'voice' && radarSettings(ref.current?.settings).voice)
          ref.current?.enqueue?.([
            { id: 'radar-' + value, title: value, language: 'es', expires: Date.now() + 60000 },
          ]);
      }),
    [],
  );
  return <Context.Provider value={brief}>{children}</Context.Provider>;
}
export function RadarBadge() {
  const b = useContext(Context),
    cfg = radarSettings(useNews()?.settings);
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        color: b.critical ? 'error.main' : b.soon ? '#ffc658' : 'inherit',
      }}
    >
      <RadarIcon sx={{ fontSize: 17 }} />
      Radar{cfg.badge && b.unread > 0 ? ' · ' + b.unread : ''}
    </Box>
  );
}
export function RelatedAnnouncement({ hit }) {
  const b = useContext(Context);
  const match = b.recent
    ?.filter(([s, , t]) => s === hit.symbol && hit.timestamp >= t && hit.timestamp - t <= 72 * 3600000)
    .sort((a, z) => z[2] - a[2])[0];
  return match ? (
    <Typography variant="caption" display="block" color="primary">
      Radar · {match[1]} · {Math.floor((hit.timestamp - match[2]) / 60000)} min antes del aviso
    </Typography>
  ) : null;
}
export function RadarSettings({ draft, onDraft }) {
  const prefs = radarSettings(draft);
  const update = (k, v) => onDraft({ ...draft, radar: { ...prefs, [k]: v } });
  const table = (key, list) => (
    <Table size="small" sx={{ maxWidth: 650, '& td,& th': { py: 0 } }}>
      <TableHead>
        <TableRow>
          <TableCell>{key === 'reminders' ? 'Recordatorio' : 'Tipo de evento'}</TableCell>
          <TableCell>Voz</TableCell>
          <TableCell>Correo</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {list.map(([id, label]) => (
          <TableRow key={id}>
            <TableCell>{label}</TableCell>
            {['voice', 'mail'].map((channel) => {
              const obj = prefs[key] || {},
                row = obj[id] || {};
              return (
                <TableCell key={channel}>
                  <Checkbox
                    size="small"
                    inputProps={{ 'aria-label': label + ' ' + channel }}
                    checked={
                      row[channel] ??
                      (key === 'categories' ||
                        (channel === 'voice'
                          ? id !== 'hours'
                          : ['announcement', 'hours', 'update', 'risk'].includes(id)))
                    }
                    onChange={(_, v) => update(key, { ...obj, [id]: { ...row, [channel]: v } })}
                  />
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="h6">Radar de eventos</Typography>
      {[
        ['enabled', 'Activar Radar'],
        ['track', 'Seguimiento automático'],
        ['badge', 'Contador'],
        ['voice', 'Voz de Radar'],
        ['mail', 'Correos desde esta PC'],
      ].map(([k, label]) => (
        <FormControlLabel
          key={k}
          label={label}
          control={<Checkbox checked={prefs[k]} onChange={(_, v) => update(k, v)} />}
        />
      ))}
      <Typography variant="body2" color="text.secondary">
        Usa el Gmail configurado. Habilitá el correo en una sola PC con Futura abierta y conectada. Guardar aplica
        los cambios.
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 2 }}>
        {[
          ['hours', 'Horas antes', [1, 2, 3, 4, 6, 12]],
          ['minutes', 'Minutos antes', [5, 10, 15, 30, 45]],
          ['rise', 'Subida mínima (%)', [25, 50, 65, 100, 145, 150, 200]],
          ['pull', 'Avisar retroceso (%)', [0, 5, 10, 15, 20, 30, 40, 50]],
          ['retention', 'Historial (días)', [180, 365, 730]],
        ].map(([k, label, list]) => (
          <TextField
            key={k}
            select
            label={label}
            size="small"
            sx={{ minWidth: 165 }}
            value={prefs[k]}
            onChange={(e) => update(k, Number(e.target.value))}
          >
            {list.map((n) => (
              <MenuItem key={n} value={n}>
                {n || 'Desactivado'}
              </MenuItem>
            ))}
          </TextField>
        ))}
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,310px),1fr))',
          gap: 2,
          alignItems: 'start',
        }}
      >
        {table('reminders', [
          ['announcement', 'Publicación'],
          ['hours', prefs.hours + ' h antes'],
          ['minutes', prefs.minutes + ' min antes'],
          ['minute', '1 min antes'],
          ['opening', 'Apertura observada'],
          ['update', 'Cambio o cancelación'],
          ['risk', 'Exposición afectada'],
          ['pull', 'Retroceso en vivo'],
        ])}
        {table(
          'categories',
          ['Futuros', 'Spot', 'Pre-Market', 'Retiro', 'Riesgo'].map((x) => [x, x]),
        )}
      </Box>
    </Box>
  );
}
