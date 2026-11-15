import React from 'react';
import {createRoot} from 'react-dom/client';
import {act,Simulate} from 'react-dom/test-utils';
import IndicatorPresets from './IndicatorPresets';
let root,host,api,onLoad;
const filters={version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'}};
const saved={id:'one',name:'Rápido',filters};
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
beforeEach(()=>{host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);onLoad=jest.fn();api={indicatorPresets:jest.fn().mockResolvedValue([]),saveIndicatorPreset:jest.fn().mockResolvedValue(saved),indicatorPreset:jest.fn().mockResolvedValue(saved),deleteIndicatorPreset:jest.fn().mockResolvedValue(true)};window.futuraBacktest=api;});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();delete window.futuraBacktest;});
const render=async disabled=>act(async()=>root.render(<IndicatorPresets filters={filters} onLoad={onLoad} disabled={disabled}/>));
const name=async text=>act(async()=>Simulate.change(host.querySelector('input'),{target:{value:text}}));
const save=async()=>{await name('Rápido');await act(async()=>button('Guardar combinación').click());};
test('explicit save snapshots only filters; load is separate; delete requires confirmation and leaves form untouched',async()=>{
 await render();await save();expect(api.saveIndicatorPreset).toHaveBeenCalledWith({name:'Rápido',filters});expect(onLoad).not.toHaveBeenCalled();
 await act(async()=>button('Cargar combinación').click());expect(onLoad).toHaveBeenCalledWith(filters);
 await act(async()=>button('Eliminar combinación').click());expect(api.deleteIndicatorPreset).not.toHaveBeenCalled();await act(async()=>button('Cancelar').click());
 await act(async()=>button('Eliminar combinación').click());await act(async()=>button('Eliminar').click());expect(api.deleteIndicatorPreset).toHaveBeenCalledWith('one');expect(onLoad).toHaveBeenCalledTimes(1);
});
test('failed save or load preserves current form and exposes error',async()=>{
 await render();api.saveIndicatorPreset.mockRejectedValueOnce(Error('Disk full'));await save();expect(host.textContent).toContain('Disk full');expect(onLoad).not.toHaveBeenCalled();
 await save();api.indicatorPreset.mockRejectedValueOnce(Error('No disponible'));await act(async()=>button('Cargar combinación').click());expect(host.textContent).toContain('No disponible');expect(onLoad).not.toHaveBeenCalled();
});
test('disabled controls do not mutate presets and a late load after unmount cannot change parent state',async()=>{
 await render(true);expect(button('Guardar combinación').disabled).toBe(true);await render(false);await save();
 let resolve;api.indicatorPreset.mockImplementation(()=>new Promise(r=>{resolve=r;}));await act(async()=>button('Cargar combinación').click());
 await act(async()=>root.render(null));await act(async()=>resolve(saved));expect(onLoad).not.toHaveBeenCalled();
});
