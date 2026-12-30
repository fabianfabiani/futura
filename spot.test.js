'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { identify } = require('./account-recovery');
const { createSpotClient } = require('./spot-client');
const { createSpot, initial, configOf, finish } = require('./spot-service');
const { defaults, interval, indicator, scan, orderPlan } = require('./spot-market');
const { money } = require('./capital');
const symbol = 'BTCUSDT',
  start = interval * 2000000;
const info = {
  symbol,
  status: 'TRADING',
  quoteAsset: 'USDT',
  isSpotTradingAllowed: true,
  orderTypes: ['LIMIT'],
  filters: [
    { filterType: 'LOT_SIZE', stepSize: '0.001', minQty: '0.001', maxQty: '1000' },
    { filterType: 'PRICE_FILTER', tickSize: '0.01', minPrice: '0.01', maxPrice: '1000000' },
    { filterType: 'NOTIONAL', minNotional: '5', maxNotional: '100000' },
  ],
};
function candles(at) {
  const end = Math.floor(at / interval) * interval;
  return Array.from({ length: 22 }, (_, i) => [
    end + (i - 21) * interval,
    '99',
    0,
    0,
    i === 21 ? '1' : '100',
    0,
    end + (i - 20) * interval - 1,
    i === 20 ? '250' : '100',
  ]);
}
const ticker = (at) => ({
  symbol,
  highPrice: '120',
  lastPrice: '100',
  priceChangePercent: '-2',
  quoteVolume: '12000000',
  closeTime: at,
});
const config = { ...initial().config, amount: '10', limit: '20', pairs: [symbol] };
function fill(p, part = false) {
  return {
    clientOrderId: p.clientId,
    orderId: '9999999999999999999',
    status: part ? 'EXPIRED' : 'FILLED',
    symbol,
    side: 'BUY',
    type: 'LIMIT',
    timeInForce: 'IOC',
    price: p.price,
    origQty: p.quantity,
    executedQty: part ? '0.025' : p.quantity,
    cummulativeQuoteQty: part ? '2.5' : '10',
  };
}
async function setup(real = true) {
  const owner = await identify({ accountIdentity: async () => ({ uid: 123 }) });
  const x = {
    scope: owner,
    uid: 123,
    now: start + 10000,
    posts: [],
    total: '25',
    free: '50',
    permission: true,
    price: '100',
    day: '-2',
  };
  const client = {
    sync: async () => x.now,
    serverNow: () => x.now,
    info: async () => ({ symbols: [info] }),
    tickers: async () => [{ ...ticker(x.now), priceChangePercent: x.day }],
    bars: async () => candles(x.now),
    account: async () => ({ uid: x.uid, canTrade: true, balances: [{ asset: 'USDT', free: x.free }] }),
    permissions: async () => ({ enableSpotAndMarginTrading: x.permission }),
    book: async () => ({ symbol, askPrice: x.price }),
    buy: async (p) => {
      assert.equal(x.cache.pending.clientId, p.clientId);
      x.posts.push(p);
      if (x.lost) throw Error('lost');
      return fill(p, x.partial);
    },
    lookup: async (p) => fill(p, x.partial),
  };
  const store = {
    get: (_, fallback) => x.cache || fallback,
    set: (_, v) => {
      x.cache = structuredClone(v);
    },
  };
  x.client = client;
  x.restart = async () => {
    x.s = createSpot({
      real,
      client,
      store,
      journal: { get: () => x.scope },
      capital: { snapshot: () => ({ account: owner.slice(-8), total: x.total, hold: x.hold }) },
      gate: { run: async (f) => f() },
      now: () => x.now,
    });
    await x.s.pulse(true);
  };
  await x.restart();
  x.save = (options = {}) =>
    x.s.save({
      account: owner.slice(-8),
      revision: x.s.snapshot().revision,
      config,
      confirm: true,
      ...options,
    });
  x.advance = async (n = interval) => {
    x.now += n;
    await x.s.pulse(true);
  };
  return x;
}
test('rebound and momentum use 21 consecutive closed candles and reject stale inputs', () => {
  const k = candles(start),
    t = ticker(start);
  assert.deepEqual(indicator(t, k, start, defaults).missing, []);
  assert.equal(indicator(t, k, start, defaults).relative, 2.5);
  const f = { ...defaults, mode: 'momentum' };
  assert.deepEqual(indicator(t, k, start, f).missing, ['Suba 24 h']);
  assert.deepEqual(indicator({ ...t, priceChangePercent: '6' }, k, start, f).missing, []);
  assert.throws(() => indicator(t, k.slice(1), start, f));
  assert.throws(() => indicator({ ...t, closeTime: start - 121000 }, k, start, f));
  assert.ok(indicator({ ...t, lastPrice: '99' }, k, start, f).missing.includes('Perdió el cierre'));
});
test('public search never authorizes trading, includes watchlist and excludes halted/derivative markets', async () => {
  const x = await setup();
  x.client.info = async () => ({
    symbols: [
      info,
      { ...info, status: 'BREAK', symbol: 'HALTUSDT' },
      { ...info, symbol: 'TESTUSDT', isSpotTradingAllowed: false },
    ],
  });
  const result = await x.s.explore({ filters: { ...defaults, minVolume: 100 }, pairs: [symbol] });
  assert.equal(result.universe, 1);
  assert.equal(result.rows[0].missing[0], 'Vol. 24 h');
  assert.equal(x.s.snapshot().enabled, false);
  assert.equal(x.posts.length, 0);
  await assert.rejects(x.s.explore({ filters: defaults, pairs: [] }));
});
test('validates pair list, limits, source, real environment, authorization and permissions', async () => {
  for (const c of [
    { pairs: [] },
    { pairs: ['BTCUSD'] },
    { amount: '0' },
    { limit: '1' },
    { tolerance: 6 },
    { source: 'other' },
    { filters: { ...defaults, move: 100 } },
  ])
    assert.throws(() => configOf({ ...config, ...c }));
  const demo = await setup(false);
  assert.throws(() => demo.s.snapshot());
  assert.equal(demo.posts.length, 0);
  const x = await setup();
  await assert.rejects(x.save({ confirm: false }));
  x.permission = false;
  await assert.rejects(x.save());
  x.permission = true;
  x.uid = 777;
  await assert.rejects(x.save());
  assert.equal(x.posts.length, 0);
});
test('new closes only, cool-down, durable cap, no orders while paused', async () => {
  const x = await setup();
  await x.save();
  await x.advance(30000);
  assert.equal(x.posts.length, 0);
  await x.advance();
  assert.equal(x.posts.length, 1);
  assert.equal(x.cache.spent.reserve, '10');
  await x.advance();
  assert.equal(x.posts.length, 1);
  await x.advance(24 * 3600000);
  assert.equal(x.posts.length, 2);
  await x.advance();
  assert.equal(x.cache.enabled, false);
  await assert.rejects(x.save());
  await x.restart();
  assert.equal(x.cache.spent.reserve, '20');
  assert.equal(x.posts.length, 2);
});
test('sources have separate running caps, free balance and reserve protection', async () => {
  const x = await setup();
  x.total = '0';
  x.hold = true;
  await x.save();
  await x.advance();
  assert.equal(x.posts.length, 0);
  await x.save({ pause: true });
  await x.save({ config: { ...config, source: 'spot', keep: '41', limit: '30' } });
  await x.advance();
  assert.equal(x.posts.length, 0);
  x.free = '51';
  await x.advance();
  assert.equal(x.posts.length, 1);
  assert.deepEqual(x.cache.spent, { reserve: '0', spot: '10' });
  await x.save({ pause: true });
  await x.advance(24 * 3600000);
  assert.equal(x.posts.length, 1);
  x.hold = false;
  x.total = '10';
  await x.save();
  await x.advance();
  assert.equal(x.posts.length, 2);
  assert.deepEqual(x.cache.limits, { reserve: '20', spot: '30' });
  assert.deepEqual(x.cache.spent, { reserve: '10', spot: '10' });
});
test('after network loss, reconcile a partial fill exactly once by client ID even while paused', async () => {
  const x = await setup();
  await x.save();
  x.lost = true;
  x.partial = true;
  await x.advance();
  assert.equal(x.posts.length, 1);
  assert.ok(x.cache.pending);
  assert.throws(() => finish(x.cache, { ...fill(x.cache.pending), clientOrderId: 'abc' }));
  await x.save({ pause: true });
  await x.restart();
  assert.equal(x.cache.history.length, 1);
  assert.equal(x.cache.spent.reserve, '2.5');
  assert.equal(x.cache.pending, null);
  await x.advance();
  assert.equal(x.posts.length, 1);
});
test('aborts on wrong UID, lost permission, stale quote, paused during preflight, lack of reserves or slippage', async () => {
  for (const change of [
    (x) => (x.uid = 8),
    (x) => (x.permission = false),
    (x) => (x.total = '9'),
    (x) => (x.price = '101'),
    (x) => (x.free = '9'),
    (x) =>
      (x.client.book = async () => {
        await x.save({ pause: true });
        return { symbol, askPrice: '100' };
      }),
    (x) =>
      (x.client.book = async () => {
        x.now += 40000;
        return { symbol, askPrice: '100' };
      }),
  ]) {
    const x = await setup();
    await x.save();
    change(x);
    await x.advance();
    assert.equal(x.posts.length, 0);
  }
});
test('one order even after concurrent pulses, never trade an unauthorized or unmatched signal', async () => {
  const x = await setup();
  await x.save({ config: { ...config, filters: { ...defaults, mode: 'momentum' } } });
  await x.advance();
  assert.equal(x.posts.length, 0);
  x.day = '8';
  x.now += interval;
  await Promise.all([x.s.pulse(true), x.s.pulse(true)]);
  assert.equal(x.posts.length, 1);
  await x.advance(30000);
  assert.equal(x.posts.length, 1);
});
test('USDT and lot rounding cannot round up or bypass price and notional filters', () => {
  const plan = (price, amount = '10') =>
    orderPlan({ symbol, close: '100' }, info, { symbol, askPrice: price }, money(amount), 0.5);
  assert.equal(plan('100.10').quantity, '0.099');
  assert.throws(() => plan('100.51'));
  assert.throws(() => plan('99'));
  assert.throws(() => plan('100', '4.99'));
  assert.throws(() => plan('100.005'));
});
test('dedicated Binance transport restricts side/type, keeps order identifiers exact, never retries a POST', async () => {
  const requests = [];
  let fail = false;
  const client = createSpotClient({
    real: true,
    credentials: () => ({ apiKey: 'test', secret: 'test' }),
    fetchImpl: async (url, init) => {
      const u = new URL(url);
      requests.push({ u, init });
      if (fail) throw Error('network');
      return {
        ok: true,
        text: async () =>
          u.pathname.endsWith('/time') ? '{"serverTime":1800000000000}' : '{"orderId":9999999999999999999}',
      };
    },
  });
  const p = { symbol, clientId: 'fsSpot' + 'a'.repeat(24), quantity: '0.1', price: '100', side: 'SELL' };
  await client.sync();
  assert.equal((await client.buy(p)).orderId, '9999999999999999999');
  await client.lookup(p);
  const q = requests[1].u;
  assert.equal(q.origin, 'https://api.binance.com');
  assert.equal(q.pathname, '/api/v3/order');
  assert.equal(q.searchParams.get('side'), 'BUY');
  assert.equal(q.searchParams.get('timeInForce'), 'IOC');
  assert.equal(requests[2].u.searchParams.get('origClientOrderId'), p.clientId);
  assert.throws(() => client.buy({ ...p, symbol: 'BTCBUSD' }));
  fail = true;
  await assert.rejects(client.buy(p));
  assert.equal(requests.length, 4);
});
