const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDemoOrders, validateQuantity } = require('./demo-orders');
const filters = [{ filterType: 'LOT_SIZE', minQty: '0.001', maxQty: '10', stepSize: '0.001' }];
function fixture({ positions = [], hedge = false, fail = false, open = [] } = {}) {
  let saved = null;
  const posts = [];
  const client = {
    snapshot: async () => ({ positions, assets: [{ asset: 'USDT', availableBalance: '500' }] }),
    markPrice: async () => ({ markPrice: '100' }),
    exchangeInfo: async () => ({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING', contractType: 'PERPETUAL', quoteAsset: 'USDT', filters }] }),
    signed: async (path, params, method) => {
      if (path.endsWith('/multiAssetsMargin')) return { multiAssetsMargin: false };
      if (path.endsWith('/symbolConfig')) return [{ symbol: 'BTCUSDT', leverage: 10, marginType: 'CROSSED', maxNotionalValue: '1000000' }];
      if (path.endsWith('/commissionRate')) return { symbol: 'BTCUSDT', takerCommissionRate: '0.0004' };
      if (method === 'POST') {
        assert.ok(saved, 'journal precedes POST'); posts.push(params);
        if (fail) throw Error('timeout');
        return {symbol:params.symbol,clientOrderId:params.newClientOrderId,side:params.side,type:params.type,reduceOnly:params.reduceOnly==='true',origQty:params.quantity,status:'FILLED',executedQty:params.quantity};
      }
      if (path.endsWith('/dual')) return { dualSidePosition: hedge };
      if (path.endsWith('/order')) return { status: 'FILLED', executedQty: '0.01' };
      return open;
    }
  };
  return { client, orders: createDemoOrders({ client, journal: { get: () => saved, set: x => { saved = x; } } }), posts, saved: () => saved };
}
test('exact quantity step validation', () => {
  assert.equal(validateQuantity('0.003', filters), '0.003');
  for (const value of ['0', '-1', '0.0015', '11', '1e-3']) assert.throws(() => validateQuantity(value, filters));
});
test('entry journals first and clears only on terminal status', async () => {
  const f = fixture();
  await f.orders.submit({ symbol: 'BTCUSDT', action: 'OPEN', side: 'BUY', quantity: '0.01' });
  assert.equal(f.posts.length, 1); assert.equal(f.saved(), null);
});
test('close uses actual quantity and reduceOnly', async () => {
  const f = fixture({ positions: [{ symbol: 'BTCUSDT', quantity: '-0.03' }] });
  f.client.markPrice = async () => { throw Error('Entry checks must not block exits'); };
  f.client.snapshot = async () => ({ positions: [{ symbol: 'BTCUSDT', quantity: '-0.03' }], assets: [] });
  await f.orders.submit({ symbol: 'BTCUSDT', action: 'CLOSE', quantity: '999' });
  assert.equal(f.posts[0].side, 'BUY'); assert.equal(f.posts[0].quantity, '0.03');
  assert.equal(f.posts[0].reduceOnly, 'true');
});
test('balance change after preview blocks submission before journal or POST', async () => {
  const f = fixture();
  const input = { symbol: 'BTCUSDT', side: 'BUY', quantity: '0.01', action: 'OPEN' };
  await f.orders.preview(input);
  f.client.snapshot = async () => ({ positions: [], assets: [{ asset: 'USDT', availableBalance: '0' }] });
  await assert.rejects(f.orders.submit(input), /insuficiente/);
  assert.equal(f.posts.length, 0); assert.equal(f.saved(), null);
});
test('unknown response blocks resending until reconciliation', async () => {
  const f = fixture({ fail: true });
  const input = { symbol: 'BTCUSDT', action: 'OPEN', side: 'BUY', quantity: '0.01' };
  await assert.rejects(f.orders.submit(input), /sin confirmación/);
  await assert.rejects(f.orders.submit(input), /pendiente/);
  assert.equal(f.posts.length, 1);
  await f.orders.reconcile(); assert.equal(f.saved(), null);
});
test('existing position prevents reversal', async () => {
  const f = fixture({ positions: [{ symbol: 'BTCUSDT', quantity: '1' }] });
  await assert.rejects(f.orders.submit({ symbol: 'BTCUSDT', action: 'OPEN', side: 'SELL' }), /revierte/);
  assert.equal(f.posts.length, 0);
});
test('hedge mode and outstanding orders block submission', async () => {
  for (const options of [{ hedge: true }, { open: [{}] }]) {
    const f = fixture(options);
    await assert.rejects(f.orders.submit({ symbol: 'BTCUSDT', action: 'OPEN', side: 'BUY', quantity: '0.01' }));
    assert.equal(f.posts.length, 0);
  }
});

test('monitor recovers a persisted order and updates history without a POST', async () => {
  let pending = { id: 'fs-persisted', symbol: 'BTCUSDT', action: 'OPEN', quantity: '0.01' };
  let records = [];
  const client = {
    signed: async (path, params, method) => {
      assert.notEqual(method, 'POST');
      assert.equal(params.origClientOrderId, 'fs-persisted');
      return { status: 'FILLED', executedQty: '0.01' };
    },
    snapshot: async () => ({ positions: [], assets: [] })
  };
  const orders = createDemoOrders({ client, journal: {
    get: () => pending, set: value => { pending = value; },
    record: value => { records = [value]; }, history: () => records
  } });
  const result = await orders.monitor();
  assert.equal(result.pending, null);
  assert.equal(result.history[0].status, 'FILLED');
  assert.equal(result.warning, '');
});

test('partial fill remains pending and blocks another order', async () => {
  let pending = { id: 'fs-partial', symbol: 'BTCUSDT' };
  const orders = createDemoOrders({ client: {
    signed: async () => ({ status: 'PARTIALLY_FILLED', executedQty: '0.002' }),
    snapshot: async () => ({ positions: [] })
  }, journal: { get: () => pending, set: value => { pending = value; } } });
  const result = await orders.monitor();
  assert.equal(result.pending.id, 'fs-partial');
  await assert.rejects(orders.submit({}), /pendiente/);
});

test('failed order lookup preserves journal and still retrieves account', async () => {
  const pending = { id: 'fs-unknown', symbol: 'BTCUSDT' };
  const orders = createDemoOrders({ client: {
    signed: async () => { throw Error('Consulta no confirmada'); },
    snapshot: async () => ({ positions: [], assets: [] })
  }, journal: { get: () => pending, set: () => assert.fail('must not clear') } });
  const result = await orders.monitor();
  assert.equal(result.pending.id, 'fs-unknown');
  assert.match(result.warning, /no confirmada/);
  assert.ok(result.account);
});

test('offline monitor returns warning and history without pretending fresh data', async () => {
  const orders = createDemoOrders({ client: { snapshot: async () => { throw Error('Sin red'); } },
    journal: { get: () => null, history: () => [{ id: 'old' }] } });
  const result = await orders.monitor();
  assert.equal(result.account, null);
  assert.equal(result.warning, 'Sin red');
  assert.equal(result.history[0].id, 'old');
});
test('DCA preview reads account risk without sending or persisting an order', async () => {
  const f = fixture({ positions: [{ symbol: 'BTCUSDT', quantity: '1', entryPrice: '100', updateTime: 1 }] });
  f.client.exchangeInfo = async () => ({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING', contractType: 'PERPETUAL', quoteAsset: 'USDT', filters: [...filters, { filterType: 'PRICE_FILTER', minPrice: '0.1', maxPrice: '100000', tickSize: '0.1' }] }] });
  const result = await f.orders.previewDca({ symbol: 'BTCUSDT', count: 2, stepPercent: '1', factor: '1', firstNotional: '20' });
  assert.equal(result.executionEnabled, false);
  assert.equal(result.levels.length, 2);
  assert.equal(f.posts.length, 0);
  assert.equal(f.saved(), null);
});
test('saving DCA recalculates renderer data and persists without any order dispatch', async () => {
  const { createDcaState } = require('./dca-state');
  const f = fixture({ positions: [{ symbol: 'BTCUSDT', quantity: '1', entryPrice: '100', updateTime: 1, markPrice: '100' }] });
  f.client.exchangeInfo = async () => ({ symbols: [{ symbol: 'BTCUSDT', status: 'TRADING', contractType: 'PERPETUAL', quoteAsset: 'USDT', filters: [...filters, { filterType: 'PRICE_FILTER', minPrice: '0.1', maxPrice: '100000', tickSize: '0.1' }] }] });
  let rows = [];
  const dca = createDcaState({ store: { get: () => rows, set: value => { rows = value; } } });
  const orders = createDemoOrders({ client: f.client, journal: { get: () => null }, dca });
  const input = { symbol: 'BTCUSDT', count: 2, stepPercent: '1', factor: '1', firstNotional: '20', levels: [{ quantity: '999' }], executionEnabled: true };
  await orders.saveDca(input);
  assert.equal(rows.length, 1); assert.equal(rows[0].levels[0].price, '99');
  assert.notEqual(rows[0].levels[0].quantity, '999'); assert.equal(rows[0].executionEnabled, false);
  assert.equal((await orders.monitor()).dcaPlans.length, 1);
  assert.equal(f.posts.length, 0);
  await assert.rejects(orders.saveDca(input), /Ya hay/);
  orders.cancelDca({ id: rows[0].id }); assert.equal(rows[0].status, 'CANCELED');
  let reads = 0;
  f.client.snapshot = async () => ({ positions: [{ symbol: 'BTCUSDT', quantity: '1', entryPrice: '100', updateTime: ++reads }], assets: [{ asset: 'USDT', availableBalance: '500' }] });
  await assert.rejects(orders.saveDca(input), /cambió durante/);
  assert.equal(rows.length, 1); assert.equal(f.posts.length, 0);
});

test('budget entry previews without POST and sends a quantity capped by the review', async () => {
 const f=fixture();const input={symbol:'BTCUSDT',side:'BUY',action:'OPEN',budget:{unit:'USDT',amount:'5'}};
 const preview=await f.orders.preview(input);
 assert.equal(f.posts.length,0);assert.equal(preview.budgetCap,'5');assert(Number(preview.quantity)>0);
 await f.orders.submit({...input,quantityCap:preview.quantity,expectedConfig:{leverage:preview.leverage,marginType:preview.marginType}});
 assert.equal(f.posts.length,1);assert(Number(f.posts[0].quantity)<=Number(preview.quantity));
});
test('budget rejection and changed close identity never dispatch', async () => {
 const f=fixture();await assert.rejects(f.orders.submit({symbol:'BTCUSDT',side:'BUY',action:'OPEN',budget:{unit:'USDT',amount:'501'}}),/disponible/);
 assert.equal(f.posts.length,0);
 const c=fixture({positions:[{symbol:'BTCUSDT',quantity:'1',entryPrice:'100',updateTime:2}]});
 await assert.rejects(c.orders.submit({symbol:'BTCUSDT',action:'CLOSE',expectedPosition:{quantity:'1',entryPrice:'100',updateTime:1}}),/posición cambió/);
 assert.equal(c.posts.length,0);
});

test('partial quantity rounds down to valid step and rejects whole or dusty reductions',()=>{
 const {reductionQuantity}=require('./demo-orders');
 assert.equal(reductionQuantity({quantity:'-0.033'},'25',filters),'0.008');
 for(const p of ['0','100','101','-1','0.0001'])assert.throws(()=>reductionQuantity({quantity:'0.033'},p,filters));
});
function reductionFixture(short=false){
 let position={symbol:'BTCUSDT',quantity:short?'-1':'1',entryPrice:'100',updateTime:1},pending=null,lastOrder=null;
 const posts=[],records=[];let fail=false,offline=false;
 const client={environment:'REAL',snapshot:async()=>{if(offline)throw Error('offline');return {positions:[position],assets:[]};},exchangeInfo:async()=>({symbols:[{symbol:'BTCUSDT',status:'TRADING',contractType:'PERPETUAL',quoteAsset:'USDT',filters}]}),signed:async(path,p,method)=>{
  if(path.endsWith('/dual'))return {dualSidePosition:false};
  if(path.includes('open'))return [];
  if(method==='POST'){
   assert.ok(pending);posts.push(p);const remaining=Math.abs(Number(position.quantity))-Number(p.quantity);
   position={...position,quantity:String((short?-1:1)*remaining),updateTime:2};
   lastOrder={symbol:p.symbol,clientOrderId:p.newClientOrderId,side:p.side,type:p.type,reduceOnly:true,origQty:p.quantity,executedQty:p.quantity,status:'FILLED'};
   if(fail)throw Error('timeout');return lastOrder;
  }
  if(path.endsWith('/order'))return lastOrder;
  throw Error(path);
 }};
 const orders=createDemoOrders({client,journal:{get:()=>pending,set:r=>pending=r,record:r=>records.push(r)}});
 return {orders,posts,records,client,pending:()=>pending,change:()=>position={...position,quantity:'2'},offline:v=>offline=v,fail:()=>fail=true,input:{symbol:'BTCUSDT',action:'REDUCE',percent:'25',expectedPosition:{...position}}};
}
test('LONG and SHORT reduction preview sends nothing and confirmation uses reduceOnly actual fraction',async()=>{
 for(const short of [false,true]){const f=reductionFixture(short);const r=await f.orders.preview(f.input);assert.equal(f.posts.length,0);assert.equal(r.quantity,'0.25');assert.equal(r.remainingQuantity,'0.75');await f.orders.submit(f.input);assert.equal(f.posts[0].reduceOnly,'true');assert.equal(f.posts[0].quantity,'0.25');assert.equal(f.posts[0].side,short?'BUY':'SELL');assert.equal(f.pending(),null);}
});
test('changed position rejects a reviewed reduction without a send',async()=>{const f=reductionFixture();await f.orders.preview(f.input);f.change();await assert.rejects(f.orders.submit(f.input),/cambió/);assert.equal(f.posts.length,0);});
test('ambiguous reduction is queried without resending',async()=>{const f=reductionFixture();f.fail();await assert.rejects(f.orders.submit(f.input),/sin confirmación/);await assert.rejects(f.orders.submit(f.input),/pendiente/);await f.orders.reconcile();assert.equal(f.posts.length,1);assert.equal(f.pending(),null);});
test('temporary snapshot failure retains terminal reduction for reconciliation',async()=>{const f=reductionFixture();f.fail();await assert.rejects(f.orders.submit(f.input));f.offline(true);await assert.rejects(f.orders.reconcile(),/offline/);assert.ok(f.pending());f.offline(false);await f.orders.reconcile();assert.equal(f.pending(),null);assert.equal(f.posts.length,1);});

test('a manual request waits for account maintenance instead of reporting an open operation',async()=>{
 const f=fixture();const original=f.client.snapshot;let release,first=true;
 f.client.snapshot=()=>{if(first){first=false;return new Promise(resolve=>{release=()=>original().then(resolve);});}return original();};
 const monitor=f.orders.monitor();
 const send=f.orders.submit({symbol:'BTCUSDT',action:'OPEN',side:'BUY',budget:{unit:'USDT',amount:'5'}});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(f.posts.length,0);
 release();await monitor;await send;assert.equal(f.posts.length,1);
});

test('external LIMIT drag preserves total quantity and reduce-only while cancellation targets only its id',async()=>{
 const calls=[];let order={orderId:42,symbol:'BTCUSDT',type:'LIMIT',positionSide:'BOTH',status:'PARTIALLY_FILLED',side:'SELL',origQty:'2',executedQty:'0.5',price:'110',reduceOnly:true};
 const client={exchangeInfo:async()=>({symbols:[{symbol:'BTCUSDT',filters:[{filterType:'PRICE_FILTER',tickSize:'0.1',minPrice:'0.1',maxPrice:'100000'}]}]}),signed:async(path,p,m='GET')=>{calls.push({p,m});if(m==='PUT')order={...order,price:p.price};if(m==='DELETE')order={...order,status:'CANCELED'};return {...order};}};
 const engine=createDemoOrders({client,journal:{get:()=>null}});
 await engine.moveProtection({symbol:'BTCUSDT',kind:'LIMIT',orderId:'order:42',price:'111',expectedPrice:'110'});
 assert.deepEqual(calls.find(c=>c.m==='PUT').p,{symbol:'BTCUSDT',orderId:'42',side:'SELL',quantity:'2',price:'111',reduceOnly:'true'});
 await engine.cancelChartOrder({symbol:'BTCUSDT',kind:'LIMIT',orderId:'order:42',expectedPrice:'111'});assert.equal(calls.filter(c=>c.m==='DELETE').length,1);
 await assert.rejects(engine.moveProtection({symbol:'BTCUSDT',kind:'LIMIT',orderId:'order:42',price:'112'}),/pendiente/);assert.equal(calls.filter(c=>c.m==='PUT').length,1);
});

test('missing OPEN is released only after separated absence checks and complete exchange evidence',async()=>{
 for(const obstruction of ['', 'history', 'truncated', 'position', 'open', 'network','credentials']){
 let pending={id:'absent',symbol:'BTCUSDT',action:'OPEN',createdAt:Date.now()-120000,quantity:'1',credentialRevision:1};const records=[],calls=[];
 const client={snapshot:async()=>({positions:obstruction==='position'?[{symbol:'BTCUSDT'}]:[]}),signed:async(path,p,method)=>{
  calls.push({path,method});assert.notEqual(method,'POST');
  if(path.endsWith('/order'))throw Object.assign(Error('not found'),{code:-2013});
  if(obstruction==='network')throw Error('network');
  if(path.endsWith('/allOrders'))return obstruction==='history'?[{symbol:'BTCUSDT',clientOrderId:'absent'}]:obstruction==='truncated'?Array(1000).fill({symbol:'BTCUSDT',clientOrderId:'other'}):[];
  return obstruction==='open'?[{symbol:'BTCUSDT'}]:[];
 }};
 const engine=createDemoOrders({client,credentialRevision:()=>obstruction==='credentials'?2:1,journal:{get:()=>pending,set:r=>pending=r,record:r=>records.push(r)}});
 await assert.rejects(engine.reconcile());assert.ok(pending);
 if(obstruction==='credentials'){assert.equal(pending.notFoundAt,undefined);continue;}
 await assert.rejects(engine.reconcile());assert.equal(calls.filter(c=>c.path.endsWith('/allOrders')).length,0);
 pending.notFoundAt-=6000;
 if(obstruction) {await assert.rejects(engine.reconcile());assert.ok(pending);}
 else {const result=await engine.reconcile();assert.equal(result.status,'REJECTED');assert.equal(pending,null);assert.match(result.resolution,/ausencia/);}
 }
});
test('recent missing order and missing close are never discarded',async()=>{
 for(const action of ['OPEN','CLOSE']){
 let pending={id:'absent',symbol:'BTCUSDT',action,createdAt:Date.now()-(action==='CLOSE'?120000:0)};
 const engine=createDemoOrders({client:{signed:async()=>{throw Object.assign(Error('not found'),{code:-2013});}},journal:{get:()=>pending,set:r=>pending=r}});
 await assert.rejects(engine.reconcile());assert.ok(pending);assert.equal(pending.notFoundAt,undefined);
 }
});


test('grid preparation waits out 429, rechecks guard and never retries a dispatched grid',async()=>{
 const {prepareGridWithCooldown}=require('./demo-orders');let now=0,calls=0,checks=0;
 const limited=()=>Object.assign(Error('rate limit'),{httpStatus:429,retryAt:2500});
 const result=await prepareGridWithCooldown(async()=>{calls++;if(calls===1)throw limited();return 'ready';},{guard:()=>checks++,canRetry:()=>true,now:()=>now,sleep:async ms=>{now+=ms;}});
 assert.equal(result,'ready');assert.equal(now,2500);assert.equal(calls,2);assert.ok(checks>=4);
 calls=0;await assert.rejects(prepareGridWithCooldown(async()=>{calls++;throw limited();},{guard:()=>{},canRetry:()=>false}),/rate limit/);assert.equal(calls,1);
});
test('grid cooldown honors stop and does not retry network ambiguity or a long ban',async()=>{
 const {prepareGridWithCooldown}=require('./demo-orders');let now=0,calls=0,stopped=false;
 await assert.rejects(prepareGridWithCooldown(async()=>{calls++;throw Object.assign(Error('rate'),{code:'RATE_LIMIT',retryAt:2000});},{guard:()=>{if(stopped)throw Error('stopped');},canRetry:()=>true,now:()=>now,sleep:async ms=>{now+=ms;stopped=true;}}),/stopped/);assert.equal(calls,1);
 for(const error of [Object.assign(Error('network'),{code:'NETWORK'}),Object.assign(Error('long ban'),{httpStatus:429,retryAt:200000})]){
  await assert.rejects(prepareGridWithCooldown(async()=>{throw error;},{guard:()=>{},canRetry:()=>true,now:()=>0,sleep:()=>assert.fail('must not wait')}),e=>e===error);
 }
});


test('automatic activation identifies the locally pending symbol without sending or deleting it',async()=>{
 const pending={id:'pending',symbol:'ORDERUSDT',action:'OPEN'};
 const engine=createDemoOrders({client:{signed:()=>assert.fail('no exchange mutation'),snapshot:()=>assert.fail('no snapshot needed')},journal:{get:()=>pending,set:()=>assert.fail('do not clear pending')}});
 await assert.rejects(engine.reconcileFlat(),/ORDERUSDT.*Verificar última orden/);
});

test('old missing OPEN is archived flat without inventing a rejection or resending',async()=>{
 for(const obstruction of ['', 'position','open','conditional','credentials','network','truncated']){
  let pending={id:'old',symbol:'BIRBUSDT',action:'OPEN',createdAt:Date.now()-30*86400000,credentialRevision:1};const records=[];
  const client={snapshot:async()=>({positions:obstruction==='position'?[{symbol:'BIRBUSDT',quantity:'1'}]:[]}),signed:async(path,p,method)=>{
   assert.notEqual(method,'POST');
   if(path.endsWith('/order'))throw Object.assign(Error('missing'),{code:-2013});
   if(obstruction==='network')throw Error('offline');
   if(path.endsWith('/allOrders')){assert.ok(p.endTime-p.startTime<=7*86400000);return obstruction==='truncated'?Array(1000).fill({symbol:'BIRBUSDT',clientOrderId:'other'}):[];}
   return (obstruction==='open'&&path.endsWith('/openOrders'))||(obstruction==='conditional'&&path.endsWith('/openAlgoOrders'))?[{symbol:'BIRBUSDT'}]:[];
  }};
  const engine=createDemoOrders({client,credentialRevision:()=>obstruction==='credentials'?2:1,journal:{get:()=>pending,set:v=>pending=v,record:r=>records.push(r)}});
  await assert.rejects(engine.reconcile());assert.ok(pending);
  if(obstruction==='credentials')continue;
  pending.notFoundAt-=6000;
  if(obstruction){await assert.rejects(engine.reconcile());assert.ok(pending);}
  else{const result=await engine.reconcile();assert.equal(pending,null);assert.equal(result.status,'RECONCILED_FLAT');assert.equal(result.historicalOutcome,'UNKNOWN');assert.equal(result.executedQty,undefined);assert.equal(records.length,1);}
 }
});


test('legacy BIRBUSDT CLOSE archives only fully verified flat exposure, never replays or invents a fill',async()=>{
 for(const obstruction of ['', 'position','open','conditional','missingIdentity','wrongIdentity','revision','legacyMigration','missingRecord','network','history','truncated','malformed','changedDuring']){
  const original={id:'fs-1cfd499e90864c9194283a2319646643',symbol:'BIRBUSDT',action:'CLOSE',entryType:'MARKET',side:'BUY',quantity:'4696',createdAt:1792772838242,previousPosition:{symbol:'BIRBUSDT',quantity:'-4696'}};
  let pending={...original},changed=false;const records=[{...original,status:'UNKNOWN'}],calls=[];
  const client={snapshot:async()=>{if(obstruction==='changedDuring')changed=true;return {positions:obstruction==='position'?[{symbol:'BIRBUSDT',quantity:'-1'}]:[]};},signed:async(path,params,method='GET')=>{
   calls.push({path,params,method});assert.equal(method,'GET');
   if(path.endsWith('/order'))throw Object.assign(Error('missing'),{code:-2013});
   if(obstruction==='network')throw Error('offline');
   if(path.endsWith('/allOrders')){assert.equal(params.startTime,original.createdAt-60000);return obstruction==='history'?[{symbol:original.symbol,clientOrderId:original.id}]:obstruction==='truncated'?Array(1000).fill({symbol:original.symbol,clientOrderId:'other'}):obstruction==='malformed'?{}:[];}
   return obstruction==='open'&&path.endsWith('/openOrders')||obstruction==='conditional'&&path.endsWith('/openAlgoOrders')?[{symbol:original.symbol}]:[];
  }};
  if(obstruction==='wrongIdentity')pending.credentialFingerprint='other';
  if(obstruction==='revision')pending.credentialRevision=2;
  const engine=createDemoOrders({client,credentialRevision:()=>1,credentialBinding:()=>obstruction==='missingIdentity'?null:{fingerprint:changed?'changed':'bound-key',revision:1,initialBinding:obstruction!=='legacyMigration'},journal:{get:()=>pending,set:r=>pending=r,history:()=>obstruction==='missingRecord'?[]:records,record:r=>records.push(r)}});
  await assert.rejects(engine.reconcile());assert.ok(pending);
  if(!pending.notFoundAt)continue;
  await assert.rejects(engine.reconcile());assert.equal(calls.filter(c=>c.path.endsWith('/allOrders')).length,0);
  pending.notFoundAt-=6000;
  if(obstruction){await assert.rejects(engine.reconcile());assert.ok(pending);}
  else{const result=await engine.reconcile();assert.equal(pending,null);assert.equal(result.status,'RECONCILED_FLAT');assert.equal(result.historicalOutcome,'UNKNOWN');assert.equal(result.executedQty,undefined);assert.equal(records[0].status,'UNKNOWN');}
 }
});


test('pending reconciliation runs before maintenance yields to a triggered trailing',async()=>{
 let pending={id:'pending-entry',symbol:'BTCUSDT',action:'OPEN',quantity:'0.01'},queried=0;
 const f=fixture();const signed=f.client.signed;
 f.client.signed=async(...args)=>{if(args[0].endsWith('/order'))queried++;return signed(...args);};
 const trailing={triggered:()=>[{}]};
 const engine=createDemoOrders({client:f.client,trailing,journal:{get:()=>pending,set:v=>pending=v}});
 const result=await engine.monitor();
 assert.equal(queried,1);assert.equal(pending,null);assert.equal(result,null);
});

test('automatic preparation queries an uncertain close and preserves the journal on network error',async()=>{
 const pending={id:'close-pending',symbol:'UAIUSDT',action:'CLOSE'},calls=[];
 const client={signed:async(path,params,method='GET')=>{calls.push({path,params,method});throw Error('offline');}};
 const engine=createDemoOrders({client,journal:{get:()=>pending,set:()=>assert.fail('must retain uncertain journal')}});
 await assert.rejects(engine.executeAutomatic({}, {symbol:'BTCUSDT'},()=>{}),/UAIUSDT.*offline/);
 assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');assert.equal(calls[0].params.origClientOrderId,'close-pending');
});


test('flat reconciled close finishes only its matching trailing cycle and account',async()=>{
 for(const obstruction of ['', 'position','group','order','account','revision','quantity','pending']){
  const row={id:'cycle',symbol:'UAIUSDT',direction:'LONG',quantity:'2981',status:'CLOSING',closeId:'close'};
  const record={id:'close',trailingId:'cycle',symbol:'UAIUSDT',action:'CLOSE',side:'SELL',quantity:'2981',status:'RECONCILED_FLAT',historicalOutcome:'UNKNOWN',reconciledCredentialFingerprint:'key',credentialRevision:3,updatedAt:123};
  if(obstruction==='order')record.id='other';if(obstruction==='account')record.reconciledCredentialFingerprint='other';if(obstruction==='revision')record.credentialRevision=2;if(obstruction==='quantity')record.quantity='1';
  const account={positions:obstruction==='position'?[{symbol:'UAIUSDT',quantity:'1'}]:[]};
  const engine=createDemoOrders({client:{snapshot:async()=>account},credentialRevision:()=>3,credentialBinding:()=>({fingerprint:'key',revision:3}),journal:{get:()=>obstruction==='pending'?{id:'close'}:null,history:()=>[record]},protection:{list:()=>[{id:obstruction==='group'?'other':'cycle',symbol:'UAIUSDT',closed:true}]},trailing:{list:()=>[row],sync:()=>{},update:(id,fields)=>{assert.equal(id,row.id);Object.assign(row,fields);}}});
  if(obstruction==='pending')await assert.rejects(engine.reconcileFlat());else await engine.reconcileFlat();
  assert.equal(row.status,obstruction?'CLOSING':'FINISHED');
  if(!obstruction){assert.equal(row.historicalOutcome,'UNKNOWN');assert.equal(row.closeId,'close');}
  assert.equal(record.status,'RECONCILED_FLAT');
 }
});
