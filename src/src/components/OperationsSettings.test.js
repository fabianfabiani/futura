import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import {MemoryRouter,Link,useLocation} from 'react-router-dom';
import OperationsSettings from './OperationsSettings';
import { DEFAULT_TRADING_SETTINGS } from '../services/gridMath';
let mockSettings,mockProfiles=[];
const mockNewsSave=jest.fn();let mockNews=null;
jest.mock('../context/NewsContext',()=>({useNews:()=>mockNews}));
const mockSave = jest.fn();
jest.mock('../context/TradingContext', () => ({ useTrading: () => ({ settings: mockSettings, setSettings: mockSave, selectedSymbol: 'BTCUSDT', availableSimulationMargin: 450, simulationBalance: 500 }) }));
jest.mock('../context/MarketContext', () => ({ useMarket: () => ({ market: {}, profiles:mockProfiles }) }));
let host, root;
function field(label) { const el = [...host.querySelectorAll('label')].find(e => e.textContent === label); return document.getElementById(el.htmlFor); }
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); mockSave.mockClear(); mockNews=null;mockNewsSave.mockClear(); mockSettings = { ...DEFAULT_TRADING_SETTINGS, simulatedBalance: 500 }; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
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

function button(text){return [...host.querySelectorAll('button')].find(b=>b.textContent===text);}
function edit(label,value){const el=field(label);act(()=>Simulate.focus(el));act(()=>Simulate.change(el,{target:{value}}));act(()=>Simulate.blur(el,{target:{value}}));return el;}
test('draft stays private across sections until explicit save',async()=>{
 mockSettings.slPercent=60;act(()=>root.render(<OperationsSettings/>));
 edit('Primera entrada (%)','0,3');expect(mockSave).not.toHaveBeenCalled();
 act(()=>button('Sonidos').click());act(()=>button('Estrategia').click());expect(field('Primera entrada (%)').value).toBe('0.3');
 await act(async()=>button('GUARDAR').click());expect(mockSave).toHaveBeenCalledTimes(1);expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({firstPricePercent:.3}));expect(document.body.textContent).toContain('Configuración guardada');
});
test('invalid numeric draft cannot save stale previous value',async()=>{
 mockSettings.slPercent=60;act(()=>root.render(<OperationsSettings/>));edit('Separación fija %','');await act(async()=>button('GUARDAR').click());expect(mockSave).not.toHaveBeenCalled();expect(host.textContent).toContain('Revisá los campos numéricos');
});
test('incompatible grid stays pending and does not reach engine',async()=>{
 act(()=>root.render(<OperationsSettings/>));edit('Separación fija %','27');await act(async()=>button('GUARDAR').click());expect(mockSave).not.toHaveBeenCalled();expect(host.textContent).toContain('distancia acumulada');
});
test('failure remains visible and does not clear pending changes',async()=>{
 mockSettings.slPercent=60;mockSave.mockImplementationOnce(()=>{throw Error('Disco lleno');});act(()=>root.render(<OperationsSettings/>));edit('Primera entrada (%)','0,2');await act(async()=>button('GUARDAR').click());expect(host.textContent).toContain('Disco lleno');expect(host.textContent).toContain('Cambios sin guardar');
});
test('saving draft merges concurrent runtime settings instead of overwriting mode or automatic',async()=>{
 mockSettings.slPercent=60;act(()=>root.render(<OperationsSettings/>));edit('Primera entrada (%)','0,2');mockSettings={...mockSettings,autoByAlerts:true};act(()=>root.render(<OperationsSettings/>));await act(async()=>button('GUARDAR').click());expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({autoByAlerts:true,firstPricePercent:.2}));
});

test('navigation offers cancel, discard and save without losing draft',async()=>{
 mockSettings.slPercent=60;
 function Harness(){const location=useLocation();return <><Link to="/help">Ayuda de prueba</Link><span data-path>{location.pathname}</span><OperationsSettings active={location.pathname==='/operation-settings'}/></>;}
 act(()=>root.render(<MemoryRouter initialEntries={['/operation-settings']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Harness/></MemoryRouter>));
 edit('Primera entrada (%)','0,2');act(()=>host.querySelector('a').click());expect(host.querySelector('[data-path]').textContent).toBe('/operation-settings');
 const dialogButton=text=>[...document.querySelector('[role="dialog"]').querySelectorAll('button')].find(b=>b.textContent===text);
 act(()=>dialogButton('Cancelar').click());expect(field('Primera entrada (%)').value).toBe('0.2');expect(mockSave).not.toHaveBeenCalled();
 act(()=>host.querySelector('a').click());act(()=>dialogButton('Descartar').click());expect(host.querySelector('[data-path]').textContent).toBe('/help');expect(mockSave).not.toHaveBeenCalled();
});

test('news changes stay in draft through internal tabs and persist only with GUARDAR',async()=>{
 mockSettings.slPercent=60;mockNews={settings:{enabled:true,crypto:true,fed:true,minutes:15,voice:'off',volume:65,voiceProfile:'dalia'},setSettings:mockNewsSave};
 act(()=>root.render(<OperationsSettings/>));act(()=>button('Sonidos').click());const toggle=[...host.querySelectorAll('label')].find(l=>l.textContent==='Mostrar noticias').querySelector('input');act(()=>toggle.click());expect(mockNewsSave).not.toHaveBeenCalled();act(()=>button('Estrategia').click());act(()=>button('Sonidos').click());expect(toggle.checked).toBe(false);await act(async()=>button('GUARDAR').click());expect(mockNewsSave).toHaveBeenCalledWith(expect.objectContaining({enabled:false}));
});

test('credentials stay in memory until the shared save button is pressed',async()=>{
 mockSettings.mode='REAL';mockSettings.slPercent=60;
 const saveCredentials=jest.fn(async()=>({ok:true,data:{}}));window.binanceDemo={credentialStatus:async()=>({ok:true,data:{saved:false,protectedStorage:true,environment:'REAL'}}),saveCredentials};
 await act(async()=>root.render(<OperationsSettings/>));act(()=>button('Conexión y diagnóstico').click());
 act(()=>Simulate.change(field('API Key'),{target:{value:'test-key'}}));act(()=>Simulate.change(field('API Secret'),{target:{value:'test-secret'}}));expect(saveCredentials).not.toHaveBeenCalled();expect(mockSave).not.toHaveBeenCalled();
 act(()=>button('Sonidos').click());await act(async()=>button('GUARDAR').click());expect(saveCredentials).toHaveBeenCalledTimes(1);expect(mockSave).toHaveBeenCalledTimes(1);delete window.binanceDemo;
});

test('one volume remains a private draft until Save and preserves unrelated volumes',async()=>{mockSettings.alertVolume=40;mockSettings.slPercent=60;act(()=>root.render(<OperationsSettings/>));act(()=>button('Sonidos').click());const slider=host.querySelector('input[aria-label="Volumen general de alertas"]');act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'25');slider.dispatchEvent(new Event('change',{bubbles:true}));});expect(mockSave).not.toHaveBeenCalled();act(()=>button('Estrategia').click());act(()=>button('Sonidos').click());expect(host.querySelector('input[aria-label="Volumen general de alertas"]').value).toBe('25');await act(async()=>button('GUARDAR').click());expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({alertVolume:25}));});
test('Momentum selector isolates edited budget and does not alter global settings',async()=>{
 mockSettings={...mockSettings,mode:'REAL',gridEnabled:false};
 mockProfiles=[{id:'a2',name:'Alerta 2',entryLogic:'MOMENTUM'}];
 try{
 act(()=>root.render(<OperationsSettings/>));
 const select=host.querySelector('[role="combobox"]');
 act(()=>Simulate.mouseDown(select,{button:0}));
 act(()=>[...document.querySelectorAll('[role="option"]')].find(o=>o.textContent.includes('Alerta 2')).click());
 act(()=>[...host.querySelectorAll('label')].find(l=>l.textContent==='Estrategia propia').querySelector('input').click());
 edit('Disponible / operación (%)','1.25');
 await act(async()=>button('GUARDAR').click());
 expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({leverage:10,strategyOverrides:{a2:expect.objectContaining({kind:'MOMENTUM',walletPercent:1.25,gridEnabled:false,leverage:1,blockAfterClose:true})}}));
 }finally{mockProfiles=[];}
});
