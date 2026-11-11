import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import Trading from './Trading';
let mockMounts=0,mockUnmounts=0;
jest.mock('./CandleChart',()=>function Chart(){require('react').useEffect(()=>{mockMounts++;return()=>mockUnmounts++;},[]);return <div data-chart>Chart</div>;});
jest.mock('./ActivityPanel',()=>()=> <div data-activity>Posiciones de prueba</div>);
jest.mock('./News',()=>({NewsTicker:()=>null}));jest.mock('./MissedAlerts',()=>({AutomaticNotice:()=>null}));
jest.mock('../context/MarketContext',()=>({useMarket:()=>({market:{},history:{},alerts:[],status:'connected'})}));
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
