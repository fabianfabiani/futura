const {test}=require('node:test');const assert=require('node:assert/strict');
const {createDemoOrders}=require('./demo-orders');const {createDemoProtection}=require('./demo-protection');
async function fixture(short=false,unprotected=false,extras={}){
 let position={symbol:'BTCUSDT',positionSide:'BOTH',quantity:short?'-1':'1',entryPrice:'100',updateTime:1},pending=null,groups=[],history=[],order;
 const state={timeout:false,offline:false,external:false,partial:false,wrong:false,max:'1000000'},posts=[],algos=new Map();
 const contract={symbol:'BTCUSDT',status:'TRADING',contractType:'PERPETUAL',quoteAsset:'USDT',filters:[{filterType:'LOT_SIZE',stepSize:'0.001',minQty:'0.001',maxQty:'10000'},{filterType:'PRICE_FILTER',tickSize:'0.01',minPrice:'0.01',maxPrice:'1000000'},{filterType:'MIN_NOTIONAL',notional:'5'}]};
 const client={environment:'REAL',snapshot:async()=>{if(state.offline)throw Error('offline');return {positions:[position],assets:[{asset:'USDT',availableBalance:'1000'}]};},exchangeInfo:async()=>({symbols:[contract]}),markPrice:async()=>({markPrice:'100'}),signed:async(path,p={},method='GET')=>{
  if(path.endsWith('/dual'))return {dualSidePosition:false};if(path.endsWith('/multiAssetsMargin'))return {multiAssetsMargin:false};
  if(path.endsWith('/symbolConfig'))return [{symbol:p.symbol,leverage:10,marginType:'CROSSED',maxNotionalValue:state.max}];
  if(path.endsWith('/commissionRate'))return {symbol:p.symbol,takerCommissionRate:'0.0004'};
  if(path.endsWith('/openOrders'))return [];
  if(path.endsWith('/openAlgoOrders'))return [...algos.values()].filter(o=>o.algoStatus==='NEW');
  if(path.endsWith('/userTrades'))return p.orderId?[{id:2,orderId:state.external?999:2,qty:order.executedQty}]:[{id:900,orderId:1,qty:'1'}];
  if(path.endsWith('/algoOrder')){if(method==='POST'){const o={...p,algoStatus:'NEW'};algos.set(p.clientAlgoId,o);return o;}return algos.get(p.clientAlgoId);}
  if(path.endsWith('/order')){
   if(method==='POST'){
    assert.ok(pending);posts.push(p);const qty=p.type==='LIMIT'?'0':state.partial?String(Number(p.quantity)/2):p.quantity;
    position={...position,quantity:String((short?-1:1)*(1+Number(qty))),updateTime:2};
    order={orderId:2,symbol:p.symbol,clientOrderId:p.newClientOrderId,side:p.side,type:p.type,reduceOnly:false,origQty:p.quantity,executedQty:qty,status:p.type==='LIMIT'?'NEW':state.partial?'EXPIRED':'FILLED'};
    if(state.timeout)throw Error('timeout');return state.wrong?{...order,clientOrderId:'wrong'}:order;
   }return order;
  }throw Error(path);
 }};
 const protection=createDemoProtection({client,store:{get:()=>structuredClone(groups),set:g=>groups=structuredClone(g)}});
 if(!unprotected)await protection.install('BTCUSDT',{tpPercent:'1',slPercent:'3'});
 const orders=createDemoOrders({...extras,client,protection,journal:{get:()=>pending,set:r=>pending=r,history:()=>history,record:r=>history=[r,...history.filter(x=>x.id!==r.id)]}});
 return {client,orders,protection,state,posts,algos,fill:(qty,status)=>{position={...position,quantity:String((short?-1:1)*(1+Number(qty))),updateTime:Number(position.updateTime)+1};order={...order,executedQty:String(qty),status};},history:()=>history,pending:()=>pending,change:()=>position={...position,updateTime:3},input:{symbol:'BTCUSDT',action:'ADD',budget:{unit:'USDT',amount:'10'},expectedPosition:{...position}}};
}
for(const short of [true,false])test(`add USDT to ${short?'SHORT':'LONG'} reconciles missing old edit and preserves external contract-price TP`,async()=>{
 const side=short?'BUY':'SELL';let edits=[{id:'old-edit',symbol:'BTCUSDT',revision:0,phase:'UNKNOWN',missingSince:Date.now()-20000,oldId:'retired',position:JSON.stringify([short?'-2':'2','99',0]),params:{clientAlgoId:'missing',symbol:'BTCUSDT',type:'TAKE_PROFIT_MARKET',closePosition:true,workingType:'MARK_PRICE',side}}];
 const f=await fixture(short,true,{credentialRevision:()=>0,externalEditStore:{get:()=>structuredClone(edits),set:r=>edits=structuredClone(r)}});
 const live={symbol:'BTCUSDT',clientAlgoId:'external-current',type:'TAKE_PROFIT_MARKET',side,positionSide:'BOTH',algoStatus:'NEW',workingType:'CONTRACT_PRICE',closePosition:true,triggerPrice:short?'95':'105',quantity:'0'};f.algos.set(live.clientAlgoId,live);
 const signed=f.client.signed;let conditionalWrites=0;
 f.client.signed=async(path,p,method='GET')=>{if(path.endsWith('/algoOrder')){if(method!=='GET')conditionalWrites++;if(p.clientAlgoId==='retired')return {...live,clientAlgoId:'retired',algoStatus:'CANCELED'};if(p.clientAlgoId==='missing')throw Object.assign(Error('not found'),{code:-2013});}return signed(path,p,method);};
 await f.orders.submit(f.input);assert.equal(edits[0].phase,'ABSENT_RECONCILED');assert.equal(f.posts.length,1);assert.equal(f.posts[0].side,short?'SELL':'BUY');assert.equal(conditionalWrites,0);assert.deepEqual(f.algos.get(live.clientAlgoId),live);assert.equal(f.pending(),null);
});
test('LONG and SHORT add uses shared budget, direction, confirmation and preserves TP/SL',async()=>{
 for(const short of [false,true]){const f=await fixture(short);const before=JSON.stringify(f.protection.active('BTCUSDT').legs.map(l=>l.params));const r=await f.orders.preview(f.input);assert.equal(f.posts.length,0);assert.ok(Number(r.margin)+Number(r.fee)*2<=10);await f.orders.submit({...f.input,quantityCap:r.quantity});assert.equal(f.posts.length,1);assert.equal(f.posts[0].side,short?'SELL':'BUY');assert.equal(f.posts[0].reduceOnly,undefined);assert.equal(f.pending(),null);assert.equal(JSON.stringify(f.protection.active('BTCUSDT').legs.map(l=>l.params)),before);assert.ok(Math.abs(Number(f.protection.active('BTCUSDT').quantity))>1);}
});
test('addition rejects changed position, absent protection and aggregate leverage limit without sending',async()=>{
 for(const mutate of [f=>f.change(),f=>f.algos.clear(),f=>f.state.max='150']){const f=await fixture();mutate(f);await assert.rejects(f.orders.submit(f.input));assert.equal(f.posts.length,0);}
});
test('ambiguous or wrong addition response reconciles same id without duplicate POST',async()=>{
 for(const key of ['timeout','wrong']){const f=await fixture();f.state[key]=true;await assert.rejects(f.orders.submit(f.input),/sin confirmación/);assert.ok(f.pending());await f.orders.reconcile();assert.equal(f.posts.length,1);assert.equal(f.pending(),null);}
});
test('confirmed addition frees global send lock and repairs protections durably without another POST',async()=>{
 const f=await fixture();f.state.timeout=true;await assert.rejects(f.orders.submit(f.input));f.state.external=true;
 const result=await f.orders.reconcile();assert.equal(result.status,'FILLED');assert.equal(result.reconciliationPending,true);assert.equal(f.pending(),null);
 await assert.rejects(f.orders.submit(f.input),/conciliando/);
 f.state.external=false;f.state.offline=true;await f.orders.monitor();assert.equal(f.history()[0].reconciliationPending,true);
 f.state.offline=false;await f.orders.monitor();assert.equal(f.history()[0].reconciliationPending,false);assert.equal(f.history()[0].protectionError,undefined);assert.equal(f.posts.length,1);assert.equal(f.pending(),null);
});
test('partial terminal fill updates protection for actual amount and never resends remainder',async()=>{const f=await fixture();f.state.partial=true;const r=await f.orders.submit(f.input);assert.equal(r.status,'EXPIRED');assert.equal(Math.abs(Number(f.protection.active('BTCUSDT').quantity)),1+Number(r.executedQty));assert.equal(f.posts.length,1);assert.equal(f.pending(),null);});

test('repair marker remains durable while a subsequent network query is in flight',async()=>{
 const f=await fixture();f.state.external=true;await f.orders.submit(f.input);
 assert.equal(f.history()[0].reconciliationPending,true);f.state.external=false;
 let release;const gate=new Promise(resolve=>release=resolve);const original=f.client.signed;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/userTrades'))await gate;return original(path,p,m);};
 const task=f.orders.monitor();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.history()[0].reconciliationPending,true);release();await task;
 assert.equal(f.history()[0].reconciliationPending,false);assert.equal(f.posts.length,1);
});

test('LIMIT addition persists, adopts cumulative partial and full fills once without repeating POST',async()=>{
 for(const short of [false,true]){
 const f=await fixture(short);const initial=await f.orders.submit({...f.input,entryType:'LIMIT',limitPrice:'99'});
 assert.equal(initial.status,'NEW');assert.equal(f.pending(),null);assert.equal(f.posts[0].type,'LIMIT');assert.equal(f.posts[0].price,'99');
 const half=Number(initial.quantity)/2;f.fill(half,'PARTIALLY_FILLED');await f.orders.monitor();
 assert.equal(Math.abs(Number(f.protection.active('BTCUSDT').quantity)),1+half);
 await f.orders.monitor();assert.equal(f.posts.length,1);
 f.fill(initial.quantity,'FILLED');await f.orders.monitor();assert.equal(Math.abs(Number(f.protection.active('BTCUSDT').quantity)),1+Number(initial.quantity));
 assert.equal(f.history()[0].workingLimit,false);assert.equal(f.history()[0].protectionError,undefined);assert.equal(f.posts.length,1);
 }
});


test('unprotected LONG and SHORT positions accept budgeted market and limit additions',async()=>{
 for(const short of [false,true])for(const entryType of ['MARKET','LIMIT']){
 const f=await fixture(short,true);
 const input={...f.input,entryType,...(entryType==='LIMIT'?{limitPrice:'100'}:{})};
 const result=await f.orders.submit(input);assert.equal(f.posts.length,1);assert.equal(f.posts[0].side,short?'SELL':'BUY');
 if(entryType==='LIMIT'){f.fill(f.posts[0].quantity,'FILLED');await f.orders.monitor();}
 assert.equal(f.pending(),null);assert.equal(f.protection.active('BTCUSDT'),undefined);
 assert.ok(!f.history()[0].protectionError);
 }
});


test('external reduce-only exits allow additions without canceling or adopting them',async()=>{
 for(const short of [false,true])for(const algo of [false,true]){
  const f=await fixture(short,true),original=f.client.signed;
  const exit={symbol:'BTCUSDT',positionSide:'BOTH',side:short?'BUY':'SELL',type:algo?'TAKE_PROFIT_MARKET':'LIMIT',reduceOnly:true,origQty:'1',price:'100'};
  f.client.signed=async(path,p,m)=>path.endsWith(algo?'/openAlgoOrders':'/openOrders')?[exit]:original(path,p,m);
  await f.orders.submit(f.input);assert.equal(f.posts.length,1);assert.equal(f.pending(),null);assert.equal(f.protection.active('BTCUSDT'),undefined);
 }
});
test('external entry, wrong side, symbol and hedge orders still block additions',async()=>{
 for(const patch of [{reduceOnly:false},{side:'BUY'},{symbol:'ETHUSDT'},{positionSide:'LONG'}]){
  const f=await fixture(false,true),original=f.client.signed;
  f.client.signed=async(path,p,m)=>path.endsWith('/openOrders')?[{symbol:'BTCUSDT',positionSide:'BOTH',side:'SELL',type:'LIMIT',reduceOnly:true,...patch}]:original(path,p,m);
  await assert.rejects(f.orders.submit(f.input),/pendientes/);assert.equal(f.posts.length,0);assert.equal(f.pending(),null);
 }
});

test('addition refreshes canceled protection from Binance before validation',async()=>{
 const f=await fixture();const group=f.protection.active('BTCUSDT');
 // User canceled one exit remotely; the remaining exit must not become a stale blocker.
 f.algos.get(group.legs.find(l=>l.kind==='TP').params.clientAlgoId).algoStatus='CANCELED';
 await f.orders.submit(f.input);assert.equal(f.posts.length,1);assert.equal(f.pending(),null);
 assert.equal(f.protection.active('BTCUSDT').legs.find(l=>l.kind==='TP').status,'CANCELED');
});
