import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import OperationsSettings from './OperationsSettings';
import { DEFAULT_TRADING_SETTINGS } from '../services/gridMath';
let mockSettings;
const mockSave = jest.fn();
jest.mock('../context/TradingContext', () => ({ useTrading: () => ({ settings: mockSettings, setSettings: mockSave, selectedSymbol: 'BTCUSDT', availableSimulationMargin: 450, simulationBalance: 500 }) }));
jest.mock('../context/MarketContext', () => ({ useMarket: () => ({ market: {} }) }));
let host, root;
function field(label) { const el = [...host.querySelectorAll('label')].find(e => e.textContent === label); return document.getElementById(el.htmlFor); }
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); mockSave.mockClear(); mockSettings = { ...DEFAULT_TRADING_SETTINGS, simulatedBalance: 500 }; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); jest.useRealTimers(); });
test('REAL never displays the simulation balance and SIM remains editable', () => {
  mockSettings.mode = 'REAL'; act(() => root.render(<OperationsSettings />));
  expect(field('Saldo (USDT)').value).toBe('');
  expect(field('Saldo (USDT)').readOnly).toBe(true);
  expect(host.textContent).toContain('Esperando saldo de Binance');
  expect(host.textContent).not.toContain('Comisión estimada SIM');
  mockSettings = { ...mockSettings, mode: 'SIMULATION' }; act(() => root.render(<OperationsSettings />));
  expect(field('Saldo (USDT)').value).toBe('500');
  expect(field('Saldo (USDT)').readOnly).toBe(false);
});
test('a committed setting shows Guardado for three seconds', () => {
  act(() => root.render(<OperationsSettings />));
  const input = field('First price (%)');
  act(() => Simulate.focus(input));
  act(() => Simulate.change(input, { target: { value: '0.3' } }));
  act(() => Simulate.blur(input, { target: { value: '0.3' } }));
  expect(mockSave).toHaveBeenCalled();
  expect(document.body.textContent).toContain('Guardado');
  act(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  expect(document.body.textContent).toContain('Guardado');
  act(() => jest.advanceTimersByTime(2900));
  expect(document.body.textContent).toContain('Guardado');
  act(() => jest.advanceTimersByTime(500));
  expect(document.body.textContent).not.toContain('Guardado');
});

test('close notice is exclusive and Binance connection stays expanded',()=>{
 mockSettings.mode='REAL';mockSettings.closeSoundEnabled=true;mockSettings.closeVoiceEnabled=true;act(()=>root.render(<OperationsSettings/>));
 const select=field('Aviso de cierre');expect(select.textContent).toContain('Dalia: par cerrado');
 const choose=value=>{act(()=>Simulate.mouseDown(select,{button:0}));act(()=>document.querySelector(`[role="option"][data-value="${value}"]`).click());};
 choose('SOUND');expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({closeSoundEnabled:true,closeVoiceEnabled:false}));
 choose('OFF');expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({closeSoundEnabled:false,closeVoiceEnabled:false}));
 expect(host.textContent).toContain('Conexión Binance');expect(host.querySelector('details')).toBe(null);
});


test('fixed separation can be erased and replaced without restoring 1 or dropping the decimal',()=>{
 mockSettings.sizeUnit='MARGIN_USDT';mockSettings.gridStepPercent=1;act(()=>root.render(<OperationsSettings/>));const input=field('Separación fija %');
 act(()=>Simulate.focus(input));
 for(const value of ['', '2', '2,', '2,7']){act(()=>Simulate.change(input,{target:{value}}));expect(input.value).toBe(value);expect(mockSave).not.toHaveBeenCalled();}
 act(()=>Simulate.blur(input,{target:{value:'2,7'}}));expect(mockSave).toHaveBeenLastCalledWith({...mockSettings,gridStepPercent:'2.7'});
 mockSave.mockClear();act(()=>Simulate.focus(input));act(()=>Simulate.change(input,{target:{value:''}}));act(()=>Simulate.blur(input,{target:{value:''}}));expect(input.value).toBe('');expect(mockSave).not.toHaveBeenCalled();
 act(()=>Simulate.change(input,{target:{value:'3.5'}}));act(()=>Simulate.keyDown(input,{key:'Enter'}));expect(mockSave).toHaveBeenLastCalledWith({...mockSettings,gridStepPercent:'3.5'});
});
