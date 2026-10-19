import { simulationAdapter, realAdapter } from './tradingAdapters';

test('exchange grid exposes executed G1 plus editable G2-G4 without duplicate native LIMIT rows or reserve',()=>{
 const levels=[1,2,3].map(index=>({index,clientOrderId:'g'+index,status:'PENDING',quantity:'2',executedQty:'0',price:String(100+index),notional:'200'}));
 const grid={symbol:'BTCUSDT',executionMode:'EXCHANGE',status:'ACTIVE',priceTick:'.1',remainingBudget:'100',levels,entryOrder:{id:'e',index:1,quantity:'1',executedQty:'1',price:'100',executionPrice:'100',status:'FILLED'}};
 const engine=realAdapter({account:{environment:'REAL',assets:[{asset:'USDT',availableBalance:'200'}],positions:[{symbol:'BTCUSDT',quantity:'-1',entryPrice:'100',positionSide:'BOTH'}],grids:[grid],openOrders:levels.map(l=>({id:l.clientOrderId,clientOrderId:l.clientOrderId,symbol:'BTCUSDT',type:'LIMIT'}))}});
 expect(engine.account.reserved).toBe(0);expect(engine.account.available).toBe(200);expect(engine.orders).toHaveLength(0);expect(engine.positions[0].entryDetails.label).toBe('G1');expect(engine.positions[0].grid.map(l=>l.index)).toEqual([2,3,4]);expect(engine.positions[0].grid.every(l=>!l.local)).toBe(true);
});
test('SIM adapter forwards actions only while SIM is the current engine', () => {
  let mode = 'SIMULATION';
  const open = jest.fn().mockReturnValue(true), close = jest.fn();
  const engine = simulationAdapter({ settings: { mode }, getMode: () => mode, openSimulation: open, closeSimulation: close, simulationBalance: 500, positions: [] });
  expect(engine.actions.createOrder('LONG', 'BTCUSDT')).toBe(true);
  expect(open).toHaveBeenCalledWith('LONG', 'BTCUSDT');
  mode = 'REAL';
  expect(engine.actions.createOrder('SHORT')).toBe(false);
  expect(engine.actions.closePosition('old')).toBe(false);
  expect(open).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
});
test('REAL adapter never substitutes simulated balance or routes unsupported actions to SIM', () => {
  const engine = realAdapter({ account: null, symbol: 'BTCUSDT' });
  expect(engine.account.balance).toBeNull();
  expect(engine.positions).toEqual([]);
  Object.values(engine.actions).forEach(action => expect(action).toThrow('motor REAL'));
  expect(() => realAdapter({ account: { environment: 'DEMO' } })).toThrow('cuenta REAL');
});
test('REAL maps positions without inventing margins, fills or commissions', () => {
  const engine = realAdapter({ account: { environment: 'REAL', assets: [{ asset: 'USDT', walletBalance: '123', availableBalance: '100', unrealizedProfit: '-2' }], positions: [{ symbol: 'BTCUSDT', positionSide: 'SHORT', quantity: '-0.1', entryPrice: '50000', markPrice: '51000', unrealizedProfit: '-100' }] } });
  expect(engine.account).toMatchObject({ balance: 123, available: 100, equity: 121 });
  expect(engine.positions[0]).toMatchObject({ id: 'BTCUSDT:SHORT', side: 'SHORT', quantity: .1, averagePrice: 50000 });
  expect(engine.positions[0].usedInitialMargin).toBeUndefined();
});

test('REAL derives ROE and account cross ratio, and adopts latest external order identifiers for display', () => {
 const base={environment:'REAL',assets:[],totalMaintMargin:'2',totalMarginBalance:'1000',positions:[{symbol:'CTUSDT',positionSide:'BOTH',quantity:'-188',entryPrice:'.518',markPrice:'.517',unrealizedProfit:'.2',positionInitialMargin:'5',liquidationPrice:'6.77',breakEvenPrice:'.5179',leverage:20,marginType:'CROSSED'}]};
 const p=realAdapter({account:{...base,openOrders:[{id:'algo:new',symbol:'CTUSDT',positionSide:'BOTH',type:'STOP_MARKET',triggerPrice:'.6'}]}}).positions[0];
 expect(p.roe).toBe(4);expect(p.marginRatio).toBe(.2);expect(p.liquidationPrice).toBe(6.77);expect(p.orders[0].id).toBe('algo:new');
});

test('REAL grid reserves additional funds and exposes numeric local chart levels',()=>{
 const account={environment:'REAL',assets:[{asset:'USDT',walletBalance:'500',availableBalance:'400'}],positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1',entryPrice:'100',markPrice:'98',unrealizedProfit:'-2'}],grids:[{symbol:'BTCUSDT',status:'ACTIVE',remainingBudget:'20',levels:[{index:1,clientOrderId:'a',status:'WAITING',price:'98',quantity:'1',notional:'98'},{index:2,status:'FILLED'}]}]};
 const e=realAdapter({account});expect(e.account.available).toBe(380);expect(e.account.balance).toBe(500);expect(e.positions[0].grid).toEqual([expect.objectContaining({price:98,quantity:1,local:true})]);
});


test('background transport failure keeps actions available but revoked access disables them',()=>{
 const account={environment:'REAL',assets:[],positions:[],openOrders:[{editableProtection:'SL',priceTick:'.01'}]};
 const options={account,commands:{},error:'network',blocked:false};
 expect(realAdapter(options).capabilities).toMatchObject({create:true,edit:true});
 expect(realAdapter({...options,blocked:true}).capabilities).toMatchObject({create:false,edit:false});
 expect(realAdapter({...options,account:null}).capabilities.create).toBe(false);
});

test('REAL exposes actual trailing status and active stop without mixing SIM',()=>{
 const engine=realAdapter({account:{environment:'REAL',assets:[],positions:[{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1',entryPrice:'100',markPrice:'102'}],trailing:[{symbol:'BTCUSDT',status:'ACTIVE',stopPrice:'101.5',callbackPercent:'0.5'}]}});
 expect(engine.positions[0].trailingState.status).toBe('ACTIVE');expect(engine.positions[0].trailingStopPrice).toBe(101.5);expect(engine.positions[0].trailingActive).toBe(true);
});

test('SHORT trailing keeps the purple chart level while triggered and closing',()=>{
 for(const status of ['ACTIVE','TRIGGERED','CLOSING']){
  const engine=realAdapter({account:{environment:'REAL',assets:[],positions:[{symbol:'BTCUSDT',quantity:'-1',entryPrice:'100',positionSide:'BOTH'}],trailing:[{symbol:'BTCUSDT',status,stopPrice:'99.0198'}]}});
  expect(engine.positions[0]).toMatchObject({side:'SHORT',trailingActive:true,trailingStopPrice:99.0198});
 }
});
