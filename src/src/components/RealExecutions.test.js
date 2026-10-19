import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import RealExecutions from './RealExecutions';
let root, host;
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); host=document.createElement('div'); root=createRoot(host); });
afterEach(() => {act(() => root.unmount());delete window.binanceDemo;jest.useRealTimers();});
const result = symbol => ({symbol,receivedAt:Date.now(),executions:[{id:'1',orderId:'2',symbol,side:'SELL',price:'0.00452',quantity:'10',commission:'0.12',commissionAsset:'BNB',realizedPnl:'-3.21',time:Date.now()}]});
test('renders actual fee asset and realized result, preserves old data on refresh failure', async () => {
 const read=jest.fn().mockResolvedValue({...result('BTCUSDT'),limitReached:true});
 await act(async () => root.render(<RealExecutions symbol="BTCUSDT" readExecutions={read}/>));
 expect(host.textContent).toContain('0,00452');expect(host.textContent).toContain('0,12 BNB');expect(host.textContent).toContain('-3,21');expect(host.textContent).toContain('puede estar incompleta');
 read.mockRejectedValue(Error('Sin conexión'));
 expect(host.textContent).not.toContain('Actualizar ejecuciones');
 await act(async () => jest.advanceTimersByTime(15000));
 expect(host.textContent).toContain('Datos anteriores');expect(host.textContent).toContain('-3,21');
});
test('late response from previous symbol cannot replace selected symbol', async () => {
 let finish;
 const read=jest.fn(symbol => symbol==='BTCUSDT' ? new Promise(resolve=>{finish=resolve;}) : Promise.resolve(result(symbol)));
 await act(async () => root.render(<RealExecutions symbol="BTCUSDT" readExecutions={read}/>));
 await act(async () => root.render(<RealExecutions symbol="ETHUSDT" readExecutions={read}/>));
 await act(async () => finish(result('BTCUSDT')));
 expect(host.textContent).toContain('ETHUSDT');expect(host.textContent).not.toContain('BTCUSDT');
});

test('a fill refreshes executions promptly, does not overlap reads and unsubscribes',async()=>{
 let event,resolve;const unsubscribe=jest.fn();window.binanceDemo={onAccountChanged:fn=>{event=fn;return unsubscribe;}};
 const read=jest.fn().mockResolvedValue(result('BTCUSDT'));
 await act(async()=>root.render(<RealExecutions symbol="BTCUSDT" readExecutions={read}/>));
 act(()=>event({environment:'REAL',symbol:'ETHUSDT',delta:{order:{filled:'1'}}}));
 await act(async()=>jest.advanceTimersByTime(1000));expect(read).toHaveBeenCalledTimes(1);
 read.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));
 act(()=>event({environment:'REAL',symbol:'BTCUSDT',delta:{order:{filled:'1'}}}));
 await act(async()=>jest.advanceTimersByTime(500));expect(read).toHaveBeenCalledTimes(2);
 act(()=>event({environment:'REAL',symbol:'BTCUSDT',delta:{order:{filled:'2'}}}));
 await act(async()=>jest.advanceTimersByTime(16000));expect(read).toHaveBeenCalledTimes(2);
 await act(async()=>resolve(result('BTCUSDT')));
 await act(async()=>jest.advanceTimersByTime(1000));expect(read).toHaveBeenCalledTimes(3);
 act(()=>root.render(null));expect(unsubscribe).toHaveBeenCalledTimes(1);
 await act(async()=>jest.advanceTimersByTime(30000));expect(read).toHaveBeenCalledTimes(3);
});
