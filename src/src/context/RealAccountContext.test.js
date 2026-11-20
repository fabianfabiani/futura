import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { RealAccountProvider, useRealAccount } from './RealAccountContext';
import OperationsSettings from '../components/OperationsSettings';
import { DEFAULT_TRADING_SETTINGS } from '../services/gridMath';
let mockSettings, current;
const mockSound = jest.fn(), mockSave = jest.fn(), mockEntry=jest.fn();
jest.mock('./TradingContext', () => ({ useTrading: () => ({ settings: mockSettings, setSettings: mockSave, playCloseSound: mockSound, playEntrySound:mockEntry }) }));
function Probe() { current = useRealAccount(); return null; }
let root, host;
const position = { symbol: 'BTCUSDT', positionSide: 'BOTH', quantity: '1' };
const data = positions => ({ environment: 'REAL', receivedAt: Date.now(), assets: [{ asset: 'USDT', walletBalance: '1209.79494365', availableBalance: '1100' }], positions });
beforeEach(() => {
 global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); mockSound.mockClear(); mockSave.mockClear(); mockEntry.mockClear();
 mockSettings = { ...DEFAULT_TRADING_SETTINGS, mode: 'REAL' };
 host = document.createElement('div'); root = createRoot(host);
 window.binanceDemo = { config: jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}), snapshot: jest.fn().mockResolvedValue({ok:true,data:data([position])}), openOrders: jest.fn().mockResolvedValue({ok:true,data:{orders:[]}}) };
});
afterEach(() => { act(() => root.unmount()); delete window.binanceDemo; jest.useRealTimers(); });
const poll = async positions => { window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data(positions)}); await act(async () => jest.advanceTimersByTime(10000)); };
test('notifies only disappearance after successful snapshots, not initial load, partial reduction, failure or repeated empty snapshot', async () => {
 await act(async () => root.render(<RealAccountProvider><Probe /></RealAccountProvider>));
 expect(mockSound).not.toHaveBeenCalled();
 await poll([{...position,quantity:'.5'}]); expect(mockSound).not.toHaveBeenCalled();
 window.binanceDemo.snapshot.mockResolvedValue({ok:false,error:'Sin conexión'});
 await act(async () => jest.advanceTimersByTime(10000)); expect(mockSound).not.toHaveBeenCalled();
 await poll([]); expect(mockSound).toHaveBeenCalledTimes(1);
 await poll([]); expect(mockSound).toHaveBeenCalledTimes(1);
 await poll([position]);
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([])});
 await act(async () => current.reset()); expect(mockSound).toHaveBeenCalledTimes(1);
});
test('operation settings uses authenticated futures wallet, stays read-only and labels stale data', async () => {
 await act(async () => root.render(<RealAccountProvider><Probe /><OperationsSettings /></RealAccountProvider>));
 const field = host.querySelector('input[value="1.210"]');
 expect(field).not.toBeNull(); expect(field.readOnly).toBe(true);
 expect(host.textContent).not.toContain('Cuenta Binance Futures');
 act(() => field.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true})));
 expect(mockSave).not.toHaveBeenCalled();
 window.binanceDemo.snapshot.mockResolvedValue({ok:false,error:'Sin conexión'});
 await act(async () => jest.advanceTimersByTime(10000));
 expect(host.textContent).toContain('Saldo sin actualizar');
 expect(host.querySelector('input[value="1.210"]')).not.toBeNull();
});

test('returning to the app refreshes externally replaced orders without waiting for polling',async()=>{
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 window.binanceDemo.openOrders.mockResolvedValue({ok:true,data:{orders:[{id:'new-external',triggerPrice:'91'}]}});
 await act(async()=>window.dispatchEvent(new Event('focus')));expect(current.account.openOrders[0].id).toBe('new-external');
 const count=window.binanceDemo.snapshot.mock.calls.length;await act(async()=>window.dispatchEvent(new Event('focus')));expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(count);
});

test('private event bursts coalesce and listener is removed on leaving REAL',async()=>{
 let listener;const remove=jest.fn();window.binanceDemo.onAccountChanged=fn=>{listener=fn;return remove;};
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));const before=window.binanceDemo.snapshot.mock.calls.length;
 act(()=>{for(let i=0;i<20;i++)listener({environment:'REAL',state:'LIVE',sequence:i});});
 expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(before);await act(async()=>jest.advanceTimersByTime(1000));expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(before+1);
 mockSettings={...mockSettings,mode:'SIMULATION'};await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));expect(remove).toHaveBeenCalled();
});

test('manual refresh coalesces while a request is pending and recovers from failure',async()=>{
 let finish;
 window.binanceDemo.snapshot.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 await act(async()=>{current.refresh();current.refresh();current.refresh();});
 expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(1);
 await act(async()=>finish({ok:false,error:'Tiempo agotado'}));
 expect(current.error).toBe('Tiempo agotado');
 await act(async()=>jest.advanceTimersByTime(1000));
 expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(2);
 expect(current.error).toBe('');expect(current.account.assets[0].walletBalance).toBe('1209.79494365');
});

test('mark prices update PnL between account polls without changing available funds or position identity',async()=>{
 let price;window.binanceDemo.onMarkPrice=fn=>{price=fn;return jest.fn();};
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:{...data([{...position,quantity:'2',entryPrice:'100',markPrice:'100',unrealizedProfit:'0',updateTime:7}]),assets:[{asset:'USDT',walletBalance:'500',availableBalance:'480',unrealizedProfit:'0'}]}});
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));const calls=window.binanceDemo.snapshot.mock.calls.length;
 act(()=>price({environment:'REAL',symbol:'BTCUSDT',price:'105',eventTime:1}));
 expect(current.account.positions[0].unrealizedProfit).toBe('10');expect(current.account.assets[0].unrealizedProfit).toBe('10');expect(current.account.assets[0].availableBalance).toBe('480');expect(current.account.positions[0].updateTime).toBe(7);
 expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(calls);
 act(()=>price({environment:'REAL',symbol:'BTCUSDT',price:'90',eventTime:1}));expect(current.account.positions[0].markPrice).toBe('105');
});
test('background account refresh preserves usable last account and does not introduce an error',async()=>{
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));let finish;window.binanceDemo.snapshot.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 await act(async()=>{current.refresh();});expect(current.busy).toBe(true);expect(current.error).toBe('');expect(current.account).not.toBeNull();
 await act(async()=>finish({ok:true,data:data([position])}));expect(current.error).toBe('');
});


test('transient outage preserves command readiness, recovers automatically and auth rejection blocks',async()=>{
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 window.binanceDemo.snapshot.mockResolvedValue({ok:false,error:'timeout',code:'NETWORK'});
 await act(async()=>jest.advanceTimersByTime(10000));expect(current.blocked).toBe(false);expect(current.connection).toBe('CONNECTED');
 await act(async()=>jest.advanceTimersByTime(120000));
 // Polls continue automatically even without focus or a reconnect click.
 await act(async()=>jest.advanceTimersByTime(10000));expect(current.connection).toBe('RECOVERING');expect(current.blocked).toBe(false);
 await poll([position]);expect(current.connection).toBe('CONNECTED');expect(current.error).toBe('');
 window.binanceDemo.snapshot.mockResolvedValue({ok:false,error:'permissions',code:-2015,httpStatus:401});
 await act(async()=>jest.advanceTimersByTime(10000));expect(current.blocked).toBe(true);expect(current.connection).toBe('BLOCKED');
});
test('secondary transient order read failure does not discard a successful account update',async()=>{
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:{...data([]),assets:[{asset:'USDT',walletBalance:'1234'}]}});
 window.binanceDemo.openOrders.mockResolvedValue({ok:false,error:'timeout',code:'NETWORK'});
 await act(async()=>jest.advanceTimersByTime(10000));expect(current.account.assets[0].walletBalance).toBe('1234');expect(current.blocked).toBe(false);expect(current.connection).toBe('CONNECTED');
});

test('confirmed close disappears immediately and an older in-flight snapshot cannot resurrect it',async()=>{
 const p={...position,entryPrice:'100',updateTime:1};window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([p])});
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 let finish;window.binanceDemo.snapshot.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 await act(async()=>{current.refresh();});
 await act(async()=>{current.refresh({action:'CLOSE',status:'FILLED',symbol:p.symbol,quantity:'1',executedQty:'1',previousPosition:p});});
 expect(current.account.positions).toHaveLength(0);expect(mockSound).toHaveBeenCalledTimes(1);
 await act(async()=>finish({ok:true,data:data([p])}));expect(current.account.positions).toHaveLength(0);
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([])});
 await act(async()=>jest.advanceTimersByTime(1000));expect(current.account.positions).toHaveLength(0);expect(mockSound).toHaveBeenCalledTimes(1);
});
test('unconfirmed or partial close never hides the position',async()=>{
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 for(const result of [{status:'UNKNOWN',executedQty:'0'},{status:'PARTIALLY_FILLED',executedQty:'.5'},{status:'FILLED',executedQty:'.5'}]) {
 await act(async()=>current.refresh({action:'CLOSE',symbol:'BTCUSDT',quantity:'1',previousPosition:position,...result}));
 expect(current.account.positions).toHaveLength(1);
 }
});

test('confirmed grid events update immediately without waiting for account queries',async()=>{
 let receive;const remove=jest.fn();window.binanceDemo.onGridChanged=fn=>{receive=fn;return remove;};
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 const calls=window.binanceDemo.snapshot.mock.calls.length;
 act(()=>receive([{id:'grid',symbol:'BTCUSDT',levels:[{status:'PENDING'}]}]));
 expect(current.account.grids[0].id).toBe('grid');expect(window.binanceDemo.snapshot).toHaveBeenCalledTimes(calls);
});

test('private fills update the display before REST and survive a racing old snapshot',async()=>{
 let receive,finish;window.binanceDemo.onAccountChanged=fn=>{receive=fn;return jest.fn();};
 window.binanceDemo.openOrders.mockResolvedValue({ok:true,data:{orders:[{id:'order:7',symbol:'BTCUSDT',status:'NEW',filled:'0'}]}});
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 window.binanceDemo.snapshot.mockImplementationOnce(()=>new Promise(resolve=>finish=resolve));await act(async()=>current.refresh());
 act(()=>receive({environment:'REAL',state:'LIVE',delta:{eventTime:Date.now(),transactionTime:Date.now(),order:{id:'order:7',orderId:7,clientOrderId:'g2',symbol:'BTCUSDT',status:'FILLED',quantity:'1',filled:'1',price:'100',averagePrice:'100'}}}));
 expect(current.account.openOrders).toHaveLength(0);
 await act(async()=>finish({ok:true,data:data([position])}));expect(current.account.openOrders).toHaveLength(0);
});
test('private position close plays once without waiting for REST and leaves unrelated pairs',async()=>{
 let receive;window.binanceDemo.onAccountChanged=fn=>{receive=fn;return jest.fn();};
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([position,{...position,symbol:'ETHUSDT'}])});
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 const event={environment:'REAL',state:'LIVE',delta:{eventTime:Date.now(),transactionTime:Date.now(),positions:[{...position,quantity:'0',entryPrice:'0',unrealizedProfit:'0'}]}};
 act(()=>receive(event));act(()=>receive(event));expect(current.account.positions.map(p=>p.symbol)).toEqual(['ETHUSDT']);expect(mockSound).toHaveBeenCalledTimes(1);
 await act(async()=>jest.advanceTimersByTime(3000));expect(mockSound).toHaveBeenCalledTimes(1);expect(current.account.positions).toHaveLength(1);
});

test('a confirmed new position sounds once and risk refresh does not wait for open orders',async()=>{
 let receive,finishOrders;window.binanceDemo.onAccountChanged=fn=>{receive=fn;return jest.fn();};
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([])});
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 const p={...position,entryPrice:'100',markPrice:'100',updateTime:Date.now()};
 const event={environment:'REAL',state:'LIVE',delta:{eventTime:Date.now(),transactionTime:Date.now(),positions:[p]}};
 act(()=>receive(event));act(()=>receive(event));
 expect(mockEntry).toHaveBeenCalledTimes(1);expect(current.account.positions[0].riskPending).toBe(true);
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([{...p,liquidationPrice:'25',positionInitialMargin:'10'}])});
 window.binanceDemo.openOrders.mockImplementationOnce(()=>new Promise(resolve=>{finishOrders=resolve;}));
 await act(async()=>jest.advanceTimersByTime(4999));
 expect(window.binanceDemo.openOrders).toHaveBeenCalledTimes(1);
 await act(async()=>jest.advanceTimersByTime(1));
 expect(current.busy).toBe(true);expect(current.account.positions[0].liquidationPrice).toBe('25');expect(current.account.positions[0].riskPending).toBeUndefined();
 expect(mockEntry).toHaveBeenCalledTimes(1);
 await act(async()=>finishOrders({ok:true,data:{orders:[]}}));expect(mockEntry).toHaveBeenCalledTimes(1);
});

test('reconnecting seeds newly discovered positions quietly, then notifies the next live entry',async()=>{
 let receive;window.binanceDemo.onAccountChanged=fn=>{receive=fn;return jest.fn();};
 await act(async()=>root.render(<RealAccountProvider><Probe/></RealAccountProvider>));
 act(()=>receive({environment:'REAL',state:'CONNECTING'}));
 const next={...position,symbol:'ETHUSDT'};
 window.binanceDemo.snapshot.mockResolvedValue({ok:true,data:data([position,next])});
 await act(async()=>jest.advanceTimersByTime(1000));expect(mockEntry).not.toHaveBeenCalled();
 act(()=>receive({environment:'REAL',state:'LIVE',delta:{eventTime:Date.now(),transactionTime:Date.now(),positions:[{...position,symbol:'SOLUSDT'}]}}));
 expect(mockEntry).toHaveBeenCalledTimes(1);
});
