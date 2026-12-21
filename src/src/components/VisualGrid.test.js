import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {visualPlan,liquidation} from '../services/visualGrid';
import {VisualProvider} from './VisualGrid';
import SimulationOverlay from './SimulationOverlay';
import RealManualTicket from './RealManualTicket';

const symbol='BTCUSDT';
const lot={stepSize:'0.001',minQty:'0.001',maxQty:'1000000'};
const contract={symbol,status:'TRADING',quoteAsset:'USDT',contractType:'PERPETUAL',filters:[
 {filterType:'PRICE_FILTER',tickSize:'0.01',minPrice:'0.01',maxPrice:'1000000'},
 {filterType:'LOT_SIZE',...lot},{filterType:'MARKET_LOT_SIZE',...lot},{filterType:'MIN_NOTIONAL',notional:'5'}]};
const brackets=[{initialLeverage:20,notionalFloor:0,notionalCap:1e7,maintMarginRatio:.01,cum:0}];
const risk={contract,symbol,brackets,available:'15000',wallet:'15000',positions:[],fee:'0.0004',revision:1,at:Date.now()};
const c={symbol,real:true,side:'SHORT',unit:'NOTIONAL',amount:10500,leverage:10,marginType:'CROSSED',entryType:'MARKET',gridOrders:4,stepPercent:8,factor:1.8};
test('live moves unpinned orders only, recalculates quantities and preserves the active subset',()=>{
 const original=visualPlan(c,risk,100);
 expect(original.issue).toBe('');expect(original.coverage).toBe(24);
 expect(original.fromLast).toBeCloseTo(126.5,0);
 const moved=visualPlan(c,risk,101,{1:{price:110.001},2:{off:true}});
 expect(moved.rows.map(r=>r.price)).toEqual([101,110.01,117.16,125.24]);
 expect(moved.rows[1].quantity).not.toEqual(original.rows[1].quantity);
 expect(moved.sum).toBeCloseTo(10500-2865.57,0);
 expect(moved.payload.levels.map(r=>r.price)).toEqual(['110.01','125.24']);
 const deleted=visualPlan(c,risk,101,{1:{price:110.001},2:{removed:true}});
 expect(deleted.payload).toEqual(moved.payload);
 expect(visualPlan(c,risk,101,{0:{removed:true}}).issue).toMatch(/G1/);
 expect(visualPlan(c,risk,101,{0:{off:true},1:{off:true},2:{off:true},3:{off:true}}).payload).toBeUndefined();
});
test('bracket is selected using liquidation notional and CROSS deducts other maintenance',()=>{
 const price=liquidation({side:'SHORT',cost:100,collateral:150,quantity:1,brackets:[
   {notionalFloor:0,notionalCap:200,maintMarginRatio:.01,cum:0},{notionalFloor:200,notionalCap:500,maintMarginRatio:.02,cum:2}]});
 expect(price).toBeCloseTo(252/1.02,8);
 const loss={...risk,positions:[{symbol:'ALTUSDT',marginType:'CROSSED',unrealizedProfit:-2000,maintMargin:10}]};
 expect(visualPlan(c,loss,100).liq).toBeLessThan(visualPlan(c,risk,100).liq);
 const isolated={...c,side:'LONG',marginType:'ISOLATED',gridOrders:2,stepPercent:1};
 expect(visualPlan(isolated,loss,100).liq).toBeCloseTo(visualPlan(isolated,risk,100).liq);
 expect(visualPlan(c,{...risk,wallet:undefined},100).liq).toBeNull();
 expect(visualPlan({...c,entryType:'LIMIT',limitPrice:'99'},risk,100).rows[0].price).toBe(99);
});
test('visual REAL ticket follows quotes without writes and submits a frozen subset once',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();
 for(const [k,v] of Object.entries({withGrid:true,panel:'GRID',amount:'1000',gridCount:'4',gridStep:'2',sl:'15'}))localStorage.setItem('fs-real-ticket-v1:'+k,JSON.stringify(v));
 const host=document.createElement('div'),root=createRoot(host);
 const settings=jest.fn().mockResolvedValue({marginType:'CROSSED',leverage:10});
 const send=jest.fn().mockResolvedValue({entry:{status:'FILLED'}});
 window.binanceDemo={simulationRisk:jest.fn(async()=>({ok:true,data:{...risk,at:Date.now()}}))};
 const api={current:{chart:{panes:()=>[{getHeight:()=>380}],priceScale:()=>({width:()=>74})},candle:{priceToCoordinate:v=>360-v,coordinateToPrice:y=>360-y}}};
 const render=async (market,pair=symbol)=>{await act(async()=>root.render(<VisualProvider real symbol={pair} market={market} connected>
   <SimulationOverlay api={api} symbol={pair}/>
   <RealManualTicket key={pair} engine={{selectedSymbol:pair,positions:[],queries:{symbolSettings:settings},actions:{executeManual:send},capabilities:{create:true}}}/>
 </VisualProvider>));await act(async()=>new Promise(r=>setTimeout(r,90)));};
 const btn=t=>[...host.querySelectorAll('button')].find(b=>b.textContent===t);
 try{
  await render(100);await act(async()=>btn('Simular').click());await render(100);
  expect(host.textContent).toContain('SIMULACIÓN SHORT');expect(btn('LONG').disabled).toBe(true);
  expect(host.querySelector('[data-visual-level=G2]').textContent).toContain('102');
  const handle=host.querySelector('[data-visual-level=G4] span');
  handle.setPointerCapture=jest.fn();handle.hasPointerCapture=()=>true;
  act(()=>{
   handle.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,clientY:254,button:0}));
   handle.dispatchEvent(new MouseEvent('pointermove',{bubbles:true,clientY:241,button:0}));
  });
  await render(110);
  expect(host.querySelector('[data-visual-level=G4]').textContent).toContain('119');
  expect(host.querySelector('[data-visual-level=G4]').textContent).toContain('◆');
  expect(host.querySelector('[data-visual-level=G2]').textContent).toContain('112,2');
  act(()=>host.querySelector('[aria-label="Eliminar G2"]').click());
  act(()=>btn('Restablecer').click());
  act(()=>host.querySelector('[aria-label="Incluir G3"]').click());
  expect(send).not.toHaveBeenCalled();expect(window.binanceDemo.simulationRisk).toHaveBeenCalledTimes(1);
  await act(async()=>{btn('SHORT REAL').click();btn('SHORT REAL').click();});
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].visual.levels.map(r=>r.price)).toEqual(['112.2','116.6']);
  expect(host.textContent).not.toContain('SIMULACIÓN');
  await act(async()=>btn('Simular').click());await render(20,'ALTUSDT');
  expect(host.textContent).not.toContain('SIMULACIÓN');
 }finally{act(()=>root.unmount());delete window.binanceDemo;}
});

test('isolated exposure cannot pass through a liquidation on the way to the next level',()=>{
 const isolated=visualPlan({...c,marginType:'ISOLATED',stepPercent:12},risk,100);
 expect(isolated.issue).toMatch(/Liquidación antes/);
});
test('LONG uses falling prices and an incompatible stop cannot be submitted',()=>{
 const long=visualPlan({...c,side:'LONG',slEnabled:true,sl:5},risk,100);
 expect(long.issue).toContain('SL');
 expect(long.rows.map(r=>r.price)).toEqual([100,92,84,76]);
 const limit=visualPlan({...c,entryType:'LIMIT',limitPrice:101},risk,100,{0:{price:110}});
 expect(limit.rows.map(r=>r.price)).toEqual([110,118.8,127.6,136.4]);
});
test('SIM does not request private Binance risk data or call a real order',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();
 const host=document.createElement('div'),root=createRoot(host);
 const {default:ManualTicket}=require('./ManualTicket');
 const createOrder=jest.fn(()=>true);
 const trading={availableSimulationMargin:500,settings:{simulationFeePercent:.05,maxOpenPositions:5},positions:[],simulationContract:contract,simulationBalance:500};
 window.binanceDemo={simulationRisk:jest.fn(),executeManual:jest.fn()};
 const engine={mode:'SIMULATION',source:trading,actions:{createOrder}};
 const btn=t=>[...host.querySelectorAll('button')].find(b=>b.textContent===t);
 try{
  localStorage.setItem('fs-manual-ticket-v1',JSON.stringify({settings:{gridEnabled:true,gridOrders:3,gridStepPercent:2,gridFactor:1.8,leverage:10,slPercent:10},amount:500,amountUnit:'NOMINAL'}));
  await act(async()=>root.render(<VisualProvider real={false} trading={trading} symbol={symbol} market={100} connected>
   <ManualTicket engine={engine} price={100} symbol={symbol}/>
  </VisualProvider>));
  await act(async()=>btn('Simular').click());
  await act(async()=>btn('SHORT SIM').click());
  expect(createOrder.mock.calls[0][3].visualOrders).toHaveLength(3);
  expect(window.binanceDemo.simulationRisk).not.toHaveBeenCalled();
  expect(window.binanceDemo.executeManual).not.toHaveBeenCalled();
 }finally{act(()=>root.unmount());delete window.binanceDemo;}
});
