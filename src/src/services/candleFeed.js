import binance from './binanceService';

export const INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M'];

export function parseCandle(row) {
  const c = Array.isArray(row)
    ? { time: Number(row[0]) / 1000, open: +row[1], high: +row[2], low: +row[3], close: +row[4], volume: +row[5] }
    : { time: Number(row.t) / 1000, open: +row.o, high: +row.h, low: +row.l, close: +row.c, volume: +row.v };
  if (!Object.values(c).every(Number.isFinite) || !Number.isInteger(c.time) || c.time <= 0 ||
      c.low <= 0 || c.volume < 0 || c.high < Math.max(c.open, c.close) || c.low > Math.min(c.open, c.close)) return null;
  return c;
}

export function mergeCandles(previous, incoming) {
  const map = new Map(previous.map(c => [c.time, c]));
  incoming.forEach(c => { if (c) map.set(c.time, c); });
  return [...map.values()].sort((a, b) => a.time - b.time);
}

export async function loadCandles(symbol, interval, signal, endTime) {
  if (!/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol) || !INTERVALS.includes(interval)) throw new Error('Par o temporalidad inválidos');
  const query = new URLSearchParams({ symbol, interval, limit: '500' });
  if (endTime !== undefined) query.set('endTime', String(endTime));
  const rows = await binance.json('/fapi/v1/klines?' + query, signal);
  if (!Array.isArray(rows)) throw new Error('Historial de velas no disponible');
  return mergeCandles([], rows.map(parseCandle));
}

// A new snapshot on every connection repairs gaps; stream updates received
// during the request win over the snapshot's still-forming last candle.
export function subscribeCandles(symbol, interval, { onData, onStatus }, deps = {}) {
  const load = deps.load || loadCandles;
  const makeSocket = deps.makeSocket || (url => new WebSocket(url));
  let stopped = false, socket, controller, retry, watchdog, attempt = 0;
  function connect() {
    if (stopped) return;
    let ready = false, buffer = [], lastEvent = Date.now(), connected = false;
    onStatus('Conectando…');
    controller = new AbortController();
    socket = makeSocket(`wss://fstream.binance.com/market/ws/${encodeURIComponent(symbol.toLowerCase())}@kline_${interval}`);
    const current = socket;
    const reconnect = (delay = Math.min(30000, 1000 * 2 ** attempt++)) => {
      if (stopped || current !== socket) return;
      current.onclose = null; current.onerror = null; current.onmessage = null; current.onopen = null;
      controller.abort(); current.close(); clearInterval(watchdog);
      onStatus('Sin conexión · reintentando');
      retry = setTimeout(connect, delay);
    };
    const fetchSnapshot = async () => {


      onStatus('Cargando velas…');
      try {
        const history = await load(symbol, interval, controller.signal);
        if (stopped || current !== socket || controller.signal.aborted) return;
        onData(mergeCandles(history, buffer), true);
        buffer = []; ready = true; attempt = 0;
        onStatus(connected ? 'En vivo' : 'Conectando…');
      } catch (error) {
        if (!stopped && current === socket && !controller.signal.aborted) reconnect(Math.max(2000, error.retryAfterMs || 0));
      }
    };
    const snapshot = fetchSnapshot();
    current.onopen = () => { connected = true; if (ready) onStatus('En vivo'); return snapshot; };
    current.onmessage = event => {
      if (stopped || current !== socket) return;
      try {
        const message = JSON.parse(event.data);
        if (message.s !== symbol || message.k?.i !== interval) return;
        const candle = parseCandle(message.k);
        if (!candle) return;
        lastEvent = Date.now();
        if (ready) { onData([candle], false); onStatus('En vivo'); }
        else buffer = mergeCandles(buffer, [candle]);
      } catch { /* Ignore malformed packets, never invent a candle. */ }
    };
    current.onclose = () => reconnect();
    current.onerror = () => reconnect();
    watchdog = setInterval(() => { if (Date.now() - lastEvent > 20000) reconnect(); }, 5000);
  }
  connect();
  return () => {
    stopped = true; clearTimeout(retry); clearInterval(watchdog); controller?.abort();
    if (socket) { socket.onclose = null; socket.onerror = null; socket.onmessage = null; socket.onopen = null; socket.close(); }
  };
}


