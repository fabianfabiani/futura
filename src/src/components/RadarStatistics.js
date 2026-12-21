import React, { useState } from 'react';
import { Box, Button, Paper, Typography, Table, TableHead, TableBody, TableRow, TableCell } from '@mui/material';
import { date, median, num, percent, period, summarize } from '../services/radar';
const blue = '#4db9ff',
  violet = '#aa95ff',
  mint = '#26d7aa',
  amber = '#ffb960';
const ratio = (n, d) => (d ? num((100 * n) / d, 1) + '%' : '—');
const tint = (n) => (n > 0 ? '#36d6a4' : n < 0 ? '#ff7089' : 'text.primary');
export function Metric({ title, value, color }) {
  return (
    <Box
      sx={{
        flex: '1 1 125px',
        minWidth: 0,
        px: 1.7,
        py: 1,
        bgcolor: 'background.paper',
        borderRadius: 1,
        border: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Typography variant="caption" color="text.secondary">
        {title}
      </Typography>
      <Typography sx={{ fontWeight: 750, color, fontSize: 19, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
    </Box>
  );
}
function Card({ title, note, children, accent }) {
  return (
    <Paper variant="outlined" sx={{ px: 2, py: 1.5, minWidth: 0 }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <Box sx={{ width: 4, height: 15, bgcolor: accent, borderRadius: 1 }} />
        <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{title}</Typography>
      </Box>
      <Typography variant="caption" color="text.secondary">
        {note}
      </Typography>
      <Box sx={{ height: 181, mt: 1.3 }}>{children}</Box>
    </Paper>
  );
}
function Columns({ groups, total, accent, choose, hist }) {
  const top = Math.max(1, ...groups.map((g) => g.rows.length));
  return (
    <Box
      sx={{
        display: 'flex',
        height: '100%',
        gap: hist ? '2px' : 1,
        background:
          'repeating-linear-gradient(to top,transparent 0,transparent 35px,#91aac41a 35px,#91aac41a 36px)',
        backgroundPosition: '0 -22px',
      }}
    >
      {groups.map((g) => (
        <Button
          key={g.label}
          aria-label={g.label + ' · ' + g.rows.length + ' de ' + total}
          title={g.label + ' · ' + g.rows.length + ' de ' + total + ' (' + ratio(g.rows.length, total) + ')'}
          onClick={() => choose(g)}
          sx={{
            flex: 1,
            minWidth: 0,
            p: 0,
            textTransform: 'none',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'end',
            fontSize: 11,
            '&:hover .bar': { filter: 'brightness(1.35)' },
          }}
        >
          <Box sx={{ color: 'text.primary', fontWeight: 700, mb: 0.4 }}>{g.rows.length}</Box>
          <Box
            className="bar"
            sx={{
              height: (g.rows.length / top) * 126 + 'px',
              width: hist ? '100%' : '72%',
              maxWidth: hist ? 'none' : 54,
              borderRadius: '4px 4px 0 0',
              background: 'linear-gradient(' + accent + ',' + accent + '65)',
            }}
          />
          <Box sx={{ color: 'text.secondary', height: 22, pt: 0.3, whiteSpace: 'nowrap' }}>
            {hist ? g.label.split(' – ')[0] : g.label}
          </Box>
        </Button>
      ))}
    </Box>
  );
}
function Donut({ data, total, choose }) {
  let at = 0;
  const stops = data.map((g) => {
    const from = at;
    at += (g.rows.length / total) * 100;
    return g.color + ' ' + from + '% ' + at + '%';
  });
  return (
    <Box sx={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'space-evenly', gap: 1 }}>
      <Box
        role="img"
        aria-label={data.map((g) => g.label + ' ' + g.rows.length).join(', ')}
        sx={{
          borderRadius: '50%',
          width: '40%',
          maxWidth: 155,
          aspectRatio: '1',
          display: 'grid',
          placeItems: 'center',
          background: 'conic-gradient(' + stops.join(',') + ')',
        }}
      >
        <Box
          sx={{
            borderRadius: '50%',
            width: '70%',
            aspectRatio: '1',
            display: 'grid',
            placeContent: 'center',
            textAlign: 'center',
            bgcolor: 'background.paper',
          }}
        >
          <b style={{ fontSize: 23 }}>{total}</b>
          <Typography variant="caption" color="text.secondary">
            eventos
          </Typography>
        </Box>
      </Box>
      <Box>
        {data.map((g) => (
          <Button
            key={g.label}
            onClick={() => choose(g)}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              width: '100%',
              textTransform: 'none',
              color: 'text.primary',
              fontSize: 12,
              px: 0.5,
            }}
          >
            <Box sx={{ bgcolor: g.color, borderRadius: '50%', width: 9, height: 9 }} />
            {g.label}
            <Box sx={{ ml: 'auto', fontWeight: 700, color: g.color }}>
              {g.rows.length} · {ratio(g.rows.length, total)}
            </Box>
          </Button>
        ))}
      </Box>
    </Box>
  );
}
export default function RadarStatistics({ events, onPick }) {
  const [h, setH] = useState(1440),
    [threshold, setThreshold] = useState(25),
    [group, setGroup] = useState(null);
  const stats = summarize(events, h, threshold),
    { rows, gains, pulls, bins, winners, outcomes } = stats;
  const total = rows.length;
  const active = [...gains, ...pulls, ...bins, ...outcomes].find((g) => g.label === group);
  const choose = (g) => setGroup(g.label === group ? null : g.label);
  const panel = (list, selected, change, format) => (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
      {list.map((n) => (
        <Button
          key={n}
          size="small"
          sx={{ minWidth: 42, textTransform: 'none' }}
          variant={selected === n ? 'contained' : 'outlined'}
          onClick={() => {
            change(n);
            setGroup(null);
          }}
        >
          {format(n)}
        </Button>
      ))}
    </Box>
  );
  const results = [...(active?.rows || rows)].sort((a, b) => b.up - a.up);
  function download() {
    const records = [
      [
        'Contrato',
        'Modalidad',
        'UTC',
        'Minutos',
        'Apertura',
        'Cierre',
        'Subida maxima %',
        'Retroceso posterior %',
        'Cambio %',
        'Minuto maximo',
      ],
      ...results.map((r) => [
        r.e.symbol,
        r.e.kind,
        new Date(r.e.at).toISOString(),
        h,
        r.base,
        r.price,
        r.up,
        r.pull,
        r.change,
        (r.peak - r.e.at) / 60000,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(['\ufeff' + records.map((r) => r.join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Radar-' + h + 'min.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="body2" fontWeight={650}>
          Desde la apertura
        </Typography>
        {panel([5, 15, 60, 240, 1440, 4320, 10080], h, setH, period)}
        <Typography variant="caption" sx={{ ml: 'auto' }} color="text.secondary">
          {total} de {events.length} eventos con ventana completa
        </Typography>
      </Box>
      {!total ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          Todavía no hay ventanas completas de {period(h)} para estos filtros. Radar recupera velas al iniciar y
          omite intervalos con huecos. Probá otra duración o mercado.
        </Paper>
      ) : (
        <>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Metric title="Eventos incluidos" value={total} color={blue} />
            <Metric title="Subida máxima mediana" value={percent(median(rows.map((r) => r.up)))} color={mint} />
            <Metric
              title="Tiempo mediano al máximo"
              value={num(median(rows.map((r) => (r.peak - r.e.at) / 60000))) + ' min'}
              color={violet}
            />
            <Metric title="Variación mediana al cierre" value={percent(median(rows.map((r) => r.change)))} />
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' },
              '@media (min-width:1840px)': { gridTemplateColumns: 'repeat(4,minmax(0,1fr))' },
              gap: 1,
            }}
          >
            <Card title="Subida máxima" note={'Alcanzaron cada umbral · ' + total + ' eventos'} accent={mint}>
              <Columns groups={gains} total={total} accent={mint} choose={choose} />
            </Card>
            <Card
              title="Tiempo hasta el máximo"
              note={'Inicio de cada intervalo · hasta ' + period(h) + ' · ' + total + ' eventos'}
              accent={violet}
            >
              <Columns groups={bins} total={total} accent={violet} choose={choose} hist />
            </Card>
            <Card
              title="Retroceso posterior al máximo"
              note={'Caída mínima en ' + winners.length + ' eventos que subieron al menos ' + threshold + '%'}
              accent={blue}
            >
              {panel([0, 25, 50, 100, 150], threshold, setThreshold, (n) => '+' + n + '%')}
              {!winners.length ? (
                <Typography variant="body2" sx={{ pt: 4 }}>
                  Ningún evento alcanzó ese nivel. Elegí un umbral menor.
                </Typography>
              ) : (
                pulls.map((g) => (
                  <Button
                    key={g.label}
                    onClick={() => choose(g)}
                    sx={{
                      display: 'flex',
                      gap: 1,
                      p: 0,
                      px: 0.5,
                      height: 20,
                      fontSize: 11,
                      width: '100%',
                      color: 'text.secondary',
                    }}
                  >
                    <span style={{ width: 35 }}>{g.label}</span>
                    <Box sx={{ flex: 1, height: 8, bgcolor: '#8998b51f', borderRadius: 1 }}>
                      <Box
                        sx={{
                          width: (100 * g.rows.length) / winners.length + '%',
                          height: '100%',
                          bgcolor: blue,
                          borderRadius: 1,
                        }}
                      />
                    </Box>
                    <span style={{ width: 80, textAlign: 'right' }}>
                      {g.rows.length} · {ratio(g.rows.length, winners.length)}
                    </span>
                  </Button>
                ))
              )}
            </Card>
            <Card
              title="Variación al cierre"
              note={'Precio al cumplirse ' + period(h) + ' frente al de apertura · ' + total + ' eventos'}
              accent={amber}
            >
              <Donut data={outcomes} total={total} choose={choose} />
            </Card>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
            <b>
              {active ? 'Selección · ' + active.label : 'Detalle por contrato'} ({results.length})
            </b>
            {active && <Button onClick={() => setGroup(null)}>Ver todos</Button>}
            <Button sx={{ ml: 'auto' }} onClick={download} disabled={!results.length}>
              Exportar CSV
            </Button>
          </Box>
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {['Contrato', 'Fecha ARG', 'Máximo', 'Tiempo al máximo', 'Retroceso', 'Al cierre'].map((t) => (
                    <TableCell key={t}>{t}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {results.map((r) => (
                  <TableRow hover key={r.e.id}>
                    <TableCell>
                      <Button onClick={() => onPick(r.e, h)}>{r.e.symbol}</Button>
                    </TableCell>
                    <TableCell>{date(r.e.at)}</TableCell>
                    <TableCell sx={{ color: mint }}>{percent(r.up)}</TableCell>
                    <TableCell>{(r.peak - r.e.at) / 60000} min</TableCell>
                    <TableCell sx={{ color: tint(r.pull) }}>{percent(r.pull)}</TableCell>
                    <TableCell sx={{ color: tint(r.change) }}>{percent(r.change)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          <Typography variant="caption" color="text.secondary">
            Seleccioná las columnas, barras o leyendas para filtrar el detalle. Cada par cuenta una vez por
            lanzamiento. Las subidas son acumulativas. El retroceso usa el cierre de la vela del máximo y los
            mínimos posteriores. Tiempo aproximado por velas de 1 min y, después del primer día, de 15 min. La
            recuperación inicial cubre contratos disponibles, con posible sesgo por retiros. «Contrato» indica que
            se desconoce la modalidad inicial.
          </Typography>
        </>
      )}
    </>
  );
}
