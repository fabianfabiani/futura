import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import Alerts from './Alerts';
const mockSelect = jest.fn();
const mockClear=jest.fn();
jest.mock('../context/VolatilityWatchContext',()=>({useVolatilityWatch:()=>({history:[1,2,3].map(level=>({id:'v'+level,level,symbol:'BTCUSDT',type:'SHORT',kind:'INFORMATION_ONLY',direction:'up',timestamp:level,change:level*50})),clearHistory:mockClear})}));
jest.mock('../context/TradingContext', () => ({useTrading:()=>({setSelectedSymbol:mockSelect})}));
jest.mock('../context/MarketContext', () => ({useMarket:()=>({alerts:[{id:'a',symbol:'ETHUSDT',type:'LONG',timestamp:0,change:3,volume24h:50000000}],profiles:[]})}));
function Path() { return <div data-path>{useLocation().pathname}</div>; }
test('alert pair selects chart and navigates to Operar without an order action', () => {
 global.IS_REACT_ACT_ENVIRONMENT=true; const host=document.createElement('div'),root=createRoot(host);
 act(()=>root.render(<MemoryRouter initialEntries={['/alerts']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Alerts/><Path/></MemoryRouter>));
 expect(host.textContent).toContain('Alta volatilidad · Nivel 1');expect(host.textContent).toContain('Alta volatilidad · Nivel 2');expect(host.textContent).toContain('Alta volatilidad · Nivel 3');expect(host.textContent).toContain('Informativa · Subida');
 act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='ETHUSDT').click());
 expect(mockSelect).toHaveBeenCalledWith('ETHUSDT'); expect(host.querySelector('[data-path]').textContent).toBe('/');
 act(()=>root.unmount());
});
