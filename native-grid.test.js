const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGridExecution}=require('./grid-execution');
const {validateQuantity}=require('./demo-orders');
function fixture(short=false){
 let rows=[],clock=100000,revision=1,trailRows=[];
 const trailing=require('./futures-trailing').createTrailing({store:{get:()=>structuredClone(trailRows),set:r=>trailRows=structuredClone(r)},now:()=>clock});
 const state={position:{symbol:'BTCUSDT',quantity:short?'-1':'1',entryPrice:'100',updateTime:1,markPrice:'100'},fill:0,resting:true,timeout:false,fee:'0.0004',leverage:10,remote:new Map(),posts:[],rebases:[],trades:[{id:1,orderId:0,qty:'1'}]};
 const contract={symbol:'BTCUSDT',status:'TRADING',contractType:'PERPETUAL',quoteAsset:'USDT',filters:[{filterType:'LOT_SIZE',minQty:'0.001',maxQty:'10000',stepSize:'0.001'},{filterType:'PRICE_FILTER',minPrice:'0.1',maxPrice:'100000',tickSize:'0.1'},{filterType:'MIN_NOTIONAL',notional:'5'}]};
 const group={id:'p1',symbol:'BTCUSDT',quantity:state.position.quantity,entryPrice:'100',positionVersion:1,settings:{tpPercent:'10',slPercent:'20'},legs:[{kind:'SL',status:'NEW',params:{clientAlgoId:'sl',triggerPrice:short?'120':'80'}},{kind:'TP',status:'NEW',params:{clientAlgoId:'tp',triggerPrice:short?'90':'110'}}]};
 const store={get:()=>structuredClone(rows),set:r=>rows=structuredClone(r)};
 const protection={active:()=>structuredClone(group),rebaseGrid:async input=>{state.rebases.push(input);Object.assign(group,{quantity:input.position.quantity,entryPrice:input.position.entryPrice,positionVersion:input.position.updateTime});}};
 const client={environment:'REAL',snapshot:async()=>({assets:[{asset:'USDT',availableBalance:'500'}],positions:state.position?[structuredClone(state.position)]:[]}),exchangeInfo:async()=>({symbols:[contract]}),markPrice:async()=>({markPrice:state.position.markPrice}),signed:async(path,p={},method='GET')=>{
 if(path.endsWith('/dual'))return {dualSidePosition:false};
 if(path.endsWith('/multiAssetsMargin'))return {multiAssetsMargin:false};
 if(path.endsWith('/symbolConfig'))return [{symbol:'BTCUSDT',leverage:state.leverage,marginType:'CROSSED',maxNotionalValue:'1000000'}];
 if(path.endsWith('/commissionRate'))return {symbol:'BTCUSDT',takerCommissionRate:state.fee};
 if(path.endsWith('/openOrders'))return state.normal||[];
 if(path.endsWith('/openAlgoOrders'))return state.hideAlgo?[]:group.legs.map(l=>({...l.params,algoStatus:'NEW'}));
 if(path.endsWith('/userTrades'))return p.limit===1?state.trades.slice(-1):state.trades.filter(t=>BigInt(t.id)>=BigInt(p.fromId));
 if(path.endsWith('/order')&&method==='POST'){
 assert.ok(rows.some(r=>r.levels.some(l=>l.clientOrderId===p.newClientOrderId&&l.status==='SENDING')));
 state.posts.push(p);if(state.reject)throw Object.assign(Error('reject'),{definitiveRejection:true});
 const qty=Number(p.quantity)*state.fill,price=Number(p.price),old=Number(state.position.quantity),oldAbs=Math.abs(old);
 const o={...p,clientOrderId:p.newClientOrderId,origQty:p.quantity,executedQty:String(qty),avgPrice:qty?p.price:'0',cumQuote:String(qty*price),orderId:state.posts.length,status:state.resting?(qty?'PARTIALLY_FILLED':'NEW'):state.fill===1?'FILLED':'EXPIRED'};
 state.remote.set(p.newClientOrderId,o);
 if(qty){state.position={...state.position,quantity:String((short?-1:1)*(oldAbs+qty)),entryPrice:String((oldAbs*Number(state.position.entryPrice)+qty*price)/(oldAbs+qty)),updateTime:state.position.updateTime+1};state.trades.push({id:state.trades.length+1,orderId:o.orderId,qty:String(qty)});}
 if(state.timeout)throw Error('network timeout');return structuredClone(o);
 }
 if(path.endsWith('/order')){const o=state.remote.get(p.origClientOrderId)||[...state.remote.values()].find(o=>o.orderId===p.orderId);if(!o)throw Error('not found');if(method==='PUT'){state.puts=(state.puts||[]);state.puts.push(p);o.price=p.price;o.origQty=p.quantity;}if(method==='DELETE'){state.deletes=(state.deletes||0)+1;o.status='CANCELED';}return structuredClone(o);}
 throw Error(path);
 }};
 const create=()=>createGridExecution({executionMode:"EXCHANGE",client,store,protection,trailing,validateQuantity,now:()=>clock,credentialRevision:()=>revision});
 let grid=create();
 return {state,store,client,group,contract,protection,trailing,get grid(){return grid;},restart:()=>grid=create(),advance:()=>clock+=31000,changeKey:()=>revision++,activate:async(count=2)=>grid.activate((await grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count,stepPercent:'2',factor:'1'})).token),touch:()=>state.position.markPrice=short?'102':'98'};
}

function fillLevel(f,index,amount){
 const o=[...f.state.remote.values()][index],q=Number(amount??o.origQty),old=Math.abs(Number(f.state.position.quantity)),sign=Math.sign(Number(f.state.position.quantity));
 const previous=Number(o.executedQty),delta=q-previous;
 Object.assign(o,{executedQty:String(q),avgPrice:o.price,cumQuote:String(q*Number(o.price)),status:q===Number(o.origQty)?'FILLED':'PARTIALLY_FILLED'});
 f.state.position={...f.state.position,quantity:String(Number((sign*(old+delta)).toFixed(8))),entryPrice:String((old*Number(f.state.position.entryPrice)+delta*Number(o.price))/(old+delta)),updateTime:f.state.position.updateTime+1};
}
test('native grid places the entire fixed ladder before a price touch and does not double reserve',async()=>{
 const f=fixture();const r=await f.activate(3);assert.equal(f.state.posts.length,3);assert(r.levels.every(l=>l.status==='PENDING'));assert.equal(f.grid.reserveAccount(await f.client.snapshot()).assets[0].availableBalance,'500');await f.grid.tick();assert.equal(f.state.posts.length,3);
});
test('native simultaneous and partial fills update aggregate quantity/average without canceling the remainder',async()=>{
 const f=fixture(true);await f.activate(3);fillLevel(f,0);fillLevel(f,1,Number([...f.state.remote.values()][1].origQty)/2);await f.grid.tick();
 assert.equal(f.state.rebases.length,1);assert.equal(f.state.rebases[0].position.quantity,f.state.position.quantity);assert.equal(f.state.deletes||0,0);
 await f.grid.tick();assert.equal(f.state.rebases.length,1);fillLevel(f,1);await f.grid.tick();assert.equal(f.state.rebases.length,2);assert.equal(f.state.posts.length,3);
});
test('native drag amends only price and preserves exact original quantity, including partial fills',async()=>{
 const f=fixture();const r=await f.activate();fillLevel(f,0,Number(r.levels[0].quantity)/2);await f.grid.tick();
 await f.grid.control({id:r.id,action:'MOVE_LEVEL',clientOrderId:r.levels[0].clientOrderId,price:'97'});
 assert.equal(f.state.puts[0].quantity,r.levels[0].quantity);assert.equal(f.grid.list()[0].levels[0].price,'97');assert.equal(f.grid.list()[0].levels[0].quantity,r.levels[0].quantity);
});
test('native close/external close cancels every resting reentry and releases the ladder',async()=>{
 for(const external of [false,true]){const f=fixture();const r=await f.activate(3);if(external){f.state.position=null;await f.grid.tick();}else await f.grid.control({id:r.id,action:'CANCEL'});assert.equal(f.state.deletes,3);assert.equal(f.grid.list()[0].status,'CANCELED');await f.grid.tick();assert.equal(f.state.posts.length,3);}
});
test('native restart keeps confirmed orders and reconciles fills without sending duplicates',async()=>{
 const f=fixture();await f.activate();f.restart();fillLevel(f,0);await f.grid.tick();assert.equal(f.state.posts.length,2);assert.equal(f.state.rebases.length,1,JSON.stringify(f.grid.list()[0]));
});
test('native ambiguous placement is reconciled by identity before sending only never-dispatched levels',async()=>{
 const f=fixture();f.state.timeout=true;await f.activate(5);assert.equal(f.state.posts.length,3);assert.equal(f.state.deletes||0,0);f.state.timeout=false;await f.grid.tick();assert.equal(f.state.posts.length,5);await f.grid.tick();assert.equal(f.state.posts.length,5);assert.equal(new Set(f.state.posts.map(p=>p.newClientOrderId)).size,5);
});
test('native cancel one level leaves other exchange orders intact',async()=>{
 const f=fixture();const r=await f.activate(3);await f.grid.control({id:r.id,action:'CANCEL_LEVEL',clientOrderId:r.levels[1].clientOrderId});assert.equal(f.state.deletes,1);assert.equal(f.grid.list()[0].levels[0].status,'PENDING');
});

test('exchange zero exponent decimals do not cancel an accepted grid',async()=>{
 const f=fixture();const signed=f.client.signed;
 f.client.signed=async(path,p,method)=>{const o=await signed(path,p,method);if(path.endsWith('/order')&&method==='POST')return {...o,executedQty:'0E-8',avgPrice:'0E-8',cumQuote:'0E-8'};return o;};
 const r=await f.activate(4);assert.equal(r.status,'ACTIVE');assert.equal(f.state.posts.length,4);assert.equal(f.state.deletes||0,0);
});
test('unfilled response without average uses zero and deployment does not reload account per level',async()=>{
 const f=fixture();const signed=f.client.signed;let snapshots=0;const snapshot=f.client.snapshot;f.client.snapshot=async()=>{snapshots++;return snapshot();};
 f.client.signed=async(path,p,method)=>{const o=await signed(path,p,method);if(path.endsWith('/order')&&method==='POST'){delete o.avgPrice;delete o.cumQuote;}return o;};
 const review=await f.grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'40'},count:5,stepPercent:'2',factor:'1'});snapshots=0;
 const r=await f.grid.activate(review.token);assert.equal(r.status,'ACTIVE');assert.equal(f.state.posts.length,5);assert.equal(snapshots,3);assert.ok(r.levels.every(l=>l.executionPrice==='0'));
});

for(const short of [false,true])test(`native deploy serializes immediate drag and poll (${short?'SHORT':'LONG'})`,async()=>{
 const f=fixture(short),signed=f.client.signed;let release,started;
 const gate=new Promise(r=>release=r),ready=new Promise(r=>started=r);
 f.client.signed=async(path,p,method)=>{const first=method==='POST'&&f.state.posts.length===0;const result=await signed(path,p,method);if(first){started();await gate;}return result;};
 const deploying=f.activate(3);await ready;
 const row=f.grid.list()[0],level=row.levels[0],quantity=level.quantity;
 const poll=f.grid.syncNative();
 const moving=f.grid.control({id:row.id,action:'MOVE_LEVEL',clientOrderId:level.clientOrderId,price:short?'103':'97'});
 release();await Promise.all([deploying,poll,moving]);
 assert.equal(f.state.posts.length,3);assert.equal(f.state.deletes||0,0);
 assert.equal(f.grid.list()[0].status,'ACTIVE');assert.equal(f.grid.list()[0].levels[0].quantity,quantity);
 assert.equal(f.grid.list()[0].levels[0].price,short?'103':'97');
 await f.grid.tick();assert.equal(f.state.deletes||0,0);
});

for(const short of [false,true])test(`fill during SL replacement preserves executions and recovers trailing (${short?'SHORT':'LONG'})`,async()=>{
 const f=fixture(short);let groups=[];const algos=new Map(),signed=f.client.signed;
 let fillOnCancel=false;
 f.client.signed=async(path,p={},method='GET')=>{
  if(path.endsWith('/openAlgoOrders'))return [...algos.values()].filter(o=>o.algoStatus==='NEW');
  if(path.endsWith('/algoOrder')){
   if(method==='POST'){const o={...p,algoStatus:'NEW'};algos.set(p.clientAlgoId,o);return structuredClone(o);}
   const o=algos.get(p.clientAlgoId);assert.ok(o);
   if(method==='DELETE'){o.algoStatus='CANCELED';if(fillOnCancel){fillOnCancel=false;fillLevel(f,1);fillLevel(f,2);}return {code:200,clientAlgoId:p.clientAlgoId};}
   return structuredClone(o);
  }
  return signed(path,p,method);
 };
 const real=require('./demo-protection').createDemoProtection({client:f.client,store:{get:()=>structuredClone(groups),set:r=>groups=structuredClone(r)}});
 Object.assign(f.protection,real);
 const g=await real.install('BTCUSDT',{tpPercent:'10',slPercent:'20',trailing:true,activationPercent:'0.65',callbackPercent:'0.02'});
 f.trailing.sync(real.list(),[f.state.position]);
 await f.activate(4);fillLevel(f,0);fillOnCancel=true;
 const run=()=>short?f.grid.syncNative():f.grid.tick();
 await run();
 let row=f.grid.list()[0];assert.equal(row.levels[0].status,'FILLED');assert.ok(row.rebasePending);
 assert.equal(real.active('BTCUSDT').change.phase,'PLANNED');
 f.trailing.sync(real.list(),[f.state.position]);assert.equal(f.trailing.list()[0].status,'REVIEW');
 await run();row=f.grid.list()[0];
 assert.equal(row.status,'ACTIVE');assert.equal(row.rebasePending,undefined,row.message);
 assert.equal(row.expected.quantity,f.state.position.quantity);
 assert.ok(row.levels.slice(0,3).every(l=>l.status==='FILLED'&&l.appliedQty===l.executedQty));
 assert.equal(row.levels[3].status,'PENDING');assert.equal(f.state.deletes||0,0);
 assert.ok(real.active('BTCUSDT').legs.every(l=>l.status==='NEW'));
 const t=f.trailing.list()[0];assert.equal(t.status,'WAITING');assert.equal(t.quantity,f.state.position.quantity);
 const best=Number(t.entryPrice)*(short?0.99:1.01);
 f.trailing.accept({symbol:'BTCUSDT',price:best.toFixed(8),eventTime:100000});
 assert.equal(f.trailing.list()[0].status,'ACTIVE');
 f.trailing.accept({symbol:'BTCUSDT',price:(best*(short?1.001:0.999)).toFixed(8),eventTime:100001});
 assert.equal(f.trailing.list()[0].status,'TRIGGERED');
 assert.equal(f.state.posts.length,4);
});

test('older exchange order response cannot resurrect a filled grid line',async()=>{
 const f=fixture();await f.activate(2);const old=structuredClone([...f.state.remote.values()][0]);
 fillLevel(f,0);await f.grid.tick();const signed=f.client.signed;
 f.client.signed=async(path,p,m)=>p?.origClientOrderId===old.clientOrderId?old:signed(path,p,m);
 await f.grid.tick();const l=f.grid.list()[0].levels[0];assert.equal(l.status,'FILLED');assert.equal(l.executedQty,l.quantity);assert.equal(f.state.deletes||0,0);
});

test('fill between account and order reads is reconciled without canceling remaining levels',async()=>{
 const f=fixture();await f.activate(3);fillLevel(f,0);const snapshot=f.client.snapshot;let calls=0;
 f.client.snapshot=async()=>{const result=await snapshot();if(++calls===2)fillLevel(f,1);return result;};
 // Force first account view ahead of the order read, then another fill while rereading.
 const signed=f.client.signed;let query=0;
 f.client.signed=async(path,p,m)=>{const o=await signed(path,p,m);if(path.endsWith('/order')&&(!m||m==='GET')&&++query===3)fillLevel(f,2);return o;};
 await f.grid.tick();await f.grid.tick();
 assert.equal(f.state.deletes||0,0);assert.ok(f.grid.list()[0].levels.every(l=>l.status==='FILLED'));
});

test('deployment bounds concurrent sends and preserves confirmed orders after a partial batch failure',async()=>{
 const f=fixture(),signed=f.client.signed;let active=0,max=0;const releases=[];
 f.client.signed=async(path,p,method)=>{
  if(path.endsWith('/order')&&method==='POST'){
   active++;max=Math.max(max,active);const result=await signed(path,p,method);
   await new Promise(resolve=>releases.push(resolve));active--;
   if(result.orderId===1)throw Error('timeout');return result;
  }
  return signed(path,p,method);
 };
 const task=f.activate(5);while(releases.length<3)await new Promise(r=>setImmediate(r));
 assert.equal(max,3);assert.equal(f.state.posts.length,3);releases[0]();await new Promise(r=>setImmediate(r));assert.equal(f.state.deletes||0,0);
 releases[1]();releases[2]();await task;assert.equal(f.state.deletes||0,0);assert.equal(f.state.posts.length,3);
 assert.ok([...f.state.remote.values()].every(o=>o.status==='NEW'));assert.equal(f.grid.list()[0].deploymentError,'timeout');
});
test('fresh stream fills reconcile without querying every grid order; amendments still query Binance',async()=>{
 const f=fixture();const r=await f.activate(2);fillLevel(f,0);let reads=0;
 const signed=f.client.signed;f.client.signed=async(path,p,method)=>{if(path.endsWith('/order')&&(!method||method==='GET'))reads++;return signed(path,p,method);};
 f.client.observedOrder=({origClientOrderId})=>structuredClone(f.state.remote.get(origClientOrderId));
 await f.grid.tick();assert.equal(reads,0);assert.equal(f.grid.list()[0].levels[0].status,'FILLED');assert.equal(f.state.rebases.length,1);
 await f.grid.control({id:r.id,action:'MOVE_LEVEL',clientOrderId:r.levels[1].clientOrderId,price:'95'});assert.ok(reads>0);assert.equal(f.state.puts[0].quantity,r.levels[1].quantity);
});

test('close cancels independent levels with bounded concurrency and confirms every result',async()=>{
 const f=fixture();const r=await f.activate(5),signed=f.client.signed;let active=0,maximum=0;
 f.client.signed=async(...args)=>{active++;maximum=Math.max(maximum,active);try{await new Promise(resolve=>setTimeout(resolve,2));return await signed(...args);}finally{active--;}};
 await f.grid.control({id:r.id,action:'CANCEL'});
 assert.equal(f.state.deletes,5);assert.equal(maximum,3);assert.equal(f.grid.list()[0].status,'CANCELED');
});

test('idle native grid sync reuses its fresh snapshot without duplicate account reads',async()=>{
 const f=fixture();await f.activate(2);let reads=0;
 const original=f.client.snapshot;f.client.snapshot=async()=>{reads++;return original();};
 await f.grid.syncNative();assert.equal(reads,1);assert.equal(f.state.posts.length,2);
 fillLevel(f,0);await f.grid.syncNative();assert.ok(f.state.rebases.length>0);
});

test('external amended prices and cancellations reconcile without ghost levels',async()=>{
 const f=fixture();await f.activate(2);
 for(const o of f.state.remote.values()){o.price=String(Number(o.price)+1);o.status='CANCELED';}
 await f.grid.syncNative();const row=f.grid.list()[0];assert.equal(row.status,'FINISHED');assert.ok(row.levels.every(l=>l.exchangeStatus==='CANCELED'));assert.equal(f.state.posts.length,2);
});
test('externally closed native grid is retired before a fresh entry after external amendments',async()=>{
 const f=fixture();await f.activate(2);for(const o of f.state.remote.values()){o.price=String(Number(o.price)+1);o.status='CANCELED';}
 await f.grid.reconcileClosed({positions:[]});assert.equal(f.grid.hasActive('BTCUSDT'),false);assert.equal(f.state.posts.length,2);
});
test('external price adoption still refuses changed order identity or quantity',async()=>{
 for(const field of ['symbol','origQty','side']){
 const f=fixture();await f.activate(1);const o=[...f.state.remote.values()][0];o.price='123';o[field]=field==='origQty'?'999':field==='side'?'SELL':'OTHERUSDT';
 await f.grid.syncNative();assert.notEqual(f.grid.list()[0].levels[0].price,'123');assert.match(f.grid.list()[0].message,/no coincide/);
 }
});


test('progressive native ladder sends exactly previewed prices and persists across restart',async()=>{
 for(const short of [false,true]){
  const f=fixture(short),review=await f.grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count:3,stepPercent:'unused',initialStepPercent:'2',distanceMultiplier:'1.1',factor:'1'});
  assert.deepEqual(review.levels.map(l=>l.price),short?['102','104.2','106.7']:['98','95.8','93.3']);
  await f.grid.activate(review.token);assert.deepEqual(f.state.posts.map(p=>p.price),review.levels.map(l=>l.price));
  f.restart();await f.grid.tick();assert.equal(f.state.posts.length,3);assert.deepEqual(f.grid.list()[0].levels.map(l=>l.price),review.levels.map(l=>l.price));
 }
});

test('a rejected level preserves confirmed fills and leaves missing levels reviewable without new sends',async()=>{
 const f=fixture(),signed=f.client.signed;let calls=0;
 f.client.signed=async(path,p,m)=>{if(m==='POST'&&path.endsWith('/order')&&++calls===2)throw Object.assign(Error('quantity limit'),{definitiveRejection:true});return signed(path,p,m);};
 f.state.fill=1;f.state.resting=false;await f.activate(5);
 assert.equal(f.grid.list()[0].deploymentError,'quantity limit');assert.equal(f.state.deletes||0,0);
 f.state.position.quantity=String(Number(Number(f.state.position.quantity).toFixed(3)));await f.grid.tick();assert.equal(calls,3);assert.equal(f.grid.list()[0].status,'PAUSED');assert.equal(f.state.rebases.length,1,JSON.stringify(f.grid.list()[0]));
});

test('filled acknowledgement without average uses actual cumulative quote and completes every level',async()=>{
 const f=fixture();f.state.fill=1;f.state.resting=false;const signed=f.client.signed;
 f.client.signed=async(path,p,method)=>{const r=await signed(path,p,method);if(path.endsWith('/order')&&method==='POST')delete r.avgPrice;return r;};
 await f.activate(5);assert.equal(f.state.posts.length,5);assert(f.grid.list()[0].levels.every(l=>l.status==='FILLED'&&Number(l.executionPrice)>0));
});
test('incomplete fill acknowledgement queries same client id and never repeats the POST',async()=>{
 const f=fixture();f.state.fill=1;f.state.resting=false;const signed=f.client.signed,queries=[];
 f.client.signed=async(path,p,method)=>{const r=await signed(path,p,method);if(path.endsWith('/order')&&method==='POST'){delete r.avgPrice;delete r.cumQuote;}else if(path.endsWith('/order')&&(!method||method==='GET'))queries.push(p.origClientOrderId);return r;};
 await f.activate(5);assert.equal(f.state.posts.length,5);assert.equal(queries.length,5);assert.deepEqual(queries,f.state.posts.map(p=>p.newClientOrderId));assert(f.grid.list()[0].levels.every(l=>l.status==='FILLED'));
});
test('missing execution evidence remains uncertain without inventing the limit price as fill',async()=>{
 const f=fixture();f.state.fill=1;f.state.resting=false;const signed=f.client.signed;
 f.client.signed=async(path,p,method)=>{const r=await signed(path,p,method);if(path.endsWith('/order')){delete r.avgPrice;delete r.cumQuote;}return r;};
 await f.activate(5);assert.equal(f.state.posts.length,3);assert.equal(f.grid.list()[0].status,'PAUSED');assert(f.grid.list()[0].levels.slice(0,3).every(l=>l.status==='UNKNOWN'&&!l.executionPrice));
});

test('native deployment does not depend on delayed userTrades after a confirmed entry',async()=>{
 const f=fixture();const signed=f.client.signed;f.client.signed=async(path,p,method)=>{if(path.endsWith('/userTrades'))throw Error('trade history not available yet');return signed(path,p,method);};
 const r=await f.activate(5);assert.equal(f.state.posts.length,5);assert.equal(r.status,'ACTIVE');assert(r.levels.every(l=>l.status==='PENDING'));
});

test('already active trailing does not prevent initial native ladder; triggered closure still blocks',async()=>{
 for(const short of [false,true]){
  const f=fixture(short);
  f.trailing.configure(f.group,f.state.position,true,{tpPercent:'10',activationPercent:'0.65',callbackPercent:'0.02'});
  f.trailing.accept({symbol:'BTCUSDT',price:short?'99':'101',eventTime:100000});
  const before=f.trailing.list()[0];assert.equal(before.status,'ACTIVE');
  await f.activate(5);assert.equal(f.state.posts.length,5);assert.deepEqual(f.trailing.list()[0],before);
  const g=fixture(short);g.trailing.configure(g.group,g.state.position,true,{tpPercent:'10',activationPercent:'0.65',callbackPercent:'0.02'});
  g.trailing.update('p1',{status:'TRIGGERED'});await assert.rejects(g.activate(),/trailing/);assert.equal(g.state.posts.length,0);
 }
});

test('REAL defense with native G8 canceled waits for G7 and uses the final reconciled position',async()=>{
 const f=fixture(true),g=await f.activate(8),symbol=f.state.position.symbol;
 const {createDefense}=require('./defensive-reduction');
 let saved;
 const defense=createDefense({binding:()=>({fingerprint:'test'}),now:()=>100001,canSend:()=>true,
  store:{get:()=>saved,set:v=>saved=v},grids:()=>f.grid.list(),history:()=>[]});
 const initial=defense.view();
 defense.configure({revision:initial.revision,config:{...initial.config,enabled:true},applyOpen:true},[f.state.position]);
 const status=()=>defense.view({symbol}).status;
 assert.equal(status(),'WAIT_GRID');
 await f.grid.control({id:g.id,action:'CANCEL_LEVEL',clientOrderId:g.levels[7].clientOrderId});
 for(let i=0;i<6;i++)fillLevel(f,i);
 await f.grid.syncNative();
 defense.sync([f.state.position]);
 assert.equal(status(),'WAIT_GRID');
 fillLevel(f,6);
 await f.grid.syncNative();
 defense.sync([f.state.position]);
 assert.equal(status(),'READY');
 assert.equal(f.state.deletes,1);
 assert.equal(saved.rows[symbol].position.entryPrice,f.state.position.entryPrice);
 assert.equal(saved.rows[symbol].position.quantity,f.state.position.quantity);
});
