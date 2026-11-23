import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import BacktestSummary from './BacktestSummary';
test('summary shows selected scenario total equity result over initial capital and reserved dates',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 act(()=>root.render(<BacktestSummary config={{capital:1000,budget:10,budgetMode:'PERCENT',start:'2025-10-01',end:'2025-12-31'}} reserved run={{regime:'BOTH',scenario:'OLHC',metrics:{net:50,totalNet:35.8}}}/>));
 expect(host.textContent).toContain('35,8 USDT');expect(host.textContent).toContain('3,58%');expect(host.textContent).toContain('10%');expect(host.textContent).toContain('Prueba final reservada · OLHC');expect(host.textContent).toContain('2025-10-01 → 2025-12-31');act(()=>root.unmount());
});
