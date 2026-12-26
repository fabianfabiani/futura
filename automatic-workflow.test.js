const {test}=require('node:test');const assert=require('node:assert/strict');
const {createDemoOrders}=require('./demo-orders');const {createDemoProtection}=require('./demo-protection');
function fixture(native=false,symbol='BTCUSDT',onOrderPlan=()=>{},stores={}){
 let positions=[],pending=null,history=[],groups=[],grids=[],lastOrder;const posts=[],algos=new Map();
 const state={marginType:'CROSSED',settingsPosts:[],limitStatus:null,leverage:10,fill:true,timeout:false,other:[],normal:[],available:'1000'};
 const contract={symbol:symbol,status:'TRADING',contractType:'PERPETUAL',quoteAsset:'USDT',filters:[{filterType:'LOT_SIZE',stepSize:'0.001',minQty:'0.001',maxQty:'10000'},{filterType:'PRICE_FILTER',tickSize:'0.01',minPrice:'0.01',maxPrice:'1000000'},{filterType:'MIN_NOTIONAL',notional:'5'}]};
 const client={environment:'REAL',snapshot:async()=>({assets:[{asset:'USDT',availableBalance:state.available}],positions:[...positions,...state.other]}),openOrders:async()=>({orders:state.normal}),markPrice:async()=>({markPrice:state.markPrice||'100'}),exchangeInfo:async()=>({symbols:[contract]}),signed:async(path,p={},method='GET')=>{
  if(path.endsWith('/leverage')&&method==='POST'){state.settingsPosts.push(p);state.leverage=p.leverage;return {leverage:p.leverage};}
  if(path.endsWith('/marginType')&&method==='POST'){state.settingsPosts.push(p);state.marginType=p.marginType;return {code:200};}
  if(path.endsWith('/dual'))return {dualSidePosition:false};if(path.endsWith('/multiAssetsMargin'))return {multiAssetsMargin:false};
  if(path.endsWith('/leverageBracket'))return [{symbol:p.symbol,brackets:state.brackets||[{initialLeverage:125,notionalFloor:'0',notionalCap:'1000000'}]}];
  if(path.endsWith('/symbolConfig'))return [{symbol:p.symbol,leverage:state.leverage,marginType:state.marginType,maxNotionalValue:'1000000'}];
  if(path.endsWith('/commissionRate'))return {symbol:p.symbol,takerCommissionRate:'0.0004'};
  if(path.endsWith('/openOrders'))return native?state.normal.filter(o=>o.status==='NEW'||o.status==='PARTIALLY_FILLED'):[];
  if(path.endsWith('/openAlgoOrders'))return [...algos.values()].filter(o=>o.algoStatus==='NEW');
  if(path.endsWith('/userTrades'))return [{id:1,orderId:1,qty:positions[0]?.quantity}];
  if(path.endsWith('/algoOrder')){
   if(method==='POST'){const o={...p,algoStatus:'NEW'};algos.set(p.clientAlgoId,o);return o;}
   if(native&&method==='DELETE'){algos.get(p.clientAlgoId).algoStatus='CANCELED';return {code:200,clientAlgoId:p.clientAlgoId};}return algos.get(p.clientAlgoId);
  }
  if(native&&path.endsWith('/order')&&p.newClientOrderId?.startsWith('fsg-')&&method==='POST'){
   assert.ok(grids.some(g=>g.levels.some(l=>l.clientOrderId===p.newClientOrderId&&l.status==='SENDING')));posts.push(p);
   const o={...p,clientOrderId:p.newClientOrderId,orderId:posts.length,origQty:p.quantity,executedQty:'0',avgPrice:'0',cumQuote:'0',status:'NEW'};state.normal.push(o);return structuredClone(o);
  }
  if(native&&path.endsWith('/order')&&state.normal.some(o=>o.clientOrderId===p.origClientOrderId)){
   const o=state.normal.find(o=>o.clientOrderId===p.origClientOrderId);if(method==='DELETE')o.status='CANCELED';return structuredClone(o);
  }
  if(path.endsWith('/order')&&method==='POST'){
   assert.ok(pending);posts.push(p);
   const qty=state.fill?p.quantity:String(Number(p.quantity)/2);
   positions=[{symbol:p.symbol,quantity:p.side==='BUY'?qty:'-'+qty,entryPrice:state.entryPrice||'100',markPrice:state.markPrice||'100',updateTime:1,positionSide:'BOTH'}];
   state.available=String(Number(state.available)-Number(qty)*Number(state.markPrice||100)*.1008);
   const r={symbol:p.symbol,clientOrderId:p.newClientOrderId,side:p.side,type:p.type,price:p.price,orderId:1,origQty:p.quantity,executedQty:state.limitStatus==='NEW'?'0':qty,status:state.limitStatus||(state.fill?'FILLED':'EXPIRED')};
   if(native&&p.reduceOnly==='true'){r.reduceOnly=true;positions=[];}lastOrder=r;if(state.limitStatus==='NEW')positions=[];if(state.timeout)throw Error('timeout');return r;
  }
  if(path.endsWith('/order')&&method==='GET')return lastOrder;
  throw Error(path);
 }};
 const clone=x=>structuredClone(x);
 const protection=createDemoProtection({client,store:{get:()=>clone(groups),set:g=>groups=clone(g)}});
 const orders=createDemoOrders({...stores,onOrderPlan,gridExecutionMode:native?"EXCHANGE":"LOCAL",client,protection,gridStore:{get:()=>clone(grids),set:g=>grids=clone(g)},journal:{get:()=>pending,set:p=>pending=p,history:()=>history,record:r=>{const i=history.findIndex(h=>h.id===r.id);if(i<0)history.push(r);else history[i]=r;}}});
 const config={entryType:'MARKET',firstPricePercent:0,maxOpenPositions:2,leverage:10,marginType:'CROSSED',budget:{unit:'USDT',amount:'100'},protection:{tpPercent:'1',slPercent:'10'},grid:{count:2,stepPercent:'2',factor:'1'}};
 return {flatten:()=>{positions=[];},algos,fillNative:index=>{const o=state.normal[index],q=Number(o.origQty),old=positions[0];Object.assign(o,{executedQty:o.origQty,avgPrice:o.price,cumQuote:String(q*Number(o.price)),status:'FILLED'});positions=[{...old,quantity:(Math.sign(Number(old.quantity))*(Math.abs(Number(old.quantity))+q)).toFixed(3),entryPrice:((Math.abs(Number(old.quantity))*Number(old.entryPrice)+q*Number(o.price))/(Math.abs(Number(old.quantity))+q)).toFixed(8),updateTime:old.updateTime+1}];},externalClose:()=>{positions=[];for(const g of groups)g.closed=true;for(const o of algos.values())o.algoStatus='FINISHED';},fillLimit:()=>{lastOrder={...lastOrder,status:'FILLED',executedQty:lastOrder.origQty};positions=[{symbol:lastOrder.symbol,quantity:lastOrder.side==='BUY'?lastOrder.origQty:'-'+lastOrder.origQty,entryPrice:state.entryPrice||'100',markPrice:state.markPrice||'100',updateTime:1,positionSide:'BOTH'}];},client,orders,config,state,posts,protection,contract,grids:()=>grids,pending:()=>pending,history:()=>history,signal:{id:'alert1',symbol:symbol,side:'BUY'}};
}
test('automatic entry installs protective legs then reserves remaining budget in executable grid',async()=>{
 const f=fixture();const r=await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.equal(f.posts.length,1);assert.equal(f.posts[0].type,'MARKET');assert.ok(f.protection.active('BTCUSDT').legs.every(l=>l.status==='NEW'));assert.equal(f.grids()[0].status,'ACTIVE');assert.equal(f.grids()[0].levels.length,2);
 assert.ok(Number(r.grid.remainingBudget)+Number(f.posts[0].quantity)*10.08<=100);assert.equal(f.pending(),null);assert.equal(f.history()[0].autoSignalId,'alert1');
});
test('JCTUSDT reported 19-decimal average installs TP/SL and all native reentries',async()=>{
 for(const side of ['SELL','BUY']){
  const f=fixture(true,'JCTUSDT');f.state.entryPrice='0.0048389999999999996';f.state.markPrice='0.004839';f.signal.side=side;
  Object.assign(f.contract.filters[0],{stepSize:'1',minQty:'1',maxQty:'100000000'});
  Object.assign(f.contract.filters[1],{tickSize:'0.000001',minPrice:'0.000001'});
  f.config.grid={count:5,stepPercent:'2.3',factor:'1.8'};f.config.protection={tpPercent:'8',slPercent:'40'};
  const result=await f.orders.executeAutomatic(f.config,f.signal,()=>{});
  assert.equal(f.posts.length,6);assert.ok(f.protection.active('JCTUSDT').legs.every(l=>l.status==='NEW'));
  assert.equal(result.grid.levels.length,5);assert.equal(f.grids()[0].status,'ACTIVE');
  assert.equal(f.protection.active('JCTUSDT').entryPrice,f.state.entryPrice);
 }
});
test('no-grid automatic uses whole reviewed budget and preserves SHORT direction',async()=>{const f=fixture();f.config.grid=null;f.signal.side='SELL';const r=await f.orders.executeAutomatic(f.config,f.signal,()=>{});assert.equal(r.grid,null);assert.equal(f.posts[0].side,'SELL');assert.equal(f.protection.active('BTCUSDT').direction,'SHORT');});
test('existing pair or max concurrent positions skips before POST',async()=>{for(const existing of [[{symbol:'BTCUSDT'}],[{symbol:'ETHUSDT'},{symbol:'SOLUSDT'}]]){const f=fixture();f.state.other=existing;await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}),e=>e.automaticSkip===true);assert.equal(f.posts.length,0);}});
test('invalid complete grid never creates initial entry',async()=>{for(const mutate of [f=>f.config.grid.stepPercent='6',f=>f.config.budget.amount='0.1']){const f=fixture();mutate(f);await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}));assert.equal(f.posts.length,0);}});
test('partial or ambiguous initial execution never activates grid',async()=>{for(const mutate of [f=>f.state.fill=false,f=>f.state.timeout=true]){const f=fixture();mutate(f);await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}),e=>!e.automaticSkip);assert.equal(f.posts.length,1);assert.equal(f.grids().length,0);}});
test('revoked guard between planning and send prevents initial POST',async()=>{const f=fixture();let checks=0;await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{if(++checks>1)throw Error('stopped');}),/stopped/);assert.equal(f.posts.length,0);});
test('stop after entry leaves protected position but creates no grid',async()=>{const f=fixture();await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,stage=>{if(stage==='GRID')throw Error('stopped');}),/stopped/);assert.equal(f.posts.length,1);assert.equal(f.grids().length,0);assert.ok(f.protection.active('BTCUSDT').legs.every(l=>l.status==='NEW'));});
test('Unicode Binance contract names can use the same protected automatic workflow',async()=>{const f=fixture();f.contract.symbol='龙虾USDT';f.signal.symbol='龙虾USDT';f.config.grid=null;await f.orders.executeAutomatic(f.config,f.signal,()=>{});assert.equal(f.posts[0].symbol,'龙虾USDT');assert.ok(f.protection.active('龙虾USDT'));});

const manualInput=f=>({symbol:f.signal.symbol,side:f.signal.side,budget:f.config.budget,protection:f.config.protection,grid:f.config.grid,maxOpenPositions:2});
test('manual integrated grid review is read-only and confirmation uses single-use token',async()=>{
 const f=fixture();const review=await f.orders.previewStrategy(manualInput(f));assert.equal(f.posts.length,0);assert.equal(f.grids().length,0);assert.equal(review.gridLevels.length,2);
 const r=await f.orders.submitStrategy({token:review.token});assert.equal(f.posts.length,1);assert.equal(r.grid.status,'ACTIVE');assert.ok(f.history()[0].strategyId);assert.equal(f.history()[0].autoSignalId,undefined);
 await assert.rejects(f.orders.submitStrategy({token:review.token}),/nuevamente/);assert.equal(f.posts.length,1);
});
test('manual strategy revalidates exchange leverage and consumes a failed review',async()=>{
 const f=fixture();const r=await f.orders.previewStrategy(manualInput(f));f.state.leverage=20;await assert.rejects(f.orders.submitStrategy({token:r.token}),/apalancamiento/);assert.equal(f.posts.length,0);await assert.rejects(f.orders.submitStrategy({token:r.token}),/nuevamente/);
});
test('manual preflight rejection retains exact diagnostic without posting or clearing an order',async()=>{
 const f=fixture(true,'AKEUSDT');const error=Object.assign(Error('Contrato rechazado en prueba'),{code:-1234,httpStatus:400});f.client.snapshot=async()=>{throw error;};
 await assert.rejects(f.orders.executeManual({...manualInput(f),symbol:'AKEUSDT'}),e=>e===error);
 const diagnostic=f.orders.leverageDiagnostics()[0];assert.equal(diagnostic.result,'MANUAL_REJECTED');assert.equal(diagnostic.symbol,'AKEUSDT');assert.equal(diagnostic.reason,error.message);assert.equal(diagnostic.code,-1234);assert.equal(f.posts.length,0);assert.equal(f.pending(),null);
});
for(const manual of [true,false])test(`EVAA unknown close-only edit permits unrelated AKE ${manual?'manual':'automatic'} entry`,async()=>{
 const pending=[{id:'external',symbol:'EVAAUSDT',phase:'UNKNOWN',params:{closePosition:'true'}}];
 const f=fixture(true,'AKEUSDT',()=>{},{externalEditStore:{get:()=>structuredClone(pending),set:()=>assert.fail('must not erase another symbol uncertainty')}});
 if(manual)await f.orders.executeManual({...manualInput(f),symbol:'AKEUSDT',grid:null});else await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(pending[0].phase,'UNKNOWN');
});
test('same-symbol unknown protection continues to block new entry without any order POST',async()=>{
 const pending=[{id:'external',symbol:'AKEUSDT',phase:'UNKNOWN',params:{closePosition:'true'}}];
 const f=fixture(true,'AKEUSDT',()=>{},{externalEditStore:{get:()=>structuredClone(pending),set:()=>assert.fail('do not clear uncertainty')}});
 await assert.rejects(f.orders.executeManual({...manualInput(f),symbol:'AKEUSDT',grid:null}),/externa pendiente/);assert.equal(f.posts.length,0);
});
test('expired manual strategy cannot send and partial initial fill cannot activate grid',async()=>{
 const f=fixture();const r=await f.orders.previewStrategy(manualInput(f));const realNow=Date.now;Date.now=()=>r.at+31000;
 try{await assert.rejects(f.orders.submitStrategy({token:r.token}),/venció/);}finally{Date.now=realNow;}assert.equal(f.posts.length,0);
 const g=fixture();const review=await g.orders.previewStrategy(manualInput(g));g.state.fill=false;await assert.rejects(g.orders.submitStrategy({token:review.token}),/ejecución completa/);assert.equal(g.posts.length,1);assert.equal(g.grids().length,0);
});

test('direct manual grid executes without a review token and keeps protective legs',async()=>{
 const f=fixture();const result=await f.orders.executeManual(manualInput(f));
 assert.equal(f.posts.length,1);assert.equal(result.grid.status,'ACTIVE');assert.equal(f.pending(),null);
 assert.ok(f.protection.active('BTCUSDT').legs.every(l=>l.status==='NEW'));
});
test('direct manual timeout never resends on a second click',async()=>{
 const f=fixture();f.state.timeout=true;
 await assert.rejects(f.orders.executeManual({...manualInput(f),grid:null}),/sin confirmación/);
 await assert.rejects(f.orders.executeManual({...manualInput(f),grid:null}),/pendiente/);
 assert.equal(f.posts.length,1);
});

test('manual settings are applied and verified before opening; active pairs prevent changes',async()=>{
 const f=fixture();await f.orders.executeManual({...manualInput(f),grid:null,settings:{leverage:5,marginType:'ISOLATED'}});
 assert.deepEqual(f.state.settingsPosts,[{symbol:'BTCUSDT',marginType:'ISOLATED'},{symbol:'BTCUSDT',leverage:5}]);assert.equal(f.posts.length,1);
 const g=fixture();g.state.other=[{symbol:'BTCUSDT',quantity:'1'}];
 await assert.rejects(g.orders.executeManual({...manualInput(g),settings:{leverage:5,marginType:'ISOLATED'}}),/No se cambia/);
 assert.equal(g.state.settingsPosts.length,0);assert.equal(g.posts.length,0);
});
test('direct manual validation taking longer than thirty seconds does not expire a review',async()=>{
 const f=fixture(),original=f.client.snapshot,now=Date.now;let elapsed=0;
 Date.now=()=>now()+elapsed;f.client.snapshot=async()=>{elapsed+=15000;return original();};
 try{await f.orders.executeManual(manualInput(f));assert.equal(f.posts.length,1);}finally{Date.now=now;}
});

test('manual grid survives an uncertain entry and reconciliation never duplicates entry or grid',async()=>{
 const f=fixture();f.state.timeout=true;
 await assert.rejects(f.orders.executeManual(manualInput(f)),/sin confirmación/);
 assert.ok(f.pending().gridIntent);assert.equal(f.grids().length,0);
 await f.orders.reconcile();assert.equal(f.pending(),null);assert.equal(f.grids().length,1);
 assert.equal(f.grids()[0].levels.length,2);assert.equal(f.grids()[0].sourceEntryId,f.history()[0].id);
 await f.orders.monitor();await f.orders.reconcile();assert.equal(f.grids().length,1);assert.equal(f.posts.length,1);
});

test('manual grid activation retries after a read failure without losing its saved budget',async()=>{
 const f=fixture(),original=f.client.signed;let fail=true;
 f.client.signed=async(path,p,m)=>{if(fail&&path.endsWith('/userTrades'))throw Error('network');return original(path,p,m);};
 await assert.rejects(f.orders.executeManual(manualInput(f)),/grid pendiente/);
 assert.equal(f.pending(),null);assert.equal(f.history()[0].reconciliationPending,true);assert.equal(f.grids().length,0);
 fail=false;await f.orders.monitor();assert.equal(f.grids().length,1);assert.equal(f.history()[0].reconciliationPending,false);assert.equal(f.posts.length,1);
});

test('LIMIT entry stays in Binance without blocking global journal and installs protection on fill',async()=>{
 const f=fixture();f.state.limitStatus='NEW';
 const r=await f.orders.executeManual({...manualInput(f),grid:null,entryType:'LIMIT',limitPrice:'100'});
 assert.equal(r.workingLimit,true);assert.equal(f.posts[0].type,'LIMIT');assert.equal(f.posts[0].timeInForce,'GTC');assert.equal(f.posts[0].price,'100');assert.equal(f.pending(),null);assert.equal(f.protection.active('BTCUSDT'),undefined);
 f.fillLimit();await f.orders.monitor();assert.equal(f.history()[0].workingLimit,false);assert.ok(f.protection.active('BTCUSDT').legs.every(l=>l.status==='NEW'));assert.equal(f.posts.length,1);
});
test('LIMIT grid waits for complete initial fill then activates once',async()=>{
 const f=fixture();f.state.limitStatus='NEW';const r=await f.orders.executeManual({...manualInput(f),entryType:'LIMIT',limitPrice:'100'});
 assert.equal(r.grid,null);assert.equal(f.grids().length,0);f.fillLimit();await f.orders.monitor();assert.equal(f.grids().length,1);await f.orders.monitor();assert.equal(f.grids().length,1);assert.equal(f.posts.length,1);
});

test('partial LIMIT fill is protected and grid activates only after the remainder fills',async()=>{
 const f=fixture();f.state.limitStatus='PARTIALLY_FILLED';f.state.fill=false;
 const r=await f.orders.executeManual({...manualInput(f),entryType:'LIMIT',limitPrice:'100'});
 assert.equal(r.entry.workingLimit,true);assert.ok(f.protection.active('BTCUSDT'));assert.equal(f.grids().length,0);
 f.fillLimit();await f.orders.monitor();assert.equal(f.history()[0].workingLimit,false);assert.equal(f.grids().length,1);assert.equal(f.posts.length,1);
});

test('LIMIT protection timeout retains its cycle id and completes without resending entry',async()=>{
 const f=fixture(),original=f.client.signed;let fail=true;
 f.client.signed=async(path,p,m)=>{const result=await original(path,p,m);if(fail&&m==='POST'&&path.endsWith('/algoOrder')){fail=false;throw Error('timeout');}return result;};
 const r=await f.orders.executeManual({...manualInput(f),grid:null,entryType:'LIMIT',limitPrice:'100'});
 assert.ok(r.protectionGroupId);assert.equal(r.reconciliationPending,true);await f.orders.monitor();assert.equal(f.history()[0].reconciliationPending,false);assert.ok(f.protection.active('BTCUSDT').legs.every(l=>l.status==='NEW'));assert.equal(f.posts.length,1);
});

test('manual SHORT builds all reentries even while mark changes during post-fill activation',async()=>{
 const f=fixture();let mark=100;f.client.markPrice=async()=>({markPrice:String(mark+=0.013)});
 const r=await f.orders.executeManual({symbol:'BTCUSDT',side:'SELL',budget:{unit:'USDT',amount:'120'},grid:{count:3,stepPercent:'2',factor:'1.8'},protection:{tpPercent:'2',slPercent:'10'}});
 assert.equal(r.entry.status,'FILLED');assert.equal(r.grid.status,'ACTIVE');assert.equal(r.grid.levels.length,3);
 assert.ok(r.grid.levels.every(l=>l.status==='WAITING'));assert.equal(f.posts.length,1);
});


test('manual grid can reopen a pair after its previous position closed externally',async()=>{
 const f=fixture();const input={symbol:'BTCUSDT',side:'BUY',entryType:'MARKET',budget:f.config.budget,protection:f.config.protection,grid:f.config.grid,maxOpenPositions:2};
 await f.orders.executeManual(input);const old=f.grids()[0];assert.ok(Number(old.remainingBudget)>0);
 await f.orders.controlGrid({id:old.id,action:'PAUSE'});f.externalClose();
 await f.orders.executeManual(input);
 assert.equal(f.posts.length,2);assert.equal(f.grids().find(g=>g.id===old.id).status,'FINISHED');assert.equal(f.grids().find(g=>g.id===old.id).remainingBudget,'0');assert.equal(f.grids().filter(g=>g.status==='ACTIVE').length,1);
});

test('native integrated manual entry posts initial market G1 then every LIMIT reentry once',async()=>{
 const f=fixture(true);const result=await f.orders.executeManual(manualInput(f));
 assert.equal(f.posts.length,3);assert.equal(f.posts[0].type,'MARKET');assert(f.posts.slice(1).every(p=>p.type==='LIMIT'&&p.timeInForce==='GTC'));assert.equal(f.grids()[0].entryOrder.index,1);assert.equal(f.grids()[0].entryOrder.executedQty,f.posts[0].quantity);
 await f.orders.runGrid();assert.equal(f.posts.length,3);assert.equal(f.grids()[0].status,'ACTIVE');
});

test('native fill updates the real protective engine to the new Binance average',async()=>{
 const f=fixture(true);await f.orders.executeManual(manualInput(f));const old=f.protection.active('BTCUSDT').entryPrice;
 f.fillNative(0);f.fillNative(1);f.state.markPrice='96';await f.orders.runGrid();const row=f.grids()[0];
 assert.equal(row.status,'FINISHED',row.message);assert.notEqual(f.protection.active('BTCUSDT').entryPrice,old);assert.equal(f.protection.active('BTCUSDT').entryPrice,row.expected.entryPrice);assert.equal(f.protection.active('BTCUSDT').quantity,row.expected.quantity);assert.equal(f.posts.length,3);
});

test('native full close cancels every remaining LIMIT before sending reduce-only for verified concurrent fills',async()=>{
 const f=fixture(true);await f.orders.executeManual(manualInput(f));const expected={...f.grids()[0].expected};f.fillNative(0);
 const result=await f.orders.submit({symbol:'BTCUSDT',action:'CLOSE',expectedPosition:expected});
 assert.equal(result.status,'FILLED');assert.equal(f.posts.length,4);assert.equal(f.posts[3].reduceOnly,'true');assert(Number(f.posts[3].quantity)>Number(f.posts[0].quantity));assert(f.state.normal.every(o=>['FILLED','CANCELED'].includes(o.status)));
});

 test('single-letter QUSDT supports manual single and exchange grid entries',async()=>{
 for(const grid of [null,{count:2,stepPercent:'2',factor:'1'}]){
 const f=fixture(true,'QUSDT');
 const result=await f.orders.executeManual({...manualInput(f),symbol:'QUSDT',grid});
 assert.equal(f.posts[0].symbol,'QUSDT');assert.equal(f.posts[0].type,'MARKET');
 assert.equal(f.posts.length,grid?3:1);
 if(grid){assert.equal(result.grid.status,'ACTIVE');assert.ok(f.posts.slice(1).every(p=>p.symbol==='QUSDT'&&p.type==='LIMIT'));}
 }
 });

test('manual grid publishes planned levels before sending and clears projection after completion',async()=>{
 const events=[];let f;f=fixture(true,'QUSDT',p=>events.push({p,posts:f.posts.length}));
 await f.orders.executeManual({...manualInput(f),symbol:'QUSDT'});
 assert.equal(events[0].posts,0);assert.deepEqual(events[0].p.levels.map(l=>l.label),['G1','G2','G3','SL','TP']);
 assert.deepEqual(events.at(-1).p.levels,[]);
});

test('automatic remains armed after a preflight leverage rejection and accepts the next alert',async()=>{
 const f=fixture();let records=[];const {createAutomaticTrading}=require('./automatic-trading');
 const engine=createAutomaticTrading({client:f.client,orders:f.orders,store:{get:()=>records,set:r=>records=r},now:()=>100000});
 const config={...f.config,grid:null,profiles:[{id:'p',enabled:true,direction:'BOTH',threshold:3,windowMinutes:30,minPrice:0,minVolume:0,whitelist:''}]};
 const session=await engine.arm(config),alert={id:'first',profileId:'p',symbol:'BTCUSDT',timestamp:100000,type:'SHORT',change:4,price:100,volume24h:1000};
 f.state.available='0.01';const skipped=await engine.signal({token:session.token,alert});assert.equal(skipped.status,'SKIPPED');assert.equal(engine.state().enabled,true);assert.equal(f.posts.length,0);
 f.state.available='1000';const done=await engine.signal({token:session.token,alert:{...alert,id:'next'}});assert.equal(done.status,'DONE');assert.equal(engine.state().enabled,true);assert.equal(f.posts.length,1);
});

test('busy engine waits then rechecks the now occupied pair without duplicate entry',async()=>{
 const f=fixture();let release;const snapshot=f.client.snapshot;let first=true;
 f.client.snapshot=async()=>{if(first){first=false;await new Promise(r=>release=r);}return snapshot();};
 const running=f.orders.executeAutomatic({...f.config,grid:null},f.signal,()=>{});
 const second=f.orders.executeAutomatic(f.config,{...f.signal,id:'second'},()=>{});
 const rejected=assert.rejects(second,e=>e.automaticSkip===true&&/abierta/.test(e.message));
 release();await running;await rejected;assert.equal(f.posts.length,1);
});
test('occupied pair is skipped before protection checks even when its settings differ',async()=>{
 const f=fixture();await f.orders.executeAutomatic({...f.config,grid:null},f.signal,()=>{});
 f.state.leverage=20;const posts=f.posts.length;
 await assert.rejects(f.orders.executeAutomatic(f.config,{...f.signal,id:'again'},()=>{}),e=>e.automaticSkip===true&&/abierta/.test(e.message));
 assert.equal(f.posts.length,posts);
});


test('automatic entry waits for maintenance and takes the next available slot',async()=>{
 const f=fixture();let release;const snapshot=f.client.snapshot;let first=true;
 f.client.snapshot=async()=>{if(first){first=false;await new Promise(r=>release=r);}return snapshot();};
 const maintenance=f.orders.monitor();
 // monitor has asynchronous protection/grid reads before snapshot.
 while(!release)await new Promise(r=>setImmediate(r));
 const entry=f.orders.executeAutomatic({...f.config,grid:null},f.signal,()=>{});
 assert.equal(await f.orders.monitor(),null);assert.equal(f.posts.length,0);
 release();await maintenance;await entry;
 assert.equal(f.posts.length,1);assert.ok(f.protection.active('BTCUSDT'));
});

test('expired alert waiting for maintenance is abandoned before any POST',async()=>{
 const f=fixture();let release,expired=false;const snapshot=f.client.snapshot;let first=true;
 f.client.snapshot=async()=>{if(first){first=false;await new Promise(r=>release=r);}return snapshot();};
 const maintenance=f.orders.monitor();while(!release)await new Promise(r=>setImmediate(r));
 const entry=f.orders.executeAutomatic(f.config,f.signal,()=>{if(expired)throw Error('expired');});
 const rejected=assert.rejects(entry,e=>e.automaticSkip&&/expired/.test(e.message));
 expired=true;await rejected;assert.equal(f.posts.length,0);release();await maintenance;
});


test('automatic lowers leverage to configured ceiling and synchronizes margin only while flat',async()=>{
 const f=fixture();f.state.leverage=20;f.state.marginType='ISOLATED';
 await f.orders.executeAutomatic({...f.config,grid:null},f.signal,()=>{});
 assert.equal(f.state.leverage,10);assert.equal(f.state.marginType,'CROSSED');assert.equal(f.posts.length,1);assert.equal(f.state.settingsPosts.length,2);
});
test('lower Binance leverage is raised to the highest compatible requested maximum',async()=>{
 const f=fixture();f.state.leverage=5;
 await f.orders.executeAutomatic({...f.config,grid:null},f.signal,()=>{});
 assert.equal(f.state.leverage,10);assert.equal(f.state.settingsPosts.length,1);assert.ok(Number(f.posts[0].quantity)*100<=1000);
});
test('account brackets lower leverage further before any entry',async()=>{
 const f=fixture();f.state.brackets=[{initialLeverage:5,notionalFloor:'0',notionalCap:'1000000'}];
 await f.orders.executeAutomatic({...f.config,grid:null},f.signal,()=>{});
 assert.equal(f.state.leverage,5);assert.equal(f.posts.length,1);
});
test('occupied symbol never changes leverage or margin',async()=>{
 const f=fixture();f.state.leverage=20;f.state.normal=[{symbol:'BTCUSDT'}];
 await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}));assert.equal(f.state.settingsPosts.length,0);assert.equal(f.posts.length,0);
});
test('unconfirmed setting change cannot send an entry or retry setting blindly',async()=>{
 const f=fixture();f.state.leverage=20;const signed=f.client.signed;let count=0;
 f.client.signed=async(path,p,method)=>{if(path.endsWith('/leverage')&&method==='POST'){count++;throw Error('timeout');}return signed(path,p,method);};
 await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}),/no confirmó/);assert.equal(count,1);assert.equal(f.posts.length,0);
});


test('native grids accept independently optional TP and SL and reconcile fills',async()=>{
 for(const tpEnabled of [false,true])for(const slEnabled of [false,true]){
 const f=fixture(true);f.config.protection={tpEnabled,slEnabled,tpPercent:'1',slPercent:'10'};
 const result=await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.equal(result.grid.status,'ACTIVE');assert.equal(f.posts.length,3);
 assert.equal(f.protection.active('BTCUSDT').legs.length,Number(tpEnabled)+Number(slEnabled));
 f.fillNative(0);await f.orders.monitor();
 assert.ok(f.grids()[0].levels[0].executedQty!=='0');
 assert.equal(f.protection.active('BTCUSDT').legs.length,Number(tpEnabled)+Number(slEnabled));
 }
});


test('flat stale AGT protection is reconciled before a new manual entry without restarting',async()=>{
 const f=fixture(true,'AGTUSDT');await f.orders.executeManual({...manualInput(f),symbol:'AGTUSDT',grid:null});
 const old=f.protection.active('AGTUSDT');assert.ok(old);f.flatten();
 await f.orders.executeManual({...manualInput(f),symbol:'AGTUSDT',grid:null});
 assert.notEqual(f.protection.active('AGTUSDT').id,old.id);
 for(const l of old.legs)assert.equal(f.algos.get(l.params.clientAlgoId).algoStatus,'CANCELED');
 assert.equal(f.posts.length,2);
});
test('unconfirmed cleanup keeps stale protection blocked instead of repeating entry',async()=>{
 const f=fixture(true);await f.orders.executeManual({...manualInput(f),grid:null});f.flatten();
 const original=f.client.signed;f.client.signed=async(path,p,m)=>{if(path.endsWith('/algoOrder')&&m==='DELETE')throw Error('offline');return original(path,p,m);};
 await assert.rejects(f.orders.executeManual({...manualInput(f),grid:null}));assert.equal(f.posts.length,1);assert.ok(f.protection.active('BTCUSDT'));
});
test('reconciling flat groups never deletes protections for a live position',async()=>{
 const f=fixture(true);await f.orders.executeManual({...manualInput(f),grid:null});const before=f.protection.active('BTCUSDT');
 await f.orders.reconcileFlat(await f.client.snapshot(),'BTCUSDT');
 assert.equal(f.protection.active('BTCUSDT').id,before.id);for(const l of before.legs)assert.equal(f.algos.get(l.params.clientAlgoId).algoStatus,'NEW');
});


test('automatic grid publishes its projection before dispatch and clears it on completion',async()=>{
 const plans=[];const f=fixture(true,'BTCUSDT',p=>plans.push({p,posts:f.posts.length}));
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.ok(plans[0].p.levels.length>0);assert.equal(plans[0].posts,0);assert.equal(plans.at(-1).p.levels.length,0);
});
test('pre-dispatch network failure is skipped without classifying it as an uncertain order',async()=>{
 const f=fixture();f.client.snapshot=async()=>{throw Error('read timeout');};
 await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}),e=>e.automaticSkip===true);assert.equal(f.posts.length,0);assert.equal(f.pending(),null);
});

test('entry timings distinguish preparation, POST dispatch and exchange response',async()=>{
 const f=fixture();const stages=[],check=()=>{};check.timing=stage=>stages.push(stage);
 await f.orders.executeAutomatic({...f.config,grid:null},f.signal,check);
 assert.deepEqual(stages,['settingsAt','preparedAt','sentAt','acknowledgedAt','gridCompletedAt']);assert.equal(f.posts.length,1);
});


test('automatic grid recovers a rate-limited preparation without duplicating initial entry',async()=>{
 const f=fixture(true),signed=f.client.signed;let limited=false;
 f.client.signed=async(path,params,method)=>{
  if(path.endsWith('/openOrders')&&f.posts.length===1&&!limited){limited=true;throw Object.assign(Error('429'),{httpStatus:429,retryAt:Date.now()});}
  return signed(path,params,method);
 };
 const result=await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.ok(limited);assert.equal(result.grid.status,'ACTIVE');assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(f.posts.filter(p=>p.type==='LIMIT').length,2);
});

test('automatic leverage includes future SHORT grid exposure before sending G1',async()=>{
 const f=fixture(true);f.signal.side='SELL';f.state.leverage=10;
 f.state.brackets=[{initialLeverage:10,notionalFloor:'0',notionalCap:'1000'},{initialLeverage:5,notionalFloor:'1000',notionalCap:'10000'}];
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.equal(f.state.leverage,9);assert.equal(f.state.settingsPosts.filter(p=>p.leverage).length,1);
 assert.equal(f.posts.length,3);assert.equal(f.grids()[0].status,'ACTIVE');
});

for(const side of ['BUY','SELL'])for(const entryType of ['MARKET','LIMIT'])for(const withGrid of [false,true])test(`sidebar payload ${side} ${entryType} ${withGrid?'GRID':'SINGLE'} reaches native orders`,async()=>{
 const f=fixture(true);const result=await f.orders.executeManual({...manualInput(f),side,entryType,...(entryType==='LIMIT'?{limitPrice:'100'}:{}),grid:withGrid?{count:3,stepPercent:'0.5',factor:'1.8'}:undefined,protection:{tpEnabled:true,slEnabled:true,tpPercent:'0.65',slPercent:'3'}});
 assert.equal(f.posts[0].side,side);assert.equal(f.posts[0].type,entryType);assert.equal(f.posts.length,withGrid?4:1);assert.equal(f.grids().length,withGrid?1:0);assert.equal(f.pending(),null);assert.ok(result);
});

for(const withGrid of [false,true])test(`CAP manual 20x clamps to bracket before posting ${withGrid?'grid':'single'} and reports persisted settings`,async()=>{
 const f=fixture(true,'CAPUSDT');f.state.leverage=5;f.state.brackets=[{initialLeverage:10,notionalFloor:'0',notionalCap:'1000000'}];
 const original=f.client.signed;f.client.signed=async(path,p,method)=>{if(path.endsWith('/leverage')&&method==='POST'&&p.leverage>10)throw Object.assign(Error('INVALID_LEVERAGE'),{code:-4028});return original(path,p,method);};
 const result=await f.orders.executeManual({...manualInput(f),settings:{leverage:20,marginType:'CROSSED'},grid:withGrid?f.config.grid:undefined});
 assert.equal(f.state.leverage,10);assert.equal(result.appliedSettings.leverage,10);assert.equal(f.posts.length,withGrid?3:1);assert.equal(f.state.settingsPosts.filter(x=>x.leverage>10).length,0);
});
test('manual SHORT grid adjusts leverage for the worst future reentry exposure',async()=>{
 const f=fixture(true);f.state.leverage=20;f.state.brackets=[{initialLeverage:20,notionalFloor:'0',notionalCap:'2050'},{initialLeverage:10,notionalFloor:'2050',notionalCap:'100000'}];
 const r=await f.orders.executeManual({...manualInput(f),side:'SELL',settings:{leverage:20,marginType:'CROSSED'},protection:{tpPercent:'1',slPercent:'40'},grid:{count:3,stepPercent:'10',factor:'1'}});
 assert.ok(r.appliedSettings.leverage<20);assert.equal(f.posts.length,4);
});

test('a protection requiring review does not prevent arming for other symbols',async()=>{
 const f=fixture();await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 const g=f.protection.active('BTCUSDT');f.algos.get(g.legs[0].params.clientAlgoId).algoStatus='CANCELED';await f.protection.monitor('BTCUSDT');
 await f.orders.verifyAutomaticReady();
 assert.throws(()=>f.orders.checkAutomaticReady({positions:[]},false,'BTCUSDT'),/protección/);
});

for(const side of ['BUY','SELL'])for(const target of [10,6])test(`requested 20x selects highest compatible ${target}x before single ${side} entry`,async()=>{
 const f=fixture(true,'ARIAUSDT');f.state.leverage=3;f.signal.side=side;
 f.state.brackets=[{initialLeverage:10,notionalFloor:'0',notionalCap:target===10?'1000000':'650'}];
 f.config.leverage=20;f.config.grid={count:2,stepPercent:'2',factor:'1'};
 const r=await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.equal(f.state.leverage,target);assert.equal(f.state.settingsPosts.filter(p=>p.leverage).length,1);
 assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(r.grid.levels.length,2);
 const logs=f.orders.leverageDiagnostics();assert.equal(logs[0].requestedLeverage,20);assert.equal(logs[0].selectedLeverage,target);
 assert.ok(Number(logs[0].estimatedExposure)<=Number(logs[0].exposureLimit));
 const settings=await f.orders.symbolSettings({symbol:'ARIAUSDT'});assert.equal(settings.requestedLeverage,20);assert.equal(settings.effectiveLeverage,target);
});

test('no compatible leverage at 1x omits without settings or order POST',async()=>{
 const f=fixture(true);f.state.brackets=[{initialLeverage:125,notionalFloor:'0',notionalCap:'1'}];
 await assert.rejects(f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{}),/ni a 1x/);
 assert.equal(f.posts.length,0);assert.equal(f.state.settingsPosts.length,0);assert.equal(f.orders.leverageDiagnostics()[0].attempts.length,20);
});

test('position detected after preflight forbids leverage change',async()=>{
 const f=fixture(true),snapshot=f.client.snapshot;let count=0;
 f.client.snapshot=async()=>{const r=await snapshot();if(++count>=2)r.positions=[{symbol:'BTCUSDT',quantity:'1'}];return r;};
 await assert.rejects(f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{}));
 assert.equal(f.posts.length,0);assert.equal(f.state.settingsPosts.length,0);
});

test('changed bracket or confirmed cap after applying leverage prevents G1',async()=>{
 for(const type of ['bracket','cap']){
 const f=fixture(true),signed=f.client.signed;let changed=false;
 f.client.signed=async(path,p,m)=>{
  if(changed&&type==='bracket'&&path.endsWith('/leverageBracket'))return [{symbol:p.symbol,brackets:[{initialLeverage:125,notionalFloor:'0',notionalCap:'1'}]}];
  const r=await signed(path,p,m);if(path.endsWith('/leverage')&&m==='POST')changed=true;
  if(changed&&type==='cap'&&path.endsWith('/symbolConfig'))return r.map(c=>({...c,maxNotionalValue:'1'}));return r;
 };
 await assert.rejects(f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{}));assert.equal(f.posts.length,0);
 assert.equal(f.state.settingsPosts.length,1);assert.equal(f.orders.leverageDiagnostics()[0].result,'SKIPPED');
 }
});

test('ambiguous settings POST is read back once and never repeated',async()=>{
 for(const applied of [false,true]){
 const f=fixture(true),signed=f.client.signed;let writes=0;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/leverage')&&m==='POST'){writes++;if(applied)await signed(path,p,m);throw Error('timeout');}return signed(path,p,m);};
 const task=f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{});
 if(applied){await task;assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);}else{await assert.rejects(task,/no confirmó/);assert.equal(f.posts.length,0);}
 assert.equal(writes,1);
 }
});

test('per-symbol requested and confirmed preferences persist independently across engines',async()=>{
 let values={};const stores={symbolSettingsStore:{get:()=>structuredClone(values),set:v=>values=structuredClone(v)}};
 for(const [symbol,max] of [['BTCUSDT',20],['ARIAUSDT',10],['INITUSDT',6]]){
  const f=fixture(true,symbol,()=>{},stores);f.state.brackets=[{initialLeverage:max,notionalFloor:'0',notionalCap:'1000000'}];
  await f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{});
 }
 assert.deepEqual(Object.fromEntries(Object.entries(values).map(([s,v])=>[s,[v.requestedLeverage,v.effectiveLeverage]])),{BTCUSDT:[20,20],ARIAUSDT:[20,10],INITUSDT:[20,6]});
 const restored=fixture(true,'ARIAUSDT',()=>{},stores);restored.state.leverage=8;
 const settings=await restored.orders.symbolSettings({symbol:'ARIAUSDT'});assert.equal(settings.requestedLeverage,20);assert.equal(settings.effectiveLeverage,8);
});

test('current 7x cap of 6000 is considered during descent and selects 6x',async()=>{
 const f=fixture(true,'ARIAUSDT'),signed=f.client.signed;f.state.leverage=7;
 f.config.budget={unit:'USDT',amount:'900'};f.config.leverage=20;
 f.state.brackets=[{initialLeverage:7,notionalFloor:'0',notionalCap:'6000'},{initialLeverage:6,notionalFloor:'6000',notionalCap:'10000'}];
 f.client.signed=async(path,p,m)=>{const r=await signed(path,p,m);return path.endsWith('/symbolConfig')?r.map(c=>({...c,maxNotionalValue:f.state.leverage===7?'6000':'10000'})):r;};
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});assert.equal(f.state.leverage,6);assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);
});

test('limits changed at final pre-send validation omit without any entry',async()=>{
 const f=fixture(true),signed=f.client.signed;let reads=0;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/leverageBracket')&&++reads>=3)return [{symbol:p.symbol,brackets:[{initialLeverage:125,notionalFloor:'0',notionalCap:'1'}]}];return signed(path,p,m);};
 await assert.rejects(f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{}));assert.equal(f.posts.length,0);
 assert.equal(f.orders.leverageDiagnostics()[0].result,'SKIPPED');
});

test('failed confirmation read never opens or repeats setting',async()=>{
 const f=fixture(true),signed=f.client.signed;let posted=false;
 f.client.signed=async(path,p,m)=>{if(posted&&path.endsWith('/symbolConfig'))throw Error('read offline');const r=await signed(path,p,m);if(path.endsWith('/leverage')&&m==='POST')posted=true;return r;};
 await assert.rejects(f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{}),/offline/);
 assert.equal(f.posts.length,0);assert.equal(f.state.settingsPosts.length,1);
});

test('balance drops before dispatch: no G1 and no budget is reduced to force entry',async()=>{
 const f=fixture(true),signed=f.client.signed;let bracketReads=0;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/leverageBracket')&&++bracketReads===2)f.state.available='1';return signed(path,p,m);};
 await assert.rejects(f.orders.executeAutomatic({...f.config,leverage:20},f.signal,()=>{}),/presupuesto|saldo|Margen/i);
 assert.equal(f.posts.length,0);
});

for(const side of ['BUY','SELL'])test(`progressive distance and amount plan fits selected cap for ${side}`,async()=>{
 const f=fixture(true);f.signal.side=side;f.state.leverage=2;
 f.state.brackets=[{initialLeverage:20,notionalFloor:'0',notionalCap:'1600'},{initialLeverage:8,notionalFloor:'1600',notionalCap:'10000'}];
 const config={...f.config,leverage:20,protection:{tpPercent:'8',slPercent:'60'},grid:{count:5,stepPercent:'99',initialStepPercent:'2.3',distanceMultiplier:'1.2',factor:'1.8'}};
 const result=await f.orders.executeAutomatic(config,f.signal,()=>{});
 assert.equal(result.grid.levels.length,5);assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);
 const log=f.orders.leverageDiagnostics()[0];assert.ok(Number(log.estimatedExposure)<=Number(log.exposureLimit));
 assert.equal(log.selectedLeverage,f.state.leverage);assert.ok(f.state.leverage<20);
});

test('moving market is resized before a single dispatch and complete grid stays within budget',async()=>{
 for(const side of ['BUY','SELL']){
 const f=fixture(true),signed=f.client.signed;let reads=0;f.signal.side=side;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/leverageBracket')&&++reads===3){f.state.markPrice='101';f.state.entryPrice='101';}return signed(path,p,m);};
 const result=await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(result.grid.levels.length,2);assert.ok(Number(f.posts[0].quantity)<3.306);assert.equal(f.pending(),null);
 assert.equal(f.orders.leverageDiagnostics()[0].result,'PRE_SEND_VALIDATED');
 }
});

test('chart SL cancellation with native grid updates future rebase settings and keeps other orders',async()=>{
 const f=fixture(true);await f.orders.executeAutomatic(f.config,f.signal,()=>{});const g=f.protection.active('BTCUSDT'),sl=g.legs.find(l=>l.kind==='SL'),tp=g.legs.find(l=>l.kind==='TP'),position=(await f.client.snapshot()).positions[0];
 await f.orders.cancelChartOrder({symbol:'BTCUSDT',kind:'SL',clientAlgoId:sl.params.clientAlgoId,expectedPosition:position});
 assert.equal(f.algos.get(sl.params.clientAlgoId).algoStatus,'CANCELED');assert.equal(f.algos.get(tp.params.clientAlgoId).algoStatus,'NEW');assert.equal(f.grids()[0].protectionSettings.slEnabled,false);assert.ok(f.state.normal.every(o=>o.status==='NEW'));
 f.fillNative(0);await f.orders.runGrid();assert.equal(f.protection.active('BTCUSDT').settings.slEnabled,false);
});

test('chart SL cancellation ambiguity pauses grid without reporting success or retrying',async()=>{
 const f=fixture(true);await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 const sl=f.protection.active('BTCUSDT').legs.find(l=>l.kind==='SL');
 const input={symbol:'BTCUSDT',kind:'SL',clientAlgoId:sl.params.clientAlgoId,expectedPosition:(await f.client.snapshot()).positions[0]};
 const signed=f.client.signed;let deletes=0;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/algoOrder')&&m==='DELETE'){deletes++;throw Error('timeout');}return signed(path,p,m);};
 await assert.rejects(f.orders.cancelChartOrder(input),/timeout/);
 assert.equal(f.grids()[0].status,'PAUSED');
 assert.notEqual(f.grids()[0].protectionSettings.slEnabled,false);
 assert.equal(f.protection.active('BTCUSDT').legs.find(l=>l.kind==='SL').status,'CANCELING');
 assert.equal(deletes,1);
});
test('market repricing preserves unknown-send reconciliation and never retries entry',async()=>{
 const f=fixture(true),signed=f.client.signed;let reads=0;f.state.timeout=true;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/leverageBracket')&&++reads===3){f.state.markPrice='101';f.state.entryPrice='101';}return signed(path,p,m);};
 await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}));
 assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.ok(f.pending());assert.equal(f.grids().length,0);
});

test('trailing closes verified own grid fills that arrive during cancellation',async()=>{
 for(const side of ['BUY','SELL']){
 const {createTrailing}=require('./futures-trailing');let rows=[];
 const trailing=createTrailing({store:{get:()=>structuredClone(rows),set:x=>rows=structuredClone(x)}});
 const f=fixture(true,'BTCUSDT',()=>{},{trailing});f.signal.side=side;f.config.protection={...f.config.protection,trailing:true,activationPercent:'0.65',callbackPercent:'0.02'};
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 const row=trailing.list()[0];trailing.update(row.id,{status:'TRIGGERED',triggeredAt:Date.now(),bestPrice:'101',stopPrice:'100.98'});
 const signed=f.client.signed;let once=false;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/order')&&m==='DELETE'&&!once){once=true;f.fillNative(0);}return signed(path,p,m);};
 await f.orders.runTrailing();
 assert.equal(f.posts.filter(p=>p.reduceOnly==='true').length,1,JSON.stringify(trailing.list()));
 assert.equal(trailing.list()[0].status,'FINISHED');
 }
});

test('trailing refuses unexplained external quantity changes during grid cancellation',async()=>{
 const {createTrailing}=require('./futures-trailing');let rows=[];
 const trailing=createTrailing({store:{get:()=>structuredClone(rows),set:x=>rows=structuredClone(x)}});
 const f=fixture(true,'BTCUSDT',()=>{},{trailing});f.config.protection={...f.config.protection,trailing:true,activationPercent:'0.65',callbackPercent:'0.02'};
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});
 const row=trailing.list()[0];trailing.update(row.id,{status:'TRIGGERED',triggeredAt:Date.now()});
 const signed=f.client.signed,snapshot=f.client.snapshot;let changed=false;
 f.client.signed=async(path,p,m)=>{if(path.endsWith('/order')&&m==='DELETE')changed=true;return signed(path,p,m);};
 f.client.snapshot=async()=>{const a=await snapshot();return changed?{...a,positions:a.positions.map(p=>({...p,quantity:String(Number(p.quantity)+1)}))}:a;};
 await f.orders.runTrailing();assert.equal(f.posts.filter(p=>p.reduceOnly==='true').length,0);assert.equal(trailing.list()[0].status,'REVIEW');
});

test('exclusive REAL percentage freezes total grid cap from available balance before entry',async()=>{
 const f=fixture();f.state.available='800';f.config.budget={unit:'PERCENT',amount:'10'};f.config.grid.factor='2';
 const signed=f.client.signed;let bracketReads=0;f.client.signed=async(path,...args)=>{if(path.endsWith('/leverageBracket')&&++bracketReads===2)f.state.available='400';return signed(path,...args);};
 const result=await f.orders.executeAutomatic(f.config,f.signal,()=>{});assert.equal(f.posts.length,1);assert.equal(result.grid.levels.length,2);
 const initialCost=Number(f.posts[0].quantity)*10.08;assert.ok(initialCost+Number(result.grid.remainingBudget)<=80.001);assert.ok(initialCost+Number(result.grid.remainingBudget)>79);assert.deepEqual(f.config.budget,{unit:'PERCENT',amount:'10'});
});


test('ETH-style 150x bracket remains valid when requested leverage is only 10x',async()=>{
 const f=fixture(true,'ETHUSDT');f.state.brackets=[{initialLeverage:150,notionalFloor:'0',notionalCap:'1000000'},{initialLeverage:20,notionalFloor:'1000000',notionalCap:'2000000'}];
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(f.state.leverage,10);assert.equal(f.grids()[0].status,'ACTIVE');
});
test('leverage bracket validation still rejects broken bounds and nondecreasing risk tiers',()=>{
 const {bracketsFor}=require('./leverage-plan');for(const brackets of [[{initialLeverage:150,notionalFloor:'1',notionalCap:'10'}],[{initialLeverage:150,notionalFloor:'0',notionalCap:'0'}],[{initialLeverage:20,notionalFloor:'0',notionalCap:'10'},{initialLeverage:150,notionalFloor:'10',notionalCap:'20'}]])assert.throws(()=>bracketsFor([{symbol:'ETHUSDT',brackets}],'ETHUSDT'));
});

test('independent preflight reads overlap without sending G1 before account validation', {timeout:2000},async()=>{
 const f=fixture(),snapshot=f.client.snapshot,signed=f.client.signed;let reads=0,release,overlapped=false;
 f.client.snapshot=async()=>{if(++reads===2)await new Promise(r=>release=r);return snapshot();};
 f.client.signed=async(path,...args)=>{if(path.endsWith('/leverageBracket')&&release){assert.equal(f.posts.length,0);overlapped=true;release();release=null;}return signed(path,...args);};
 await f.orders.executeAutomatic(f.config,f.signal,()=>{});assert.equal(overlapped,true);assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);
});

for(const grid of [false,true])for(const side of ['BUY','SELL'])test(`INIT manual 80 USDT with ${grid?'seven-order grid':'single order'} ${side} rejects empty SL then accepts 60 without duplicate entry`,async()=>{
 const f=fixture(true,'INITUSDT');const input={symbol:'INITUSDT',side,entryType:'MARKET',settings:{leverage:10,marginType:'CROSSED'},budget:{unit:'USDT',amount:'80'},protection:{tpEnabled:true,slEnabled:true,tpPercent:'5',slPercent:''},...(grid?{grid:{count:6,stepPercent:'2',factor:'1.8',initialStepPercent:'2.2',distanceMultiplier:'1.2'},maxOpenPositions:5}:{})};
 await assert.rejects(f.orders.executeManual(input),/Stop Loss.*falta completar/);assert.equal(f.posts.length,0);assert.equal(f.pending(),null);input.protection.slPercent='60';const result=await f.orders.executeManual(input);assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(f.posts.length,grid?7:1);assert.ok(f.protection.active('INITUSDT').legs.every(l=>l.status==='NEW'));if(grid){assert.equal(result.grid.levels.length,6);assert.ok(result.grid.levels.every(l=>l.status==='PENDING'&&l.exchangeStatus==='NEW'));}
});

for(const grid of [false,true])for(const side of ['BUY','SELL'])test(`manual optional SL ${side} grid=${grid} opens with TP only`,async()=>{
 const f=fixture(true,'INITUSDT');await f.orders.executeManual({symbol:'INITUSDT',side,entryType:'MARKET',settings:{leverage:10,marginType:'CROSSED'},budget:{unit:'USDT',amount:'80'},protection:{tpEnabled:true,slEnabled:false,tpPercent:'5',slPercent:'0'},...(grid?{grid:{count:6,stepPercent:'2',factor:'1.8'},maxOpenPositions:5}:{})});assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(f.posts.length,grid?7:1);const legs=f.protection.active('INITUSDT').legs;assert.ok(legs.some(l=>l.kind==='TP'&&l.status==='NEW'));assert.ok(!legs.some(l=>l.kind==='SL'&&l.status==='NEW'));
});

test('market entry resumes incomplete protections and grid without repeating entry',async()=>{const f=fixture(true,'BULLAUSDT'),signed=f.client.signed;let fail=true;f.client.signed=async(path,p={},method='GET')=>{if(fail&&path.endsWith('/algoOrder')&&method==='POST'){fail=false;throw Object.assign(Error('rate limit'),{status:429,code:-1003,definitiveRejection:true,retryAt:Date.now()-1});}return signed(path,p,method);};await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,()=>{}));assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(f.history()[0].reconciliationPending,true);await f.orders.monitor();assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.ok(f.protection.active('BULLAUSDT').legs.every(l=>l.status==='NEW'));assert.equal(f.grids().length,1);assert.equal(f.history()[0].reconciliationPending,false);});
test('grid predeployment failure retains durable automatic recovery intent',async()=>{const f=fixture(true,'BULLAUSDT');let fail=true;await assert.rejects(f.orders.executeAutomatic(f.config,f.signal,stage=>{if(stage==='GRID'&&fail){fail=false;throw Error('temporary network');}}));assert.equal(f.history()[0].reconciliationPending,true);await f.orders.monitor();assert.equal(f.posts.filter(p=>p.type==='MARKET').length,1);assert.equal(f.grids().length,1);});

for(const confirmed of [true,false])test(`orphan trailing close reconciles confirmed=${confirmed} without POST`,async()=>{const row={id:'old',symbol:'AGTUSDT',status:'CLOSING',closeId:'close-old',quantity:'-2',direction:'SHORT'},trailing={list:()=>[row],triggered:()=>[],finishOrder:()=>{row.status='FINISHED';}};const f=fixture(true,'AGTUSDT',()=>{},{trailing});const signed=f.client.signed;f.client.signed=async(path,p,m)=>{if(path.endsWith('/order')){if(!confirmed)throw Error('timeout');return {symbol:'AGTUSDT',clientOrderId:'close-old',type:'MARKET',reduceOnly:true,side:'BUY',status:'FILLED',origQty:'2',executedQty:'2'};}return signed(path,p,m);};await f.orders.runTrailing();assert.equal(row.status,confirmed?'FINISHED':'CLOSING');assert.equal(f.posts.length,0);});

function drawn(f){
 return {...manualInput(f),settings:{leverage:10,marginType:'CROSSED'},budget:{unit:'NOTIONAL',amount:'100'},
   visual:{at:Date.now(),revision:0,symbol:f.signal.symbol,side:'BUY',leverage:10,marginType:'CROSSED',
     entry:'20',levels:[{price:'97.25',quantity:'0.15'},{price:'94',quantity:'0.45'}]}};
}
test('fixed USDT manual size does not scale with the leverage, single or grid',async()=>{
 for(const leverage of [8,10])for(const grid of [true,false]){
  const f=fixture(true);f.state.leverage=leverage;
  await f.orders.executeManual({...manualInput(f),settings:{leverage,marginType:'CROSSED'},
    budget:{unit:'NOTIONAL',amount:'100'},grid:grid?f.config.grid:null});
  const value=f.posts.reduce((sum,o)=>sum+Number(o.quantity)*Number(o.price||100),0);
  assert.ok(value<=100&&value>=99.5,String(value));
  if(!grid)assert.equal(f.posts[0].quantity,'1');
 }
});
test('simulation risk only reads and respects the account revision',async()=>{
 const f=fixture(true);
 const signed=f.client.signed;
 f.client.signed=(p,q,m)=>{assert.equal(m||'GET','GET');return signed(p,q,m);};
 const data=await f.orders.simulationRisk({symbol:f.signal.symbol});
 assert.equal(data.fee,'0.0004');assert.equal(data.available,'1000');
 assert.equal(f.history().length,0);assert.equal(f.posts.length,0);assert.equal(f.state.settingsPosts.length,0);
});
test('visual orders retain absolute prices, quantities and omitted levels when deployed',async()=>{
 const f=fixture(true); const plan=drawn(f);f.state.entryPrice='100.15';
 await f.orders.executeManual(plan);
 assert.equal(f.posts[0].quantity,'0.2');
 assert.deepEqual(f.posts.slice(1).map(o=>[o.price,o.quantity]),[['97.25','0.15'],['94','0.45']]);
 assert.deepEqual(f.history()[0].gridIntent.input.visual.levels,plan.visual.levels);
});
test('visual orders fail closed before writing for mismatched, oversized or stale plans',async()=>{
 for(const change of [v=>v.side='SELL',v=>v.revision++,v=>v.at-=40000,v=>v.levels[1].price='97.25',
   v=>v.levels[0].price='101',v=>v.levels[0].price='97.251',v=>v.levels[1].price='89',
   v=>v.levels[0].quantity='3',v=>v.entry='0']){
  const f=fixture(true);const input=drawn(f);change(input.visual);
  await assert.rejects(f.orders.executeManual(input));assert.equal(f.posts.length,0);assert.equal(f.state.settingsPosts.length,0);
 }
});
test('visual grid with only the original entry enabled sends no replacements',async()=>{
 const f=fixture(true),input=drawn(f);input.visual.levels=[];
 await f.orders.executeManual(input);assert.equal(f.posts.length,1);assert.equal(f.posts[0].quantity,'0.2');
});

test('custom levels survive a missing initial response and recovery without another entry',async()=>{
 const f=fixture(true);f.state.timeout=true;
 await assert.rejects(f.orders.executeManual(drawn(f)));
 assert.equal(f.posts.length,1);
 f.state.timeout=false;await f.orders.reconcile();await f.orders.reconcile();
 assert.deepEqual(f.posts.map(p=>p.price||'entry'),['entry','97.25','94']);
});
test('a short percentage preview can omit a middle order but cannot overrun a smaller balance',async()=>{
 for(const available of ['1000','100']){
  const f=fixture(true);f.state.available=available;
  const input=drawn(f);input.side=input.visual.side='SELL';
  input.visual.levels=[{price:'107',quantity:'0.45'}];input.budget={unit:'PERCENT',amount:'2'};
  if(available==='100'){
   await assert.rejects(f.orders.executeManual(input),/saldo/);assert.equal(f.posts.length,0);
  }else{
   await f.orders.executeManual(input);assert.deepEqual(f.posts.map(p=>p.quantity),['0.2','0.45']);
  }
 }
});
test('a custom limit entry keeps the reentries until it has actually filled',async()=>{
 const f=fixture(true);f.state.limitStatus='NEW';const plan=drawn(f);
 await f.orders.executeManual({...plan,entryType:'LIMIT',limitPrice:'99'});
 assert.equal(f.posts.length,1);assert.equal(f.posts[0].price,'99');
 f.fillLimit();await f.orders.monitor();
 assert.deepEqual(f.posts.slice(1).map(p=>p.price),['97.25','94']);
});
test('REAL automatic risk sizing caps size by SL and fees and checks the final book before submission',async()=>{
 const f=fixture();f.config.grid=null;f.config.protection.slPercent='5';f.config.riskUSDT='5';
 const profile={id:'p',name:'Impulse',block:true};
 let verified;
 const r=await f.orders.executeAutomatic(f.config,{...f.signal,side:'BUY',alertProfile:profile,checkMarket:async q=>{verified=q;}},()=>{});
 assert.ok(Number(verified)>0.8&&Number(verified)<1);
 assert.equal(r.entry.alertProfile.id,'p');assert.equal(f.posts[0].quantity,verified);
 const g=fixture();g.config.grid=null;
 await assert.rejects(g.orders.executeAutomatic(g.config,{...g.signal,checkMarket:async()=>{throw Error('depth');}},()=>{}),/depth/);
 assert.equal(g.posts.length,0);
});
