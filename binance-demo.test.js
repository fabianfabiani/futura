const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { createDemoClient } = require('./binance-demo');
const credentials = () => ({ apiKey: 'test-key', secret: 'test-secret' });
const response = data => ({ ok: true, status: 200, json: async () => data });
test('signs testnet-only GET requests and projects account data', async () => {
  const calls = [];
  const client = createDemoClient({ credentials, fetchImpl: async (url, options) => {
    calls.push([url, options]);
    const path = new URL(url).pathname;
    if (path.endsWith('/time')) return response({ serverTime: 1000 });
    if (path.endsWith('/account')) return response({ assets: [] });
    return response([{ symbol: 'BTCUSDT', positionSide: 'BOTH', positionAmt: '1', entryPrice: '100', unRealizedProfit: '2' },
      { symbol: 'ETHUSDT', positionSide: 'BOTH', positionAmt: '0' }]);
  }});
  const account = await client.snapshot();
  assert.equal(account.positions.length, 1);
  assert.equal(account.positions[0].entryPrice, '100');
  assert.equal(account.positions[0].unrealizedProfit, '2');
  const url = new URL(calls[1][0]);
  assert.equal(url.origin, 'https://demo-fapi.binance.com');
  assert.equal(calls[1][1].method, 'GET');
  const signature = url.searchParams.get('signature');
  url.searchParams.delete('signature');
  assert.equal(signature, createHmac('sha256', 'test-secret').update(url.searchParams.toString()).digest('hex'));
  assert.equal(JSON.stringify(account).includes('test-secret'), false);
});

test('explicit validation errors are definitive but timeouts and duplicates are not', async () => {
  for (const [code, status, definitive] of [[-2027, 400, true], [-2021, 400, true], [-1007, 504, false], [-4116, 400, false]]) {
    const client = createDemoClient({ credentials, fetchImpl: async () => ({ ok: false, status,
      json: async () => ({ code, msg: 'potential sensitive diagnostic' }) }) });
    await assert.rejects(client.snapshot(), error => error.code === code &&
      error.definitiveRejection === definitive && !error.message.includes('sensitive'));
  }
});
test('malformed position list cannot be interpreted as a flat account', async () => {
  const client = createDemoClient({ credentials, fetchImpl: async url => {
    const path = new URL(url).pathname;
    if (path.endsWith('/time')) return response({ serverTime: 1000 });
    if (path.endsWith('/account')) return response({ assets: [] });
    return response([{ symbol: 'BTCUSDT', positionSide: 'BOTH', positionAmt: 'invalid' }]);
  } });
  await assert.rejects(client.snapshot(), /inválidas/);
});
test('missing credentials never send network requests', async () => {
  const client = createDemoClient({ credentials: () => ({}), fetchImpl: () => assert.fail() });
  await assert.rejects(client.snapshot(), /Faltan/);
});
test('network errors do not leak signed URLs', async () => {
  const client = createDemoClient({ credentials, fetchImpl: async () => { throw Error('SECRET'); } });
  await assert.rejects(client.snapshot(), error => !error.message.includes('SECRET'));
});
test('rate limiting prevents immediate retries', async () => {
  let calls = 0;
  const client = createDemoClient({ credentials, now: () => 0, fetchImpl: async () => {
    calls++; return { ok: false, status: 429, headers: { get: () => '60' } };
  }});
  await assert.rejects(client.snapshot(), /429/);
  await assert.rejects(client.snapshot(), /Pausa/);
  assert.equal(calls, 1);
});
test('credential presence check returns no key and performs no network request', () => {
  const client = createDemoClient({ credentials, fetchImpl: () => assert.fail() });
  assert.equal(client.validateCredentials(), true);
  const missing = createDemoClient({ credentials: () => ({}), fetchImpl: () => assert.fail() });
  assert.throws(() => missing.validateCredentials(), error => error.code === 'MISSING_CREDENTIALS');
});
test('HTTP diagnostics preserve status but discard server message and signed URL', async () => {
  const client = createDemoClient({ credentials, fetchImpl: async () => ({ ok: false, status: 451,
    json: async () => ({ msg: 'SECRET' }) }) });
  await assert.rejects(client.snapshot(), error => error.httpStatus === 451 && !error.message.includes('SECRET'));
});


test('reads regular and conditional pending orders without any trade request', async () => {
 const calls = [];
 const client = createDemoClient({ credentials, fetchImpl: async (url, options) => {
   calls.push(options.method);
   const path = new URL(url).pathname;
   if (path.endsWith('/time')) return response({ serverTime: 1000 });
   if (path.endsWith('/openOrders')) return response([{ orderId: 1, symbol: 'BTCUSDT', side: 'BUY', type: 'LIMIT', status: 'PARTIALLY_FILLED', origQty: '1', executedQty: '0.2', price: '100' }]);
   return response([{ algoId: 1, symbol: 'BTCUSDT', side: 'SELL', orderType: 'STOP_MARKET', algoStatus: 'NEW', triggerPrice: '90', quantity: '0', closePosition: true }]);
 } });
 const result = await client.openOrders();
 assert.deepEqual(result.orders.map(o => o.id), ['order:1','algo:1']);
 assert.equal(result.orders[0].filled, '0.2');
 assert.equal(result.orders[1].closePosition, true);
 assert.equal(result.orders[1].filled, null);
 assert(calls.every(method => method === 'GET'));
});
test('invalid pending-order responses never masquerade as empty account', async () => {
 const client = createDemoClient({ credentials, fetchImpl: async url => response(new URL(url).pathname.endsWith('/time') ? { serverTime: 1000 } : {}) });
 await assert.rejects(client.openOrders(), /inválida/);
});

const fill = { id: 1, orderId: 2, symbol: 'BTCUSDT', side: 'SELL', price: '100', qty: '0.1', commission: '0.005', commissionAsset: 'USDT', realizedPnl: '-1.2', time: 999999999 };
test('execution history is read-only, bounded and retains commission currency', async () => {
 const calls = [];
 const client = createDemoClient({ credentials, now: () => 1000000000, fetchImpl: async (url, options) => {
   calls.push([new URL(url), options.method]);
   return response(url.includes('/time?') || new URL(url).pathname.endsWith('/time') ? { serverTime: 1000000000 } : [fill]);
 } });
 const result = await client.executions({ symbol: 'BTCUSDT', limit: 999999, path: '/order' });
 assert.equal(result.executions[0].realizedPnl, '-1.2');
 assert.equal(result.executions[0].commissionAsset, 'USDT');
 assert.equal(result.executions[0].orderId, '2');
 assert.equal(result.limitReached, false);
 assert(calls.every(c => c[1] === 'GET'));
 assert.equal(calls[1][0].pathname, '/fapi/v1/userTrades');
 assert.equal(calls[1][0].searchParams.get('limit'), '1000');
 assert.equal(result.endTime - result.startTime, 604800000);
});
test('execution history rejects foreign symbols, invalid numeric data and unsafe ids', async () => {
 for (const bad of [{...fill, symbol:'ETHUSDT'}, {...fill, price:''}, {...fill, id:1e20}, {...fill, time:0}, {...fill, commission:null}]) {
  const client = createDemoClient({ credentials, now: () => 1000000000, fetchImpl: async url => response(new URL(url).pathname.endsWith('/time') ? {serverTime:1000000000} : [bad]) });
  await assert.rejects(client.executions({symbol:'BTCUSDT'}), /inválida/);
 }
 const client = createDemoClient({ credentials, fetchImpl: () => assert.fail('no request expected') });
 await assert.rejects(client.executions({symbol:'BTCUSDT&side=BUY'}), /inválido/);
});

test('position snapshot preserves exchange risk fields without deriving liquidation', async () => {
 const client=createDemoClient({credentials,fetchImpl:async url=>{
  const path=new URL(url).pathname;
  if(path.endsWith('/time'))return response({serverTime:1000});
  if(path.endsWith('/account'))return response({assets:[],totalMaintMargin:'2',totalMarginBalance:'1000'});
  if(path.endsWith('/symbolConfig'))return response([{symbol:'CTUSDT',leverage:20,marginType:'CROSSED'}]);
  return response([{symbol:'CTUSDT',positionSide:'BOTH',positionAmt:'-188',entryPrice:'0.5181893',markPrice:'0.517',unRealizedProfit:'0.2',breakEvenPrice:'0.5179302',liquidationPrice:'6.779183',notional:'-97.2',positionInitialMargin:'4.85',maintMargin:'0.2'}]);
 }});
 const account=await client.snapshot();
 assert.equal(account.totalMarginBalance,'1000');
 assert.equal(account.positions[0].liquidationPrice,'6.779183');assert.equal(account.positions[0].positionInitialMargin,'4.85');assert.equal(account.positions[0].leverage,20);
});

test('user stream lifecycle uses API-key header only and does not expose arbitrary methods',async()=>{
 const {createFuturesClient}=require('./binance-demo');const calls=[];
 const client=createFuturesClient({environment:'REAL',credentials:()=>({apiKey:'test-key',secret:'test-secret'}),fetchImpl:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({listenKey:'private-token'}),headers:{get:()=>null}};}});
 await client.userStream('POST');await client.userStream('PUT');
 assert.equal(calls.length,2);for(const c of calls){assert.equal(c.url,'https://fapi.binance.com/fapi/v1/listenKey');assert.equal(c.options.headers['X-MBX-APIKEY'],'test-key');assert.equal(c.options.redirect,'error');assert.ok(!c.url.includes('signature'));}
 assert.throws(()=>client.userStream('DELETE'),/inválida/);
});

test('shared server clock avoids a time request per signed endpoint and ignores local clock jumps',async()=>{
 let mono=0,timeCalls=0,wall=999999999;const stamps=[];
 const client=createDemoClient({credentials,now:()=>wall,monotonic:()=>mono,fetchImpl:async url=>{const u=new URL(url);if(u.pathname.endsWith('/time')){timeCalls++;return response({serverTime:100000});}stamps.push(Number(u.searchParams.get('timestamp')));return response({});}});
 await Promise.all([client.signed('/a'),client.signed('/b')]);mono+=1000;wall+=9999999;await client.signed('/c');
 assert.equal(timeCalls,1);assert.deepEqual(stamps,[100000,100000,101000]);
});
test('only explicit timestamp rejection resynchronizes and retries the same order once',async()=>{
 let posts=0,timeCalls=0;const ids=[];
 const client=createDemoClient({credentials,monotonic:()=>0,fetchImpl:async(url,options)=>{const u=new URL(url);if(u.pathname.endsWith('/time')){timeCalls++;return response({serverTime:100000});}posts++;ids.push(u.searchParams.get('newClientOrderId'));if(posts===1)return {ok:false,status:400,json:async()=>({code:-1021})};return response({status:'FILLED'});}});
 await client.signed('/fapi/v1/order',{newClientOrderId:'same-id'},'POST');assert.equal(posts,2);assert.equal(timeCalls,2);assert.deepEqual(ids,['same-id','same-id']);
 let sent=0;const unknown=createDemoClient({credentials,fetchImpl:async url=>{if(new URL(url).pathname.endsWith('/time'))return response({serverTime:100000});sent++;throw Error('timeout');}});
 await assert.rejects(unknown.signed('/fapi/v1/order',{},'POST'),/conectar/);assert.equal(sent,1);
});


test('transient reads retry once while rate limits and mutations do not replay',async()=>{
 for(const method of ['GET','POST','PUT','DELETE']){
 let count=0;const client=createDemoClient({credentials,fetchImpl:async url=>{if(new URL(url).pathname.endsWith('/time'))return response({serverTime:100000});if(++count===1)throw Error('network');return response({ok:true});}});
 if(method==='GET')await client.signed('/read',{},method);else await assert.rejects(client.signed('/write',{},method));
 assert.equal(count,method==='GET'?2:1);
 }
 let count=0;const client=createDemoClient({credentials,fetchImpl:async url=>{if(new URL(url).pathname.endsWith('/time'))return response({serverTime:100000});count++;return {ok:false,status:429,headers:{get:()=>120},json:async()=>({code:-1003})};}});
 await assert.rejects(client.signed('/read'));assert.equal(count,1);
});

test('exchange rules share one short-lived read and refresh after expiry',async()=>{
 let calls=0,time=100;const client=createDemoClient({credentials,now:()=>time,fetchImpl:async()=>{calls++;return response({symbols:[{symbol:'BTCUSDT'}]});}});
 const [a,b]=await Promise.all([client.exchangeInfo(),client.exchangeInfo()]);assert.equal(calls,1);a.symbols[0].symbol='BAD';assert.equal(b.symbols[0].symbol,'BTCUSDT');
 await client.exchangeInfo();assert.equal(calls,1);time+=60001;await client.exchangeInfo();assert.equal(calls,2);
});

test('explicit rate rejection and local cooldown never leave an uncertain write',async()=>{
 let calls=0;
 const client=createDemoClient({credentials,now:()=>1000,fetchImpl:async url=>{
  if(new URL(url).pathname.endsWith('/time'))return response({serverTime:1000});
  calls++;return {ok:false,status:429,headers:{get:()=> '60'},json:async()=>({code:-1003})};
 }});
 await assert.rejects(client.signed('/fapi/v1/order',{},'POST'),e=>e.code===-1003&&e.definitiveRejection===true);
 await assert.rejects(client.signed('/fapi/v1/order',{},'POST'),e=>e.notDispatched===true&&e.definitiveRejection===true);
 assert.equal(calls,1);
});

test('complete execution history splits full time windows and preserves 1001 fills',async()=>{
 const end=1000000000,start=end-604800000,all=Array.from({length:1001},(_,i)=>({...fill,id:i+1,time:start+i*600000}));let queries=0;const client=createDemoClient({credentials,now:()=>end,fetchImpl:async url=>{const u=new URL(url);if(u.pathname.endsWith('/time'))return response({serverTime:end});queries++;const a=Number(u.searchParams.get('startTime')),b=Number(u.searchParams.get('endTime'));return response(all.filter(r=>r.time>=a&&r.time<=b).slice(0,1000));}});const result=await client.executions({symbol:'BTCUSDT',complete:true});assert.equal(result.executions.length,1001);assert.equal(result.limitReached,false);assert.equal(queries,3);
});

test('history position verification reads only the requested symbol without account/config endpoints',async()=>{
 const paths=[];const client=createDemoClient({credentials,fetchImpl:async url=>{const u=new URL(url);paths.push(u.pathname);if(u.pathname.endsWith('/time'))return response({serverTime:1000});assert.equal(u.searchParams.get('symbol'),'BTCUSDT');return response([{symbol:'BTCUSDT',positionSide:'BOTH',positionAmt:'-2',entryPrice:'100',updateTime:999}]);}});const result=await client.historyPositions('BTCUSDT');assert.equal(result.positions[0].quantity,'-2');assert.deepEqual(paths,['/fapi/v1/time','/fapi/v3/positionRisk']);
});

test('concurrent identical reads coalesce, mutations invalidate and are never coalesced',async()=>{
 let reads=0,writes=0;const finish=[];const client=createDemoClient({credentials,fetchImpl:async(url,options)=>{
 if(new URL(url).pathname.endsWith('/time'))return response({serverTime:Date.now()});
 if(options.method==='POST'){writes++;return response({ok:true});}
 reads++;return new Promise(resolve=>finish.push(()=>resolve(response({symbol:'BTCUSDT'}))));
 }});
 const a=client.signed('/fapi/v1/leverageBracket',{symbol:'BTCUSDT'}),b=client.signed('/fapi/v1/leverageBracket',{symbol:'BTCUSDT'});
 await new Promise(r=>setImmediate(r));assert.equal(reads,1);
 await Promise.all([client.signed('/fapi/v1/leverage',{symbol:'BTCUSDT',leverage:10},'POST'),client.signed('/fapi/v1/leverage',{symbol:'BTCUSDT',leverage:10},'POST')]);assert.equal(writes,2);
 const c=client.signed('/fapi/v1/leverageBracket',{symbol:'BTCUSDT'});await new Promise(r=>setImmediate(r));assert.equal(reads,2);finish.forEach(f=>f());await Promise.all([a,b,c]);
});

for(const type of ['TAKE_PROFIT_MARKET','STOP_MARKET'])test('delayed '+type+' listing uses verified id without replay',async()=>{
 const intent={symbol:'TESTUSDT',type,side:'BUY',positionSide:'BOTH',triggerPrice:'0.10307',clientAlgoId:'test-new'};
 const active={...intent,algoId:123,algoStatus:'NEW',closePosition:true};
 let posts=0,reads=0,row=active,listed=[];
 const client=createDemoClient({credentials,fetchImpl:async(url,opt)=>{
   const u=new URL(url);
   if(u.pathname.endsWith('/time'))return response({serverTime:1000});
   if(u.pathname.endsWith('/openOrders'))return response([]);
   if(u.pathname.endsWith('/openAlgoOrders'))return response(listed);
   assert.equal(u.pathname,'/fapi/v1/algoOrder');
   assert.equal(u.searchParams.get('clientAlgoId'),intent.clientAlgoId);
   if(opt.method==='POST'){posts++;return response(active);}
   reads++;return response(row);
 }});
 await client.signed('/fapi/v1/algoOrder',intent,'POST');
 const poll=async()=> (await client.openOrders({verifyRecent:true})).orders;
 assert.equal((await client.openOrders()).orders.length,0);
 for(const invalid of [{symbol:'OTHERUSDT'},{triggerPrice:'1'},{clientAlgoId:'other'},{side:'SELL'}]){
   row={...active,...invalid};assert.equal((await poll()).length,0);
 }
 row=active;assert.equal((await poll())[0].id,'algo:123');
 listed=[active];assert.equal((await poll()).length,1);
 listed=[];assert.equal((await poll()).length,0);
 assert.equal(posts,1);assert.equal(reads,5);
});
