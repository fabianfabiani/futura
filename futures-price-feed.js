const { resolveEnvironment } = require('./futures-environment');
function createPriceFeed({ environment, onPrice, WebSocketImpl, now = Date.now }) {
  resolveEnvironment({ FUTURASIGNALS_ENVIRONMENT: environment });
  const host = environment === 'REAL' ? 'wss://fstream.binance.com' : 'wss://demo-fstream.binance.com';
  let desired = [], socket = null, retryAt = 0, attempts = 0, openedAt = 0, lastWire = 0, stopped = false;
  let message = '', received = new Map();
  function disconnect() {
    const old = socket; socket = null;
    if (old) old.terminate();
  }
  function setSymbols(symbols) {
    if (stopped) return;
    const next = [...new Set(symbols)].sort();
    if (next.some(s => typeof s !== 'string' || !/^[\p{L}\p{N}]{1,40}USDT$/u.test(s))) throw Error('Par de precios inválido.');
    if (next.join(',') !== desired.join(',')) {
      desired = next; received = new Map(); disconnect(); retryAt = 0; attempts = 0;
    }
    if (!desired.length) { message = ''; return; }
    if (socket && desired.some(s => now() - (received.get(s)?.at || openedAt) > 15000)) {
      message = 'Flujo sin datos recientes; reconectando.'; disconnect(); retryAt = now() + 1000;
    }
    if (socket || now() < retryAt) return;
    const streams = desired.map(s => s.toLowerCase() + '@markPrice@1s').join('/');
    const ws = new WebSocketImpl(host + '/market/stream?streams=' + streams,
      { followRedirects: false, handshakeTimeout: 10000, maxPayload: 262144 });
    socket = ws; openedAt = now(); lastWire = 0; received = new Map();
    ws.on('message', raw => {
      if (socket !== ws) return;
      try {
        const data = JSON.parse(String(raw)).data;
        if (!data || data.e !== 'markPriceUpdate' || !desired.includes(data.s) ||
            (data.st !== undefined && data.st !== 1) || !/^\d+(\.\d{1,18})?$/.test(data.p) || !(Number(data.p) > 0) ||
            !Number.isSafeInteger(data.E) || now() - data.E > 5000 || data.E - now() > 1000 || data.E <= (received.get(data.s)?.eventTime || 0)) return;
        onPrice({ symbol: data.s, price: data.p, eventTime: data.E });
        received.set(data.s, { eventTime: data.E, at: now() }); lastWire = now(); attempts = 0; message = '';
      } catch { message = 'No se pudo procesar un dato de trailing. Revisá su estado.'; }
    });
    ws.on('error', () => { if (socket === ws) message = 'Flujo de precios desconectado; reintentando.'; });
    ws.on('unexpected-response', (_request, response) => {
      if (socket !== ws) return;
      retryAt = now() + ([418, 429, 451].includes(response.statusCode) ? 120000 : 30000);
      message = 'Binance rechazó la conexión de precios. Se volverá a consultar más tarde.';
      response.resume(); disconnect();
    });
    ws.on('close', () => {
      if (socket !== ws) return;
      socket = null; attempts++;
      retryAt = now() + Math.min(30000, 1000 * 2 ** Math.min(attempts, 5));
      message = 'Flujo de precios desconectado; reintentando.';
    });
  }
  return { setSymbols, stop: () => { stopped = true; disconnect(); },
    status: () => ({ environment, state: !desired.length ? 'IDLE' :
      socket && !message && desired.every(s => received.has(s) && now() - received.get(s).at <= 5000) ? 'LIVE' : 'STALE',
      message, symbols: desired, lastReceivedAt: lastWire }) };
}
module.exports = { createPriceFeed };
