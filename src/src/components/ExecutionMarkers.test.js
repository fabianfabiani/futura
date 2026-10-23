import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import ExecutionMarkers,{mergeFills,simulationFills} from './ExecutionMarkers';
test('partial fills retain exact time/price and duplicate delivery is ignored',()=>{
 const a={id:'1',symbol:'BTCUSDT',side:'SELL',price:'100',time:1000},b={...a,id:'2',price:'101',time:1001};
 expect(mergeFills([a],[a,b,{...a,symbol:'ETHUSDT'}],'BTCUSDT')).toEqual([a,b]);
});
test('short entry is sell and close is buy; long reverses both',()=>{
 for(const side of ['LONG','SHORT']){
 const p={id:'p',symbol:'BTCUSDT',side,quantity:1,fills:[{id:'e',price:100,timestamp:1000}],closedAt:2000,exitPrice:102};
 expect(simulationFills([p,p],'BTCUSDT').map(f=>f.side)).toEqual(side==='LONG'?['BUY','SELL']:['SELL','BUY']);
 }
});
test('marker tracks exact intrabar time and fill price without intercepting chart gestures',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame;
 const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;
 global.requestAnimationFrame=fn=>{frame=fn;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host);
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],timeScale:()=>({getVisibleLogicalRange:()=>({from:0,to:1}),logicalToCoordinate:n=>n*100})},candle:{priceToCoordinate:p=>p*2}}};
 try{
  act(()=>root.render(<ExecutionMarkers api={api} symbol="BTCUSDT" real={false} candles={[{time:100},{time:110}]} simulated={[{id:'trade',symbol:'BTCUSDT',side:'BUY',price:42,time:105000}]}/>));
  act(()=>frame(200));
  expect(host.querySelector('path').getAttribute('transform')).toBe('translate(50,84)');
  expect(host.querySelector('path').getAttribute('fill')).toBe('#0ecb81');
  expect(host.querySelector('svg').style.pointerEvents).toBe('none');
 }finally{act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;}
});

test('saved real entry and exit render while REST is pending, then survive chart recreation',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame,broken=false;
 const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;
 global.requestAnimationFrame=fn=>{frame=fn;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host);
 const api={current:{chart:{panes:()=>{if(broken)throw Error('disposed');return [{getHeight:()=>200}];},timeScale:()=>({getVisibleLogicalRange:()=>({from:0,to:1}),logicalToCoordinate:n=>n*100})},candle:{priceToCoordinate:p=>p}}};
 window.binanceDemo={executions:jest.fn(input=>input.cachedOnly?Promise.resolve({ok:true,data:{environment:'REAL',symbol:'BTCUSDT',executions:[{id:'entry',symbol:'BTCUSDT',side:'SELL',price:80,time:101000},{id:'exit',symbol:'BTCUSDT',side:'BUY',price:75,time:105000}]}}):new Promise(()=>{}))};
 try{await act(async()=>root.render(<ExecutionMarkers api={api} symbol="BTCUSDT" real candles={[{time:100},{time:110}]}/>));
 act(()=>frame(200));expect(host.querySelectorAll('path')).toHaveLength(2);
 expect(host.querySelectorAll('path')[1].getAttribute('transform')).toBe('translate(50,75)');
 broken=true;act(()=>frame(400));broken=false;act(()=>frame(600));expect(host.querySelectorAll('path')).toHaveLength(2);
 }finally{act(()=>root.unmount());delete window.binanceDemo;global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;}
});
