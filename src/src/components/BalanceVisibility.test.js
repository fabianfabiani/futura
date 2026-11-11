import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import SensitiveAmount,{BalanceEye} from './BalanceVisibility';
test('one eye masks all account totals without changing values or hiding operation results',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 act(()=>root.render(<><BalanceEye/><span data-balance><SensitiveAmount value={8990.31} integer/></span><span data-available><SensitiveAmount value={7520.11}/></span><span data-pnl>+25,32 USDT</span></>));
 expect(host.querySelector('[data-balance]').textContent).toBe('8.990');act(()=>host.querySelector('button').click());expect(host.querySelector('[data-balance]').textContent).toBe('••••');expect(host.querySelector('[data-available]').textContent).toBe('••••');expect(host.querySelector('[data-pnl]').textContent).toBe('+25,32 USDT');expect(host.innerHTML).not.toContain('8990');act(()=>host.querySelector('button').click());expect(host.querySelector('[data-available]').textContent).toBe('7.520,11');act(()=>root.unmount());host.remove();
});
