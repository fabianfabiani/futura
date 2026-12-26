import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Paper,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  MenuItem,
} from '@mui/material';
import RadarIcon from '@mui/icons-material/Radar';
import { useAnnouncements } from '../context/AnnouncementsContext';
import { useVolatilityWatch } from '../context/VolatilityWatchContext';
import { control, date, left, price, percent, pct, status } from '../services/radar';
import SectionNavigation from './SectionNavigation';
import RadarStatistics, { Metric } from './RadarStatistics';
import RadarObservation from './RadarObservation';
const pages = [
  'Resumen',
  'Lanzamientos',
  'Calendario',
  'Observación',
  'Seguimiento',
  'Estadísticas',
  'Riesgos',
  'Anuncios',
  'Historial',
  'Backtesting',
];
const day = 86400000;
const when = (e) => e.at || e.updated || e.published || 0;
const iconColor = (e) =>
  e.risk ? '#ff7886' : e.kind === 'Pre-Market' ? '#5bc7ff' : e.market === 'Spot' ? '#22d79d' : '#b69fff';
const open = (a) => a?.url && window.futuraInformation?.open(a.url).catch(() => {});
const panel = { p: 1.75, mb: 1 };
const desc = 'Los contratos recuperados sin anuncio se identifican como «Contrato». Horario de Argentina.';
function Events({ items, pick, now, related, tracking = false }) {
  if (!items.length)
    return (
      <Typography color="text.secondary" sx={{ py: 2 }} variant="body2">
        Sin eventos para esta selección.
      </Typography>
    );
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" sx={{ whiteSpace: 'nowrap' }}>
        <TableHead>
          <TableRow>
            {[
              'Par',
              'Evento',
              'Fecha ARG',
              ...(tracking ? ['Último', 'Variación', 'Máximo', 'Datos'] : ['Faltan', 'Estado']),
            ].map((k) => (
              <TableCell key={k}>{k}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((e) => {
            const sample = Object.values(e.samples || {}).at(-1);
            const latest = e.last > e.until || !e.until ? e.price : e.close;
            return (
              <TableRow hover key={e.id}>
                <TableCell>
                  <Button onClick={() => pick(e)} sx={{ px: 0 }}>
                    {e.follow ? '★ ' : ''}
                    {e.symbol}
                  </Button>
                  {related?.some(
                    (r) =>
                      r.symbol === e.symbol && r.timestamp >= e.published && r.timestamp - e.published <= 3 * day,
                  ) && <span title="Aviso de volatilidad dentro de las 72 h posteriores al anuncio"> ⚡</span>}
                </TableCell>
                <TableCell sx={{ color: iconColor(e) }}>
                  {e.kind}
                  {e.risk ? ' · ' + e.market : ''}
                </TableCell>
                <TableCell>{date(e.at)}</TableCell>
                {tracking ? (
                  <>
                    <TableCell>{price(latest)}</TableCell>
                    <TableCell>{percent(pct(latest, e.base || e.observedPrice))}</TableCell>
                    <TableCell>{percent(sample?.up)}</TableCell>
                    <TableCell>
                      {e.partial ? 'Parciales' : e.until ? 'Velas' : e.observed ? 'En vivo' : 'Pendientes'}
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {!e.cancelled && e.at ? left(e.at - now) : '—'}
                    </TableCell>
                    <TableCell
                      sx={{
                        color:
                          e.position || e.orders
                            ? '#ff7886'
                            : e.at > now && e.at - now < 900000
                              ? '#ffc45f'
                              : 'text.secondary',
                      }}
                    >
                      {status(e, now)}
                      {e.position ? ' · posición' : ''}
                      {e.orders ? ' · órdenes' : ''}
                    </TableCell>
                  </>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
}
function Details({ e, news, now, pick }) {
  const a = news.find((n) => n.id === e.article);
  return (
    <Paper variant="outlined" sx={{ ...panel, borderLeft: '3px solid ' + iconColor(e) }}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
        <b>{e.symbol}</b>
        <span>
          {e.kind} · {status(e, now)}
        </span>
        <span>{date(e.at)}</span>
        {e.at > now && <b>{left(e.at - now)}</b>}
        {e.launch && (
          <Button size="small" onClick={() => control('follow', { id: e.id, follow: !e.follow })}>
            {e.follow ? 'Dejar de seguir' : 'Seguir'}
          </Button>
        )}
        {a && (
          <Button size="small" onClick={() => open(a)}>
            {a.directLink ? 'Ver anuncio' : 'Centro de anuncios'}
          </Button>
        )}
        <Button size="small" sx={{ ml: 'auto' }} onClick={() => pick(null)}>
          Cerrar
        </Button>
      </Box>
      {a && <Typography variant="body2">{a.title}</Typography>}
      {e.otherBase && (
        <Typography variant="body2">
          {e.market === 'Spot' ? 'Futuros' : 'Spot'} · Cierre previo al anuncio {price(e.otherBase)}
          {e.otherTime ? ' · Variación hasta ' + date(e.otherTime) + ' · ' + percent(e.otherMove) : ''}
        </Typography>
      )}
      <Typography variant="caption" color="text.secondary">
        {e.published
          ? 'Publicado · ' + date(e.published) + ' / Recibido · ' + date(e.received)
          : 'Recuperado mediante el catálogo público de contratos de Binance.'}
        {e.leverage ? ' · Hasta ' + e.leverage + 'x' : ''}
        {e.restricted ? ' · Restricción de entradas desde ' + date(e.restricted) : ''}
        {e.position ? ' · Posición abierta' : ''}
        {e.orders ? ' · Órdenes pendientes' : ''}
      </Typography>
    </Paper>
  );
}
export default function Radar() {
  const info = useAnnouncements(),
    watch = useVolatilityWatch();
  const [duration, setDuration] = useState(null);
  const [section, sectionTo] = useState('Resumen'),
    [filter, setFilter] = useState('Todos'),
    [search, setSearch] = useState(''),
    [selected, setSelected] = useState(''),
    [range, setRange] = useState('Todo'),
    [limit, setLimit] = useState(40);
  const [data, setData] = useState({ events: [], news: [] }),
    [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const off = window.futuraRadar?.listen(({ type, value }) => {
      if (type === 'view') setData(value);
    });
    control('focus', selected);
    control('view', selected);
    let n = 0;
    const timer = setInterval(() => {
      setClock(Date.now());
      if (selected || ++n % 4 === 0) control('view', selected);
    }, 1000);
    return () => {
      clearInterval(timer);
      off?.();
      control('focus');
    };
  }, [selected]);
  const now = clock + (data.clock || 0),
    key = search.trim().toUpperCase();
  const goto = (id) => {
    sectionTo(id);
    setSelected('');
    setLimit(40);
    setSearch('');
    setFilter('Todos');
    setRange('Todo');
  };
  function pick(e, h) {
    setDuration(h || null);
    setSelected(e?.id || '');
    if (e?.launch) sectionTo('Observación');
    if (e?.article) control('read', e.article);
    window.scrollTo?.(0, 0);
  }
  const detail = data.events.find((e) => e.id === selected);
  const events = data.events
    .filter(
      (e) =>
        e.symbol.includes(key) &&
        (filter === 'Todos' ||
          (filter === 'Seguidos' && e.follow === true) ||
          (filter === 'USDT' && e.symbol.endsWith('USDT')) ||
          (filter === 'USDC' && e.symbol.endsWith('USDC')) ||
          (filter === 'Futuros'
            ? e.market === 'Futuros' && e.kind !== 'Pre-Market'
            : e.kind === filter || e.market === filter)) &&
        (range === 'Todo' || when(e) >= now - Number(range) * day),
    )
    .sort((a, b) => when(b) - when(a));
  const launches = events.filter((e) => e.launch && !e.cancelled);
  const upcoming = launches.filter((e) => e.at > now).reverse(),
    recent = launches.filter((e) => e.at && e.at <= now),
    risks = events
      .filter((e) => e.risk)
      .sort((a, b) => Number(!!(b.orders || b.position)) - Number(!!(a.orders || a.position)));
  const next = upcoming[0],
    startDay = Math.floor((now - 10800000) / day) * day + 10800000;
  const show = (items) => (
    <>
      <Events
        items={items.slice(0, limit)}
        now={now}
        pick={pick}
        related={watch?.history}
        tracking={['Seguimiento', 'Observación', 'Historial'].includes(section)}
      />
      {items.length > limit && <Button onClick={() => setLimit((n) => n + 40)}>Mostrar más</Button>}
    </>
  );
  const articles = data.news
    .filter(
      (a) =>
        a.title.toUpperCase().includes(key) &&
        (filter === 'Todos' || (filter === 'Sin leer' && data.unread?.includes(a.id)) || a.kind === filter) &&
        (range === 'Todo' || a.publishDate >= now - range * day),
    )
    .sort((a, b) => b.publishDate - a.publishDate);
  const filters =
    section === 'Anuncios'
      ? ['Todos', 'Sin leer', ...new Set(data.news.map((a) => a.kind))]
      : ['Todos', 'Futuros', 'Spot', 'Pre-Market', 'USDT', 'USDC', 'Seguidos'];
  const options = (name, v, fn, list) => (
    <TextField
      size="small"
      label={name}
      value={v}
      select
      onChange={(ev) => fn(ev.target.value)}
      sx={{ minWidth: 134 }}
    >
      {list.map((x) => (
        <MenuItem key={x} value={x}>
          {typeof x === 'number' ? x + ' días' : x}
        </MenuItem>
      ))}
    </TextField>
  );
  const monthGroups = new Map();
  for (const e of events.filter((e) => e.at >= startDay && !e.cancelled).reverse()) {
    const start = Math.floor((e.at - 10800000) / day) * day + 10800000;
    if (!monthGroups.has(start)) monthGroups.set(start, []);
    monthGroups.get(start).push(e);
  }
  return (
    <Box
      sx={{
        pt: 1.5,
        px: { xs: 0, md: 1 },
        '& td,& th': { fontSize: 12, py: 0.6, px: 1 },
        '& th': { color: 'text.secondary' },
        '& td button': { fontSize: 12 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.75, flexWrap: 'wrap' }}>
        <RadarIcon sx={{ color: 'primary.main', fontSize: 29 }} />
        <Typography variant="h5" sx={{ fontWeight: 750 }}>
          Radar
        </Typography>
        <Typography color="text.secondary">/ {section}</Typography>
        <Typography sx={{ ml: 'auto', fontSize: 12 }} color="text.secondary">
          {data.active === false
            ? 'Radar desactivado'
            : data.stream
              ? '● Contratos en vivo'
              : 'Contratos · conectando'}{' '}
          · ARG
        </Typography>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,1fr) 162px' }, gap: 1.5 }}>
        <Box sx={{ minWidth: 0 }}>
          {data.error && (
            <Typography variant="caption" color="warning.main">
              {data.error}
            </Typography>
          )}
          {!['Backtesting', 'Observación'].includes(section) && (
            <Box sx={{ display: 'flex', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
              {options(section === 'Anuncios' ? 'Categoría' : 'Mercado o par', filter, setFilter, filters)}
              {options('Desde', range, setRange, ['Todo', 7, 30, 90, 180, 365])}
              <TextField
                size="small"
                label={section === 'Anuncios' ? 'Buscar anuncio' : 'Buscar par'}
                value={search}
                onChange={(ev) => setSearch(ev.target.value)}
                sx={{ maxWidth: 195 }}
              />
              <Typography sx={{ ml: 'auto', alignSelf: 'center', fontSize: 12 }} color="text.secondary">
                {section === 'Estadísticas' ? 'Por par · precios de Binance' : events.length + ' eventos'}
              </Typography>
            </Box>
          )}
          {detail && <Details e={detail} news={data.news} now={now} pick={pick} />}
          {section === 'Resumen' && (
            <>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                <Metric
                  title="Lanzamientos hoy"
                  value={launches.filter((e) => e.at >= startDay && e.at < startDay + day).length}
                />
                <Metric
                  title="Mañana"
                  value={launches.filter((e) => e.at >= startDay + day && e.at < startDay + 2 * day).length}
                />
                <Metric
                  title="Con datos de 24 h"
                  value={recent.filter((e) => e.samples?.[1440]).length}
                  color="#28cba8"
                />
                <Metric
                  title="Riesgos con exposición"
                  value={risks.filter((e) => (e.position || e.orders) && when(e) > now - day).length}
                  color="#ff798c"
                />
              </Box>
              <Paper variant="outlined" sx={panel}>
                <Typography variant="overline" color="primary">
                  Próximo lanzamiento
                </Typography>
                {next ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                    <Button onClick={() => pick(next)}>{next.symbol}</Button>
                    <b>{next.kind}</b>
                    {date(next.at)}
                    <Typography variant="h5" sx={{ ml: 'auto', fontVariantNumeric: 'tabular-nums' }}>
                      {left(next.at - now)}
                    </Typography>
                  </Box>
                ) : (
                  <Typography variant="body2">
                    Sin próximas aperturas confirmadas en los datos recibidos.
                  </Typography>
                )}
              </Paper>
              <Paper variant="outlined" sx={panel}>
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                  <b>Últimos anuncios de Binance</b>
                  <Button sx={{ ml: 'auto' }} onClick={() => goto('Anuncios')}>Ver todos →</Button>
                </Box>
                {articles.slice(0,3).map(a => (
                  <Box key={a.id} sx={{ display:'flex', alignItems:'baseline', gap:1 }}>
                    <Typography variant="caption" color="text.secondary" sx={{whiteSpace:'nowrap'}}>{date(a.publishDate)}</Typography>
                    <Button size="small" sx={{textTransform:'none', textAlign:'left'}} onClick={() => {control('read', a.id);open(a);}}>
                      {a.title}
                    </Button>
                  </Box>
                ))}
                {!data.news.length && <Typography variant="body2">Sin anuncios recibidos. {info?.status}</Typography>}
              </Paper>
              <Paper variant="outlined" sx={panel}>
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                  <b>Últimos lanzamientos</b>
                  <Button sx={{ ml: 'auto' }} onClick={() => goto('Estadísticas')}>
                    Ver estadísticas →
                  </Button>
                </Box>
                {show(recent.slice(0, 7))}
              </Paper>
              <Typography variant="caption" color="text.secondary" component="div">
                Anuncios · {info?.status} · {info?.directoryAt ? date(info.directoryAt) : ''} {desc}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Catálogo · {date(data.synced)}
                {data.mail ? ' · Último correo · ' + data.mail.status : ''} · Configuración → Noticias y anuncios
              </Typography>
            </>
          )}
          {section === 'Estadísticas' && <RadarStatistics events={recent} onPick={pick} />}
          {section === 'Observación' &&
            (detail && data.selected === selected ? (
              <RadarObservation key={detail.id} event={detail} data={data} now={now} duration={duration} />
            ) : (
              <Paper variant="outlined" sx={panel}>
                <b>Seleccioná un lanzamiento</b>
                {show(launches)}
              </Paper>
            ))}
          {section === 'Calendario' &&
            (!monthGroups.size ? (
              <Paper variant="outlined" sx={panel}>
                No hay eventos programados desde hoy.
              </Paper>
            ) : (
              [...monthGroups].map(([start, list]) => (
                <Paper key={start} variant="outlined" sx={panel}>
                  <b>
                    {start === startDay
                      ? 'Hoy'
                      : start === startDay + day
                        ? 'Mañana'
                        : new Date(start).toLocaleDateString('es-AR', {
                            dateStyle: 'full',
                            timeZone: 'America/Argentina/Buenos_Aires',
                          })}
                  </b>
                  {show(list)}
                </Paper>
              ))
            ))}
          {['Seguimiento', 'Lanzamientos', 'Historial', 'Riesgos'].includes(section) && (
            <Paper variant="outlined" sx={panel}>
              <Typography variant="caption" color="text.secondary">
                {section === 'Riesgos'
                  ? 'Los cambios de condiciones y retiros son informativos. Revisá el plazo de restricción y el de cierre por separado.'
                  : desc}
              </Typography>
              {show(
                section === 'Riesgos'
                  ? risks
                  : section === 'Lanzamientos'
                    ? [...upcoming, ...events.filter((e) => e.launch && (!e.at || e.at <= now || e.cancelled))]
                    : section === 'Seguimiento'
                      ? recent.filter((e) => e.follow || (e.follow !== false && now - e.at < 7 * day))
                      : events.filter((e) => when(e) <= now),
              )}
            </Paper>
          )}
          {section === 'Anuncios' && (
            <Paper variant="outlined" sx={panel}>
              <Button onClick={() => control('read')}>Marcar todos como leídos</Button>
              {articles.slice(0, limit).map((a) => (
                <Box key={a.id} sx={{ borderTop: '1px solid', borderColor: 'divider', py: 1 }}>
                  <Typography variant="caption" color="primary">
                    {data.unread?.includes(a.id) ? '● ' : ''}
                    {a.kind} · {date(a.publishDate)}
                  </Typography>
                  <Typography variant="body2">{a.title}</Typography>
                  <Button
                    size="small"
                    onClick={() => {
                      control('read', a.id);
                      open(a);
                    }}
                  >
                    {a.directLink ? 'Ver original' : 'Centro de anuncios'}
                  </Button>
                  {events
                    .filter((e) => e.article === a.id)
                    .map((e) => (
                      <Button key={e.id} onClick={() => pick(e)}>
                        {e.symbol}
                      </Button>
                    ))}
                </Box>
              ))}
              {!articles.length && (
                <Typography variant="body2">Sin anuncios en esta selección. {info?.status}</Typography>
              )}
              {articles.length > limit && <Button onClick={() => setLimit((n) => n + 40)}>Mostrar más</Button>}
            </Paper>
          )}
          {section === 'Backtesting' && (
            <Paper variant="outlined" sx={{ p: 3, color: 'text.secondary' }}>
              <Typography variant="overline">Próximamente</Typography>
              <Typography variant="h5">Backtesting de eventos</Typography>
              <Typography sx={{ my: 2 }}>
                Acá vas a poder estudiar entradas y salidas después de lanzamientos, transiciones y retiros. Se
                tendrán en cuenta las demoras de recepción, la liquidez, las comisiones, el funding y el riesgo de
                liquidación.
              </Typography>
              <Typography>
                Por ahora, Estadísticas muestra la evolución de los precios observados. Esta sección no simula
                operaciones.
              </Typography>
            </Paper>
          )}
        </Box>
        <Box
          sx={{
            gridRow: { xs: 1, md: 'auto' },
            gridColumn: { md: 2 },
            '& button': { py: 1 },
            '& button:last-of-type': { color: '#9da8b9', borderColor: '#667388', bgcolor: '#8693ac15' },
          }}
        >
          <SectionNavigation
            label="Secciones de Radar"
            items={pages.map((id) => ({ id, label: id }))}
            value={section}
            onChange={goto}
          />
        </Box>
      </Box>
    </Box>
  );
}
