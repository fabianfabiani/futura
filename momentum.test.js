const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { createAutomaticTrading, validateAutomaticConfig } = require('./automatic-trading');
const { bookCheck, measure } = require('./momentum');
const { createStrategyTracker } = require('./strategy-tracker');
const now = 1800000000500,
  symbol = 'BTCUSDT';
const rows = () =>
  Array.from({ length: 65 }, (_, i) => {
    const t = now - 500 - (64 - i) * 60000,
      v = i >= 60 ? 300 : 100;
    return [t, 0, 105, 0, 0, 0, t + 59999, v, 0, 0, v * 0.65];
  });
const book = () => ({ T: now, bids: [['109.9', '10']], asks: [['110.1', '10']] });
function data() {
  const base = {
    entryType: 'MARKET',
    firstPricePercent: 0,
    maxOpenPositions: 3,
    leverage: 10,
    marginType: 'CROSSED',
    budget: { unit: 'USDT', amount: '100' },
    protection: { tpPercent: '1', slPercent: '10' },
  };
  const reversal = {
    id: 'r',
    enabled: true,
    direction: 'UP',
    threshold: 5,
    windowMinutes: 5,
    minPrice: 0,
    minVolume: 0,
  };
  const p = {
    ...reversal,
    id: 'm',
    threshold: 10,
    maxVolume: 15000000,
    limit: 1,
    blockAfterClose: true,
    skipDefense: true,
    momentum: { rvol: 2, buyShare: 55, slippage: 0.5, expiry: 8, breakout: true },
    strategy: { ...base, leverage: 2, marginType: 'ISOLATED', budget: { unit: 'PERCENT', amount: '1' } },
  };
  const config = { ...base, profiles: [reversal, p] };
  const alert = {
    symbol,
    type: 'LONG',
    exchangeTime: now,
    timestamp: now,
    profileId: 'm',
    id: 'a',
    change: 10,
    price: 110,
    volume24h: 12000000,
  };
  const client = {
    serverNow: () => now,
    environment: 'REAL',
    snapshot: async () => ({ positions: [], assets: [{ asset: 'USDT' }] }),
    signed: async (path) => (path.endsWith('/dual') ? { dualSidePosition: false } : { multiAssetsMargin: false }),
    momentumBars: async () => rows(),
    dayTicker: async () => ({ symbol, lastPrice: '110', quoteVolume: '12000000' }),
    momentumBook: async () => book(),
  };
  const calls = [],
    orders = {
      executeAutomatic: async (c, s, check) => {
        check();
        await s.checkMarket?.(1);
        calls.push({ c, s });
        return { entry: { id: 'abc' } };
      },
    };
  const engine = createAutomaticTrading({
    client,
    orders,
    now: () => now,
    store: { get: () => [], set: () => {} },
  });
  return { config, p, alert, engine, client, calls };
}
test('Momentum reserves before the lower reversal threshold and only sends BUY with profile sizing', async () => {
  const { engine, config, alert, calls } = data(),
    { token } = await engine.arm(config);
  await assert.rejects(
    engine.signal({ token, alert: { ...alert, change: 5, type: 'SHORT', profileId: 'r', id: 'other' } }),
    /reservado/,
  );
  await assert.rejects(engine.signal({ token, alert: { ...alert, type: 'SHORT', id: 'unexpected' } }), /perfil/);
  const result = await engine.signal({ token, alert });
  assert.equal(result.status, 'DONE', result.message);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].s.side, 'BUY');
  assert.equal(calls[0].c.leverage, 2);
  assert.equal(calls[0].c.budget.amount, '1');
  assert.equal(calls[0].s.alertProfile.block, true);
});
test('Momentum rejects stale, low volume, weak buying, failed breakout, price drift or insufficient depth', async () => {
  for (const key of ['stale', 'rvol', 'buyShare', 'breakout', 'price', 'depth', 'gap']) {
    const { engine, client, p, config, alert, calls } = data();
    if (key === 'stale') alert.exchangeTime -= 9000;
    if (key === 'price') client.dayTicker = async () => ({ symbol, lastPrice: '112', quoteVolume: '12000000' });
    if (key === 'rvol') p.momentum.rvol = 4;
    if (key === 'buyShare') p.momentum.buyShare = 80;
    if (key === 'breakout')
      client.momentumBars = async () => {
        const r = rows();
        r.at(-2)[2] = 111;
        return r;
      };
    if (key === 'depth') client.momentumBook = async () => ({ ...book(), asks: [[110.1, 0.1]] });
    if (key === 'gap') client.momentumBars = async () => rows().slice(1);
    const { token } = await engine.arm(config);
    if (key === 'stale') await assert.rejects(engine.signal({ token, alert }), /venció/);
    else assert.equal((await engine.signal({ token, alert })).status, 'SKIPPED', key);
    assert.equal(calls.length, 0);
  }
});
test('No automático, constraints and stale quotes override even explicit Momentum lists', async () => {
  const { engine, p, alert, config } = data();
  config.noAutomatic = [symbol];
  p.momentum.watchSymbols = symbol;
  const { token } = await engine.arm(config);
  await assert.rejects(engine.signal({ token, alert }), /No automático/);
  assert.throws(() => bookCheck({ ...book(), T: now - 3000 }, p, alert, { high: 105 }, 1, now));
  assert.deepEqual(measure(rows(), 5, now), { rvol: 3, buyShare: 65, high: 105 });
  p.strategy.protection.slEnabled = false;
  assert.throws(() => validateAutomaticConfig(config));
});
test('Account scoped blocks survive restart, ignore partial reductions, require explicit unlock and reject delayed alerts', () => {
  let time = now,
    key = 'account';
  const disk = {};
  const init = () =>
    createStrategyTracker({
      store: { get: (k) => disk[k], set: (k, v) => (disk[k] = structuredClone(v)) },
      scope: () => key,
      now: () => time,
    });
  let tracker = init();
  const profile = { id: 'p', name: 'Long', limit: 1, block: true, skipDefense: true };
  const signal = { timestamp: time, symbol };
  const entry = { symbol, alertProfile: profile, action: 'OPEN', id: 'x', orderId: 100, executedQty: '0' };
  tracker.record(entry);
  tracker.guard(profile, signal);
  entry.executedQty = '1';
  tracker.record(entry);
  tracker.record(entry);
  assert.equal(tracker.skipDefense(symbol), true);
  assert.throws(() => tracker.guard(profile, { ...signal, symbol: 'ETHUSDT' }), /Máximo/);
  tracker.sync([{ symbol, quantity: '.1' }]);
  assert.deepEqual(tracker.view().blocked, {});
  tracker.sync([]);
  time += 1500;
  tracker.sync([{ symbol, quantity: '.1' }]);
  assert.deepEqual(tracker.view().blocked, {});
  tracker.sync([]);
  time += 2000;
  tracker.sync([]);
  tracker = init();
  assert.equal(tracker.view({ details: true }).links.length, 1);
  assert.throws(() => tracker.guard({}, signal), /No automático/);
  key = 'other';
  tracker.guard({}, signal);
  key = 'account';
  assert.throws(() => tracker.release({ symbol, token: 'old' }));
  tracker.release({ symbol, token: 'x' });
  assert.throws(() => tracker.guard({}, signal));
  tracker.guard({}, { ...signal, timestamp: time + 1 });
});
