import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Settings from './Settings';
const mockSave = jest.fn(), mockToggle = jest.fn(), mockDelete = jest.fn(), mockSettings = jest.fn();
const mockTestSound=jest.fn().mockResolvedValue(true);
jest.mock('../context/MarketContext', () => ({ useMarket: () => ({
  settings: { threshold: 3, windowMinutes: 30, minPrice: 0, minVolume: 0, whitelist: '', soundVolume: 70 },
  profiles: [{ id: 'one', name: 'Alerta 1', threshold: 3, windowMinutes: 30, minPrice: 0, minVolume: 0, whitelist: '', direction: 'UP', enabled: true }],
  setSettings: mockSettings, saveProfile: mockSave, toggleProfile: mockToggle, deleteProfile: mockDelete, testSound: mockTestSound
}) }));
test('explicit voice or sound choice is previewed and saved per alert without changing its rule',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 try{
  act(()=>root.render(<Settings/>));
  const selector=[...host.querySelectorAll('select')].find(s=>s.querySelector('option[value="VOICE"]')),button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent===text);
  expect(selector.value).toBe('VOICE');
  act(()=>{selector.value='SOUND';selector.dispatchEvent(new Event('change',{bubbles:true}));});
  await act(async()=>button('Probar SHORT').click());
  expect(mockTestSound).toHaveBeenLastCalledWith('SHORT',expect.objectContaining({voiceEnabled:false,direction:'UP',threshold:3}));
  act(()=>button('Guardar cambios').click());
  expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({voiceEnabled:false,direction:'UP',threshold:3}),'one');
  act(()=>{selector.value='VOICE';selector.dispatchEvent(new Event('change',{bubbles:true}));});
  await act(async()=>button('Probar LONG').click());
  expect(mockTestSound).toHaveBeenLastCalledWith('LONG',expect.objectContaining({voiceEnabled:true}));
  act(()=>{selector.value='FEMALE';selector.dispatchEvent(new Event('change',{bubbles:true}));});
  await act(async()=>button('Probar SHORT').click());
  expect(mockTestSound).toHaveBeenLastCalledWith('SHORT',expect.objectContaining({voiceEnabled:true,voiceStyle:'female'}));
  act(()=>button('Guardar cambios').click());expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({voiceStyle:'female',direction:'UP',threshold:3}),'one');
 }finally{act(()=>root.unmount());mockSave.mockClear();}
});
test('one editor saves a named rule and separate controls toggle or delete it', () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'), root = createRoot(host);
  act(() => root.render(<Settings />));
  const button = text => [...host.querySelectorAll('button')].find(b => b.textContent === text);
  expect(mockSave).not.toHaveBeenCalled();
  act(() => [...host.querySelectorAll('input[type="checkbox"]')].find(e => e.closest('label')?.textContent.includes('Activar sonidos')).click());
  expect(mockSettings).not.toHaveBeenCalled();
  act(() => button('Guardar cambios').click());
  expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({ direction: 'UP', threshold: 3, soundEnabled: false }), 'one');
  act(() => button('Nueva alerta').click());
  act(() => button('Guardar alerta').click());
  expect(mockSave).toHaveBeenLastCalledWith(expect.any(Object), null);
  act(() => host.querySelector('[aria-label="Activar Alerta 1"]').click());
  expect(mockToggle).toHaveBeenCalledWith('one');
  act(() => button('Eliminar').click());
  expect(mockDelete).toHaveBeenCalledWith('one');
  act(() => root.unmount());
});

test('volume editor converts 50 million to the existing USDT storage unit', () => {
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 act(()=>root.render(<Settings/>));
 const input=[...host.querySelectorAll('input')].find(e=>e.labels?.[0]?.textContent==='Volumen mínimo 24 h (millones USDT)');
 act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'50');input.dispatchEvent(new Event('input',{bubbles:true}));});
 act(()=>input.dispatchEvent(new FocusEvent('focusout',{bubbles:true})));
 act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Guardar cambios').click());
 expect(mockSave).toHaveBeenLastCalledWith(expect.objectContaining({minVolume:50000000}),'one');
 act(()=>root.unmount());host.remove();
});

test('Momentum preset, range errors and related limits are shown on the affected inputs',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 mockSave.mockClear();
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const field=name=>[...host.querySelectorAll('input')].find(e=>e.labels?.[0]?.textContent===name);
 const click=name=>act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent===name).click());
 const change=(input,value,blur=true)=>{
  act(()=>input.focus());
  act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
  if(blur)act(()=>input.blur());
 };
 try{
  act(()=>root.render(<Settings/>));
  click('Nueva alerta');
  const select=[...host.querySelectorAll('select')].find(s=>s.querySelector('option[value="MOMENTUM"]'));
  act(()=>{select.value='MOMENTUM';select.dispatchEvent(new Event('change',{bubbles:true}));});
  const expiry=field('Vigencia de la señal (s)'),max=field('Vol. máx. 24 h (M USDT)');
  expect(expiry.value).toBe('8');
  expect(max.value).toBe('15');
  change(expiry,'20',false);
  click('Guardar alerta');
  expect(mockSave).not.toHaveBeenCalled();
  expect(expiry.getAttribute('aria-invalid')).toBe('true');
  expect(host.textContent).toContain('1 a 15');
  await act(async()=>{await new Promise(resolve=>requestAnimationFrame(resolve));});
  expect(document.activeElement).toBe(expiry);
  change(expiry,'8');
  change(max,'9');
  click('Guardar alerta');
  expect(mockSave).not.toHaveBeenCalled();
  expect(max.getAttribute('aria-invalid')).toBe('true');
  expect(host.textContent).toContain('10 M USDT');
  change(max,'15',false);
  click('Guardar alerta');
  expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({
   entryLogic:'MOMENTUM',direction:'UP',threshold:10,windowMinutes:5,minPrice:0.001,
   minVolume:10000000,maxVolume:15000000,rvol:2,buyShare:55,slippage:0.5,breakout:true
  }),null);
 }finally{act(()=>root.unmount());host.remove();}
});
