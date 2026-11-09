import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import Backtesting from './Backtesting';
const mockCreateCandidate=jest.fn();
jest.mock('../context/MarketContext',()=>({useMarket:()=>({profiles:[],createCandidateAlert:mockCreateCandidate})}));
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
test('legacy draft migrates to explicit direction and 30 minute window while unused grid and trailing retain values',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({mode:'FAST',orders:1,trailing:0,slowHours:7,step:2.4,factor:1.8,callback:.15}));
 await render();await manual();
 for(const key of ['step','factor','callback'])expect(host.querySelector(`input[name="${key}"]`).disabled).toBe(true);
 for(const key of ['windowMinutes','sl','tp','maxHours'])expect(host.querySelector(`input[name="${key}"]`).disabled).toBe(false);
 expect(host.querySelector('input[name="fastHours"]')).toBeNull();expect(host.querySelector('input[name="slowHours"]')).toBeNull();
 expect(host.querySelector('input[name="windowMinutes"]').value).toBe('30');
 const draft=JSON.parse(localStorage.getItem('fs-backtest-draft-v1'));expect(draft.mode).toBe('SHORT');expect(draft.callback).toBe(.15);
 await act(async()=>button('Hacer backtesting').click());expect(window.futuraBacktest.start.mock.calls[0][0]).toMatchObject({mode:'SHORT',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30});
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
test('automatic tab survives navigation and shows every group without inner tabs or checkboxes',async()=>{
 await render();await act(async()=>button('3. Búsqueda automática').click());
 expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
 for(const label of ['Volumen 24 h · millones USDT','Ventana · minutos','Órdenes incluyendo G1','Stop loss %'])expect(host.querySelector(`[aria-label="${label}: min"]`)).not.toBeNull();
 await manual();await act(async()=>button('3. Búsqueda automática').click());act(()=>root.unmount());root=createRoot(host);await render();
 expect(button('3. Búsqueda automática').getAttribute('aria-selected')).toBe('true');expect(host.querySelector('[aria-label="TP % (0 apaga): step"]')).toBeNull();
});
test('BTC example fills shared data and automatic ranges without submitting or modifying trading',async()=>{
 window.futuraBacktest.optimize=jest.fn();await render();await act(async()=>button('Cargar ejemplo BTC para investigar').click());
 expect(host.querySelector('input[name="minVolume"]')).toBeNull();
 const c=JSON.parse(localStorage.getItem('fs-backtest-draft-v1'));expect(c.budget).toBe(100);expect(c.leverage).toBe(2);expect(c.surge).toBe(1);
 await act(async()=>button('3. Búsqueda automática').click());expect(host.textContent).toContain('180');expect(host.querySelector('[aria-label="Órdenes incluyendo G1: step"]')).toBeNull();expect(host.textContent).not.toContain('Valor fijo compartido');expect(host.querySelector('[aria-label="Volumen 24 h · millones USDT: min"]').value).toBe('1000');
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
 await act(async()=>button('3. Búsqueda automática').click());
 const fixed=host.querySelector('[aria-label="Variación por ventana %: min"]');expect(fixed.value).toBe('4');await change(fixed,'0.5');await change(host.querySelector('[aria-label="Variación por ventana %: max"]'),'0.5');
 await act(async()=>button('Iniciar búsqueda robusta').click());const payload=window.futuraBacktest.optimize.mock.calls[0][0];expect(payload.config.moveMin).toBe(.5);expect(Number(payload.config.budget)).toBe(75);
 await manual();expect(host.querySelector('input[name="moveMin"]').value).toBe('2');
 act(()=>root.unmount());root=createRoot(host);await render();await act(async()=>button('3. Búsqueda automática').click());expect(host.querySelector('[aria-label="Variación por ventana %: min"]').value).toBe('0.5');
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

test('blank optional ranges are ignored while missing required ranges block submission',async()=>{
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'IDLE'});await render();await act(async()=>button('3. Búsqueda automática').click());
 const change=async(label,k,value)=>act(async()=>{const input=host.querySelector(`[aria-label="${label}: ${k}"]`);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
 for(const label of ['Volumen 24 h · millones USDT','TP % (0 apaga)','Activación trailing % (0 apaga)'])for(const k of ['min','max'])await change(label,k,'');
 expect(host.querySelector('[aria-label="Retroceso trailing %: min"]').disabled).toBe(true);
 await act(async()=>button('Iniciar búsqueda robusta').click());expect(window.futuraBacktest.optimize.mock.calls[0][0].config).toMatchObject({minVolume:0,tp:0,trailing:0});
 await change('Ventana · minutos','min','');expect(button('Iniciar búsqueda robusta').disabled).toBe(true);expect(host.querySelector('[aria-label="Ventana · minutos: min"]').getAttribute('aria-invalid')).toBe('true');
 await change('Ventana · minutos','min','1');await change('Ventana · minutos','max','3');
 const stored=JSON.parse(localStorage.getItem('fs-backtest-search-v1'));expect(stored.formVersion).toBe(3);expect(stored.ranges.windowMinutes).toEqual({min:'1',max:'3'});
});

test('successful automatic candidate creates a saved alert directly without rerunning the backtest',async()=>{
 const c={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',budget:50,leverage:2,maxHours:12};
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'r'});
 window.futuraBacktest.result=jest.fn().mockResolvedValue({id:'r',runs:[],search:{passed:true,selectedId:'winner',ranking:[{id:'winner',config:c}]}});
 await render();await act(async()=>button('3. Búsqueda automática').click());
 expect(button('Crear alerta para este par').disabled).toBe(false);
 await act(async()=>button('Crear alerta para este par').click());
 expect(mockCreateCandidate).toHaveBeenCalledWith(c,'r');expect(window.futuraBacktest.start).not.toHaveBeenCalled();expect(host.textContent).toContain('guardada apagada');
});

test('CROSS trade detail exposes activation, extreme, exit and account without touching trading',async()=>{
 const t={id:1,side:'LONG',openedAt:1,closedAt:60001,average:100,exit:101.8,levels:1,net:1.8,reason:'TRAIL',fills:[{level:1,price:100,time:1}],trailingDetail:{activationPrice:100.4,activationPercent:.4,bestPrice:102,stopPrice:101.816,callbackPercent:.18},accountAtExit:{wallet:1000,unrealized:1.8,equity:1001.8,initialMargin:10,reservedMargin:0,available:991.8,maintenance:.5}};
 const metrics={net:1.8,trades:1,winRate:100,maxDrawdown:0,maxDrawdownPercent:0,worstTrade:0,marginExhaustions:0,finalCapital:1001.8,fees:0,funding:0,meanHours:1,worstFloatingLoss:0,profitFactor:null};
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'cross'});
 window.futuraBacktest.result=jest.fn().mockResolvedValue({id:'cross',engineVersion:2,config:{symbol:'BTCUSDT',budget:100},limitations:[],runs:['OHLC','OLHC'].map(scenario=>({scenario,regime:'BOTH',metrics,trades:[t]}))});
 await render();await act(async()=>button('Resultados · disponible').click());
 await act(async()=>[...host.querySelectorAll('tr')].find(n=>n.textContent.includes('Trailing')).click());
 expect(host.textContent).toContain('Modelo 2');expect(host.textContent).toContain('Mejor precio: 102');expect(host.textContent).toContain('Cuenta antes del cierre');
 expect(window.futuraBacktest.start).not.toHaveBeenCalled();
});
