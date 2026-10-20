const {test}=require('node:test');const assert=require('node:assert/strict');
const {normalizeAccountEvent,createOrderObservations}=require('./futures-account-events');
const order=(changes={})=>({e:'ORDER_TRADE_UPDATE',E:1000,T:999,o:{s:'BTCUSDT',i:7,c:'grid-2',S:'SELL',ps:'BOTH',o:'LIMIT',f:'GTC',X:'NEW',p:'105',q:'2',z:'0',ap:'0',...changes}});
test('chart fill uses the actual trade price and time, never the requested price',()=>{
 const delta=normalizeAccountEvent(order({x:'TRADE',X:'PARTIALLY_FILLED',z:'1',t:42,T:998,L:'104.5',l:'1'}));
 assert.equal(delta.fill.price,'104.5');assert.equal(delta.fill.time,998);assert.equal(delta.fill.id,'42');
 assert.equal(delta.fill.side,'SELL');assert.equal(normalizeAccountEvent(order()).fill,undefined);
});
test('normalizes only permitted fields and rejects malformed quantities or IDs',()=>{
 const d=normalizeAccountEvent(order({secret:'never'}));assert.equal(d.order.quantity,'2');assert.equal(d.order.id,'order:7');assert.ok(!JSON.stringify(d).includes('never'));
 for(const changes of [{q:'bad'},{z:'3'},{i:NaN},{ps:'bad'},{s:'BAD!USDT'}])assert.equal(normalizeAccountEvent(order(changes)),null);
});
test('account events carry changes, not a complete account or guessed available funds',()=>{
 const d=normalizeAccountEvent({e:'ACCOUNT_UPDATE',E:1000,T:999,a:{B:[{a:'USDT',wb:'100',cw:'80'}],P:[{s:'BTCUSDT',ps:'BOTH',pa:'-2',ep:'105',up:'3',mt:'cross',bep:'105.1'}]}});
 assert.deepEqual(d.assets,[{asset:'USDT',walletBalance:'100'}]);assert.equal(d.positions[0].quantity,'-2');assert.equal(d.positions[0].marginType,'CROSSED');
 assert.equal(normalizeAccountEvent({e:'ACCOUNT_UPDATE',E:1,T:1,a:{P:'bad'}}),null);
});
test('observations ignore duplicate/out of order/regressive fills and invalidate on disconnect',()=>{
 let time=1000;const cache=createOrderObservations({now:()=>time}),input={symbol:'BTCUSDT',origClientOrderId:'grid-2'};
 const accept=(changes,E)=>cache.accept({state:'LIVE',delta:normalizeAccountEvent({...order(changes),E})});
 accept({X:'PARTIALLY_FILLED',z:'1',ap:'105'},1000);accept({X:'NEW',z:'0'},1001);assert.equal(cache.get(input).executedQty,'1');
 accept({X:'FILLED',z:'2',ap:'105'},1002);accept({X:'NEW'},999);assert.equal(cache.get(input).status,'FILLED');
 time=32000;assert.equal(cache.get(input),null);time=1000;cache.accept({state:'RECONNECTING'});cache.accept({state:'LIVE'});assert.equal(cache.get(input),null);
});
