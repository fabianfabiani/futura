const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGridExecution}=require('./grid-execution');
const {validateQuantity}=require('./demo-orders');
test('price ticks, reserves and active checks do not clone archived grids',()=>{
 let initialized=false,activeReads=0;
 const engine=createGridExecution({client:{serverNow:()=>1000},store:{get:()=>{if(initialized)assert.fail('archived grid read on hot path');return [];},active:()=>{activeReads++;return [];},set:()=>assert.fail('no changes')},validateQuantity});
 initialized=true;assert.equal(engine.accept({symbol:'AKEUSDT',price:'0.01',eventTime:1000}),false);assert.equal(engine.hasActive('EVAAUSDT'),false);
 assert.equal(engine.reserveAccount({assets:[{asset:'USDT',availableBalance:'100'}]}).assets[0].availableBalance,'100');assert.equal(activeReads,3);
});
function fixture(short=false){
 let rows=[],clock=100000,revision=1;
 const state={position:{symbol:'BTCUSDT',quantity:short?'-1':'1',entryPrice:'100',updateTime:1,markPrice:'100'},fill:1,timeout:false,fee:'0.0004',leverage:10,remote:new Map(),posts:[],rebases:[],trades:[{id:1,orderId:0,qty:'1'}]};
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
 if(path.endsWith('/order')){const o=state.remote.get(p.origClientOrderId);if(!o)throw Error('not found');if(method==='DELETE'){state.deletes=(state.deletes||0)+1;o.status='CANCELED';}return structuredClone(o);}
 throw Error(path);
 }};
 const create=()=>createGridExecution({executionMode:"LOCAL",client,store,protection,validateQuantity,now:()=>clock,credentialRevision:()=>revision});
 let grid=create();
 return {state,store,client,group,contract,protection,get grid(){return grid;},restart:()=>grid=create(),advance:()=>clock+=31000,changeKey:()=>revision++,activate:async(count=2)=>grid.activate((await grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count,stepPercent:'2',factor:'1'})).token),touch:()=>state.position.markPrice=short?'102':'98'};
}
test('review and activation never send, budget is reserved; LONG and SHORT fill only touched levels',async()=>{
 for(const short of [false,true]){const f=fixture(short);await f.activate();assert.equal(f.state.posts.length,0);assert.equal(f.grid.reserveAccount(await f.client.snapshot()).assets[0].availableBalance,'480');await f.grid.tick();assert.equal(f.state.posts.length,0);f.touch();await f.grid.tick();assert.equal(f.state.posts.length,1);assert.equal(f.grid.list()[0].levels[0].status,'FILLED');assert.equal(f.state.rebases.length,1);assert.ok(Number(f.grid.list()[0].remainingBudget)<20);await f.grid.tick();assert.equal(f.state.posts.length,1);}
});
test('second fill completes grid and frees unused reservation',async()=>{const f=fixture();await f.activate();f.touch();await f.grid.tick();f.state.position.markPrice='96';await f.grid.tick();assert.equal(f.state.posts.length,2);assert.equal(f.grid.list()[0].status,'FINISHED');assert.equal(f.grid.list()[0].remainingBudget,'0');});

test('disabling a protection keeps grid quantities and does not restore it on reentry',async()=>{
 const f=fixture();await f.activate();const before=f.grid.list()[0].levels;
 await f.grid.protectionMove({symbol:'BTCUSDT',kind:'SL',enabled:false,price:null},async()=>{f.group.legs=f.group.legs.filter(l=>l.kind!=='SL');f.group.settings.slEnabled=false;return {change:{phase:'CONFIRMED'}};});
 assert.deepEqual(f.grid.list()[0].levels,before);assert.equal(f.grid.list()[0].protectionSettings.slEnabled,false);
 f.grid.updateTrailingSettings('BTCUSDT',{trailing:true,activationPercent:'0.65',callbackPercent:'0.02'});
 f.touch();await f.grid.tick();
 assert.equal(f.state.rebases[0].settings.slEnabled,false);assert.equal(f.state.rebases[0].settings.trailing,true);
});
test('partial and unfilled IOC pause without retry; explicit resume moves to next level',async()=>{for(const fill of [0,0.5]){const f=fixture();await f.activate();f.state.fill=fill;f.touch();await f.grid.tick();const r=f.grid.list()[0];assert.equal(r.status,'PAUSED');assert.equal(r.levels[0].status,fill?'PARTIAL':'UNFILLED');await f.grid.tick();assert.equal(f.state.posts.length,1);await f.grid.control({id:r.id,action:'RESUME'});await f.grid.tick();assert.equal(f.state.posts.length,1);}});
test('ambiguous accepted POST is reconciled by the same id after restart, never resent',async()=>{const f=fixture();await f.activate();f.state.timeout=true;f.touch();await f.grid.tick();assert.equal(f.grid.list()[0].levels[0].status,'UNKNOWN');f.restart();await f.grid.tick();assert.equal(f.state.posts.length,1);assert.equal(f.grid.list()[0].levels[0].status,'FILLED');assert.equal(f.grid.list()[0].status,'PAUSED');});
test('restart pauses unexecuted levels until explicit resume',async()=>{const f=fixture();await f.activate();f.restart();f.touch();await f.grid.tick();assert.equal(f.state.posts.length,0);await f.grid.control({id:f.grid.list()[0].id,action:'RESUME'});await f.grid.tick();assert.equal(f.state.posts.length,1);});
test('changed quantity, SL crossed, rules, leverage, fees or key prevent dispatch',async()=>{for(const change of [f=>f.state.position.quantity='2',f=>f.state.position.markPrice='79',f=>f.contract.filters[1].tickSize='3',f=>f.state.leverage=20,f=>f.state.fee='0.001',f=>f.changeKey()]){const f=fixture();await f.activate();f.touch();change(f);await f.grid.tick();assert.equal(f.state.posts.length,0);assert.equal(f.grid.list()[0].status,'PAUSED');}});
test('expired or key-replaced review cannot activate',async()=>{for(const change of [f=>f.advance(),f=>f.changeKey()]){const f=fixture();const r=await f.grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count:2,stepPercent:'2',factor:'1'});change(f);await assert.rejects(f.grid.activate(r.token));assert.equal(f.grid.list().length,0);}});
test('cancel releases reservation and never closes position or sends orders',async()=>{const f=fixture();const r=await f.activate();await f.grid.control({id:r.id,action:'CANCEL'});assert.equal(f.grid.list()[0].remainingBudget,'0');assert.equal(f.state.position.quantity,'1');assert.equal(f.state.posts.length,0);});
test('closed position during settlement can cancel only after terminal proof',async()=>{const f=fixture();await f.activate();f.state.timeout=true;f.touch();await f.grid.tick();f.state.position=null;await f.grid.tick();const r=f.grid.list()[0];assert.equal(r.status,'PAUSED');await f.grid.control({id:r.id,action:'CANCEL'});assert.equal(f.grid.list()[0].status,'CANCELED');assert.equal(f.grid.list()[0].levels[0].status,'REVIEW');});
test('unknown order cannot be discarded or resent without terminal proof',async()=>{const f=fixture();await f.activate();f.state.timeout=true;f.touch();await f.grid.tick();f.state.remote.clear();await assert.rejects(f.grid.control({id:f.grid.list()[0].id,action:'CANCEL'}));await f.grid.tick();assert.equal(f.state.posts.length,1);assert.equal(f.grid.list()[0].levels[0].status,'UNKNOWN');});
test('rejected level pauses and cannot resume',async()=>{const f=fixture();await f.activate();f.state.reject=true;f.touch();await f.grid.tick();await assert.rejects(f.grid.control({id:f.grid.list()[0].id,action:'RESUME'}));assert.equal(f.state.posts.length,1);});
test('rebase failure retries reconciliation, not entry or double spending',async()=>{const f=fixture();await f.activate();const rebase=f.protection.rebaseGrid;f.protection.rebaseGrid=async()=>{throw Error('protection pending');};f.touch();await f.grid.tick();assert.equal(f.grid.list()[0].spent,'0');f.protection.rebaseGrid=rebase;await f.grid.tick();assert.equal(f.state.posts.length,1);assert.equal(f.state.rebases.length,1);const spent=f.grid.list()[0].spent;await f.grid.tick();assert.equal(f.grid.list()[0].spent,spent);});
test('external round trip with identical position cannot trigger an old grid',async()=>{const f=fixture();await f.activate();f.touch();f.state.trades.push({id:2,orderId:999,qty:'0.1'});await f.grid.tick();assert.equal(f.state.posts.length,0);assert.equal(f.grid.list()[0].status,'PAUSED');});
test('mismatched returned order price is never reconciled as our execution',async()=>{const f=fixture();await f.activate();f.state.timeout=true;f.touch();await f.grid.tick();for(const o of f.state.remote.values())o.price='1';await f.grid.tick();assert.equal(f.state.rebases.length,0);await assert.rejects(f.grid.control({id:f.grid.list()[0].id,action:'CANCEL'}));});
test('grid preserves current edited protective distances instead of resurrecting initial settings',async()=>{const f=fixture();f.group.legs[0].params.triggerPrice='85';f.group.legs[1].params.triggerPrice='112';const r=await f.activate();assert.equal(r.protectionSettings.slPercent,'15');assert.equal(r.protectionSettings.tpPercent,'12');f.touch();await f.grid.tick();assert.equal(f.state.rebases[0].settings.slPercent,'15');assert.equal(f.state.rebases[0].settings.tpPercent,'12');});


test('cancel one waiting reentry preserves other levels and prevents its execution',async()=>{
 const f=fixture();await f.activate();const r=f.grid.list()[0];
 await f.grid.control({id:r.id,action:'CANCEL_LEVEL',clientOrderId:r.levels[0].clientOrderId});
 assert.equal(f.grid.list()[0].levels[0].status,'SKIPPED');f.touch();await f.grid.tick();assert.equal(f.state.posts.length,0);
 await f.grid.control({id:r.id,action:'CANCEL_LEVEL',clientOrderId:r.levels[1].clientOrderId});assert.equal(f.grid.list()[0].remainingBudget,'0');
});

test('market movement between grid preview and activation must not discard unchanged levels',async()=>{
 for(const short of [false,true]){
  const f=fixture(short);const r=await f.grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count:3,stepPercent:'2',factor:'1.8'});
  f.state.position.markPrice='100.13';
  const active=await f.grid.activate(r.token);
  assert.deepEqual(active.levels.map(l=>[l.price,l.quantity]),r.levels.map(l=>[l.price,l.quantity]));assert.equal(active.status,'ACTIVE');assert.equal(f.state.posts.length,0);
 }
});


test('GTC with no immediate liquidity remains at Binance without duplicate sends',async()=>{
 const f=fixture(true);await f.activate();f.state.fill=0;f.state.resting=true;f.touch();await f.grid.tick();
 assert.equal(f.state.posts[0].timeInForce,'GTC');assert.equal(f.grid.list()[0].levels[0].status,'PENDING');assert.equal(f.grid.list()[0].status,'ACTIVE');
 await f.grid.tick();await f.grid.tick();assert.equal(f.state.posts.length,1);assert.equal(f.state.deletes||0,0);
 const o=[...f.state.remote.values()][0],qty=Number(o.origQty);Object.assign(o,{status:'FILLED',executedQty:o.origQty,avgPrice:o.price,cumQuote:String(qty*Number(o.price))});
 f.state.position={...f.state.position,quantity:String(-1-qty),entryPrice:String((100+qty*Number(o.price))/(1+qty)),updateTime:2};f.state.trades.push({id:2,orderId:o.orderId,qty:o.origQty});
 await f.grid.tick();assert.equal(f.grid.list()[0].levels[0].status,'FILLED');assert.equal(f.state.rebases.length,1);assert.equal(f.grid.list()[0].status,'ACTIVE');assert.equal(f.state.posts.length,1);
});
test('GTC partial rest is cancelled before reconciling the filled amount',async()=>{
 const f=fixture();await f.activate();f.state.fill=.5;f.state.resting=true;f.touch();await f.grid.tick();
 assert.equal(f.state.deletes,1);assert.equal(f.state.rebases.length,1);assert.equal(f.grid.list()[0].levels[0].status,'PARTIAL');assert.equal(f.grid.list()[0].status,'PAUSED');
 await f.grid.tick();assert.equal(f.state.posts.length,1);
});
test('GTC pending entry is cancelled when its position closes and on explicit grid cancellation',async()=>{
 for(const close of [false,true]){
 const f=fixture();await f.activate();f.state.fill=0;f.state.resting=true;f.touch();await f.grid.tick();
 if(close){f.state.position=null;await f.grid.tick();}else await f.grid.control({id:f.grid.list()[0].id,action:'CANCEL'});
 assert.equal(f.state.deletes,1);assert.equal(f.state.posts.length,1);assert.equal([...f.state.remote.values()][0].status,'CANCELED');
 await f.grid.tick();assert.equal(f.state.posts.length,1);
 }
});
test('fresh WebSocket touch survives a price rebound but stale ticks never trigger',async()=>{
 const f=fixture();await f.activate();
 assert.equal(f.grid.accept({symbol:'BTCUSDT',price:'98',eventTime:90000}),false);await f.grid.tick();assert.equal(f.state.posts.length,0);
 assert.equal(f.grid.accept({symbol:'BTCUSDT',price:'98',eventTime:100000}),true);
 await f.grid.tick();assert.equal(f.state.posts.length,1);
});
test('legacy IOC journal is reconciled with its recorded order type',async()=>{
 const f=fixture();await f.activate();const rows=f.store.get();delete rows[0].timeInForce;f.store.set(rows);f.touch();f.state.fill=0;await f.grid.tick();
 assert.equal(f.state.posts[0].timeInForce,'IOC');assert.equal(f.grid.list()[0].levels[0].status,'UNFILLED');assert.equal(f.grid.list()[0].status,'PAUSED');
});
test('drag waiting grid checks tick, neighbours, stop and budget without sending',async()=>{
 const f=fixture();const r=await f.activate(),l=r.levels[0];
 await f.grid.control({id:r.id,action:'MOVE_LEVEL',clientOrderId:l.clientOrderId,price:'97'});
 assert.equal(f.grid.list()[0].levels[0].price,'97');assert.equal(f.state.posts.length,0);
 for(const price of ['97.01','96','79','100001'])await assert.rejects(f.grid.control({id:r.id,action:'MOVE_LEVEL',clientOrderId:l.clientOrderId,price}));
 assert.equal(f.grid.list()[0].levels[0].price,'97');
 f.state.position.markPrice='98';await f.grid.tick();assert.equal(f.state.posts.length,0);
 f.state.position.markPrice='97';await f.grid.tick();assert.equal(f.state.posts[0].price,'97');
});
test('protection drag updates grid rebase settings, rejects crossing levels before applying',async()=>{
 const f=fixture();await f.activate();let calls=0;
 const apply=async()=>{calls++;f.group.legs[0].params.triggerPrice='85';return {change:{phase:'CONFIRMED'}};};
 await f.grid.protectionMove({symbol:'BTCUSDT',kind:'SL',price:'85'},apply);
 assert.equal(f.grid.list()[0].protectionSettings.slPercent,'15');assert.equal(calls,1);
 await assert.rejects(f.grid.protectionMove({symbol:'BTCUSDT',kind:'SL',price:'99'},apply));assert.equal(calls,1);
 await assert.rejects(f.grid.protectionMove({symbol:'BTCUSDT',kind:'TP',price:'99'},apply));assert.equal(calls,1);
 f.touch();await f.grid.tick();assert.equal(f.state.rebases[0].settings.slPercent,'15');
});
test('unconfirmed protection replacement pauses remaining grid entries',async()=>{
 const f=fixture();await f.activate();await f.grid.protectionMove({symbol:'BTCUSDT',kind:'SL',price:'85'},async()=>({change:{phase:'UNKNOWN'}}));
 assert.equal(f.grid.list()[0].status,'PAUSED');f.touch();await f.grid.tick();assert.equal(f.state.posts.length,0);
});


test('grid budget uses one mark quote per sizing pass and fits both fees on a low-price SHORT',async()=>{
 const f=fixture(true);f.state.position={...f.state.position,quantity:'-352.4',entryPrice:'0.289',markPrice:'0.290'};
 Object.assign(f.group,{quantity:'-352.4',entryPrice:'0.289'});f.group.legs[0].params.triggerPrice='0.318';f.group.legs[1].params.triggerPrice='0.284';
 Object.assign(f.contract.filters[0],{minQty:'0.1',stepSize:'0.1',maxQty:'10000000'});Object.assign(f.contract.filters[1],{minPrice:'0.00001',tickSize:'0.00001'});
 let quotes=0;f.client.markPrice=async()=>({markPrice:++quotes===1?'0.290':'0.292'});
 const review=await f.grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'112.157265047888814017'},count:3,stepPercent:'2',factor:'1.8'});
 assert.equal(quotes,1);assert.ok(Number(review.estimatedRequired)<=Number(review.budgetCap));
 const result=await f.grid.activate(review.token);assert.equal(quotes,2);assert.equal(result.levels.length,3);assert.equal(result.status,'ACTIVE');assert.equal(f.state.posts.length,0);
});


test('resting GTC is cancelled if an external action replaces the position identity',async()=>{
 const f=fixture();await f.activate();f.state.fill=0;f.state.resting=true;f.touch();await f.grid.tick();
 f.state.position={...f.state.position,quantity:'-2',updateTime:3};await f.grid.tick();
 assert.equal(f.state.deletes,1);assert.equal(f.grid.list()[0].status,'PAUSED');assert.equal(f.grid.list()[0].levels[0].status,'REVIEW');assert.equal(f.state.posts.length,1);
});
test('explicit resume upgrades only future legacy levels to GTC without replaying expired ones',async()=>{
 const f=fixture();await f.activate();const rows=f.store.get();delete rows[0].timeInForce;f.store.set(rows);f.state.fill=0;f.touch();await f.grid.tick();
 const r=f.grid.list()[0];await f.grid.control({id:r.id,action:'RESUME'});assert.equal(f.grid.list()[0].timeInForce,'GTC');assert.equal(f.grid.list()[0].levels[0].status,'UNFILLED');
 f.state.fill=1;f.state.position.markPrice='96';await f.grid.tick();assert.equal(f.state.posts.length,2);assert.equal(f.state.posts[1].timeInForce,'GTC');assert.equal(f.state.posts[1].newClientOrderId,r.levels[1].clientOrderId);
});


test('closed paused grid releases reservation and retires unsent levels without a trade',async()=>{
 const f=fixture();const r=await f.activate();await f.grid.control({id:r.id,action:'PAUSE'});f.state.position=null;f.state.hideAlgo=true;
 await f.grid.reconcileClosed();assert.equal(f.grid.hasActive('BTCUSDT'),false);assert.equal(f.grid.list()[0].remainingBudget,'0');assert.ok(f.grid.list()[0].levels.every(l=>l.status==='SKIPPED'));assert.equal(f.state.posts.length,0);
 assert.equal(f.grid.reserveAccount(await f.client.snapshot()).assets[0].availableBalance,'500');await f.grid.reconcileClosed();assert.equal(f.state.posts.length,0);
});
test('closed legacy grid with expired IOC releases reserve without replaying expired entry',async()=>{
 const f=fixture();await f.activate();const rows=f.store.get();delete rows[0].timeInForce;f.store.set(rows);f.state.fill=0;f.touch();await f.grid.tick();f.state.position=null;f.state.hideAlgo=true;
 await f.grid.reconcileClosed();assert.equal(f.grid.list()[0].status,'FINISHED');assert.equal(f.grid.list()[0].remainingBudget,'0');assert.equal(f.grid.list()[0].levels[0].status,'UNFILLED');assert.equal(f.state.posts.length,1);
});
test('empty positions alone never retires grid with remote orders, uncertain sends or failed queries',async()=>{
 for(const kind of ['normal','algo','unknown','network','reopened']) {
 const f=fixture();await f.activate();f.state.position=null;f.state.hideAlgo=true;
 if(kind==='normal')f.state.normal=[{symbol:'BTCUSDT'}];
 if(kind==='algo')f.state.hideAlgo=false;
 if(kind==='unknown'){const rows=f.store.get();rows[0].levels[0].status='UNKNOWN';f.store.set(rows);}
 if(kind==='network')f.client.signed=async()=>{throw Error('timeout');};
 if(kind==='reopened')f.client.snapshot=async()=>({positions:[{symbol:'BTCUSDT',quantity:'1'}]});
 try{await f.grid.reconcileClosed({positions:[]});}catch(e){assert.ok(['unknown','network'].includes(kind));}
 assert.equal(f.grid.hasActive('BTCUSDT'),true,kind);assert.equal(f.grid.list()[0].remainingBudget,'20',kind);assert.equal(f.state.posts.length,0);
 }
});
test('unknown send is retired only after exact terminal order and empty account proof',async()=>{
 const f=fixture();await f.activate();f.state.timeout=true;f.touch();await f.grid.tick();f.state.position=null;f.state.hideAlgo=true;
 await f.grid.reconcileClosed();assert.equal(f.grid.list()[0].status,'FINISHED');assert.equal(f.state.posts.length,1);assert.equal(f.grid.list()[0].remainingBudget,'0');
});


test('grid drag changes only price, preserving exact quantity, budget and configuration',async()=>{
 const f=fixture(true);const r=await f.activate(),l=r.levels[0];
 await f.grid.control({id:r.id,action:'MOVE_LEVEL',clientOrderId:l.clientOrderId,price:'103.9'});
 const saved=f.grid.list()[0],expected=structuredClone(r);expected.levels[0].price='103.9';assert.deepEqual(saved,expected);assert.equal(f.state.posts.length,0);
 f.state.position.markPrice='104';await f.grid.tick();assert.equal(f.state.posts[0].price,'103.9');assert.equal(f.state.posts[0].quantity,l.quantity);
});
test('grid price can cross a neighbour without resizing or changing identifiers',async()=>{
 const f=fixture();const r=await f.activate(),l=r.levels[1];
 await f.grid.control({id:r.id,action:'MOVE_LEVEL',clientOrderId:l.clientOrderId,price:'99'});
 const saved=f.grid.list()[0];assert.equal(saved.levels[1].quantity,l.quantity);assert.equal(saved.remainingBudget,r.remainingBudget);
 f.state.position.markPrice='99';await f.grid.tick();assert.equal(f.state.posts[0].newClientOrderId,l.clientOrderId);assert.equal(f.state.posts[0].price,'99');assert.equal(f.state.posts[0].quantity,l.quantity);
});
