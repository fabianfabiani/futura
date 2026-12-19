import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import RealWorkspace from './RealWorkspace';
import { RealAccountProvider } from '../context/RealAccountContext';
jest.mock('../context/MarketContext', () => ({ useMarket: () => ({ market: {}, history: {}, alerts: [], status: 'connected' }) }));
let mockSelectedSymbol;
jest.mock('../context/TradingContext', () => ({ useTrading: () => ({ selectedSymbol:mockSelectedSymbol,settings: { mode: 'REAL' }, markPrices: {} }) }));
let mockChartProps;
jest.mock('./CandleChart', () => props => {mockChartProps=props;return <div data-testid="chart">{props.symbol} {props.position?.averagePrice} {props.readOnly ? 'consulta' : 'operable'}</div>;});
jest.mock('./BinanceConnection', () => () => <div>Conexión</div>);
jest.mock('./BinanceDemo', () => () => <div>Panel existente</div>);
let root, host;
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); host = document.createElement('div'); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); delete window.binanceDemo; jest.useRealTimers(); });
const snapshot = { environment: 'REAL', receivedAt: Date.now(), assets: [{ asset: 'USDT', walletBalance: '123', availableBalance: '100', unrealizedProfit: '-2' }], positions: [{ symbol: 'ETHUSDT', positionSide: 'BOTH', quantity: '-2', entryPrice: '2000', markPrice: '2001', unrealizedProfit: '-2' }] };

test('moving the main divider grows the chart and keeps its height across remount',async()=>{
 localStorage.clear();
 window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:true,data:snapshot}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[]}})};
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 const height=mockChartProps.height;
 act(()=>host.querySelector('[aria-label="Espacio entre herramientas y posiciones"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})));
 expect(mockChartProps.height).toBe(height+20);
 act(()=>root.render(null));await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 expect(mockChartProps.height).toBe(height+20);localStorage.clear();
});
test('REAL consulta Binance, selecciona posición y conserva datos como antiguos ante desconexión', async () => {
  window.binanceDemo = { openOrders: jest.fn().mockResolvedValue({ ok: true, data: { orders: [{ id: 'order:1', symbol: 'ETHUSDT', side: 'BUY', positionSide: 'BOTH', type: 'LIMIT', status: 'NEW', price: '1900', quantity: '1', filled: '0' }] } }), config: jest.fn().mockResolvedValue({ ok: true, data: { environment: 'REAL' } }), snapshot: jest.fn().mockResolvedValue({ ok: true, data: snapshot }), submit: jest.fn() };
  await act(async () => root.render(<RealAccountProvider><RealWorkspace /></RealAccountProvider>));
  expect(host.textContent).toContain('Saldo: 123 USDT');
  expect(host.textContent).toContain('Disponible: 100,00 USDT');
  expect(host.textContent).toContain('Margen ocupado:');
  expect(host.textContent).not.toContain('Patrimonio:');
  expect(host.textContent).not.toContain('Reserva DCA:');
  expect(host.textContent).not.toContain('Resultado cerrado:');
  expect(host.textContent).toContain('Posiciones (1)');
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent === 'ETHUSDT').click());
  expect(host.querySelector('[data-testid="chart"]').textContent).toBe('ETHUSDT 2000 operable');
  act(() => [...host.querySelectorAll('[role=tab]')].find(b => b.textContent === 'Pendientes (1)').click());
  act(() => host.querySelector('[aria-label="Órdenes de ETHUSDT"]').click());
  expect(host.textContent).toContain('1.900,00');
  window.binanceDemo.snapshot.mockResolvedValue({ ok: false, error: 'Sin conexión' });
  await act(async () => { jest.advanceTimersByTime(10000); });
  expect(host.querySelector('[title*="Datos anteriores"]')).not.toBeNull();
  expect(host.textContent).not.toContain('Saldo sin actualizar:');
  expect(host.textContent).toContain('Saldo: 123 USDT');
  expect(host.textContent).toContain('Disponible: 100,00 USDT');
  expect(host.textContent).toContain('Margen ocupado:');
  expect(host.textContent).not.toContain('Patrimonio:');
  expect(host.textContent).not.toContain('Reserva DCA:');
  expect(host.textContent).not.toContain('Resultado cerrado:');
  expect(window.binanceDemo.submit).not.toHaveBeenCalled();
});
test('REAL nunca muestra saldos recibidos de SIM o DEMO', async () => {
  window.binanceDemo = { openOrders: jest.fn().mockResolvedValue({ ok: true, data: { orders: [{ id: 'order:1', symbol: 'ETHUSDT', side: 'BUY', positionSide: 'BOTH', type: 'LIMIT', status: 'NEW', price: '1900', quantity: '1', filled: '0' }] } }), config: jest.fn().mockResolvedValue({ ok: true, data: { environment: 'REAL' } }), snapshot: jest.fn().mockResolvedValue({ ok: true, data: { ...snapshot, environment: 'DEMO' } }) };
  await act(async () => root.render(<RealAccountProvider><RealWorkspace /></RealAccountProvider>));
  expect(host.textContent).not.toContain('123,00 USDT');
  expect(host.querySelector('[title*="cuenta REAL válida"]')).not.toBeNull();
});

test('shared REAL executions query stays read-only and rejects a foreign environment', async () => {
 window.binanceDemo = {
  config: jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),
  snapshot: jest.fn().mockResolvedValue({ok:true,data:snapshot}),
  openOrders: jest.fn().mockResolvedValue({ok:true,data:{orders:[]}}),
  executions: jest.fn().mockResolvedValue({ok:true,data:{environment:'DEMO',symbol:'BTCUSDT',executions:[]}}),
  submit: jest.fn()
 };
 await act(async () => root.render(<RealAccountProvider><RealWorkspace /></RealAccountProvider>));
 await act(async () => [...host.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Ejecuciones').click());
 expect(window.binanceDemo.executions).toHaveBeenCalledWith({symbol:'BTCUSDT'});
 expect(host.textContent).toContain('otra cuenta o par');
 expect(window.binanceDemo.submit).not.toHaveBeenCalled();
});

test('trading screen explains why disconnected manual controls are disabled',async()=>{
 window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:false,error:'Red no disponible'}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[]}})};
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 expect(host.textContent).not.toContain('Gestión avanzada Binance');expect(host.textContent).not.toContain('Conexión Binance');expect(host.querySelector('[role="alert"]').textContent).toContain('Red no disponible');
 expect(host.querySelector('[title="Red no disponible"]')).not.toBeNull();
 expect([...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').disabled).toBe(true);
});

test('dragging owned TP sends directly and Manage opens protection controls',async()=>{
 const order={id:'algo:1',symbol:'ETHUSDT',side:'BUY',positionSide:'BOTH',type:'TAKE_PROFIT_MARKET',status:'NEW',triggerPrice:'1900',clientAlgoId:'own-tp',editableProtection:'TP',priceTick:'.01',closePosition:true};
 window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:true,data:snapshot}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[order]}}),moveProtection:jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}})};
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 expect(host.textContent).not.toContain('Gestionar');
 await act(async()=>mockChartProps.onEditOrder('ETHUSDT:BOTH','TP','algo:1',1890));
 expect(window.binanceDemo.moveProtection).toHaveBeenCalledTimes(1);expect(window.binanceDemo.moveProtection).toHaveBeenCalledWith(expect.objectContaining({symbol:'ETHUSDT',price:'1890',expectedTriggerPrice:'1900'}));
 expect(host.textContent).not.toContain('Confirmar cambio REAL');
});


test('active grid permits TP move and routes local reentry drag to its own engine',async()=>{
 const order={id:'algo:1',symbol:'ETHUSDT',side:'BUY',positionSide:'BOTH',type:'TAKE_PROFIT_MARKET',status:'NEW',triggerPrice:'1900',clientAlgoId:'own-tp',editableProtection:'TP',priceTick:'.01',closePosition:true};
 const grid={id:'g1',symbol:'ETHUSDT',status:'ACTIVE',priceTick:'.01',remainingBudget:'10',levels:[{index:1,clientOrderId:'g-level',status:'WAITING',price:'2050',quantity:'1',notional:'2050'}]};
 window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:true,data:snapshot}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[order]}}),gridState:jest.fn().mockResolvedValue({ok:true,data:[grid]}),moveProtection:jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}}),controlGrid:jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}})};
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 await act(async()=>mockChartProps.onEditOrder('ETHUSDT:BOTH','TP','algo:1',1890));expect(window.binanceDemo.moveProtection).toHaveBeenCalledTimes(1);
 await act(async()=>mockChartProps.onEditOrder('ETHUSDT:BOTH','GRID','g-level',2060));expect(window.binanceDemo.controlGrid).toHaveBeenCalledWith({id:'g1',action:'MOVE_LEVEL',clientOrderId:'g-level',price:'2060'});
});


test('external conditional order drag and cancellation keep the exact order identity',async()=>{
 const order={id:'algo:external',symbol:'ETHUSDT',side:'BUY',positionSide:'BOTH',type:'STOP_MARKET',status:'NEW',triggerPrice:'2100',quantity:'0.5',clientAlgoId:'external-stop',editableProtection:'ALGO',priceTick:'.01'};
 window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:true,data:snapshot}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[order]}}),moveProtection:jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}}),cancelChartOrder:jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}})};
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 await act(async()=>mockChartProps.onEditOrder('ETHUSDT:BOTH','ALGO',order.id,2110));
 expect(window.binanceDemo.moveProtection).toHaveBeenCalledWith({symbol:'ETHUSDT',kind:'ALGO',clientAlgoId:'external-stop',price:'2110',expectedTriggerPrice:'2100'});
 await act(async()=>mockChartProps.onEditOrder('ETHUSDT:BOTH','ALGO',order.id,null));
 expect(window.binanceDemo.cancelChartOrder).toHaveBeenCalledWith({symbol:'ETHUSDT',kind:'ALGO',clientAlgoId:'external-stop',expectedTriggerPrice:'2100'});
});
test('red position cross closes that entire position once without selecting another symbol',async()=>{
 window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:true,data:snapshot}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[]}}),submit:jest.fn().mockResolvedValue({ok:true,data:{}})};
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 const chartBefore=mockChartProps.symbol;
 await act(async()=>{const button=host.querySelector('[aria-label="Cerrar completamente ETHUSDT"]');button.click();button.click();});
 expect(window.binanceDemo.submit).toHaveBeenCalledTimes(1);expect(window.binanceDemo.submit).toHaveBeenCalledWith(expect.objectContaining({symbol:'ETHUSDT',action:'CLOSE',expectedPosition:expect.objectContaining({quantity:'-2'})}));expect(mockChartProps.symbol).toBe(chartBefore);
});

test('external alert selection updates the real chart symbol',async()=>{window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),snapshot:jest.fn().mockResolvedValue({ok:true,data:snapshot}),openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[]}})};mockSelectedSymbol='BTCUSDT';await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));mockSelectedSymbol='MEMEUSDT';await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));expect(mockChartProps.symbol).toBe('MEMEUSDT');mockSelectedSymbol=undefined;});

test('Save dismisses configuration and draws TP before the exchange responds',async()=>{
 mockSelectedSymbol='ETHUSDT';
 window.binanceDemo={
  config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),
  snapshot:jest.fn().mockResolvedValue({ok:true,data:{...snapshot,receivedAt:Date.now()}}),
  openOrders:jest.fn().mockResolvedValue({ok:true,data:{orders:[]}}),
  protect:jest.fn(()=>new Promise(()=>{}))
 };
 await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
 act(()=>host.querySelector('[aria-label="Configurar ETHUSDT"]').click());
 act(()=>document.querySelectorAll('[role="dialog"] input[type="checkbox"]')[1].click());
 await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Guardar cambios').click());
 expect(document.querySelector('[role="dialog"]')).toBeNull();
 expect(window.binanceDemo.protect).toHaveBeenCalledTimes(1);
 expect(mockChartProps.position.pendingConfiguration[0]).toMatchObject({kind:'TP',price:'1960'});
 mockSelectedSymbol=undefined;
});

test('acknowledged TP stays visible as unconfirmed until open orders contain the replacement',async()=>{
 mockSelectedSymbol='ETHUSDT';
 let orders=[];
 window.binanceDemo={
  config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),
  snapshot:jest.fn(async()=>({ok:true,data:{...snapshot,receivedAt:Date.now()}})),
  openOrders:jest.fn(async()=>({ok:true,data:{orders}})),
  protect:jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}})
 };
 try{
  await act(async()=>root.render(<RealAccountProvider><RealWorkspace/></RealAccountProvider>));
  act(()=>host.querySelector('[aria-label="Configurar ETHUSDT"]').click());
  act(()=>document.querySelectorAll('[role="dialog"] input[type="checkbox"]')[1].click());
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Guardar cambios').click());
  for(let i=0;i<25;i++)await act(async()=>jest.advanceTimersByTime(3000));
  expect(mockChartProps.position.configurationFailure).toMatch(/Binance no confirmó/);
  expect(mockChartProps.position.pendingConfiguration[0].price).toBe('1960');
  expect(window.binanceDemo.protect).toHaveBeenCalledTimes(1);
  orders=[{symbol:'ETHUSDT',positionSide:'BOTH',type:'TAKE_PROFIT_MARKET',triggerPrice:'1960',status:'NEW',id:'tp1',clientAlgoId:'fresh'}];
  for(let i=0;i<8;i++)await act(async()=>jest.advanceTimersByTime(3000));
  expect(mockChartProps.position.configurationFailure).toBeUndefined();
  expect(mockChartProps.position.orders[0].clientAlgoId).toBe('fresh');
 }finally{mockSelectedSymbol=undefined;}
});
