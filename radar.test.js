const test = require('node:test');
const assert = require('node:assert/strict');
const { MIN, DAY, classify, mergeAnnouncement, discover, measures, due, recordTrade } = require('./radar-engine');
const t = Date.parse('2026-10-25T08:15:00Z');
const base = {
  id: 'item',
  revision: 'abc',
  title: 'Binance Futures Will Launch PREDICTUSDT Perpetual Contract Pre-Market Trading',
  body: 'PREDICTUSDT starting at 2026-10-25 08:15 (UTC) with up to 5x leverage.',
  publishDate: t - 70 * MIN,
};
const blank = () => ({ news: {}, events: {} });
test('RADAR distinguishes Pre-Market and Spot from unrelated listings and tick changes', () => {
  const e = classify(base).events[0];
  assert.equal(e.kind, 'Pre-Market');
  assert.equal(e.at, t);
  assert.equal(e.leverage, 5);
  const spot = classify({
    ...base,
    title: 'Binance Will List Predict (PREDICT) with Seed Tag Applied',
    body: 'Open trading for the following spot trading pairs at 2026-10-30 10:00 (UTC). PREDICT/USDT, PREDICT/USDC. Withdrawals will open at 2026-10-31 10:00 (UTC).',
  });
  assert.equal(spot.events.length, 1);
  assert.equal(spot.events[0].at, Date.parse('2026-10-30T10:00Z'));
  assert.equal(spot.kind, 'Spot');
  assert.equal(
    classify({ ...base, title: 'Binance Futures Will Launch TradFi Perpetual Contracts', body: 'TSMCUSDT' })
      .events[0].launch,
    false,
  );
  assert.equal(
    classify({ ...base, title: 'Updates on Tick Size for Multiple Perpetual Contracts' }).kind,
    'Precisión',
  );
  assert.equal(classify({ ...base, title: 'Binance Adds New Trading Pairs' }).events[0].launch, false);
});
test('RADAR links times to contracts and separates new order restrictions from settlement', () => {
  const events = classify({
    ...base,
    title: 'Binance Futures Will Delist Multiple Perpetual Contracts',
    body: '2026-12-16 11:30 (UTC): PNUTUSDT and PNUTUSDC\n2026-12-17 09:00 (UTC): LYNUSDT and GUAUSDT\nUsers are not allowed to open new non-reduce only orders starting from 2026-12-15 11:15 (UTC).',
  }).events;
  assert.equal(events.length, 4);
  assert.equal(events[3].at, Date.parse('2026-12-17T09:00Z'));
  assert.equal(events[0].restricted, Date.parse('2026-12-15T11:15Z'));
});
test('RADAR deduplicates contract catalog, announcement and postponement', () => {
  const data = blank(),
    s = {
      symbol: 'PREDICTUSDT',
      underlyingType: 'COIN',
      onboardDate: t,
      status: 'TRADING',
      contractType: 'PERPETUAL',
    };
  discover(data, [s, { ...s, symbol: 'TSMCUSDT', underlyingType: 'EQUITY' }], t);
  mergeAnnouncement(data, base, t);
  assert.equal(Object.keys(data.events).length, 1);
  assert.deepEqual(mergeAnnouncement(data, base, t), []);
  const [e] = mergeAnnouncement(
    data,
    {
      ...base,
      id: 'next',
      title: 'Binance Futures Will Postpone the Launch of PREDICTUSDT',
      body: 'New time to be confirmed.',
    },
    t,
  );
  assert.equal(e.change, 'Aplazado');
  assert.equal(e.at, null);
  assert.equal(Object.keys(data.events).length, 1);
});
test('RADAR does not replay expired reminders or notify when the notice arrives under two hours', () => {
  const cfg = { hours: 2, minutes: 15 },
    e = { launch: true, at: t, received: t - 70 * MIN };
  assert.deepEqual(due(e, e.received, cfg), []);
  assert.deepEqual(due(e, t - 15 * MIN, cfg), ['before15']);
  assert.deepEqual(due({ ...e, cancelled: true }, t - MIN, cfg), []);
  assert.deepEqual(due(e, t - 35 * 1000, cfg), []);
});
test('RADAR calculates aligned complete windows with conservative drawdown and excludes gaps', () => {
  const rows = Array.from({ length: 1440 }, (_, i) => [t + i * MIN, 1, 1.5, 0.7, 1, 12, t + (i + 1) * MIN - 1, 3]);
  rows[1439].splice(2, 3, 2, 0.1, 1.8);
  const stats = measures(rows, t);
  assert.equal(stats[1440].up, 100);
  assert.ok(Math.abs(stats[1440].pull + 10) < 1e-6);
  assert.equal(stats[1440].peak, t + DAY - MIN);
  rows.splice(5, 1);
  const incomplete = measures(rows, t);
  assert.equal(incomplete[5].volume, 60);
  assert.equal(incomplete[15], undefined);
  assert.equal(incomplete[1440], undefined);
});
test('RADAR aggregate trades do not duplicate volume and preserve receive times', () => {
  const e = { at: t },
    d = { a: 2, T: t + 300, p: '2', q: '3', m: false };
  assert.equal(recordTrade(e, d, t + 400), true);
  assert.equal(recordTrade(e, d, t + 401), false);
  assert.equal(e.seconds[0][5], 6);
  assert.equal(e.receipt, t + 400);
  assert.equal(e.observed, t + 300);
  recordTrade(e, { ...d, a: 5, T: t + 5000 }, t + 5050);
  assert.equal(e.gap, true);
});
