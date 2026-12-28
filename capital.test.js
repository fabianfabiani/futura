const test = require('node:test'),
  assert = require('node:assert/strict');
const { createCapital } = require('./capital-service');
const { blank, defaults, amounts, money, verifyConfig, adjusted, sample } = require('./capital');
const { createFuturesClient } = require('./binance-demo');
const rows = [
  { key: 'general', base: 7, name: 'General' },
  { key: 'm', base: 5, name: 'Momentum' },
];
const acct = require('node:crypto').createHash('sha256').update('Binance:REAL:123').digest('hex');
test('capital retains hourly chart history during continuous use and dates the reserve at confirmation', () => {
  let s = blank();
  for (let i = 0; i <= 185; i++) {
    s = sample({ ...s, cursor: i * 60000, wallet: String(i) });
  }
  assert.deepEqual(s.samples.map((r) => r.wallet), ['0', '59', '119', '179', '185']);
  const at = s.cursor + 35000;
  s = sample({ ...s, expectedDebit: { at, amount: '10' }, total: '10', wallet: '175' });
  assert.deepEqual(s.samples.at(-1), { at, wallet: '175', total: '10' });
});
function setup() {
  let t = 1800000000000,
    cache;
  const x = {
    orders: [],
    positions: [],
    posted: [],
    receipts: [],
    ledger: [],
    balance: 15000,
    permission: true,
    uid: 123,
    scope: acct,
    issues: false,
  };
  const client = {
    serverNow: () => t,
    accountIdentity: async () => ({ uid: x.uid }),
    snapshot: async () => ({ positions: x.positions }),
    openOrders: async () => ({ orders: x.orders }),
    mutationVersion: () => 0,
    async signed(path, args, method) {
      if (path === '/fapi/v3/balance')
        return [
          {
            asset: 'USDT',
            balance: String(x.balance),
            availableBalance: String(x.balance),
            maxWithdrawAmount: String(x.limit ?? x.balance),
          },
        ];
      if (path === '/fapi/v1/income')
        return x.ledger.filter((r) => r.time >= args.startTime && r.time <= args.endTime);
      if (path === '/sapi/v1/account/apiRestrictions') return { permitsUniversalTransfer: x.permission };
      assert.equal(path, '/sapi/v1/asset/transfer');
      if (method !== 'POST') return { rows: x.receipts, total: x.receipts.length };
      assert.equal(cache.pending.amount, args.amount);
      x.posted.push(args);
      if (x.reject) throw Object.assign(Error('reject'), { definitiveRejection: true });
      const receipt = { ...args, status: 'CONFIRMED', tranId: String(x.posted.length), timestamp: t };
      x.add('TRANSFER', -Number(args.amount));
      if (!x.hide) x.receipts.push(receipt);
      if (x.lost) throw Error('network');
      return receipt;
    },
  };
  x.add = (incomeType, n, asset = 'USDT') => {
    if (asset === 'USDT') x.balance = Number((x.balance + n).toFixed(8));
    x.ledger.push({ asset, time: t + 1, tranId: x.ledger.length + 1, incomeType, income: String(n) });
  };
  x.idle = async () => {
    for (let i = 0; i < 15 && x.s.snapshot().busy; i++) await new Promise((r) => setImmediate(r));
    assert.equal(x.s.snapshot().busy, false);
  };
  x.tick = async (real = true) => {
    t += 70000;
    x.s.pulse({ real, strategies: rows });
    await x.idle();
  };
  x.load = () => {
    x.s = createCapital({
      client,
      orders: { isPriorityBusy: () => false, capitalTransfer: async (fn) => fn() },
      journal: {
        get: (k, d) => (k === 'accountIdentity' ? x.scope : k === 'pending' && x.issues ? { symbol: 'X' } : d),
      },
      gate: { run: async (fn) => fn() },
      store: {
        get: (key, d) => cache ?? d,
        set: (key, v) => {
          cache = structuredClone(v);
        },
      },
      now: () => t,
      real: true,
    });
  };
  x.load();
  x.save = async (extra = {}) => {
    const { account, version } = x.s.snapshot();
    x.s.save({
      account,
      version,
      config: { ...defaults, enabled: true },
      rates: [{ key: 'general', value: 7 }],
      confirm: true,
      ...extra,
    });
    await x.idle();
  };
  x.start = async () => {
    await x.tick();
    await x.save();
  };
  return x;
}
test('Capital starts off, requires confirmation and ignores SIM', async () => {
  const x = setup();
  await x.tick();
  assert.equal(x.s.snapshot().started, null);
  await assert.rejects(x.save({ confirm: false }), /Confirm/);
  await x.start();
  x.add('REALIZED_PNL', 750);
  await x.tick(false);
  assert.equal(x.posted.length, 0);
  await x.tick();
  assert.equal(x.posted.length, 1);
});
test('exact reserve after commissions and funding, independent of deposits, then loss recovery', async () => {
  const x = setup();
  await x.start();
  x.add('TRANSFER', 1000);
  x.add('REALIZED_PNL', 816);
  x.add('COMMISSION', -10);
  x.add('FUNDING_FEE', -6);
  await x.tick();
  assert.deepEqual(x.posted, [{ type: 'UMFUTURE_MAIN', asset: 'USDT', amount: '240' }]);
  const s = x.s.snapshot();
  assert.equal(s.total, '240');
  assert.equal(s.wallet, '16560');
  assert.equal(s.strategies[0].current, 6.9);
  assert.equal(s.strategies[1].current, 5);
  const config = { budget: { unit: 'PERCENT', amount: '7' } };
  assert.equal(x.s.adjust(config, { capitalKey: 'general' }).budget.amount, '6.9');
  assert.equal(x.s.adjust(config, { capitalKey: 'm' }), config);
  assert.equal(
    x.s.adjust({ budget: { unit: 'USDT', amount: '7' } }, { capitalKey: 'general' }).budget.amount,
    '7',
  );
  x.add('REALIZED_PNL', -1500);
  await x.tick();
  x.add('REALIZED_PNL', 1500);
  await x.tick();
  assert.equal(x.s.snapshot().net, '0');
  assert.equal(x.s.snapshot().goal, '828');
  assert.equal(x.posted.length, 1);
});
test('flat, no journal issues, permission, current available amount and owner are mandatory', async () => {
  for (const block of [
    { positions: [{}] },
    { orders: [{}] },
    { permission: false },
    { issues: true },
    { uid: 44 },
    { limit: 100 },
  ]) {
    const x = setup();
    await x.start();
    Object.assign(x, block);
    x.add('REALIZED_PNL', 750);
    await x.tick();
    assert.equal(x.posted.length, 0);
  }
});
test('recalculates when a flat account later has insufficient profit, manual override and floor persist on pause', async () => {
  const x = setup();
  await x.tick();
  await x.save({ rates: [{ key: 'm', value: 3.02 }], config: { ...defaults, enabled: true, strategies: ['m'] } });
  x.orders = [{}];
  x.add('REALIZED_PNL', 750);
  await x.tick();
  x.orders = [];
  x.add('REALIZED_PNL', -100);
  await x.tick();
  assert.equal(x.posted.length, 0);
  x.add('REALIZED_PNL', 100);
  await x.tick();
  await x.save({ pause: true });
  assert.equal(x.s.snapshot().strategies[1].current, 3);
  assert.equal(x.s.snapshot().strategies[0].current, 7);
});
test('unknown POST is never replayed, restart recovers one confirmed receipt', async () => {
  const x = setup();
  await x.start();
  x.hide = true;
  x.lost = true;
  x.add('REALIZED_PNL', 750);
  await x.tick();
  const p = x.s.snapshot().pending;
  assert.equal(p.amount, '225');
  assert.equal(x.s.snapshot().total, '0');
  x.load();
  await x.tick();
  assert.equal(x.posted.length, 1);
  assert.ok(x.s.snapshot().pending);
  x.receipts.push({ ...x.posted[0], status: 'CONFIRMED', timestamp: p.at, tranId: '1' });
  await x.tick();
  await x.tick();
  assert.equal(x.s.snapshot().base, '15525');
  assert.equal(x.s.snapshot().target, '16301.25');
  assert.equal(x.s.snapshot().history.length, 1);
  assert.equal(x.s.snapshot().total, '225');
  assert.equal(x.posted.length, 1);
});
test('external outflow from another PC, incomplete history, non-USDT fees, rejection all stop dispatch or replay', async () => {
  for (const issue of ['outflow', 'mismatch', 'fee', 'reject']) {
    const x = setup();
    await x.start();
    x.add('REALIZED_PNL', 900);
    if (issue === 'outflow') x.add('TRANSFER', -270);
    if (issue === 'mismatch') x.balance++;
    if (issue === 'fee') x.add('COMMISSION', -0.01, 'BNB');
    if (issue === 'reject') x.reject = true;
    await x.tick();
    await x.tick();
    assert.equal(x.posted.length, issue === 'reject' ? 1 : 0);
    assert.equal(x.s.snapshot().total, '0');
  }
});
test('no rounded-up payout and no change of manual strategy base', () => {
  assert.equal(amounts({ ...blank(), base: '15525', net: '776.25' }).share, money('232.875'));
  assert.throws(() => verifyConfig({ ...defaults, share: 101 }));
  const c = { budget: { unit: 'PERCENT', amount: '8' } };
  assert.equal(adjusted({ rates: [{ key: 'general', base: 7, value: 6.9 }] }, 'general', c), c);
});
test('wallet calls are USDT-only, real-only, retain exact IDs and never retry a POST', async () => {
  let count = 0;
  const create = (environment) =>
    createFuturesClient({
      environment,
      credentials: () => ({ apiKey: 'test', secret: 'test' }),
      fetchImpl: async (url, opts) => {
        if (url.endsWith('/time')) return { ok: true, json: async () => ({ serverTime: Date.now() }) };
        count++;
        assert.equal(new URL(url).origin, 'https://api.binance.com');
        if (opts.method === 'POST') throw Error('timeout');
        return { ok: true, text: async () => '{"tranId":987654321123456789}' };
      },
    });
  const path = '/sapi/v1/asset/transfer',
    params = { type: 'UMFUTURE_MAIN', asset: 'USDT', amount: '225' };
  const c = create('REAL');
  assert.throws(() => create('DEMO').signed(path, params, 'POST'));
  assert.throws(() => c.signed(path, { ...params, asset: 'BTC' }, 'POST'));
  assert.throws(() => c.signed(path, { ...params, type: 'MAIN_UMFUTURE' }, 'POST'));
  assert.equal((await c.signed(path, { type: params.type })).tranId, '987654321123456789');
  await assert.rejects(c.signed(path, params, 'POST'));
  assert.equal(count, 2);
});

test('new reference requires pausing, preserves confirmed losses and never transfers', async () => {
  const x = setup();
  await x.start();
  x.add('REALIZED_PNL', -100);
  await x.tick();
  const reset = () => {
    const { account, version } = x.s.snapshot();
    return x.s.save({ account, version, ack: true, rebase: true });
  };
  await assert.rejects(reset(), /Pausá/);
  await x.save({ pause: true });
  const result = await reset();
  assert.equal(result.net, '-100');
  assert.equal(result.base, '15000');
  assert.equal(result.config.enabled, false);
  assert.equal(x.posted.length, 0);
});
