import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import RealHistory from './RealHistory';
test('REAL history shows verified close prices and expands executions, without executing commands',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 const read=jest.fn().mockResolvedValue({symbol:'BATUSDT',cycles:[{id:'cycle',symbol:'BATUSDT',side:'LONG',openedAt:1,closedAt:2,entryPrice:.14,exitPrice:.142,exitQuantity:100,fees:{USDT:.02},distancePercent:1.43,net:.18,fills:[{id:'fill',side:'SELL',quantity:'100',price:'.142'}]}]});
 try{await act(async()=>root.render(<RealHistory symbol="BATUSDT" readHistory={read}/>));expect(read).toHaveBeenCalledWith('BATUSDT',false,{limit:15,offset:0});expect(host.textContent).toContain('0,18 USDT');expect(host.textContent).toContain('1,43%');expect(host.querySelectorAll('thead th')[7].textContent).toBe('Distancia %');
 act(()=>host.querySelector('[aria-label="Ejecuciones de BATUSDT"]').click());expect(host.querySelector('[aria-label="Órdenes de BATUSDT"]')).not.toBeNull();expect(read).toHaveBeenCalledTimes(1);
 }finally{act(()=>root.unmount());}
});

test('all-pair history displays different symbols together',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 const row={side:'SHORT',openedAt:1,closedAt:2,entryPrice:100,exitPrice:99,exitQuantity:1,fees:{},distancePercent:1,net:1,fills:[]};
 const select=jest.fn();const read=jest.fn().mockResolvedValue({symbol:null,cycles:[{...row,id:'btc',symbol:'BTCUSDT'},{...row,id:'eth',symbol:'ETHUSDT'}]});
 try{await act(async()=>root.render(<RealHistory readHistory={read} onSelectSymbol={select}/>));expect(read).toHaveBeenCalledWith(undefined,false,{limit:15,offset:0});expect(host.textContent).not.toContain('Todos los pares');expect(host.textContent).toContain('BTCUSDT');expect(host.textContent).toContain('ETHUSDT');act(()=>host.querySelector('[aria-label="Ver gráfico de ETHUSDT"]').click());expect(select).toHaveBeenCalledWith('ETHUSDT');}finally{act(()=>root.unmount());}
});

test('persisted history notification updates without waiting for polling',async()=>{
 jest.useFakeTimers();let receive;window.binanceDemo={onAccountChanged:fn=>{receive=fn;return jest.fn();}};
 const host=document.createElement('div'),root=createRoot(host),read=jest.fn().mockResolvedValue({symbol:null,cycles:[]});
 try{await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(read).toHaveBeenCalledTimes(1);
 await act(async()=>{receive({environment:'REAL',historyUpdated:true});jest.advanceTimersByTime(100);});expect(read).toHaveBeenCalledTimes(2);
 }finally{act(()=>root.unmount());delete window.binanceDemo;jest.useRealTimers();}
});

test('history renders only fifteen operations and requests older pages on demand',async()=>{
 const host=document.createElement('div'),root=createRoot(host);
 const cycles=Array.from({length:31},(_,i)=>({id:String(i),symbol:'PAIR'+i+'USDT',side:'LONG',openedAt:1,closedAt:2,entryPrice:1,exitPrice:1,exitQuantity:1,fees:{},net:0,distancePercent:0,fills:[]}));
 const read=jest.fn(async(_symbol,_force,options)=>({symbol:null,total:31,offset:options.offset,limit:15,cycles:cycles.slice(options.offset,options.offset+15)}));
 try{await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(host.querySelectorAll('tbody > tr')).toHaveLength(15);expect(host.textContent).not.toContain('PAIR15USDT');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Siguientes').click());expect(read).toHaveBeenLastCalledWith(undefined,false,{limit:15,offset:15});expect(host.textContent).toContain('PAIR15USDT');expect(host.querySelectorAll('tbody > tr')).toHaveLength(15);
 }finally{act(()=>root.unmount());}
});


test('pagination lives in the supplied tabs header and retains working page controls',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),header=document.createElement('div'),root=createRoot(host);
 const read=jest.fn().mockImplementation((symbol,force,page)=>Promise.resolve({symbol:null,total:30,offset:page.offset,limit:15,cycles:[]}));
 try{
  await act(async()=>root.render(<RealHistory paginationTarget={header} readHistory={read}/>));
  expect(host.textContent).not.toContain('Siguientes');expect(header.textContent).toContain('1–15 de 30');
  await act(async()=>[...header.querySelectorAll('button')].find(b=>b.textContent==='Siguientes').click());
  expect(read).toHaveBeenLastCalledWith(undefined,false,{limit:15,offset:15});expect(header.textContent).toContain('16–30 de 30');
 }finally{act(()=>root.unmount());expect(header.textContent).toBe('');}
});

test('latest close highlights for five seconds on entry and on a new arrival, not every poll',async()=>{
 jest.useFakeTimers();let receive;window.binanceDemo={onAccountChanged:fn=>{receive=fn;return jest.fn();}};global.IS_REACT_ACT_ENVIRONMENT=true;
 const row={id:'one',symbol:'BTCUSDT',side:'LONG',openedAt:1,closedAt:2,entryPrice:1,exitPrice:1,exitQuantity:1,fees:{},net:0,distancePercent:0,fills:[]};let cycles=[row];const read=jest.fn(async()=>({symbol:null,cycles}));const host=document.createElement('div'),root=createRoot(host);
 try{await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(host.querySelector('[data-history-highlight="true"]')).not.toBeNull();await act(async()=>jest.advanceTimersByTime(5000));expect(host.querySelector('[data-history-highlight="true"]')).toBeNull();await act(async()=>{receive({environment:'REAL',historyUpdated:true});jest.advanceTimersByTime(100);});expect(host.querySelector('[data-history-highlight="true"]')).toBeNull();cycles=[{...row,id:'two',closedAt:3},row];await act(async()=>{receive({environment:'REAL',historyUpdated:true});jest.advanceTimersByTime(100);});expect(host.querySelectorAll('[data-history-highlight="true"]')).toHaveLength(1);await act(async()=>jest.advanceTimersByTime(5000));expect(host.querySelector('[data-history-highlight="true"]')).toBeNull();}finally{act(()=>root.unmount());delete window.binanceDemo;jest.useRealTimers();}
});

test('leaving and returning to Historial never repeats a consumed close; unseen close flashes on return',async()=>{
 localStorage.clear();jest.useFakeTimers();global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);let cycles=[{id:'persistent-close',symbol:'BTCUSDT',side:'LONG',openedAt:1,closedAt:2,entryPrice:1,exitPrice:1,exitQuantity:1,fees:{},net:0,distancePercent:0,fills:[]}];const read=jest.fn(async()=>({symbol:null,cycles}));
 try{await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(host.querySelector('[data-history-highlight="true"]')).not.toBeNull();await act(async()=>root.render(<div>Posiciones</div>));await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(host.querySelector('[data-history-highlight="true"]')).toBeNull();await act(async()=>root.render(<div>Posiciones</div>));cycles=[{...cycles[0],id:'unseen-close',closedAt:3},...cycles];await act(async()=>root.render(<RealHistory readHistory={read}/>));expect(host.querySelectorAll('[data-history-highlight="true"]')).toHaveLength(1);await act(async()=>jest.advanceTimersByTime(5000));expect(host.querySelector('[data-history-highlight="true"]')).toBeNull();}finally{act(()=>root.unmount());jest.useRealTimers();localStorage.clear();}
});
