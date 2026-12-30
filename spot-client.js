'use strict';
const { createHmac } = require('node:crypto');
const pairPattern = /^[A-Z0-9]{1,20}USDT$/;
function symbolOf(symbol) {
  if (typeof symbol !== 'string' || !pairPattern.test(symbol)) throw Error('Par Spot USDT inválido.');
  return symbol;
}
// Isolated rate limit and network path. No arbitrary endpoint, side or order type from IPC.
function createSpotClient({ real, credentials, fetchImpl = globalThis.fetch, now = Date.now }) {
  let blocked = 0,
    clock = 0,
    local = 0;
  const serverNow = () => clock + now() - local;
  async function call(path, values = {}, auth = false, method = 'GET') {
    if (!real) throw Error('Spot requiere la aplicación REAL.');
    if (now() < blocked)
      throw Object.assign(Error('Esperando el límite de consultas de Spot.'), { rejected: true });
    const qs = new URLSearchParams(values),
      headers = {};
    if (auth) {
      const { apiKey, secret } = credentials();
      if (!apiKey || !secret || !clock || now() < local || now() - local > 60000)
        throw Object.assign(Error('Sin credenciales u hora verificadas.'), { rejected: true });
      headers['X-MBX-APIKEY'] = apiKey;
      qs.set('timestamp', String(serverNow()));
      qs.set('recvWindow', '5000');
      qs.set('signature', createHmac('sha256', secret).update(qs.toString()).digest('hex'));
    }
    let response, d;
    try {
      response = await fetchImpl('https://api.binance.com' + path + (qs.size ? '?' + qs : ''), {
        method,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
      });
      if ([418, 429].includes(response.status))
        blocked = now() + Math.max(60, Number(response.headers?.get('retry-after')) || 120) * 1000;
      d = JSON.parse((await response.text()).replace(/("orderId"\s*:\s*)(\d+)(?=\s*[,}])/g, '$1"$2"'));
    } catch {
      throw Error('Sin respuesta verificable de Binance Spot.');
    }
    if (!response.ok) {
      const code = Number(d?.code);
      const e = Error(
        'Binance Spot rechazó la consulta u orden (' +
          (Number.isInteger(code) ? code : response.status) +
          ').',
      );
      e.rejected =
        response.status >= 400 &&
        response.status < 500 &&
        ([-1013, -1021, -1022, -1100, -1102, -1111, -1121, -2014, -2015].includes(code) ||
          (code === -2010 && /insufficient balance|not permitted|market is closed/i.test(d?.msg)));
      throw e;
    }
    return d;
  }
  async function sync() {
    const t = now(),
      data = await call('/api/v3/time');
    if (!Number.isSafeInteger(data.serverTime) || now() - t > 4000 || now() < t)
      throw Error('No se pudo verificar la hora Spot.');
    clock = data.serverTime;
    local = now();
    return clock;
  }
  return {
    sync,
    serverNow,
    info: (symbol) =>
      call(
        '/api/v3/exchangeInfo',
        symbol
          ? { symbol: symbolOf(symbol) }
          : { permissions: 'SPOT', symbolStatus: 'TRADING', showPermissionSets: 'false' },
      ),
    tickers: () => call('/api/v3/ticker/24hr'),
    bars: (symbol) => call('/api/v3/klines', { symbol: symbolOf(symbol), interval: '15m', limit: 22 }),
    book: (symbol) => call('/api/v3/ticker/bookTicker', { symbol: symbolOf(symbol) }),
    account: () => call('/api/v3/account', { omitZeroBalances: 'true' }, true),
    permissions: () => call('/sapi/v1/account/apiRestrictions', {}, true),
    lookup: (p) => call('/api/v3/order', { symbol: symbolOf(p.symbol), origClientOrderId: p.clientId }, true),
    buy: (p) => {
      if (
        !/^fsSpot[a-f0-9]{24}$/.test(p.clientId) ||
        ![p.price, p.quantity].every(
          (v) => typeof v === 'string' && /^\d+(\.\d{1,8})?$/.test(v) && Number(v) > 0,
        )
      )
        throw Error('Orden Spot inválida.');
      return call(
        '/api/v3/order',
        {
          symbol: symbolOf(p.symbol),
          side: 'BUY',
          type: 'LIMIT',
          timeInForce: 'IOC',
          quantity: p.quantity,
          price: p.price,
          newClientOrderId: p.clientId,
          newOrderRespType: 'RESULT',
        },
        true,
        'POST',
      );
    },
  };
}
module.exports = { createSpotClient, symbolOf };
