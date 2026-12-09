import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import Statistics,{StatisticsView} from './Statistics';
jest.mock('../context/TradingContext',()=>({useTrading:()=>({settings:{mode:'REAL'}})}));
jest.mock('../context/RealAccountContext',()=>({useRealAccount:()=>({account:{}})}));
test('statistics queries all pairs without sending orders and renders net results',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 const old=window.binanceDemo;window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),closedHistory:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL',symbol:null,cycles:[{id:'a',symbol:'BTCUSDT',closedAt:Date.now(),net:12,fees:{USDT:1}}]}})};
 try{await act(async()=>root.render(<Statistics/>));expect(window.binanceDemo.closedHistory).toHaveBeenCalledWith({symbol:undefined,force:false});expect(host.textContent).toContain('12,00 USDT');expect(host.querySelector('svg[role="img"]')).not.toBeNull();const button=[...host.querySelectorAll('button')].find(b=>b.textContent==='Semanal');act(()=>button.click());expect(host.textContent).toContain('12,00 USDT');}finally{act(()=>root.unmount());window.binanceDemo=old;}
});
test('empty statistics has no invented profit or percentage',async()=>{
 const host=document.createElement('div'),root=createRoot(host);try{await act(async()=>root.render(<StatisticsView mode="SIMULATION" rows={[]}/>));expect(host.textContent).toContain('Sin cierres verificables');expect(host.textContent).toContain('Simulación');}finally{act(()=>root.unmount());}
});

test('statistics reacts to persisted history immediately and unsubscribes on exit',async()=>{
 jest.useFakeTimers();let receive;const off=jest.fn();window.binanceDemo={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),closedHistory:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL',symbol:null,cycles:[]}}),onAccountChanged:fn=>{receive=fn;return off;}};const host=document.createElement('div'),root=createRoot(host);try{await act(async()=>root.render(<Statistics/>));expect(window.binanceDemo.closedHistory).toHaveBeenCalledTimes(1);await act(async()=>{receive({environment:'REAL',historyUpdated:true});jest.advanceTimersByTime(100);});expect(window.binanceDemo.closedHistory).toHaveBeenCalledTimes(2);}finally{act(()=>root.unmount());expect(off).toHaveBeenCalledTimes(1);delete window.binanceDemo;jest.useRealTimers();}
});

test('future navigation is disabled for each period and the selected view survives remount',async()=>{
 localStorage.clear();const host=document.createElement('div');document.body.append(host);let root=createRoot(host);
 try{
  await act(async()=>root.render(<StatisticsView rows={[]} mode="SIMULATION"/>));
  for(const label of ['Diario','Semanal','Mensual']){
   act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Hoy').click());
   act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent===label).click());
   expect(host.querySelector('[aria-label="Período siguiente"]').disabled).toBe(true);
   act(()=>host.querySelector('[aria-label="Período anterior"]').click());
   expect(host.querySelector('[aria-label="Período siguiente"]').disabled).toBe(false);
   act(()=>host.querySelector('[aria-label="Período siguiente"]').click());
   expect(host.querySelector('[aria-label="Período siguiente"]').disabled).toBe(true);
  }
  act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Diario').click());
  act(()=>root.unmount());root=createRoot(host);await act(async()=>root.render(<StatisticsView rows={[]} mode="SIMULATION"/>));
  expect([...host.querySelectorAll('button')].find(b=>b.textContent==='Diario').getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('input[type="date"]').max).toBeTruthy();
 }finally{act(()=>root.unmount());host.remove();localStorage.clear();}
});

test('only table rows without closures disappear, including preservation of zero-net closures',async()=>{
 localStorage.clear();localStorage.setItem('fs-statistics-view',JSON.stringify({period:'day'}));const host=document.createElement('div'),root=createRoot(host);
 try{await act(async()=>root.render(<StatisticsView mode="SIMULATION" rows={[]}/>));const emptyPath=host.querySelector('svg path')?.getAttribute('d');
 await act(async()=>root.render(<StatisticsView mode="SIMULATION" rows={[{id:'zero',symbol:'BTCUSDT',closedAt:Date.now(),net:0}]}/>));
 expect(host.querySelectorAll('tbody tr')).toHaveLength(1);expect(host.querySelector('tbody tr').textContent).toContain('0,00 USDT');expect(host.querySelector('svg path')?.getAttribute('d')).toBe(emptyPath);expect(host.textContent).toContain('Mostrando períodos con operaciones cerradas.');
 }finally{act(()=>root.unmount());localStorage.clear();}
});

test('independent reset preserves historical totals and persists timestamp',async()=>{localStorage.clear();const host=document.createElement('div');let root=createRoot(host);const before=Date.now()-1000,rows=[{id:'old',symbol:'BTCUSDT',closedAt:before,net:10}];try{await act(async()=>root.render(<StatisticsView rows={rows} mode="REAL"/>));act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Reset contador').click());expect(host.textContent).toContain('10,00 USDT');const at=Number(localStorage.getItem('fs-statistics-reset-REAL'));expect(at).toBeGreaterThan(before);await act(async()=>root.render(<StatisticsView rows={[...rows,{id:'new',symbol:'BTCUSDT',closedAt:at+1,net:3}]} mode="REAL"/>));expect(host.textContent).toContain('Desde mi reset: 3,00 USDT');act(()=>root.unmount());root=createRoot(host);await act(async()=>root.render(<StatisticsView rows={rows} mode="REAL"/>));expect(Number(localStorage.getItem('fs-statistics-reset-REAL'))).toBe(at);}finally{act(()=>root.unmount());localStorage.clear();}});

 test('period return uses current capital and counts complete cycles, not execution fills',async()=>{
 localStorage.clear();localStorage.setItem('fs-statistics-view',JSON.stringify({period:'day'}));
 const host=document.createElement('div'),root=createRoot(host),at=Date.now();
 const rows=[{id:'fill1',symbol:'BTCUSDT',closedAt:at,net:30,realized:true},{id:'fill2',symbol:'BTCUSDT',closedAt:at,net:20,realized:true}];
 const cycles=[{id:'cycle',symbol:'BTCUSDT',closedAt:at,net:50}];
 try{
  await act(async()=>root.render(<StatisticsView mode="REAL" rows={rows} cycles={cycles} capital="1000"/>));
  for(const label of ['Diario','Semanal','Mensual']){
   act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent===label).click());
   const summary=host.querySelector('[aria-label="Resumen del período"]');
   expect(summary.textContent).toContain('5,00%');expect(summary.textContent).toContain('Operaciones cerradas1');
  }
  await act(async()=>root.render(<StatisticsView mode="REAL" rows={[{...rows[0],net:-20}]} cycles={cycles} capital={1000}/>));
  expect(host.querySelector('[aria-label="Resumen del período"]').textContent).toContain('-2,00%');
  for(const capital of [0,null,-1,NaN]){
   await act(async()=>root.render(<StatisticsView mode="REAL" rows={rows} cycles={cycles} capital={capital}/>));
   expect(host.querySelector('[aria-label="Resumen del período"]').textContent).toContain('actual—');
  }
 }finally{act(()=>root.unmount());localStorage.clear();}
});
