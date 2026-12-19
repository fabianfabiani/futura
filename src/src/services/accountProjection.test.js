import {createAccountProjection} from './accountProjection';
const account=()=>({positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1',entryPrice:'100',updateTime:10,positionInitialMargin:'10'},{symbol:'ETHUSDT',positionSide:'BOTH',quantity:'2',entryPrice:'50',updateTime:10}],assets:[{asset:'USDT',walletBalance:'1000',availableBalance:'900'}],openOrders:[{id:'order:1',symbol:'BTCUSDT',filled:'0'}],grids:[{id:'g',symbol:'BTCUSDT',levels:[{clientOrderId:'g2',quantity:'2',price:'105',executedQty:'0',appliedQty:'0',exchangeStatus:'NEW'}]}]});
const filled={id:'order:1',orderId:1,clientOrderId:'g2',symbol:'BTCUSDT',status:'FILLED',filled:'2',quantity:'2',price:'105',averagePrice:'105'};
test('confirmed grid fill appears immediately and cannot be undone by a stale snapshot',()=>{
 const p=createAccountProjection();p.accept({eventTime:20,transactionTime:19,order:filled});
 const a=p.apply(account());expect(a.openOrders).toEqual([]);expect(a.grids[0].levels[0].status).toBe('FILLED');expect(a.grids[0].levels[0].appliedQty).toBe('0');
 p.accept({eventTime:21,transactionTime:20,order:{...filled,status:'NEW',filled:'0'}});expect(p.apply(account()).openOrders).toEqual([]);
});
test('partial account updates preserve unrelated pairs and available funds; zero closes only the affected position',()=>{
 const p=createAccountProjection();p.accept({eventTime:20,transactionTime:19,positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'0',entryPrice:'0',unrealizedProfit:'0'}],assets:[{asset:'USDT',walletBalance:'1010'}]});
 const a=p.apply(account());expect(a.positions.map(x=>x.symbol)).toEqual(['ETHUSDT']);expect(a.assets[0].availableBalance).toBe('900');expect(a.assets[0].walletBalance).toBe('1010');
});
test('newer REST identities win and reconnect preserves only events newer than its request',()=>{
 let time=100;const p=createAccountProjection(()=>time);p.accept({eventTime:20,transactionTime:19,positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'0'}]});
 const newer=account();newer.positions[0].updateTime=30;expect(p.apply(newer).positions).toHaveLength(2);
 const request=p.begin();p.accept({eventTime:30,transactionTime:29,order:filled});p.settle(request,true);
 const a=p.apply(account());expect(a.positions).toHaveLength(2);expect(a.openOrders).toHaveLength(0);
});
test('later successful reconciliation retires old observations but keeps racing fills',()=>{
 let time=100;const p=createAccountProjection(()=>time);p.accept({eventTime:20,transactionTime:19,order:filled});time=6000;
 const request=p.begin();p.accept({eventTime:30,transactionTime:29,assets:[{asset:'USDT',walletBalance:'1100'}]});p.settle(request);
 const a=p.apply(account());expect(a.openOrders).toHaveLength(1);expect(a.assets[0].walletBalance).toBe('1100');
});
test('order identity includes the pair when exchange identifiers coincide',()=>{
 const p=createAccountProjection();
 const a=account();a.openOrders.unshift({id:'order:1',symbol:'ETHUSDT',status:'NEW',filled:'0'});
 p.accept({eventTime:20,transactionTime:19,order:filled});
 expect(p.apply(a).openOrders.map(o=>o.symbol)).toEqual(['ETHUSDT']);
 expect(p.accept({eventTime:21,transactionTime:20,order:{...filled,symbol:'ETHUSDT',clientOrderId:'eth',status:'PARTIALLY_FILLED',filled:'1'}})).toBe(true);
 expect(p.apply(a).openOrders).toEqual([expect.objectContaining({symbol:'ETHUSDT',status:'PARTIALLY_FILLED',filled:'1'})]);
 expect(p.apply(a).grids[0].levels[0].status).toBe('FILLED');
});

test('a changed position clears stale liquidation; matching fresh risk restores it without losing concurrent fills',()=>{
 const projection=createAccountProjection();
 const a=account();a.positions[0].liquidationPrice='20';
 projection.accept({eventTime:20,transactionTime:19,positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'2',entryPrice:'101'}]});
 const interim=projection.apply(a).positions[0];
 expect(interim.riskPending).toBe(true);expect(interim.liquidationPrice).toBeUndefined();
 const fresh=account();fresh.positions[0]={...interim,liquidationPrice:'30',positionInitialMargin:'20'};delete fresh.positions[0].riskPending;
 const restored=projection.apply(fresh).positions[0];expect(restored.liquidationPrice).toBe('30');expect(restored.riskPending).toBeUndefined();
});

test('equivalent streaming decimals preserve the REST identity used by protection edits',()=>{
 const p=createAccountProjection();
 p.accept({eventTime:20,transactionTime:19,positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1.0000',entryPrice:'100.00'}]});
 expect(p.apply(account()).positions[0]).toMatchObject({quantity:'1',entryPrice:'100',updateTime:10});
});
