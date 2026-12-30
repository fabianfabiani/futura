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
  assert.deepEqual(f.calls[0].input.expectedPosition, {
    entryPrice: '120',
    quantity: '-125',
    updateTime: 1500,
  });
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

const { defaults } = require('./defensive-reduction');
const { readLossLedger } = require('./defense-loss');
const both = {
  ...defaults,
  enabled: true,
  loss: true,
  activation: 2,
  levels: [
    { bounce: 1, percent: 20 },
    { bounce: 4, percent: 20 },
    { bounce: 8, percent: 20 },
  ],
};
async function combined(config = both, dir = -1) {
  let time = 1800000001000,
    stored,
    pending;
  const x = {
    posts: [],
    fee: 'USDT',
    funding: [],
    balance: '15000',
    price: 100,
    position: { ...pos, quantity: String(dir * 100), updateTime: time - 500 },
    trades: [],
  };
  const trade = (id, qty, side, pnl) => ({
    symbol,
    id,
    orderId: id,
    qty,
    commission: '0',
    commissionAsset: x.fee,
    realizedPnl: String(pnl),
    positionSide: 'BOTH',
    side,
    time: time - 1,
  });
  x.trades.push(trade(1, '100', dir < 0 ? 'SELL' : 'BUY', 0));
  const client = {
    environment: 'REAL',
    serverNow: () => time,
    snapshot: async () => ({
      positions: [x.position],
      assets: [{ asset: 'USDT', walletBalance: x.balance }],
    }),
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
      if (path.endsWith('/userTrades'))
        return x.trades.filter((t) => t.time >= p.startTime && t.time <= p.endTime);
      if (path.endsWith('/income')) return x.funding;
      if (method !== 'POST') return [];
      assert.equal(pending.id, p.newClientOrderId);
      assert.equal(p.reduceOnly, 'true');
      assert.equal(p.side, dir < 0 ? 'BUY' : 'SELL');
      assert.equal(p.type, 'MARKET');
      x.posts.push(p.quantity);
      if (x.timeout) throw Error('no response');
      time++;
      const orderId = x.posts.length + 10;
      x.position = {
        ...x.position,
        quantity: String(Number(x.position.quantity) - dir * Number(p.quantity)),
        updateTime: time,
      };
      x.trades.push(
        trade(orderId, p.quantity, p.side, (dir * Number(p.quantity) * (x.price - 100)).toFixed(8)),
      );
      return {
        symbol,
        orderId,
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
  x.restart = () => {
    x.orders = createDemoOrders({
      client,
      journal: { get: () => pending, set: (v) => (pending = v), history: () => [] },
      defenseStore: { get: () => stored, set: (v) => (stored = v) },
      credentialBinding: () => ({ fingerprint: 'abc' }),
    });
  };
  x.restart();
  x.view = () => x.orders.defenseState({ symbol });
  x.save = (c) =>
    x.orders.configureDefense({
      symbol,
      expectedPosition: x.position,
      config: c,
      revision: x.view().revision,
    });
  await x.save(config);
  x.tick = async (price) => {
    x.price = price;
    time += 1000;
    await x.orders.refreshDefense();
    x.orders.priceTick({ symbol, price, eventTime: time });
    await x.orders.runDefense();
  };
  return x;
}
test('C then B counts towards the second C target, 20+20+20 leaves 40% after restart', async () => {
  const x = await combined();
  await x.tick(101.5);
  assert.deepEqual(x.posts, ['20']);
  await x.tick(103);
  await x.tick(101.9);
  assert.deepEqual(x.posts, ['20', '20']);
  x.restart();
  x.balance = '20000';
  await x.save(both);
  assert.equal(x.view().capital, '15000');
  await x.tick(104);
  assert.equal(x.view().lossDone, 2);
  assert.equal(x.view().done, 1);
  assert.equal(x.view().reduced, 40);
  assert.deepEqual(x.posts, ['20', '20']);
  await x.tick(107);
  assert.deepEqual(x.posts, ['20', '20', '20']);
  assert.equal(x.view().status, 'DONE');
  assert.equal(x.position.quantity, '-40');
  await x.tick(112);
  assert.equal(x.posts.length, 3);
});
test('C alone on LONG aggregates crossed steps, caps by the shared limit and rounds down once', async () => {
  const x = await combined({ ...both, recovery: false, limit: 45.1239 }, 1);
  await x.tick(95);
  await x.tick(92);
  assert.deepEqual(x.posts, ['45.123']);
  assert.equal(x.view().lossDone, 3);
  assert.equal(x.view().status, 'DONE');
});
test('B alone uses original quantity, repeated configuration cannot reset shared cap', async () => {
  const x = await combined({ ...both, loss: false, limit: 35 });
  await x.tick(112);
  await x.tick(110);
  await x.tick(107);
  assert.deepEqual(x.posts, ['20', '15']);
  await x.save({ ...both, limit: 35 });
  await x.tick(130);
  assert.deepEqual(x.posts, ['20', '15']);
});
test('C includes fees, funding and realized fills and ignores unrelated account losses', async () => {
  const x = await combined({ ...both, recovery: false });
  x.trades[0].commission = '3';
  x.funding.push({
    tranId: 8,
    symbol,
    asset: 'USDT',
    incomeType: 'FUNDING_FEE',
    income: '-2',
    time: x.trades[0].time,
  });
  await x.tick(101.44);
  assert.equal(x.view().net, '-149');
  assert.equal(x.posts.length, 0);
  await x.tick(101.45);
  assert.deepEqual(x.posts, ['20']);
  await x.tick(103.34);
  assert.deepEqual(x.posts, ['20', '20']);
});
test('C waits for verifiable costs, B stays active, uncertainty survives restart without duplicate sends', async () => {
  const x = await combined();
  x.trades[0].commissionAsset = 'BNB';
  x.trades[0].commission = '1';
  await x.tick(120);
  assert.equal(x.posts.length, 0);
  assert.match(x.view().error, /USDT/);
  x.timeout = true;
  await x.tick(118);
  assert.equal(x.view().status, 'PENDING');
  x.restart();
  await x.tick(110);
  assert.deepEqual(x.posts, ['20']);
  await assert.rejects(x.save(both), /pendiente/);
});
test('loss ledger rejects truncated, reversed, missing or non-matching executions', async () => {
  const t = {
    symbol,
    id: 1,
    qty: '100',
    side: 'SELL',
    positionSide: 'BOTH',
    time: 2000,
    commission: '0',
    commissionAsset: 'USDT',
    realizedPnl: '0',
  };
  const read = (items, order) =>
    readLossLedger(
      {
        serverNow: () => 3000,
        signed: async (path, p) => (path.endsWith('Trades') && p.endTime >= 2000 ? items : []),
      },
      symbol,
      pos,
      order,
    );
  await assert.rejects(read([]));
  await assert.rejects(read([t], 42));
  await assert.rejects(read([{ ...t, qty: '110' }]));
  await assert.rejects(read(Array(1000).fill(t)));
});
test('validates each modality, cumulative steps, strictly increasing losses and maximum', () => {
  for (const v of [
    { limit: 100 },
    { limit: 0 },
    { recovery: false, loss: false },
    { lossLevels: [] },
    { lossLevels: [...both.lossLevels].reverse() },
    { waitGrid: 'no' },
  ])
    assert.throws(() => validateDefense({ ...both, ...v }));
  assert.equal(validateDefense({ ...both, limit: '25,4' }).limit, 25.4);
  assert.equal(defaults.waitGrid, true);
});
test('early reduction cancels its grid only after a signal, waits for confirmation and a fresh price', async () => {
  for (const waitGrid of [true, false]) {
    let saved,
      at = 2000,
      cancels = 0,
      orders = 0;
    const g = {
      symbol,
      id: 'g',
      executionMode: 'EXCHANGE',
      status: 'ACTIVE',
      expected: pos,
      basePosition: pos,
      levels: [{ exchangeStatus: 'NEW', executedQty: '0' }],
    };
    const d = createDefense({
      binding: () => ({ fingerprint: 'scope' }),
      store: { get: () => saved, set: (x) => (saved = x) },
      grids: () => [g],
      history: () => [],
      now: () => at,
      readLedger: async () => ({ at, net: '0' }),
      canSend: () => g.status === 'CANCELED',
      canCancel: () => true,
      cancelGrid: async () => {
        cancels++;
        g.status = 'CANCELED';
        g.cancelReason = 'USER_REQUEST';
        g.levels[0].exchangeStatus = 'CANCELED';
      },
    });
    d.configure(
      {
        revision: d.view().revision,
        symbol,
        config: { ...both, recovery: false, waitGrid },
        expectedPosition: pos,
      },
      [pos],
      '15000',
    );
    const tick = async (price) => {
      await d.refresh();
      d.accept({ symbol, price, eventTime: ++at });
      await d.run(async (input, guard) => {
        guard.reserve({ id: 'reduce', quantity: guard.defenseQuantity });
        orders++;
      });
    };
    await tick(100);
    assert.equal(cancels, 0);
    await tick(102);
    assert.equal(cancels, waitGrid ? 0 : 1);
    assert.equal(orders, 0);
    await tick(102);
    assert.equal(orders, waitGrid ? 0 : 1);
  }
});

test('simultaneous B and C use the greater target once, with independent confirmed counters', async () => {
  const x = await combined();
  await x.orders.refreshDefense();
  x.orders.priceTick({ symbol, price: 104, eventTime: 1800000001001 });
  await x.tick(102.5);
  assert.deepEqual(x.posts, ['20']);
  assert.equal(x.view().done, 1);
  assert.equal(x.view().lossDone, 1);
  await x.tick(102.5);
  assert.deepEqual(x.posts, ['20']);
});
test('funding refresh reconciles late transactions once and reuses only unchanged fills', async () => {
  let time = 1800000000000,
    calls = 0;
  const funding = [
    { symbol, asset: 'USDT', incomeType: 'FUNDING_FEE', income: '-1', tranId: '100', time: time - 500 },
  ];
  const client = {
    serverNow: () => time,
    signed: async (path) => {
      if (path.endsWith('Trades')) {
        calls++;
        return [
          {
            symbol,
            side: 'SELL',
            positionSide: 'BOTH',
            qty: '100',
            commissionAsset: 'USDT',
            commission: '2',
            realizedPnl: '0',
            id: 123,
            time: time - 60000,
          },
        ];
      }
      return funding;
    },
  };
  const first = await readLossLedger(client, symbol, pos);
  assert.equal(first.net, '-3');
  time += 60000;
  funding.push({ ...funding[0], tranId: '101', income: '0.4', time: time - 10 });
  const next = await readLossLedger(client, symbol, pos, null, () => true, first);
  assert.equal(next.net, '-2.6');
  assert.equal(calls, 1);
});
