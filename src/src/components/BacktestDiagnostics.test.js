import React from 'react';
import {createRoot} from 'react-dom/client';
import {act} from 'react-dom/test-utils';
import BacktestDiagnostics,{PathDiagnostics} from './BacktestDiagnostics';
let root,host;
beforeEach(()=>{host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(()=>{act(()=>root.unmount());host.remove();});
const bucket={trades:2,wins:1,losses:1,breakeven:0,gains:10,lossAmount:4,net:6};
const metrics={scenario:'OHLC',diagnostics:{total:bucket,bySide:{LONG:bucket},byReason:{SL:{...bucket,wins:0,trades:1,gains:0,net:-4}},byLevel:{3:bucket}},openPositions:1,unrealizedPnl:-7,maxDrawdownPercent:2};
test('shows closed net gains and losses, stop losses, side and deepest grid separately from floating PnL',()=>{
 act(()=>root.render(<BacktestDiagnostics metrics={metrics}/>));
 for(const text of ['10,00','4,00','6,00','Stop Loss','LONG','Máximo alcanzado: G3','-7,00','excluido de los cierres'])expect(host.textContent).toContain(text);
 expect(host.querySelectorAll('tbody tr')).toHaveLength(4);
});
test('old saved results are not misrepresented as zero losses',()=>{
 act(()=>root.render(<BacktestDiagnostics metrics={{net:10}}/>));
 expect(host.textContent).toContain('resultado anterior');expect(host.querySelector('table')).toBeNull();
});
test('alternative candle paths remain separate and are not summed',()=>{
 act(()=>root.render(<PathDiagnostics title="Validación" summary={{paths:[metrics,{...metrics,scenario:'OLHC'}]}}/>));
 expect([...host.querySelectorAll('summary')].map(e=>e.textContent)).toEqual(['Validación · OHLC','Validación · OLHC']);
});
