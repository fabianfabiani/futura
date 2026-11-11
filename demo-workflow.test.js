const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDemoOrders } = require('./demo-orders');
const { createDemoProtection } = require('./demo-protection');
const { createTrailing } = require('./futures-trailing');

function exchange({ failTP = false, failClose = false, rejectClose = false, mismatchedClose = false } = {}) {
  let positions = [], pending = null, groups = [], history = [];
  let trailingRows = [];
  const calls = [], algos = new Map(), markets = new Map();
  const client = {
    snapshot: async () => ({ positions, assets: [{ asset: 'USDT', availableBalance: '500' }] }),
    markPrice: async () => ({ markPrice: '100' }),
    exchangeInfo: async () => ({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING', quoteAsset: 'USDT', contractType: 'PERPETUAL',
      filters: [{ filterType: 'LOT_SIZE', minQty: '0.001', maxQty: '100', stepSize: '0.001' },
        { filterType: 'PRICE_FILTER', minPrice: '0.01', maxPrice: '1000000', tickSize: '0.01' }] }] }),
    signed: async (path, params = {}, method = 'GET') => {
      calls.push({ path, params, method });
      if (path.endsWith('/multiAssetsMargin')) return { multiAssetsMargin: false };
      if (path.endsWith('/symbolConfig')) return [{ symbol: 'BTCUSDT', leverage: 10, marginType: 'CROSSED', maxNotionalValue: '1000000' }];
      if (path.endsWith('/commissionRate')) return { symbol: 'BTCUSDT', takerCommissionRate: '0.0004' };
      if (path.endsWith('/dual')) return { dualSidePosition: false };
      if (path.endsWith('/openOrders')) return [];
      if (path.endsWith('/openAlgoOrders')) return [...algos.values()].filter(a => a.algoStatus === 'NEW');
      if (path.endsWith('/algoOrder')) {
        if (method === 'POST') {
          const row = { symbol: params.symbol, clientAlgoId: params.clientAlgoId, algoStatus: 'NEW' };
          algos.set(params.clientAlgoId, row);
          if (failTP && params.type === 'TAKE_PROFIT_MARKET') throw Error('timeout after acceptance');
          return row;
        }
        const row = algos.get(params.clientAlgoId);
        if (method === 'DELETE') { row.algoStatus = 'CANCELED'; return { code: 200, clientAlgoId: row.clientAlgoId }; }
        return row;
      }
      if (method === 'POST') {
        if (params.reduceOnly && rejectClose) throw Object.assign(Error('Rejected'), { definitiveRejection: true });
        positions = params.reduceOnly ? [] : [{ symbol: params.symbol, quantity: params.side === 'BUY' ? params.quantity : '-' + params.quantity,
          entryPrice: '100', positionSide: 'BOTH', updateTime: 1000 }];
        const row = { symbol: params.symbol, clientOrderId: params.newClientOrderId,side:params.side,type:params.type,reduceOnly:params.reduceOnly==='true',origQty:params.quantity, status: 'FILLED', executedQty: params.quantity };
        markets.set(params.newClientOrderId, row);
        if (params.reduceOnly && pending?.trailingId) assert.equal(trailingRows[0].status, 'CLOSING', 'persist trailing dispatch before POST');
        if (params.reduceOnly && failClose) throw Error('timeout after close acceptance');
        if (params.reduceOnly && mismatchedClose) return { ...row, clientOrderId: 'other-order' };
        return row;
      }
      return markets.get(params.origClientOrderId);
    }
  };
  const store = { get: () => structuredClone(groups), set: value => { groups = structuredClone(value); } };
  const journal = { get: () => pending, set: value => { pending = value; }, history: () => history,
    record: value => { history = [value, ...history.filter(r => r.id !== value.id)]; } };
  function create() {
    const protection = createDemoProtection({ client, store });
    const trailing = createTrailing({ store: { get: () => structuredClone(trailingRows), set: value => { trailingRows = structuredClone(value); } } });
    return createDemoOrders({ client, journal, protection, trailing });
  }
  return { create, client, calls, store, journal, trailing: () => trailingRows, setPositions: value => { positions = value; } };
}
const input = { symbol: 'BTCUSDT', action: 'OPEN', side: 'BUY', quantity: '0.01', protection: { slPercent: '3', tpPercent: '0.65' } };

test('Configure changes trailing without placing another entry and refuses a triggered close',async()=>{
 const x=exchange(),engine=x.create();await engine.submit(input);
 const config={symbol:'BTCUSDT',expectedPosition:{quantity:'0.01',entryPrice:'100',updateTime:1000},configure:'TRAILING',enabled:true,activationPercent:'0.8',callbackPercent:'0.03'};
 const posts=x.calls.filter(c=>c.method==='POST').length;
 await engine.protect(config);
 assert.equal(x.trailing()[0].status,'WAITING');assert.equal(x.store.get()[0].settings.tpPercent,'0.65');
 await engine.protect({...config,enabled:false});assert.equal(x.trailing()[0].status,'STOPPED');
 await engine.protect(config);x.trailing()[0].status='TRIGGERED';
 await assert.rejects(engine.protect({...config,enabled:false}),/cerrando/);
 assert.equal(x.calls.filter(c=>c.method==='POST').length,posts);
});

test('configuration keeps the mutation lock until the protection request completes',async()=>{
 const x=exchange(),engine=x.create(),position={symbol:'BTCUSDT',quantity:'1',entryPrice:'100',updateTime:1000};x.setPositions([position]);
 let release,entered;const started=new Promise(resolve=>{entered=resolve;}),original=x.client.signed;
 x.client.signed=async(...args)=>{const response=await original(...args);if(args[2]==='POST'){entered();await new Promise(resolve=>{release=resolve;});}return response;};
 const saving=engine.protect({symbol:'BTCUSDT',expectedPosition:position,configure:'LEG',kind:'SL',enabled:true,price:'97'});
 await started;
 try{await assert.rejects(engine.protect({symbol:'BTCUSDT',expectedPosition:position,configure:'TRAILING',enabled:false}),/en curso/);}
 finally{release();await saving;}
 assert.equal(x.calls.filter(c=>c.method==='POST').length,1);
 assert.equal((await engine.protect({symbol:'BTCUSDT',expectedPosition:position,configure:'TRAILING',enabled:false})).change.phase,'CONFIRMED');
});
test('complete protected entry, restart, manual close and sibling cleanup', async () => {
  const x = exchange(); let engine = x.create();
  const opened = await engine.submit(input);
  assert.equal(opened.status, 'FILLED');
  assert.equal(x.store.get()[0].legs.length, 2);
  engine = x.create();
  await engine.monitor();
  assert.equal(x.calls.filter(r => r.method === 'POST').length, 3);
  const closed = await engine.submit({ symbol: 'BTCUSDT', action: 'CLOSE' });
  assert.equal(closed.status, 'FILLED');
  const result = await engine.monitor();
  assert.equal(result.account.positions.length, 0);
  assert.equal(result.protections[0].closed, true);
  assert.equal(x.calls.filter(r => r.method === 'DELETE').length, 2);
});
test('uncertain TP does not relabel a filled entry or resend it', async () => {
  const x = exchange({ failTP: true }); const engine = x.create();
  const result = await engine.submit(input);
  assert.equal(result.status, 'FILLED');
  assert.match(result.protectionError, /incompletos/);
  assert.equal(x.journal.get(), null);
  await engine.monitor();
  assert.equal(x.calls.filter(r => r.method === 'POST').length, 3);
  assert.ok(x.store.get()[0].legs.every(l => l.status === 'NEW'));
});
test('new entry cleans confirmed flat prior protections before submitting', async () => {
  const x = exchange(); const engine = x.create();
  await engine.submit(input);
  await engine.submit({ symbol: 'BTCUSDT', action: 'CLOSE' });
  assert.equal((await engine.submit(input)).status, 'FILLED');
  assert.ok(x.store.get().some(g=>g.closed));
});
test('invalid TP/SL rejected before any exchange order is created', async () => {
  const x = exchange();
  await assert.rejects(x.create().submit({ ...input, protection: { tpPercent: '0', slPercent: '3' } }));
  assert.equal(x.calls.filter(r => r.method === 'POST').length, 0);
});
test('preview computes protective levels without writing journal or posting, submit revalidates', async () => {
  const x = exchange(); const engine = x.create();
  const preview = await engine.preview(input);
  assert.equal(preview.notional, '1');
  assert.deepEqual(preview.levels, [{ kind: 'SL', price: '97' }, { kind: 'TP', price: '100.65' }]);
  assert.equal(x.journal.get(), null); assert.equal(x.store.get().length, 0);
  assert.equal(x.calls.filter(r => r.method === 'POST').length, 0);
  await engine.submit(input);
  assert.equal(x.calls.filter(r => r.path.endsWith('/commissionRate')).length, 2);
});
const trailingInput = { ...input, protection: { ...input.protection, trailing: true, callbackPercent: '0.02' } };
function trigger(engine) {
  const now = Date.now();
  engine.priceTick({ symbol: 'BTCUSDT', price: '101', eventTime: now });
  engine.priceTick({ symbol: 'BTCUSDT', price: '100.97', eventTime: now + 1 });
}
test('trailing entry retains fixed TP and SL, then closes reduce-only and cleans up both', async () => {
  const x = exchange(); const engine = x.create();
  await engine.submit(trailingInput);
  assert.equal(x.store.get()[0].legs.length, 2); assert.equal(x.store.get()[0].legs[0].kind, 'SL');
  assert.equal(x.trailing()[0].status, 'WAITING');
  trigger(engine); assert.equal(x.trailing()[0].status, 'TRIGGERED');
  await engine.runTrailing();
  assert.equal(x.trailing()[0].status, 'FINISHED'); assert.equal(x.journal.get(), null);
  assert.equal(x.calls.filter(c => c.method === 'POST' && c.params.reduceOnly === 'true').length, 1);
  await engine.monitor(); assert.equal(x.store.get()[0].closed, true);
  await engine.runTrailing();
  assert.equal(x.calls.filter(c => c.method === 'POST').length, 4);
});
test('uncertain trailing close survives restart and never sends twice', async () => {
  const x = exchange({ failClose: true }); let engine = x.create();
  await engine.submit(trailingInput); trigger(engine); await engine.runTrailing();
  assert.equal(x.trailing()[0].status, 'CLOSING'); assert.ok(x.journal.get());
  engine = x.create(); await engine.runTrailing(); await engine.monitor();
  assert.equal(x.trailing()[0].status, 'FINISHED'); assert.equal(x.journal.get(), null);
  await engine.runTrailing();
  assert.equal(x.calls.filter(c => c.method === 'POST' && c.params.reduceOnly === 'true').length, 1);
});
test('external position change blocks triggered trailing without a close order', async () => {
  const x = exchange(); const engine = x.create(); await engine.submit(trailingInput); trigger(engine);
  x.setPositions([{ symbol: 'BTCUSDT', positionSide: 'BOTH', quantity: '0.01', entryPrice: '100', updateTime: 2000 }]);
  await engine.runTrailing(); assert.equal(x.trailing()[0].status, 'REVIEW');
  assert.equal(x.calls.filter(c => c.params.reduceOnly === 'true').length, 0);
});
test('manual stop preserves Binance SL and prevents trailing closure', async () => {
  const x = exchange(); const engine = x.create(); await engine.submit(trailingInput); trigger(engine);
  engine.stopTrailing({ id: x.trailing()[0].id }); await engine.runTrailing();
  assert.equal(x.trailing()[0].status, 'STOPPED'); assert.equal(x.store.get()[0].legs[0].status, 'NEW');
  assert.equal(x.calls.filter(c => c.params.reduceOnly === 'true').length, 0);
});
test('position already closed by SL does not produce another close order', async () => {
  const x = exchange(); const engine = x.create(); await engine.submit(trailingInput); trigger(engine);
  x.setPositions([]); await engine.runTrailing();
  assert.equal(x.trailing()[0].status, 'FINISHED');
  assert.equal(x.calls.filter(c => c.params.reduceOnly === 'true').length, 0);
});
test('definitively rejected trailing exit requires review and is not retried', async () => {
  const x = exchange({ rejectClose: true }); const engine = x.create(); await engine.submit(trailingInput); trigger(engine);
  await engine.runTrailing();
  assert.equal(x.trailing()[0].status, 'REVIEW'); assert.equal(x.journal.get(), null);
  await engine.runTrailing();
  assert.equal(x.calls.filter(c => c.params.reduceOnly === 'true').length, 1);
});
test('mismatched trailing acknowledgement preserves pending until correct query', async () => {
  const x = exchange({ mismatchedClose: true }); const engine = x.create(); await engine.submit(trailingInput); trigger(engine);
  await engine.runTrailing(); assert.ok(x.journal.get()); assert.equal(x.trailing()[0].status, 'CLOSING');
  await engine.monitor(); assert.equal(x.journal.get(), null); assert.equal(x.trailing()[0].status, 'FINISHED');
  assert.equal(x.calls.filter(c => c.params.reduceOnly === 'true').length, 1);
});

test('candidate duration survives restart and closes only its unchanged position once',async()=>{
 const x=exchange();let engine=x.create();await engine.submit({...input,protection:{...input.protection,maxHours:.1}});
 const group=x.store.get()[0];assert.equal(group.settings.maxHours,.1);
 await engine.runTrailing();assert.equal(x.calls.filter(c=>c.method==='POST'&&c.params.reduceOnly).length,0);
 group.createdAt=Date.now()-360001;x.store.set([group]);engine=x.create();
 await engine.runTrailing();await engine.runTrailing();
 assert.equal(x.calls.filter(c=>c.method==='POST'&&c.params.reduceOnly).length,1);
});
test('expired candidate never closes an unrelated changed position',async()=>{
 const x=exchange(),engine=x.create();await engine.submit({...input,protection:{...input.protection,maxHours:.1}});
 const group=x.store.get()[0];group.createdAt=Date.now()-360001;x.store.set([group]);
 x.setPositions([{symbol:'BTCUSDT',quantity:'5',entryPrice:'101',updateTime:999999}]);await engine.runTrailing();
 assert.equal(x.calls.filter(c=>c.method==='POST'&&c.params.reduceOnly).length,0);
});

test('trailing retries a failed read before dispatch after cooldown, with only one close POST',async()=>{
 const x=exchange(),engine=x.create();await engine.submit(trailingInput);trigger(engine);
 const snapshot=x.client.snapshot;let fail=true;
 x.client.snapshot=async()=>{if(fail)throw Error('temporary read timeout');return snapshot();};
 await engine.runTrailing();assert.equal(x.trailing()[0].status,'REVIEW');assert.equal(x.trailing()[0].closeId,undefined);
 fail=false;await engine.runTrailing();assert.equal(x.calls.filter(c=>c.method==='POST'&&c.params.reduceOnly).length,0);
 x.trailing()[0].retryAfter=Date.now()-1;await engine.runTrailing();await engine.runTrailing();
 assert.equal(x.trailing()[0].status,'FINISHED');assert.equal(x.calls.filter(c=>c.method==='POST'&&c.params.reduceOnly).length,1);
});
