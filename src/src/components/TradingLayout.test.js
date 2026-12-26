import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import Trading from './Trading';
let mockMarket={},mockHistory={};
let mockMounts=0,mockUnmounts=0;
jest.mock('./CandleChart',()=>function Chart(){require('react').useEffect(()=>{mockMounts++;return()=>mockUnmounts++;},[]);return <div data-chart>Chart</div>;});
jest.mock('./ActivityPanel',()=>()=> <div data-activity>Posiciones de prueba</div>);
jest.mock('./News',()=>({NewsTicker:()=>null}));jest.mock('./MissedAlerts',()=>({AutomaticNotice:()=>null}));
jest.mock('../context/MarketContext',()=>({useMarket:()=>({market:mockMarket,history:mockHistory,alerts:[],status:'connected'})}));
jest.mock('../context/TradingContext',()=>({useTrading:()=>({settings:{},positions:[],closedPositions:[],markPrices:{}})}));
test('hiding panels retains chart and entire order panel without remounting',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const engine={mode:'REAL',selectedSymbol:'BTCUSDT',positions:[],account:{},capabilities:{},actions:{},selectSymbol:()=>{}};
 act(()=>root.render(<Trading engine={engine} orderPanel={<button data-order>LONG</button>}/>));
 const chart=host.querySelector('[data-chart]'),ticket=host.querySelector('[data-order]');
 const click=text=>act(()=>[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===text).click());
 click('Ocultar mercado');click('Ocultar órdenes');click('Ocultar posiciones');
 expect(ticket.closest('[aria-hidden="true"]')).not.toBeNull();expect(host.querySelector('[data-activity]').closest('[aria-hidden="true"]')).not.toBeNull();expect(host.querySelector('[data-chart]')).toBe(chart);expect(mockMounts).toBe(1);expect(mockUnmounts).toBe(0);
 click('Mostrar órdenes');click('Mostrar mercado');click('Mostrar posiciones');expect(ticket.closest('[aria-hidden="true"]')).toBeNull();expect(mockMounts).toBe(1);act(()=>root.unmount());host.remove();
});
test('seven scanner periods use the corresponding rolling references and omit missing rows',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 try{
  mockMarket={BTCUSDT:{symbol:'BTCUSDT',price:100,change24h:4}};
  mockHistory={BTCUSDT:{h48:80,h72:50,h96:25,at:Date.now()}};
  const engine={mode:'REAL',selectedSymbol:'BTCUSDT',positions:[],account:{},capabilities:{},actions:{},selectSymbol:()=>{}};
  act(()=>root.render(<Trading engine={engine} orderPanel={<button data-order>LONG</button>}/>));
  const tabs=[...host.querySelectorAll('[aria-label="Período del scanner"] button')];
  expect(tabs.map(b=>b.textContent)).toEqual(['1h','4h','12h','1d','2d','3d','4d']);
  for(const [i,value] of [[3,'+4.00%'],[4,'+25.00%'],[5,'+100.00%'],[6,'+300.00%']]){
   act(()=>tabs[i].click());expect(host.textContent).toContain(value);
  }
  act(()=>tabs[0].click());expect(host.textContent).not.toContain('+300.00%');
 }finally{mockMarket={};mockHistory={};act(()=>root.unmount());host.remove();}
});
