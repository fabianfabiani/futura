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
