import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import RealHistory from './RealHistory';
test('REAL history shows verified close prices and expands executions, without executing commands',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 const read=jest.fn().mockResolvedValue({symbol:'BATUSDT',cycles:[{id:'cycle',symbol:'BATUSDT',side:'LONG',openedAt:1,closedAt:2,entryPrice:.14,exitPrice:.142,exitQuantity:100,fees:{USDT:.02},distancePercent:1.43,net:.18,fills:[{id:'fill',side:'SELL',quantity:'100',price:'.142'}]}]});
 try{await act(async()=>root.render(<RealHistory symbol="BATUSDT" readHistory={read}/>));expect(read).toHaveBeenCalledWith('BATUSDT');expect(host.textContent).toContain('0,18 USDT');expect(host.textContent).toContain('1,43%');expect(host.querySelectorAll('thead th')[7].textContent).toBe('Distancia %');
 act(()=>host.querySelector('[aria-label="Ejecuciones de BATUSDT"]').click());expect(host.querySelector('[aria-label="Órdenes de BATUSDT"]')).not.toBeNull();expect(read).toHaveBeenCalledTimes(1);
 }finally{act(()=>root.unmount());}
});

test('all-pair history displays different symbols together',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 const row={side:'SHORT',openedAt:1,closedAt:2,entryPrice:100,exitPrice:99,exitQuantity:1,fees:{},distancePercent:1,net:1,fills:[]};
 const select=jest.fn();const read=jest.fn().mockResolvedValue({symbol:null,cycles:[{...row,id:'btc',symbol:'BTCUSDT'},{...row,id:'eth',symbol:'ETHUSDT'}]});
 try{await act(async()=>root.render(<RealHistory readHistory={read} onSelectSymbol={select}/>));expect(read).toHaveBeenCalledWith(undefined);expect(host.textContent).not.toContain('Todos los pares');expect(host.textContent).toContain('BTCUSDT');expect(host.textContent).toContain('ETHUSDT');act(()=>host.querySelector('[aria-label="Ver gráfico de ETHUSDT"]').click());expect(select).toHaveBeenCalledWith('ETHUSDT');}finally{act(()=>root.unmount());}
});

test('persisted history notification updates without waiting for polling',async()=>{
 jest.useFakeTimers();let receive;window.binanceDemo={onAccountChanged:fn=>{receive=fn;return jest.fn();}};
 const host=document.createElement('div'),root=createRoot(host),read=jest.fn().mockResolvedValue({symbol:null,cycles:[]});
 try{await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(read).toHaveBeenCalledTimes(1);
 await act(async()=>{receive({environment:'REAL',historyUpdated:true});jest.advanceTimersByTime(100);});expect(read).toHaveBeenCalledTimes(2);
 }finally{act(()=>root.unmount());delete window.binanceDemo;jest.useRealTimers();}
});
