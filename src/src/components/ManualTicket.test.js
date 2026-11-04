import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ManualTicket from './ManualTicket';
const mockOpen = jest.fn();
jest.mock('../context/TradingContext', () => ({ useTrading: () => ({ settings: { mode: 'SIMULATION', simulationFeePercent: .05, gridOrders: 29 }, availableSimulationMargin: 500, openSimulation: mockOpen }) }));
jest.mock('./ContractReview', () => () => null);
let host, root;
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); mockOpen.mockClear(); host=document.createElement('div'); document.body.appendChild(host); root=createRoot(host); act(()=>root.render(<ManualTicket symbol="BTCUSDT" price={100} />)); });
afterEach(()=>{ act(()=>root.unmount());host.remove(); });
function field(label) { const element=[...host.querySelectorAll('label')].find(e=>e.textContent===label);return document.getElementById(element.htmlFor); }
test('guardado no ejecuta; borrador y plantilla sobreviven sin tomar ajustes automáticos', () => {
  act(()=>Simulate.change(host.querySelector('.MuiSelect-nativeInput'),{target:{value:'GRID'}}));
  const input=field('Importe USDT'); act(()=>Simulate.focus(input));act(()=>Simulate.change(input,{target:{value:'20'}}));act(()=>Simulate.blur(input,{target:{value:'20'}}));
  const name=field('Nombre');act(()=>Simulate.change(name,{target:{value:'Manual A'}}));
  act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Guardar plantilla Grid').click());
  expect(mockOpen).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem('fs-manual-presets-v1'))[0].draft.amount).toBe(20);
  act(()=>root.unmount());root=createRoot(host);act(()=>root.render(<ManualTicket symbol="ETHUSDT" price={100} />));
  expect(field('Importe USDT').value).toBe('20');
  act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());
  expect(mockOpen).toHaveBeenCalledWith('LONG','ETHUSDT','MANUAL',expect.objectContaining({amount:20,amountUnit:'MARGIN',manualSettings:expect.objectContaining({gridEnabled:true,gridOrders:6})}));
});
