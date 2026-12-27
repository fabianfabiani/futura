import {chartTime} from '../services/chartTime';
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Paper, Typography, useTheme } from '@mui/material';
import { createChart, CandlestickSeries, HistogramSeries, createSeriesMarkers } from 'lightweight-charts';
import { groupBars, date, num, price, period, percent, pct, left } from '../services/radar';
import { Metric } from './RadarStatistics';
function Chart({ id, step, rows }) {
  const host = useRef(),
    api = useRef(),
    theme = useTheme();
  useEffect(() => {
    const time = chartTime(step < 60);
    const chart = createChart(host.current, {
      localization: time.localization,
      autoSize: true,
      layout: { background: { color: theme.palette.background.paper }, textColor: theme.palette.text.secondary },
      grid: { vertLines: { color: theme.palette.divider }, horzLines: { color: theme.palette.divider } },
      timeScale: { tickMarkFormatter: time.tickMarkFormatter, timeVisible: true, secondsVisible: step < 60 },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: '#20c997',
      downColor: '#ff657b',
      borderVisible: false,
      wickUpColor: '#20c997',
      wickDownColor: '#ff657b',
    });
    const volumes = chart.addSeries(HistogramSeries, { priceScaleId: 'volume', priceFormat: { type: 'volume' } });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.12, bottom: 0.22 } });
    api.current = { chart, candles, volumes, markers: createSeriesMarkers(candles, []), init: false };
    return () => chart.remove();
  }, [step, id, theme]);
  useEffect(() => {
    const a = api.current;
    const data = groupBars(rows, step * 1000).map((b) => ({ ...b, time: b.time / 1000 - 10800 }));
    if (!data.length) return;
    const digits = Math.max(2, Math.min(10, 5 - Math.floor(Math.log10(data[0].open))));
    a.candles.applyOptions({ priceFormat: { type: 'price', precision: digits, minMove: 10 ** -digits } });
    a.candles.setData(data);
    a.volumes.setData(
      data.map((b) => ({ time: b.time, value: b.value, color: b.close >= b.open ? '#20c99765' : '#ff657b65' })),
    );
    if (!a.init) {
      a.chart.timeScale().fitContent();
      a.init = true;
    }
    a.markers.setMarkers([
      { time: data[0].time, position: 'aboveBar', shape: 'circle', color: '#a894ff', text: '' },
    ]);
  }, [rows, step, id, theme]);
  return <div ref={host} style={{ height: 'clamp(280px,43vh,560px)' }} />;
}
export default function RadarObservation({ event: e, data, now, duration }) {
  const [step, setStep] = useState(() =>
    duration
      ? duration > 1440
        ? 900
        : duration <= 60
          ? 60
          : 300
      : data.seconds?.length
        ? 5
        : e.until > e.at + 86400000
          ? 900
          : 300,
  );
  const live = step < 60,
    limit = duration ? e.at + duration * 60000 : Infinity;
  const seconds = (data.seconds || []).filter((r) => r[0] < limit),
    bars = (data.bars || []).filter((r) => r[0] < limit && (step >= 900 || r[0] < e.at + 86400000));
  const rows = live ? seconds : step < 900 ? bars.filter((row) => row[6] - row[0] < 60000) : bars;
  const until = bars.at(-1)?.[6] + 1 || 0,
    useLive = !duration && e.last > until;
  const current = useLive ? e.price : bars.at(-1)?.[4],
    base = e.base || e.observedPrice;
  const high = Math.max(useLive ? e.top || 0 : 0, ...bars.map((b) => b[2])),
    low = Math.min(useLive ? e.bottom || Infinity : Infinity, ...bars.map((b) => b[3]));
  const peak = useLive && high === e.top ? e.topAt : bars.find((b) => b[2] === high)?.[0];
  const volume = seconds
    .filter((b) => b[0] > now - 60000)
    .reduce(([all, buy], b) => [all + b[5], buy + b[6]], [0, 0]);
  const active = useLive && e.last && now - e.last < 30000;
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mt: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <b>
          {e.symbol} · {e.market}
          {duration ? ' · ' + period(duration) : ''}
        </b>
        {[1, 5, 15, 30, 60, 300, 900, 3600].map((n) => (
          <Button
            key={n}
            disabled={duration && (n > duration * 60 || (duration > 1440 && n < 900))}
            onClick={() => setStep(n)}
            size="small"
            sx={{ minWidth: 38, textTransform: 'none' }}
            variant={n === step ? 'contained' : 'outlined'}
          >
            {n < 60 ? n + ' s' : period(n / 60)}
          </Button>
        ))}
        <Typography variant="caption" sx={{ ml: 'auto' }} color={active ? 'success.main' : 'text.secondary'}>
          {active ? 'En vivo' : e.opened ? 'Última muestra' : 'Esperando operaciones'} · Hora local
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6, my: 1 }}>
        <Metric title={e.base ? 'Apertura · vela' : 'Primera observada'} value={price(base)} />
        <Metric title="Último precio" value={price(current)} />
        <Metric title="Desde inicio" value={percent(pct(current, base))} />
        <Metric title="Subida máxima" value={percent(pct(high, base))} color="#26d7aa" />
        <Metric title="Desde el máximo" value={percent(pct(current, high))} color="#ff7890" />
        <Metric title="Sin nuevo máximo" value={peak ? left(Math.max(useLive ? e.last : 0, until) - peak) : '—'} />
      </Box>
      {rows.length ? (
        <Chart id={e.id} rows={rows} step={step} />
      ) : (
        <Box sx={{ py: 5 }}>
          {live
            ? 'Las velas de segundos requieren operaciones observadas en vivo. Elegí 1 min o más para consultar el histórico.'
            : 'Sin velas cerradas disponibles. Para un lanzamiento en vivo, elegí segundos.'}
        </Box>
      )}
      <Typography variant="caption" color="text.secondary">
        Binance · TradingView Lightweight Charts™ ·{' '}
        {live
          ? 'Operaciones agregadas recibidas, hasta una hora'
          : step < 900
            ? 'Velas de la primera jornada'
            : 'Hasta siete días'}
        {e.gap ? ' · Se detectaron huecos' : ''}
      </Typography>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 1, fontSize: 13 }}>
        <span>
          Máx. {price(high || null)} · {date(peak)}
        </span>
        <span>Mín. {price(low)}</span>
        {active && (
          <span>Compra agresora 1 min · {volume[0] ? num((100 * volume[1]) / volume[0]) + '%' : '—'}</span>
        )}
        {active && e.market === 'Futuros' && (
          <>
            <span>Marca · {price(e.mark)}</span>
            <span>Índice · {price(e.index)}</span>
            <span>Funding · {percent(Number.isFinite(e.funding) ? 100 * e.funding : null)}</span>
            <span>Interés abierto · {num(e.oi)}</span>
          </>
        )}
        {active && now - e.quoteAt < 60000 && (
          <>
            <span>Spread · {percent(e.spread)}</span>
            <span>Futuros / Spot · {percent(e.basis)}</span>
          </>
        )}
      </Box>
      <Typography variant="caption" color="text.secondary">
        Primera operación recibida · {e.observed ? date(e.observed) : 'Sin registro en vivo'} · Último dato ·{' '}
        {date(Math.max(useLive ? e.last : 0, until))}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
        {Object.entries(e.early || {}).map(
          ([s, r]) =>
            now >= e.at + s * 1000 && (
              <span key={s}>
                {s} s · {percent(pct(r.price, base))}
              </span>
            ),
        )}
        {Object.entries(e.samples || {}).map(([n, r]) => (
          <Box key={n} sx={{ fontSize: 12, p: 0.75, bgcolor: 'background.default', borderRadius: 1 }}>
            {period(+n)} · {percent(r.change)}
          </Box>
        ))}
      </Box>
    </Paper>
  );
}
