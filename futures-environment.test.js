const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveEnvironment } = require('./futures-environment');
const { createFuturesClient, createDemoClient } = require('./binance-demo');
test('environment is explicit, frozen, fixed-host and defaults to demo', () => {
  const demo = resolveEnvironment();
  assert.equal(demo.environment, 'DEMO'); assert.ok(Object.isFrozen(demo));
  const real = resolveEnvironment({ FUTURASIGNALS_ENVIRONMENT: 'REAL', FUTURASIGNALS_HOST: 'https://example.com' });
  assert.equal(real.restURL, 'https://fapi.binance.com');
  assert.notEqual(real.keyVariable, demo.keyVariable);
  assert.notEqual(real.journalName, demo.journalName);
  assert.throws(() => resolveEnvironment({ FUTURASIGNALS_ENVIRONMENT: 'real' }));
  assert.throws(() => resolveEnvironment({ FUTURASIGNALS_ENVIRONMENT: 'https://example.com' }));
});
test('client signs for selected host and never switches host on failure', async () => {
  for (const environment of ['DEMO', 'REAL']) {
    const urls = [];
    const client = createFuturesClient({ environment, credentials: () => ({ apiKey: 'dummy', secret: 'dummy-secret' }),
      fetchImpl: async (url, options) => {
        urls.push(url); assert.equal(options.redirect, 'error');
        if (url.includes('/time')) return { ok: true, json: async () => ({ serverTime: 1000 }) };
        throw Error('connection failed');
      } });
    await assert.rejects(client.signed('/fapi/v1/order', { symbol: 'BTCUSDT' }, 'POST'), /conectar/);
    assert.equal(urls.length, 2);
    assert.ok(urls.every(url => new URL(url).origin === resolveEnvironment({ FUTURASIGNALS_ENVIRONMENT: environment }).restURL));
  }
});
test('legacy demo constructor cannot be promoted by options', () => {
  assert.equal(createDemoClient({ environment: 'REAL', credentials: () => ({}) }).environment, 'DEMO');
});
test('REAL market entry and reduce-only exit use production host with mocked HTTP only', async () => {
  const { createDemoOrders } = require('./demo-orders');
  const calls = []; let position = null, pending = null;
  const client = createFuturesClient({ environment: 'REAL', credentials: () => ({ apiKey: 'real-dummy', secret: 'dummy-secret' }),
    fetchImpl: async (address, options) => {
      const url = new URL(address); const params = Object.fromEntries(url.searchParams);
      assert.equal(url.origin, 'https://fapi.binance.com');
      calls.push({ path: url.pathname, method: options.method, params });
      let value;
      switch (url.pathname) {
        case '/fapi/v1/time': value = { serverTime: 1000 }; break;
        case '/fapi/v1/positionSide/dual': value = { dualSidePosition: false }; break;
        case '/fapi/v1/multiAssetsMargin': value = { multiAssetsMargin: false }; break;
        case '/fapi/v1/openOrders': case '/fapi/v1/openAlgoOrders': value = []; break;
        case '/fapi/v3/account': value = { assets: [{ asset: 'USDT', availableBalance: '500' }] }; break;
        case '/fapi/v3/positionRisk': value = position ? [position] : []; break;
        case '/fapi/v1/exchangeInfo': value = { symbols: [{ symbol: 'BTCUSDT', status: 'TRADING', contractType: 'PERPETUAL', quoteAsset: 'USDT',
          filters: [{ filterType: 'LOT_SIZE', minQty: '0.001', maxQty: '10', stepSize: '0.001' }] }] }; break;
        case '/fapi/v1/premiumIndex': value = { markPrice: '100' }; break;
        case '/fapi/v1/symbolConfig': value = [{ symbol: 'BTCUSDT', marginType: 'CROSSED', leverage: 10, maxNotionalValue: '10000' }]; break;
        case '/fapi/v1/commissionRate': value = { symbol: 'BTCUSDT', takerCommissionRate: '0.0004' }; break;
        case '/fapi/v1/order':
          assert.equal(options.method, 'POST'); assert.ok(pending);
          assert.equal(options.headers['X-MBX-APIKEY'], 'real-dummy');
          value = { symbol: params.symbol, clientOrderId: params.newClientOrderId,side:params.side,type:params.type,reduceOnly:params.reduceOnly==='true',origQty:params.quantity, status: 'FILLED', executedQty: params.quantity };
          position = params.reduceOnly === 'true' ? null : { symbol: params.symbol, positionSide: 'BOTH', positionAmt: params.quantity, entryPrice: '100' };
          break;
        default: assert.fail(url.pathname);
      }
      return { ok: true, status: 200, json: async () => value };
    } });
  const orders = createDemoOrders({ client, journal: { get: () => pending, set: value => { pending = value; } } });
  const input = { symbol: 'BTCUSDT', side: 'BUY', action: 'OPEN', quantity: '0.01', environment: 'DEMO', host: 'https://example.com' };
  await orders.preview(input);
  assert.equal(calls.filter(c => c.method === 'POST').length, 0);
  assert.equal((await orders.submit(input)).status, 'FILLED');
  assert.equal((await client.snapshot()).environment, 'REAL');
  assert.equal((await orders.submit({ symbol: 'BTCUSDT', action: 'CLOSE' })).status, 'FILLED');
  const posts = calls.filter(c => c.method === 'POST');
  assert.equal(posts.length, 2); assert.equal(posts[1].params.reduceOnly, 'true');
  assert.equal(posts[1].params.side, 'SELL'); assert.equal(pending, null);
});
