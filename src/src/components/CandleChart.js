import SimulationOverlay from './SimulationOverlay';
import PairLabel from './PairLabel';
import {oscillatorDefaults,normalizeOscillators,installOscillatorLines} from '../services/oscillatorLevels';
import OscillatorSettings from './OscillatorSettings';
import ChartFrame from './ChartFrame';
import {useTheme} from '@mui/material/styles';
import {chartAppearance} from '../services/chartAppearance';
import { persistChartPanes } from '../services/chartPanes';
import { saveViewport, readViewport, latestViewport } from '../services/chartViewport';
import { displayPrice } from '../services/displayNumbers';
import MovableDialog from './MovableDialog';
import ChartRuler from './ChartRuler';
import ExecutionMarkers from './ExecutionMarkers';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import ChartOrders, { chartLevels } from './ChartOrders';
import {chartTime} from '../services/chartTime';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, MenuItem, TextField, Typography, IconButton, DialogTitle, DialogContent, DialogActions, Switch } from '@mui/material';
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, CrosshairMode, LineStyle } from 'lightweight-charts';
import { INTERVALS, loadCandles, mergeCandles, subscribeCandles } from '../services/candleFeed';
import { rsi, stochastic } from '../services/chartIndicators';

const candleViews = new Map();
const KEY = 'fs-chart-preferences-v1';
const defaults = { ...oscillatorDefaults, interval: '5m', executions: true, volume: true, rsi: true, stochastic: true, rsiPeriod: 14, stochPeriod: 14, smooth: 3, signal: 3 };
function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    const prefs = { ...defaults, ...saved };
    if (!INTERVALS.includes(prefs.interval)) prefs.interval = defaults.interval;
    ['rsiPeriod', 'stochPeriod', 'smooth', 'signal'].forEach(key => {
      if (!Number.isInteger(prefs[key]) || prefs[key] < (['smooth','signal'].includes(key)?1:2) || prefs[key] > 100) prefs[key] = defaults[key];
    });
    return normalizeOscillators(prefs);
  } catch { return defaults; }
}
const price = displayPrice;

function ChartCanvas({ expanded, height, symbol, prefs, position, markPrice, markPriceMaxAge = 5000, onEditOrder, onClosePosition, ruler, onRulerDone, readOnly, real, simulatedFills, onPreferences }) {
  const theme=useTheme();const container = useRef(null), api = useRef(null), lines = useRef([]);
  const viewKey = `${symbol}:${prefs.interval}`;
  const [candles, setCandles] = useState(() => candleViews.get(viewKey) || []), [status, setStatus] = useState('Conectando…');
  const [hover, setHover] = useState(null), [olderBusy, setOlderBusy] = useState(false), [end, setEnd] = useState(false);
  const [fitOrders, setFitOrders] = useState(false);
  const historyRequest = useRef(null), initial = useRef(true), following = useRef(true), changingView = useRef(false), renderedCandles=useRef([]);
  const data = useMemo(() => ({ rsi: rsi(candles, prefs.rsiPeriod), stoch: stochastic(candles, prefs.stochPeriod, prefs.smooth, prefs.signal) }), [candles, prefs.rsiPeriod, prefs.stochPeriod, prefs.smooth, prefs.signal]);

  const candleRef = useRef(candles); candleRef.current = candles;
  const [visualOrder,setVisualOrder]=useState(null);
  function latest(resetScale=true){
    const view=api.current;if(!view||!candleRef.current.length)return;
    const ts=view.chart.timeScale(),host=container.current;
    const width=ts.width?.()||Math.max(100,(host?.clientWidth||885)-(view.chart.priceScale('right').width?.()||85));
    const measured=[...(host?.parentElement?.querySelectorAll('[data-chart-order-label]')||[])].reduce((n,e)=>Math.max(n,e.getBoundingClientRect().width),0);
    const labelWidth=measured||(position?230:0);
    changingView.current=true;following.current=true;
    ts.setVisibleLogicalRange(latestViewport(candleRef.current.length,ts.getVisibleLogicalRange(),width,labelWidth));
    if(resetScale){setFitOrders(false);view.candle.applyOptions({autoscaleInfoProvider:undefined});view.chart.priceScale('right').applyOptions({autoScale:true});}
    changingView.current=false;
  }
  const latestRef=useRef(latest);latestRef.current=latest;
  useEffect(() => {
    const stop = subscribeCandles(symbol, prefs.interval, {
      onData: (incoming, snapshot) => setCandles(old => {
        // After a long outage, discard a disconnected old segment rather than
        // draw a continuous timeline across an unfilled history gap.
        if (snapshot && old.length && incoming.length && old[old.length - 1].time < incoming[0].time) {
          initial.current = true;
          return incoming;
        }
        return mergeCandles(old, incoming);
      }), onStatus: setStatus
    });
    return () => { stop(); historyRequest.current?.abort(); };
  }, [symbol, prefs.interval]);

  useEffect(() => {
    const time = chartTime();
    const chart = createChart(container.current, {
      autoSize: true, layout: { background: { color: '#0f141c' }, textColor: '#aeb9c8', fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: '#19212c' }, horzLines: { color: '#19212c' } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { visible: true, style: LineStyle.Dashed, width: 1, color: '#95a2b6' }, horzLine: { visible: true, style: LineStyle.Dashed, width: 1, color: '#95a2b6' } },
      localization: time.localization,
      timeScale: { tickMarkFormatter: time.tickMarkFormatter, lockVisibleTimeRangeOnResize: true, timeVisible: true, secondsVisible: false, rightOffset: 0, shiftVisibleRangeOnNewBar:false, borderColor: '#293442' },
      rightPriceScale: { borderColor: '#293442', minimumWidth: 85 },
    });
    const candle = chart.addSeries(CandlestickSeries, { upColor: '#0ecb81', downColor: '#f6465d', wickUpColor: '#0ecb81', wickDownColor: '#f6465d', borderVisible: false, priceFormat: { type: 'custom', minMove: 0.00000001, formatter: price } });
    let pane = 1;
    const volume = prefs.volume ? chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }, pane++) : null;
    const oscillatorOptions = { lineWidth: 1, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'price', precision: 1, minMove: 0.1 }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) };
    const rs = prefs.rsi ? chart.addSeries(LineSeries, { ...oscillatorOptions, color: '#bb86fc', title: 'RSI' }, pane++) : null;
    const k = prefs.stochastic ? chart.addSeries(LineSeries, { ...oscillatorOptions, color: '#42a5f5', title: '%K' }, pane) : null;
    const d = prefs.stochastic ? chart.addSeries(LineSeries, { ...oscillatorOptions, color: '#ffb74d', title: '%D' }, pane) : null;

    const stopPanes=persistChartPanes(chart,['price',...(prefs.volume?['volume']:[]),...(prefs.rsi?['rsi']:[]),...(prefs.stochastic?['stochastic']:[])],container.current);
    chart.subscribeCrosshairMove(event => setHover(event.seriesData.get(candle) || null));
    api.current = { chart, candle, volume, rs, k, d };
    lines.current = []; initial.current = true;
    const persist=()=>{
      if (!initial.current) {
        const scale = chart.priceScale('right');
        saveViewport(viewKey, chart.timeScale().getVisibleLogicalRange(), candleRef.current, scale.getVisibleRange(), scale.options().autoScale);
        candleViews.delete(viewKey); candleViews.set(viewKey, candleRef.current);
        if (candleViews.size > 20) candleViews.delete(candleViews.keys().next().value);
      }
    };
    const host=container.current;
    const changed=()=>{if(!initial.current)following.current=false;};
    for(const event of ['pointerdown','wheel','touchstart'])host.addEventListener(event,changed,{passive:true});
    let resizing;
    const resize=()=>{cancelAnimationFrame(resizing);resizing=requestAnimationFrame(()=>{if(following.current&&!initial.current)latestRef.current(false);});};
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(container.current);
    const timer=setInterval(()=>{if(document.visibilityState!=='hidden')persist();},30000);
    const hide=()=>{if(document.visibilityState==='hidden')persist();};document.addEventListener('visibilitychange',hide);
    return()=>{persist();clearInterval(timer);document.removeEventListener('visibilitychange',hide);observer?.disconnect();cancelAnimationFrame(resizing);for(const event of ['pointerdown','wheel','touchstart'])host.removeEventListener(event,changed);
      stopPanes();if(api.current)api.current.disposed=true;api.current = null; chart.remove();
    };
  }, [prefs.volume, prefs.rsi, prefs.stochastic, viewKey]);

  useEffect(()=>{const view=api.current;if(!view)return;return installOscillatorLines(view,prefs,onPreferences,container.current);},[prefs,viewKey,onPreferences]);
  useEffect(()=>{api.current?.chart.applyOptions(chartAppearance(theme));},[theme,prefs.volume,prefs.rsi,prefs.stochastic,viewKey]);

  useEffect(() => {
    const view = api.current;
    if (!view || !candles.length) return;
    const range = view.chart.timeScale().getVisibleLogicalRange();
    const previous=renderedCandles.current;
    changingView.current=true;
    view.candle.setData(candles);
    view.volume?.setData(candles.map(c => ({ time: c.time, value: c.volume, color: c.close >= c.open ? '#0ecb8170' : '#f6465d70' })));
    view.rs?.setData(data.rsi); view.k?.setData(data.stoch.k); view.d?.setData(data.stoch.d);
    if (initial.current) {
      const saved = readViewport(viewKey, candles);
      if(saved&&!saved.recenter){
        view.chart.timeScale().setVisibleLogicalRange(saved.range);following.current=false;
        if(saved.autoScale===false&&saved.priceRange?.from<saved.priceRange?.to){view.chart.priceScale('right').applyOptions({autoScale:false});view.chart.priceScale('right').setVisibleRange(saved.priceRange);}
      }else{
        if(saved)view.chart.timeScale().setVisibleLogicalRange(saved.range);
        latestRef.current();
      }
      initial.current=false;
    }else if(range){
      if(following.current)latestRef.current(false);
      else{const offset=previous.length?candles.findIndex(c=>c.time===previous[0].time):0;view.chart.timeScale().setVisibleLogicalRange({from:range.from+Math.max(0,offset),to:range.to+Math.max(0,offset)});}
    }
    renderedCandles.current=candles;changingView.current=false;
  }, [candles, data, prefs.volume, prefs.rsi, prefs.stochastic, olderBusy, viewKey]);

  useEffect(() => {
    const view = api.current;
    if (!view) return;
    lines.current.forEach(line => view.candle.removePriceLine(line));
    const levels = chartLevels(position).map(l=>{const edit=(Array.isArray(visualOrder)?visualOrder:visualOrder?[visualOrder]:[]).find(p=>p.id===l.id||(p.replacementClientId&&p.replacementClientId===l.clientAlgoId)||(['TP','SL'].includes(p.kind)&&p.kind===l.kind));return edit?{...l,price:edit.price}:l;});
    if (markPrice && Date.now() - markPrice.at <= markPriceMaxAge) levels.push({ price: markPrice.price, label: 'MARCA', color: '#c8ced8' });
    lines.current = levels.map(level => view.candle.createPriceLine({ price: Number(level.price), title: '', color: level.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: false }));
    view.candle.applyOptions({ autoscaleInfoProvider: fitOrders ? original => {
      const info = original();
      if (!info || !levels.length) return info;
      return { ...info, priceRange: { minValue: Math.min(info.priceRange.minValue, ...levels.filter(l=>l.kind !== 'LIQ').map(l=>Number(l.price))), maxValue: Math.max(info.priceRange.maxValue, ...levels.filter(l=>l.kind !== 'LIQ').map(l=>Number(l.price))) } };
    } : undefined });
  }, [position, visualOrder, markPrice, markPriceMaxAge, fitOrders, prefs.volume, prefs.rsi, prefs.stochastic, viewKey]);

  async function older() {
    if (olderBusy || !candles.length || end) return;
    following.current=false;
    const controller = new AbortController(); historyRequest.current = controller;
    setOlderBusy(true);
    const oldest = candles[0].time;
    const range = api.current?.chart.timeScale().getVisibleRange();
    try {
      const rows = await loadCandles(symbol, prefs.interval, controller.signal, oldest * 1000 - 1);
      if (controller.signal.aborted) return;
      setEnd(rows.length < 500);
      setCandles(current => mergeCandles(rows, current));
      // Restore by time rather than logical index when prepending history.
      requestAnimationFrame(() => { if (!controller.signal.aborted && range) api.current?.chart.timeScale().setVisibleRange(range); });
    } catch (error) { if (!controller.signal.aborted) setStatus('No se pudo cargar más historial'); }
    finally { if (!controller.signal.aborted) setOlderBusy(false); }
  }
  const shown = hover || candles[candles.length - 1];
  return <>
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'nowrap', overflowX: 'auto', whiteSpace: 'nowrap', minHeight: 24, '& button': { flexShrink: 0, fontSize: 10, py: 0 }, '& .MuiTypography-root': { fontSize: 10 } }}>
      <Typography variant="caption" color="text.secondary">Marca {markPrice && Date.now() - markPrice.at <= markPriceMaxAge ? price(markPrice.price) : 'sin dato reciente'}</Typography>
      <Typography variant="caption" color={status === 'En vivo' ? 'success.main' : 'warning.main'} role="status">{status}</Typography>
      {shown && <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums' }}>{new Date(shown.time * 1000).toLocaleString('es-AR')} · A {price(shown.open)} · Máx {price(shown.high)} · Mín {price(shown.low)} · C {price(shown.close)}</Typography>}
      <Button size="small" disabled={olderBusy || !candles.length || end} onClick={older}>{olderBusy ? 'Cargando…' : end ? 'Inicio del historial' : 'Más historial'}</Button>
      <Button size="small" onClick={() => latest()}>Última vela</Button>
      {position && <Button size="small" onClick={() => { setFitOrders(!fitOrders); api.current?.candle.priceScale().applyOptions({ autoScale: true }); }}>{fitOrders ? 'Ajustar a velas' : 'Ver todas las órdenes'}</Button>}
    </Box>
    <Box sx={{ position: 'relative',...(expanded?{flex:1,minHeight:180}:{}) }}>
      <Box ref={container} aria-label={`Velas japonesas de ${symbol}, ${prefs.interval}`} sx={{ cursor: 'crosshair', height: expanded?'100%':height || { xs: 380, lg: 'clamp(280px, 46vh, 560px)' }, width: '100%' }} />
      <ChartRuler api={api} enabled={ruler} onDone={onRulerDone} candles={candles} />
      {prefs.executions !== false && <ExecutionMarkers api={api} symbol={symbol} real={real} candles={candles} simulated={simulatedFills}/>}
      <SimulationOverlay api={api} symbol={symbol}/>
      <ChartOrders onVisualPrice={setVisualOrder} real={real} readOnly={readOnly} currentPrice={candles[candles.length - 1]?.close} api={api} position={position} onEdit={onEditOrder} onClose={onClosePosition} live={status === 'En vivo'} />
    </Box>
  </>;
}

export default function CandleChart(props) {
  const [prefs, setPrefs] = useState(readPreferences), [configure, setConfigure] = useState(false), [ruler, setRuler] = useState(false);
  const [chartSettings, setChartSettings] = useState(false);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* Chart remains usable without persistence. */ } }, [prefs]);
  const change = React.useCallback((key, value) => setPrefs(old => normalizeOscillators({ ...old, [key]: value })),[]);
  return <ChartFrame title={'Operar · '+props.symbol}>{({expanded,control})=><Box sx={{ minWidth: 0,...(expanded?{height:'100%',display:'flex',flexDirection:'column'}:{}) }}>
    <Box sx={{ flexShrink:0, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', minHeight: 38, '& > *': { flexShrink: 0 } }}>
      {control}
      {props.showSymbol && <Typography variant="h6" fontWeight={800} sx={{ mr: 1 }}><PairLabel symbol={props.symbol}/></Typography>}
      <TextField select size="small" label="Temporalidad" value={prefs.interval} onChange={e => change('interval', e.target.value)} sx={{ minWidth: 85, '& .MuiSelect-select': { py: .5, fontSize: 12 } }}>
        {INTERVALS.map(interval => <MenuItem key={interval} value={interval}>{interval === '1M' ? '1 mes' : interval}</MenuItem>)}
      </TextField>
      {[['volume', 'Volumen'], ['rsi', 'RSI'], ['stochastic', 'Estocástico']].map(([key, label]) => <FormControlLabel key={key} sx={{ mr: 0, '& .MuiCheckbox-root': { p: .5 } }} control={<Checkbox size="small" checked={!!prefs[key]} onChange={e => change(key, e.target.checked)} />} label={<Typography variant="caption">{label}</Typography>} />)}
      <Button size="small" aria-pressed={ruler} variant={ruler ? 'contained' : 'text'} onClick={() => setRuler(!ruler)} title="Clic inicial, mové el mouse y clic final. Clic derecho o Escape cancela.">Regla</Button>
      <Button size="small" onClick={() => setConfigure(!configure)}>Parámetros</Button>
      <IconButton size="small" aria-label="Configuración del gráfico" onClick={() => setChartSettings(true)}><SettingsOutlinedIcon fontSize="small"/></IconButton>
      {props.quote && <Box sx={{ ml: 'auto', display: 'flex', gap: 1, alignItems: 'center', whiteSpace: 'nowrap' }}>
        <Typography variant="caption">Vol. 24 h: {Number.isFinite(Number(props.quote.volume24h)) ? (Number(props.quote.volume24h) / 1000000).toLocaleString('es-AR', { maximumFractionDigits: 0 }) + ' M USDT' : '—'}</Typography>
        <Typography variant="body2">{price(props.quote.price)}</Typography>
        <Typography variant="caption" color={props.quote.change24h >= 0 ? 'success.main' : 'error.main'}>{props.quote.change24h >= 0 ? '+' : ''}{Number(props.quote.change24h).toFixed(2)}% 24h</Typography>
      </Box>}
    </Box>
    {configure && <Box sx={{ display: 'flex', gap: 1, py: 1, flexWrap: 'wrap' }}>
      <OscillatorSettings prefs={prefs} onChange={change}/>
    </Box>}
    <MovableDialog open={chartSettings} onClose={() => setChartSettings(false)}>
      <DialogTitle>Configuración del gráfico</DialogTitle>
      <DialogContent><FormControlLabel control={<Switch checked={prefs.executions !== false} onChange={e => change('executions', e.target.checked)}/>} label="Mostrar flechas de ejecuciones"/><Typography variant="body2">Ocultarlas conserva el registro de las ejecuciones.</Typography></DialogContent>
      <DialogActions><Button onClick={() => setChartSettings(false)}>Cerrar</Button></DialogActions>
    </MovableDialog>
    <ChartCanvas key={`${props.symbol}-${prefs.interval}`} {...props} expanded={expanded} prefs={prefs} onPreferences={change} ruler={ruler} onRulerDone={() => setRuler(false)} />
    <Typography variant="caption" color="text.secondary">Velas de operaciones · Binance Futures · Gráficos con TradingView Lightweight Charts™</Typography>
  </Box>}</ChartFrame>;
}


