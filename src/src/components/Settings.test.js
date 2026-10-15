import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Settings from './Settings';
const mockSave = jest.fn(), mockToggle = jest.fn(), mockDelete = jest.fn(), mockSettings = jest.fn();
jest.mock('../context/MarketContext', () => ({ useMarket: () => ({
  settings: { threshold: 3, windowMinutes: 30, minPrice: 0, minVolume: 0, whitelist: '', soundVolume: 70 },
  profiles: [{ id: 'one', name: 'Alerta 1', threshold: 3, windowMinutes: 30, minPrice: 0, minVolume: 0, whitelist: '', direction: 'UP', enabled: true }],
  setSettings: mockSettings, saveProfile: mockSave, toggleProfile: mockToggle, deleteProfile: mockDelete, testSound: jest.fn()
}) }));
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
