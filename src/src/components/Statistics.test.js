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
