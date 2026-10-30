import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import Backtesting from './Backtesting';
jest.mock('./BacktestCharts',()=>()=>null);
let host,root;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);window.futuraBacktest={catalog:jest.fn().mockResolvedValue({symbols:[{symbol:'BTCUSDT'}],note:'Candidatos'}),profiles:jest.fn().mockResolvedValue([]),results:jest.fn().mockResolvedValue([]),state:jest.fn().mockResolvedValue({status:'IDLE'}),start:jest.fn().mockResolvedValue({status:'RUNNING',message:'Descargando'}),cancel:jest.fn().mockResolvedValue({status:'CANCELED',message:'Cancelado'})};});
afterEach(()=>{act(()=>root.unmount());host.remove();delete window.futuraBacktest;});
const render=async()=>act(async()=>root.render(<MemoryRouter><Backtesting/></MemoryRouter>));
const manual=async()=>act(async()=>button('2. Prueba manual').click());
const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent===text);
test('starts a research job once and allows cancel without trading IPC',async()=>{await render();await manual();await act(async()=>{button('Hacer backtesting').click();button('Hacer backtesting').click();});expect(window.futuraBacktest.start).toHaveBeenCalledTimes(1);expect(window.futuraBacktest.start.mock.calls[0][0].budget).toBe(50);expect(button('Hacer backtesting').disabled).toBe(true);await act(async()=>button('Cancelar prueba').click());expect(window.futuraBacktest.cancel).toHaveBeenCalledTimes(1);expect(host.textContent).toContain('Cancelado');});
test('restores running job after navigation and exposes backend failure',async()=>{window.futuraBacktest.state.mockResolvedValue({status:'RUNNING',message:'Caché verificado'});await render();await manual();expect(button('Hacer backtesting').disabled).toBe(true);expect(button('Cancelar prueba').disabled).toBe(false);expect(host.textContent).toContain('Caché verificado');});
test('download start failure stays visible and does not claim a completed test',async()=>{window.futuraBacktest.start.mockRejectedValue(Error('Archivo no disponible'));await render();await manual();await act(async()=>button('Hacer backtesting').click());expect(host.textContent).toContain('Archivo no disponible');expect(button('Hacer backtesting').disabled).toBe(false);});
test('saved research remains accessible when public catalog is unavailable',async()=>{window.futuraBacktest.catalog.mockRejectedValue(Error('Catálogo no disponible'));window.futuraBacktest.results.mockResolvedValue([{id:'saved',symbol:'ETHUSDT',start:'2025-01-01',end:'2025-01-02',mode:'FAST',createdAt:1}]);await render();expect(host.textContent).toContain('Catálogo no disponible');expect(window.futuraBacktest.results).toHaveBeenCalledTimes(1);await manual();expect(button('Hacer backtesting').disabled).toBe(false);});
test('FAST and inactive grid/trailing disable only unused fields and retain draft values',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({mode:'FAST',orders:1,trailing:0,slowHours:7,step:2.4,factor:1.8,callback:.15}));
 await render();await manual();
 for(const key of ['slowHours','step','factor','callback'])expect(host.querySelector(`input[name="${key}"]`).disabled).toBe(true);
 for(const key of ['fastHours','sl','tp','maxHours'])expect(host.querySelector(`input[name="${key}"]`).disabled).toBe(false);
 expect(host.querySelector('input[name="slowHours"]').value).toBe('7');
 expect(JSON.parse(localStorage.getItem('fs-backtest-draft-v1')).callback).toBe(.15);
 // Switching regime re-enables the stored slow window, without clearing it.
 await act(async()=>button('1. Datos comunes').click());
 const select=host.querySelector('[role="combobox"][aria-haspopup="listbox"]');
 await act(async()=>select.dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
 const option=[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='Lento · LONG/SHORT');
 await act(async()=>option.click());await manual();
 expect(host.querySelector('input[name="slowHours"]').disabled).toBe(false);
 expect(host.querySelector('input[name="slowHours"]').value).toBe('7');
 expect(host.querySelector('input[name="fastHours"]').disabled).toBe(false);
});
test('volume displays millions while preserving absolute USDT in requests and saved drafts',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({minVolume:1000000000}));await render();await manual();
 const input=host.querySelector('input[name="minVolume"]');expect(input.value).toBe('1000');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'100');input.dispatchEvent(new Event('input',{bubbles:true}));});
 await manual();await act(async()=>button('Hacer backtesting').click());
 expect(window.futuraBacktest.start.mock.calls[0][0].minVolume).toBe(100000000);
 expect(JSON.parse(localStorage.getItem('fs-backtest-draft-v1')).minVolume).toBe(100000000);
});
test('robust search starts an isolated job with ranges and supports cancellation',async()=>{
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'RUNNING',message:'Ajuste 1/64'});
 await render();await act(async()=>button('Buscar configuraciones robustas').click());
 expect(host.textContent).toContain('prueba final en el último cuarto');
 await act(async()=>button('Iniciar búsqueda robusta').click());
 expect(window.futuraBacktest.optimize).toHaveBeenCalledTimes(1);
 const payload=window.futuraBacktest.optimize.mock.calls[0][0];expect(payload.search.autoLimit).toBe(true);expect(payload.search.ranges.orders.min).toBe(5);expect(payload.config.minVolume).toBe(100000000);
 expect(button('Iniciar búsqueda robusta').disabled).toBe(true);
 await act(async()=>button('Cancelar búsqueda').click());expect(window.futuraBacktest.cancel).toHaveBeenCalledTimes(1);
});
test('navigation restores both the active main tab and the search group after remount',async()=>{
 await render();await act(async()=>button('3. Búsqueda automática').click());await act(async()=>button('Salidas').click());
 await manual();await act(async()=>button('3. Búsqueda automática').click());expect(button('Salidas').getAttribute('aria-selected')).toBe('true');
 act(()=>root.unmount());root=createRoot(host);await render();
 expect(button('3. Búsqueda automática').getAttribute('aria-selected')).toBe('true');expect(button('Salidas').getAttribute('aria-selected')).toBe('true');
 expect(host.querySelector('[aria-label="TP % (0 apaga): step"]')).toBeNull();
});
test('BTC example fills shared data and automatic ranges without submitting or modifying trading',async()=>{
 window.futuraBacktest.optimize=jest.fn();await render();await act(async()=>button('Cargar ejemplo BTC para investigar').click());
 expect(host.querySelector('input[name="minVolume"]')).toBeNull();
 const c=JSON.parse(localStorage.getItem('fs-backtest-draft-v1'));expect(c.budget).toBe(100);expect(c.leverage).toBe(2);expect(c.surge).toBe(1);
 await act(async()=>button('3. Búsqueda automática').click());expect(host.textContent).toContain('180');expect(host.querySelector('[aria-label="Órdenes incluyendo G1: step"]')).toBeNull();await act(async()=>button('Entrada').click());expect(host.textContent).not.toContain('Valor fijo compartido');expect(host.textContent).toContain('No hay rangos seleccionados');
 expect(window.futuraBacktest.start).not.toHaveBeenCalled();expect(window.futuraBacktest.optimize).not.toHaveBeenCalled();
 expect(host.querySelector('[aria-label="Órdenes incluyendo G1: step"]')).toBeNull();
});
test('automatic search displays inclusive combination count rather than the old fixed budget',async()=>{
 localStorage.setItem('fs-backtest-search-v1',JSON.stringify({autoLimit:true,maxCandidates:64,minTrades:20,maxDrawdown:20,ranges:{orders:{enabled:true,min:2,max:5,step:1},factor:{enabled:true,min:1,max:3,step:1}}}));
 await render();await act(async()=>button('3. Búsqueda automática').click());
 expect(host.textContent).toContain('84 · Se examinarán hasta 84');
});


test('manual and automatic strategies are independent while capital remains shared across navigation',async()=>{
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'IDLE'});await render();
 expect(host.querySelector('input[name="orders"]')).toBeNull();expect(host.querySelector('input[name="moveMin"]')).toBeNull();
 const change=async(input,value)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
 await change(host.querySelector('input[name="budget"]'),'75');await manual();await change(host.querySelector('input[name="moveMin"]'),'2');
 await act(async()=>button('3. Búsqueda automática').click());await act(async()=>button('Entrada').click());
 const fixed=host.querySelector('[aria-label="Variación en 30 minutos %: fijo"]');expect(fixed.value).toBe('4');await change(fixed,'0.5');
 await act(async()=>button('Iniciar búsqueda robusta').click());const payload=window.futuraBacktest.optimize.mock.calls[0][0];expect(payload.config.moveMin).toBe(.5);expect(Number(payload.config.budget)).toBe(75);
 await manual();expect(host.querySelector('input[name="moveMin"]').value).toBe('2');
 act(()=>root.unmount());root=createRoot(host);await render();await act(async()=>button('3. Búsqueda automática').click());expect(host.querySelector('[aria-label="Variación en 30 minutos %: fijo"]').value).toBe('0.5');
});

test('new research payload uses threshold-only signals and ignores legacy hidden filters and steps',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({minPrice:500,cooldown:120,moveMax:.1}));
 localStorage.setItem('fs-backtest-search-v1',JSON.stringify({autoLimit:true,minTrades:20,maxDrawdown:20,ranges:{moveMin:{enabled:true,min:.3,max:.8,step:3},minPrice:{enabled:true,min:1,max:5,step:1},cooldown:{enabled:true,min:1,max:5,step:1},moveMax:{enabled:true,min:1,max:5,step:1}}}));
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'IDLE'});await render();await manual();
 expect(host.querySelector('input[name="minPrice"]')).toBeNull();expect(host.querySelector('input[name="cooldown"]')).toBeNull();expect(host.querySelector('input[name="moveMax"]')).toBeNull();
 await act(async()=>button('3. Búsqueda automática').click());expect(host.textContent).toContain('6 · Se examinarán hasta 6');
 await act(async()=>button('Iniciar búsqueda robusta').click());const payload=window.futuraBacktest.optimize.mock.calls[0][0];
 expect(payload.config).toMatchObject({minPrice:0,cooldown:0,thresholdOnly:true});expect(payload.search.ranges).toEqual({moveMin:{min:.3,max:.8,step:.1}});
});

test('range bounds remain editable and deselecting a window folds its fixed value without disabling the regime',async()=>{
 localStorage.setItem('fs-backtest-search-v1',JSON.stringify({autoLimit:true,minTrades:20,maxDrawdown:20,ranges:{fastHours:{enabled:true,min:1,max:3,step:1},slowHours:{enabled:true,min:4,max:6,step:1}}}));
 await render();await act(async()=>button('3. Búsqueda automática').click());await act(async()=>button('Ventanas').click());
 const input=host.querySelector('[aria-label="Ventana rápida h · SHORT: min"]');expect(input.value).toBe('1');
 const row=input.parentElement.parentElement.previousElementSibling;await act(async()=>row.querySelector('input[type="checkbox"]').click());
 expect(host.querySelector('[aria-label="Ventana rápida h · SHORT: min"]')).toBeNull();
 const fixed=host.querySelector('[aria-label="Ventana rápida h · SHORT: fijo"]');expect(fixed.closest('details').open).toBe(false);expect(fixed.value).toBe('2');
 const stored=JSON.parse(localStorage.getItem('fs-backtest-search-v1'));expect(stored.ranges.fastHours).toMatchObject({enabled:false,min:1,max:3});
 const select=host.querySelector('[role="combobox"]');await act(async()=>select.dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
 const option=[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='Ventana rápida h · SHORT');await act(async()=>option.click());
 expect(host.querySelector('[aria-label="Ventana rápida h · SHORT: min"]').value).toBe('1');expect(host.querySelector('[aria-label="Ventana rápida h · SHORT: max"]').value).toBe('3');
});
