const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDefense, settled, validateDefense } = require('./defensive-reduction');
const { createDemoOrders } = require('./demo-orders');
const symbol = 'BTCUSDT';
const pos = { symbol, quantity: '-100', entryPrice: '100', updateTime: 1000 };
const enabled = {
  enabled: true,
  activation: 30,
  levels: [
    { bounce: 5, percent: 10 },
    { bounce: 10, percent: 15 },
    { bounce: 15, percent: 25 },
  ],
};
function fixture() {
  let saved,
    time = 2000,
    scope = 'a',
    defense;
  const grids = [],
    history = [],
    calls = [];
  const restart = () => {
    defense = createDefense({
      binding: () => ({ fingerprint: scope }),
      now: () => time,
      canSend: () => true,
      store: {
        get: () => saved,
        set: (s) => {
          saved = s;
        },
      },
      grids: () => grids,
      history: () => history,
    });
  };
  restart();
  const view = () => defense.view({ symbol });
  const configure = (p = pos, config = enabled) =>
    defense.configure({ symbol, config, expectedPosition: p, revision: view().revision }, [p]);
  const tick = (price, eventTime = ++time) => defense.accept({ symbol, price, eventTime });
  const run = () =>
    defense.run(async (input, guard) => {
      const entry = { symbol, id: 'order' + calls.length, quantity: '10' };
      guard.reserve(entry);
      calls.push({ input, entry });
    });
  return {
    configure,
    view,
    tick,
    run,
    calls,
    grids,
    history,
    restart,
    scope: (x) => (scope = x),
    get d() {
      return defense;
    },
    advance: () => (time += 6000),
  };
}
test('G8 canceled, G7 partial then executed, adopts final average only after reconciliation', async () => {
  const f = fixture();
  const g = {
    id: 'grid',
    symbol,
    executionMode: 'EXCHANGE',
    basePosition: pos,
    expected: pos,
    status: 'ACTIVE',
    levels: [
      { exchangeStatus: 'PARTIALLY_FILLED', executedQty: '1', appliedQty: '1' },
      { exchangeStatus: 'CANCELED', executedQty: '0' },
    ],
  };
  f.grids.push(g);
  f.configure();
  f.tick(180);
  f.tick(169);
  await f.run();
  assert.equal(f.view().status, 'WAIT_GRID');
  assert.equal(f.calls.length, 0);
  const final = { ...pos, entryPrice: '120', quantity: '-125', updateTime: 1500 };
  g.status = 'FINISHED';
  g.expected = final;
  g.levels[0].exchangeStatus = 'FILLED';
  g.levels[0].executedQty = '25';
  f.d.sync([final]);
  assert.equal(f.view().status, 'WAIT_GRID');
  g.levels[0].appliedQty = '25';
  f.d.sync([final]);
  assert.equal(f.view().status, 'READY');
  f.tick(155);
  f.tick(140);
  await f.run();
  assert.equal(f.calls.length, 0);
  f.tick(160);
  f.tick(152);
  await f.run();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0].input.expectedPosition, { entryPrice: '120', quantity: '-125', updateTime: 1500 });
});
test('All levels must be resolved, including out of order, rejected and uncertain levels', () => {
  const g = {
    status: 'FINISHED',
    executionMode: 'EXCHANGE',
    expected: pos,
    levels: [{}, { exchangeStatus: 'FILLED', executedQty: '9', appliedQty: '9' }],
  };
  for (const status of ['EXPIRED', 'REJECTED', 'NEW', 'PARTIALLY_FILLED', undefined]) {
    g.levels[0].exchangeStatus = status;
    assert.equal(settled(g, pos), false);
  }
  g.levels[0].exchangeStatus = 'CANCELED';
  assert.equal(settled(g, pos), true);
  g.rebasePending = {};
  assert.equal(settled(g, pos), false);
});
test('Global is opt-in. Existing positions, exceptions, account switches, closed cycles', () => {
  const f = fixture(),
    global = (config, applyOpen = false) =>
      f.d.configure({ revision: f.view().revision, config, applyOpen }, [pos]);
  f.d.sync([pos]);
  assert.equal(f.view().config.enabled, false);
  global(enabled);
  assert.equal(f.view().config.enabled, false);
  global(enabled, true);
  assert.equal(f.view().config.enabled, true);
  f.configure(pos, { ...enabled, enabled: false });
  f.d.sync([pos]);
  assert.equal(f.view().config.enabled, false);
  f.d.sync([]);
  f.d.sync([pos]);
  assert.equal(f.view().config.enabled, true);
  global({ ...enabled, enabled: false });
  assert.equal(f.view().config.enabled, false);
  f.configure();
  f.scope('other');
  assert.equal(f.view().config.enabled, false);
});
test('Global activation can wait on deferred grid, changed position blocks execution', async () => {
  const f = fixture();
  f.history.push({ action: 'OPEN', symbol, executedQty: 100, gridIntent: {} });
  f.d.configure({ revision: f.view().revision, config: enabled, applyOpen: true }, [pos]);
  assert.equal(f.view().status, 'WAIT_GRID');
  f.history.length = 0;
  f.d.sync([pos]);
  assert.equal(f.view().status, 'READY');
  const other = { ...pos, updateTime: 1600 };
  f.d.sync([other]);
  assert.equal(f.view().status, 'CHANGED');
  f.tick(140);
  f.tick(120);
  await f.run();
  assert.equal(f.calls.length, 0);
  assert.throws(() =>
    f.d.configure({ symbol, revision: f.view().revision, config: enabled, expectedPosition: pos }, [other]),
  );
});
test('SHORT follows new extreme, ignores stale, reversed and profitable marks, persists exactly one attempt', async () => {
  const f = fixture();
  f.configure();
  f.tick(130);
  f.tick(140);
  f.tick(134);
  await f.run();
  assert.equal(f.calls.length, 0);
  f.tick(99);
  await f.run();
  assert.equal(f.calls.length, 0);
  f.tick(133);
  f.advance();
  await f.run();
  assert.equal(f.calls.length, 0);
  f.tick(132);
  await f.run();
  assert.equal(f.calls.length, 1);
  f.restart();
  f.view();
  f.tick(122);
  await f.run();
  assert.equal(f.calls.length, 1);
  f.d.result(f.calls[0].entry, { status: 'FILLED', executedQty: '10' }, { ...pos, quantity: '-90' });
  f.restart();
  f.view();
  f.tick(128);
  await f.run();
  assert.equal(f.calls.length, 1);
  f.tick(126);
  await f.run();
  assert.equal(f.calls[1].input.percent, '15');
  assert.equal(f.calls[1].input.expectedPosition.quantity, '-90');
  f.d.result(f.calls[1].entry, { status: 'REJECTED', executedQty: '0' });
  f.tick(118);
  await f.run();
  assert.equal(f.calls.length, 2);
  assert.equal(f.view().status, 'REVIEW');
});
test('LONG mirrors SHORT and validates percentages', async () => {
  const f = fixture();
  f.configure({ ...pos, quantity: '100' });
  f.tick(71);
  f.tick(80);
  await f.run();
  assert.equal(f.calls.length, 0);
  f.tick(70);
  f.tick(73.5);
  await f.run();
  assert.equal(f.calls[0].input.percent, '10');
  assert.throws(() => validateDefense({ ...enabled, activation: '0' }));
  assert.throws(() => validateDefense({ ...enabled, levels: [...enabled.levels].reverse() }));
  assert.throws(() =>
    validateDefense({ ...enabled, levels: enabled.levels.map((l) => ({ ...l, percent: 100 })) }),
  );
});
test('REAL order pipeline uses reduceOnly MARKET, recalculates each step on remaining size and never repeats', async () => {
  let saved = null,
    pending = null,
    position = pos,
    time = 2000;
  const posts = [];
  const client = {
    environment: 'REAL',
    serverNow: () => time,
    snapshot: async () => ({ positions: [position] }),
    exchangeInfo: async () => ({
      symbols: [
        {
          symbol,
          status: 'TRADING',
          contractType: 'PERPETUAL',
          quoteAsset: 'USDT',
          filters: [{ filterType: 'LOT_SIZE', minQty: '0.001', maxQty: '1000', stepSize: '0.001' }],
        },
      ],
    }),
    signed: async (path, p, method) => {
      if (path.endsWith('/dual')) return { dualSidePosition: false };
      if (method !== 'POST') return [];
      assert.equal(pending.id, p.newClientOrderId);
      posts.push(p);
      position = {
        ...position,
        quantity: String(Number(position.quantity) + Number(p.quantity)),
        updateTime: time,
      };
      return {
        symbol,
        clientOrderId: p.newClientOrderId,
        side: p.side,
        type: p.type,
        reduceOnly: true,
        origQty: p.quantity,
        status: 'FILLED',
        executedQty: p.quantity,
      };
    },
  };
  const orders = createDemoOrders({
    client,
    journal: { get: () => pending, set: (v) => (pending = v), history: () => [] },
    defenseStore: { get: () => saved, set: (v) => (saved = v) },
    credentialBinding: () => ({ fingerprint: 'a' }),
  });
  await orders.configureDefense({
    symbol,
    revision: orders.defenseState({ symbol }).revision,
    expectedPosition: pos,
    config: enabled,
  });
  for (const price of [140, 133, 132, 126, 119, 117]) {
    orders.priceTick({ symbol, price, eventTime: ++time });
    await orders.runDefense();
  }
  assert.deepEqual(
    posts.map((p) => p.quantity),
    ['10', '13.5', '19.125'],
    JSON.stringify(orders.defenseState({ symbol })),
  );
  assert.ok(posts.every((p) => p.side === 'BUY' && p.type === 'MARKET' && p.reduceOnly === 'true'));
  assert.equal(orders.defenseState({ symbol }).status, 'DONE');
});

test('A reversal or a new grid during preflight cancels the send before reservation', async () => {
  for (const reason of ['reversal', 'grid']) {
    const f = fixture();
    f.configure();
    f.tick(140);
    f.tick(132);
    let sent = false;
    await f.d.run(async (input, guard) => {
      if (reason === 'reversal') f.tick(137);
      else f.grids.push({ symbol, id: 'new', status: 'ACTIVE', expected: pos });
      guard.reserve({ symbol, id: 'not-sent' });
      sent = true;
    });
    assert.equal(sent, false);
    assert.equal(f.view().done, 0);
    assert.notEqual(f.view().status, 'PENDING');
  }
});
