const {test}=require('node:test');const assert=require('node:assert/strict');
const {createExternalEdits}=require('./external-order-edits');
function fixture(extra={}){
 let data=[],positions=[{symbol:'BTCUSDT',quantity:'-2',entryPrice:'100',updateTime:1}],revision=1;
 const old={symbol:'BTCUSDT',clientAlgoId:'external',orderType:'STOP_MARKET',side:'BUY',positionSide:'BOTH',quantity:'0.7',triggerPrice:'110',reduceOnly:true,workingType:'MARK_PRICE',algoStatus:'NEW',...extra};
 const algos=new Map([['external',old]]),calls=[],state={clock:100000};
 const client={contractPrice:async()=>({price:state.contractPrice}),markPrice:async()=>({markPrice:state.markPrice}),snapshot:async()=>({positions}),exchangeInfo:async()=>({symbols:[{symbol:'BTCUSDT',status:'TRADING',filters:[{filterType:'PRICE_FILTER',tickSize:'0.1',minPrice:'0.1',maxPrice:'100000'}]}]}),signed:async(path,p,method='GET')=>{
  calls.push({method,p:structuredClone(p)});
  if(method==='DELETE'){if(state.deleteRejected)throw Object.assign(Error('rate limit'),{definitiveRejection:true});if(state.deleteTimeout)throw Error('timeout');old.algoStatus='CANCELED';if(state.afterCancel)state.afterCancel();return {};}
  if(method==='POST'){const row={...p,orderType:p.type,algoStatus:'NEW'};algos.set(p.clientAlgoId,row);if(state.badQuantity)row.quantity='99';if(state.closeImpliesReduce)row.reduceOnly=true;if(state.postTimeout)throw Error('timeout');return row;}
  if(path.endsWith('/openOrders'))return [];
  if(path.endsWith('/openAlgoOrders'))return [...algos.values()].filter(o=>o.algoStatus==='NEW');
  const row=algos.get(p.clientAlgoId);if(!row)throw Object.assign(Error('unknown order'),{code:-2013});return structuredClone(row);
 }};
 const store={get:()=>structuredClone(data),set:r=>data=structuredClone(r)};
 const create=()=>createExternalEdits({client,store,credentialRevision:()=>revision,now:()=>state.clock});let engine=create();
 return {get engine(){return engine;},calls,state,old,store,algos,flat:()=>positions=[],change:()=>positions[0].quantity='-3',key:()=>revision++,restart:()=>engine=create(),input:{symbol:'BTCUSDT',clientAlgoId:'external',expectedTriggerPrice:'110',price:'112'}};
}
for(const type of ['STOP_MARKET','TAKE_PROFIT_MARKET','STOP','TAKE_PROFIT'])test('external '+type+' moves trigger preserving size and execution parameters',async()=>{
 const f=fixture({orderType:type,price:'111',timeInForce:'GTC'});await f.engine.edit(f.input);
 const post=f.calls.find(c=>c.method==='POST').p;
 assert.equal(post.quantity,'0.7');assert.equal(post.reduceOnly,'true');assert.equal(post.workingType,'MARK_PRICE');assert.equal(post.side,'BUY');assert.equal(post.triggerPrice,'112');
 if(['STOP','TAKE_PROFIT'].includes(type)){assert.equal(post.price,'111');assert.equal(post.timeInForce,'GTC');}
 assert.equal(f.engine.pending(),false);assert.equal(f.old.algoStatus,'CANCELED');
});
test('external close-all SL preserves closePosition without inventing quantity',async()=>{const f=fixture({closePosition:true,reduceOnly:false,quantity:'0'});await f.engine.edit(f.input);const p=f.calls.find(c=>c.method==='POST').p;assert.equal(p.closePosition,'true');assert.equal(p.quantity,undefined);});
test('opening conditional with no position can move and cancel',async()=>{const f=fixture({reduceOnly:false});f.flat();await f.engine.edit(f.input);assert.equal(f.engine.pending(),false);const g=fixture();await g.engine.edit(g.input,true);assert.equal(g.calls.filter(c=>c.method==='POST').length,0);assert.equal(g.engine.pending(),false);});
test('invalid tick or stale trigger never cancels original order',async()=>{for(const input of [{price:'112.01'},{expectedTriggerPrice:'109'}]){const f=fixture();await assert.rejects(f.engine.edit({...f.input,...input}));assert.equal(f.calls.filter(c=>c.method!=='GET').length,0);}});
test('ambiguous replacement is reconciled after restart without another POST',async()=>{const f=fixture();f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input),/timeout/);assert.equal(f.engine.pending(),true);f.restart();await f.engine.monitor();assert.equal(f.engine.pending(),false);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);});
test('unconfirmed cancellation never creates or retries an order',async()=>{const f=fixture();f.state.deleteTimeout=true;await assert.rejects(f.engine.edit(f.input));f.restart();await f.engine.monitor();await assert.rejects(f.engine.edit(f.input));assert.equal(f.calls.filter(c=>c.method==='DELETE').length,1);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.equal(f.engine.pending(),true);});
test('position changes during cancellation prevent stale replacement',async()=>{const f=fixture();f.state.afterCancel=f.change;await assert.rejects(f.engine.edit(f.input),/posición cambió/);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.equal(f.engine.pending(),false);});
test('wrong replacement quantity remains unresolved and never retries POST',async()=>{const f=fixture();f.state.badQuantity=true;await assert.rejects(f.engine.edit(f.input));await f.engine.monitor();assert.equal(f.engine.pending(),true);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);});
test('different credentials cannot resume an ambiguous edit',async()=>{const f=fixture();f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));f.key();const before=f.calls.length;await f.engine.monitor();assert.equal(f.calls.length,before);assert.equal(f.engine.pending(),true);});

test('close-all replacement accepts Binance implicit reduce-only without sending incompatible fields',async()=>{const f=fixture({closePosition:true,quantity:'0'});f.state.closeImpliesReduce=true;await f.engine.edit(f.input);assert.equal(f.engine.pending(),false);assert.equal(f.calls.find(c=>c.method==='POST').p.reduceOnly,undefined);});

test('unknown protective edit blocks only its symbol; unknown opening edit still blocks account exposure',async()=>{
 for(const closePosition of [true,false]){const f=fixture({closePosition,reduceOnly:false});f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));assert.equal(f.engine.blocks('BTCUSDT'),true);assert.equal(f.engine.blocks('AKEUSDT'),!closePosition);assert.equal(f.engine.blocks(),!closePosition);}
});
for(const status of ['CANCELED','EXPIRED','REJECTED'])test('reconcile a known replacement already '+status+' without resending',async()=>{
 const f=fixture();f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));const r=f.store.get()[0];f.algos.get(r.params.clientAlgoId).algoStatus=status;await f.engine.monitor();assert.equal(f.engine.pending(),false);assert.equal(f.store.get()[0].confirmedStatus,status);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});
test('missing protective replacement needs repeated absence, stable changed position and equivalent protection',async()=>{
 const f=fixture({closePosition:true,quantity:'0'});f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));const r=f.store.get()[0];f.algos.delete(r.params.clientAlgoId);
 await f.engine.monitor();f.state.clock+=11000;await f.engine.monitor();assert.equal(f.engine.pending(),true,'unchanged original position');
 f.change();await f.engine.monitor();assert.equal(f.engine.pending(),true,'changed but unprotected');
 f.algos.set('binance-manual',{...f.old,clientAlgoId:'binance-manual',algoStatus:'NEW'});await f.engine.monitor();assert.equal(f.engine.pending(),false);assert.equal(f.store.get()[0].phase,'ABSENT_RECONCILED');assert.equal(f.store.get()[0].resolution.replacementStatus,'NOT_FOUND');assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});
test('flat reconciliation never clears a missing opening order or crosses credential revisions',async()=>{
 for(const opening of [true,false]){const f=fixture({closePosition:!opening,reduceOnly:false});f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));f.algos.delete(f.store.get()[0].params.clientAlgoId);f.flat();await f.engine.monitor();f.state.clock+=11000;if(!opening)f.key();await f.engine.monitor();assert.equal(f.engine.pending(),true);}
});
for(const workingType of ['MARK_PRICE','CONTRACT_PRICE'])test('changed live position accepts independently confirmed '+workingType+' protection without replacing it',async()=>{
 const f=fixture({closePosition:true,quantity:'0'});f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));f.algos.delete(f.store.get()[0].params.clientAlgoId);await f.engine.reconcile('BTCUSDT');f.state.clock+=11000;f.change();
 const substitute={...f.old,clientAlgoId:'user-tp',algoStatus:'NEW',workingType};f.algos.set('user-tp',substitute);const writes=f.calls.filter(c=>c.method!=='GET').length;
 assert.deepEqual(await f.engine.reconcile('BTCUSDT'),[]);assert.equal(f.engine.blocks('BTCUSDT'),false);assert.deepEqual(f.algos.get('user-tp'),substitute);assert.equal(f.calls.filter(c=>c.method!=='GET').length,writes);
});
test('foreground reconciliation never sends a READY replacement',async()=>{
 const f=fixture();f.store.set([{id:'ready',symbol:'BTCUSDT',phase:'READY',revision:1,params:{closePosition:true}}]);await f.engine.reconcile('BTCUSDT');assert.equal(f.calls.length,0);assert.equal(f.engine.blocks('BTCUSDT'),true);
});
for(const patch of [{side:'SELL'},{workingType:'INVALID'},{triggerPrice:'0'},{closePosition:false,reduceOnly:true,quantity:'1'}])test('inadequate substitute remains blocked: '+JSON.stringify(patch),async()=>{
 const f=fixture({closePosition:true,quantity:'0'});f.state.postTimeout=true;await assert.rejects(f.engine.edit(f.input));f.algos.delete(f.store.get()[0].params.clientAlgoId);await f.engine.reconcile('BTCUSDT');f.state.clock+=11000;f.change();f.algos.set('user-tp',{...f.old,clientAlgoId:'user-tp',algoStatus:'NEW',...patch});await f.engine.reconcile('BTCUSDT');assert.equal(f.engine.blocks('BTCUSDT'),true);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});

test('explicit rejected cancellation releases the edit lock without replacing the live order',async()=>{
 const f=fixture();f.state.deleteRejected=true;
 await assert.rejects(f.engine.edit(f.input),/rate limit/);
 assert.equal(f.engine.pending(),false);assert.equal(f.old.algoStatus,'NEW');
 await f.engine.monitor();assert.equal(f.calls.filter(c=>c.method==='DELETE').length,1);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
});

const expectedPosition={quantity:'-2',entryPrice:'100',updateTime:1};
test('SHORT external TP uses contract price and omits irrelevant Binance response fields',async()=>{
 const f=fixture({orderType:'TAKE_PROFIT_MARKET',closePosition:true,quantity:'0',workingType:'CONTRACT_PRICE',
  priceProtect:false,selfTradePreventionMode:'NONE',goodTillDate:0});
 f.state.contractPrice='100';f.state.markPrice='92';
 const result=await f.engine.edit({...f.input,price:'97',expectedPosition});
 const post=f.calls.find(c=>c.method==='POST').p;
 assert.equal(result.change.phase,'CONFIRMED');
 assert.equal(post.triggerPrice,'97');assert.equal(post.closePosition,'true');
 for(const key of ['reduceOnly','quantity','selfTradePreventionMode','goodTillDate','priceProtect'])assert.ok(!(key in post));
});
test('already reached external TP or stale position never cancels an active order',async()=>{
 for(const workingType of ['CONTRACT_PRICE','MARK_PRICE']){
  const f=fixture({orderType:'TAKE_PROFIT_MARKET',closePosition:true,workingType});
  f.state.contractPrice=f.state.markPrice='96';
  await assert.rejects(f.engine.edit({...f.input,price:'97',expectedPosition}),/alcanzó/);
  f.state.contractPrice=f.state.markPrice='100';f.change();
  await assert.rejects(f.engine.edit({...f.input,price:'97',expectedPosition}),/cambió/);
  assert.equal(f.calls.some(c=>c.method!=='GET'),false);
 }
});
test('rejected replacement is never reported as an active order',async()=>{
 const f=fixture();f.state.postTimeout=true;
 await assert.rejects(f.engine.edit(f.input),/pendiente/);
 const [r]=f.store.get();f.algos.get(r.params.clientAlgoId).algoStatus='REJECTED';
 await f.engine.monitor();assert.equal(f.store.get()[0].phase,'FAILED');
});
