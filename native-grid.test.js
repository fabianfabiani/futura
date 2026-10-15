const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGridExecution}=require('./grid-execution');
const {validateQuantity}=require('./demo-orders');
function fixture(short=false){
 let rows=[],clock=100000,revision=1;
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
 const create=()=>createGridExecution({executionMode:"EXCHANGE",client,store,protection,validateQuantity,now:()=>clock,credentialRevision:()=>revision});
 let grid=create();
 return {state,store,client,group,contract,protection,get grid(){return grid;},restart:()=>grid=create(),advance:()=>clock+=31000,changeKey:()=>revision++,activate:async(count=2)=>grid.activate((await grid.preview({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count,stepPercent:'2',factor:'1'})).token),touch:()=>state.position.markPrice=short?'102':'98'};
}

function fillLevel(f,index,amount){
 const o=[...f.state.remote.values()][index],q=Number(amount??o.origQty),old=Math.abs(Number(f.state.position.quantity)),sign=Math.sign(Number(f.state.position.quantity));
 const previous=Number(o.executedQty),delta=q-previous;
 Object.assign(o,{executedQty:String(q),avgPrice:o.price,cumQuote:String(q*Number(o.price)),status:q===Number(o.origQty)?'FILLED':'PARTIALLY_FILLED'});
 f.state.position={...f.state.position,quantity:String(sign*(old+delta)),entryPrice:String((old*Number(f.state.position.entryPrice)+delta*Number(o.price))/(old+delta)),updateTime:f.state.position.updateTime+1};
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
 const f=fixture();await f.activate();f.restart();fillLevel(f,0);await f.grid.tick();assert.equal(f.state.posts.length,2);assert.equal(f.state.rebases.length,1);
});
test('native ambiguous placement is queried and canceled by identity, never repeated',async()=>{
 const f=fixture();f.state.timeout=true;await f.activate(3);assert.equal(f.state.posts.length,1);assert.equal(f.state.deletes,1);await f.grid.tick();assert.equal(f.state.posts.length,1);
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
