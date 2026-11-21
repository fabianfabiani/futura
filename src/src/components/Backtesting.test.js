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
test('saved research remains accessible when public catalog is unavailable',async()=>{window.futuraBacktest.result=jest.fn().mockResolvedValue({...savedFixture(),id:'saved'});window.futuraBacktest.catalog.mockRejectedValue(Error('Catálogo no disponible'));window.futuraBacktest.results.mockResolvedValue([{id:'saved',symbol:'ETHUSDT',start:'2025-01-01',end:'2025-01-02',mode:'FAST',createdAt:1}]);await render();expect(host.textContent).toContain('Catálogo no disponible');expect(window.futuraBacktest.results).toHaveBeenCalledTimes(1);await manual();expect(button('Hacer backtesting').disabled).toBe(false);});
test('legacy draft migrates to explicit direction and 30 minute window while unused grid and trailing retain values',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({mode:'FAST',orders:1,trailing:0,slowHours:7,step:2.4,factor:1.8,callback:.15}));
 await render();await manual();
 for(const key of ['step','factor','callback'])expect(host.querySelector(`input[name="${key}"]`).disabled).toBe(true);
 for(const key of ['windowMinutes','sl','tp'])expect(host.querySelector(`input[name="${key}"]`).disabled).toBe(false);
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
 const payload=window.futuraBacktest.optimize.mock.calls[0][0];expect(payload.search.autoLimit).toBe(false);expect(payload.search.ranges.orders.min).toBe(5);expect(payload.config.minVolume).toBe(100000000);
 expect(button('Iniciar búsqueda robusta').disabled).toBe(true);
 await act(async()=>button('Cancelar búsqueda').click());expect(window.futuraBacktest.cancel).toHaveBeenCalledTimes(1);
});
test('automatic tab survives navigation and shows every group without inner tabs or checkboxes',async()=>{
 await render();await act(async()=>button('3. Búsqueda automática').click());
 expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
 for(const label of ['Volumen 24 h · millones USDT','Ventana · minutos','Órdenes incluyendo G1','Stop loss %'])expect(host.querySelector(`[aria-label="${label}: min"]`)).not.toBeNull();
 await manual();await act(async()=>button('3. Búsqueda automática').click());act(()=>root.unmount());root=createRoot(host);await render();
 expect(button('3. Búsqueda automática').getAttribute('aria-pressed')).toBe('true');expect(host.querySelector('[aria-label="TP % (0 apaga): step"]')).toBeNull();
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
 expect(host.textContent).toContain('84 · Se examinarán hasta 64');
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
 expect(mockCreateCandidate).toHaveBeenCalledWith(c,'r',{unit:'USDT',amount:'50'});expect(window.futuraBacktest.start).not.toHaveBeenCalled();expect(host.textContent).toContain('guardada apagada');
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

function savedFixture(open=false){
 const t={id:open?'open':1,status:open?'OPEN':'CLOSED',side:'LONG',openedAt:1,closedAt:open?null:60001,valuationAt:120001,valuationPrice:99,average:100,exit:open?null:101,quantity:1,levels:1,net:open?null:1,unrealizedPnl:-1,fees:0,funding:0,reason:open?'OPEN_END':'TP',fills:[{level:1,price:100,time:1}]};
 const metrics={net:open?0:1,totalNet:open?-1:1,finalWallet:1000,unrealizedPnl:open?-1:0,trades:open?0:1,winRate:open?null:100,maxDrawdown:1,maxDrawdownPercent:.1,worstTrade:0,marginExhaustions:0,finalCapital:open?999:1001,fees:0,funding:0,meanHours:0,worstFloatingLoss:20,worstFloatingLossPercent:2,profitFactor:null};
 return {id:'a',engineVersion:3,config:{symbol:'BTCUSDT',capital:1000,budget:100},limitations:[],runs:['OHLC','OLHC'].map(scenario=>({scenario,regime:'BOTH',metrics,trades:open?[]:[t],openPosition:open?t:null}))};
}
test('no duration field survives manual or automatic forms from an older saved draft',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({maxHours:12}));await render();await manual();
 expect(host.querySelector('input[name="maxHours"]')).toBeNull();await act(async()=>button('Hacer backtesting').click());expect(window.futuraBacktest.start.mock.calls[0][0].maxHours).toBeUndefined();
 await act(async()=>button('3. Búsqueda automática').click());expect(host.textContent).not.toContain('Duración máxima');
});
test('open at sample end is shown without a close price or realized result',async()=>{
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'a'});window.futuraBacktest.result=jest.fn().mockResolvedValue(savedFixture(true));
 await render();await act(async()=>button('Resultados · disponible').click());
 const row=[...host.querySelectorAll('tr')].find(n=>n.textContent.includes('Abierta al final del período'));
 expect(row.textContent).toContain('No realizado');expect(row.textContent).toContain('—');expect(host.textContent).toContain('2% del capital inicial');
 expect(host.textContent).toContain('Neto realizado (cierres)');expect(host.textContent).toContain('Patrimonio final (con flotante)');
 await act(async()=>row.click());expect(host.textContent).toContain('Ejecuciones simuladas');
});
test('deleting a saved result requires identification and confirmation and updates the list',async()=>{
 let list=[{id:'a',symbol:'BTCUSDT',start:'2025-01-01',end:'2025-02-01',mode:'BOTH',createdAt:1700000000000},{id:'b',symbol:'ETHUSDT',start:'2025-01-01',end:'2025-03-01',mode:'LONG',createdAt:1700000000001}];
 window.futuraBacktest.results.mockImplementation(async()=>list);window.futuraBacktest.deleteResult=jest.fn(async id=>{list=list.filter(r=>r.id!==id);return true;});
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'a'});window.futuraBacktest.result=jest.fn().mockResolvedValue(savedFixture());
 await render();await act(async()=>button('Resultados · disponible').click());
 await act(async()=>host.querySelector('[role="combobox"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
 await act(async()=>document.querySelector('[aria-label="Eliminar resultado a"]').click());
 expect(document.querySelector('[role="dialog"]').textContent).toContain('BTCUSDT · 2025-01-01 a 2025-02-01');expect(window.futuraBacktest.deleteResult).not.toHaveBeenCalled();
 await act(async()=>[...document.querySelectorAll('button')].find(n=>n.textContent==='Cancelar').click());expect(window.futuraBacktest.deleteResult).not.toHaveBeenCalled();
 await act(async()=>document.querySelector('[aria-label="Eliminar resultado a"]').click());
 await act(async()=>[...document.querySelectorAll('button')].find(n=>n.textContent==='Confirmar eliminación').click());
 expect(window.futuraBacktest.deleteResult).toHaveBeenCalledWith('a');expect(list.map(r=>r.id)).toEqual(['b']);expect(document.querySelector('[aria-label="Eliminar resultado a"]')).toBeNull();expect(host.textContent).toContain('Perfiles y archivos históricos conservados');
 expect(window.futuraBacktest.start).not.toHaveBeenCalled();
});

test('saved summary follows selected result and preserves precise parameters independently of drafts',async()=>{
 const a=savedFixture(),b={...savedFixture(),id:'b',config:{symbol:'ETHUSDT',budget:75,leverage:3,orders:4,step:.7,factor:1.2,tp:0,sl:3,trailing:.65,callback:.015,fee:.04,slippage:.03}};
 window.futuraBacktest.results.mockResolvedValue([{id:'a',symbol:'BTCUSDT'},{id:'b',symbol:'ETHUSDT'}]);
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'a'});window.futuraBacktest.result=jest.fn(async id=>id==='b'?b:a);
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({budget:999}));
 await render();await act(async()=>button('Resultados · disponible').click());
 const summary=()=>host.querySelector('[aria-label="Parámetros de la prueba seleccionada"]').textContent;
 expect(summary()).toContain('100 USDT');expect(summary()).not.toContain('999');
 await act(async()=>host.querySelector('[role="combobox"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
 await act(async()=>[...document.querySelectorAll('[role="option"]')].find(n=>n.textContent.includes('ETHUSDT')).click());
 expect(summary()).toContain('75 USDT');expect(summary()).toContain('0.015%');expect(summary()).toContain('TP 0%');expect(summary()).not.toContain('100 USDT');
 expect(host.textContent).not.toContain('Supuestos guardados');expect(window.futuraBacktest.start).not.toHaveBeenCalled();
});

test('selected historical result and scenario survive remount instead of being replaced by last completed job',async()=>{
 const a=savedFixture(),b={...savedFixture(),id:'b',config:{...savedFixture().config,symbol:'ETHUSDT',budget:77}};
 window.futuraBacktest.results.mockResolvedValue([{id:'a',symbol:'BTCUSDT'},{id:'b',symbol:'ETHUSDT'}]);window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'a'});window.futuraBacktest.result=jest.fn(async id=>id==='b'?b:a);
 await render();await act(async()=>button('Resultados · disponible').click());await act(async()=>host.querySelector('[role="combobox"]').dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
 await act(async()=>[...document.querySelectorAll('[role="option"]')].find(n=>n.textContent.includes('ETHUSDT')).click());await act(async()=>button('LONG y SHORT · OLHC').click());
 act(()=>root.unmount());root=createRoot(host);await render();
 expect(button('Resultados · disponible').getAttribute('aria-pressed')).toBe('true');expect(host.querySelector('[role="combobox"]').textContent).toContain('ETHUSDT');expect(host.querySelector('tr.Mui-selected').textContent).toContain('OLHC');
 await act(async()=>new Promise(r=>setTimeout(r,1100)));expect(host.querySelector('[role="combobox"]').textContent).toContain('ETHUSDT');expect(window.futuraBacktest.start).not.toHaveBeenCalled();
});
test('deleted remembered result falls back to an existing result without loading the missing id',async()=>{
 localStorage.setItem('fs-backtest-navigation-v1',JSON.stringify({resultId:'deleted',page:99,runIndex:99}));localStorage.setItem('fs-backtest-view-v1','1');
 window.futuraBacktest.results.mockResolvedValue([{id:'a',symbol:'BTCUSDT'}]);window.futuraBacktest.result=jest.fn().mockResolvedValue(savedFixture());await render();expect(window.futuraBacktest.result).toHaveBeenCalledWith('a');expect(window.futuraBacktest.result).not.toHaveBeenCalledWith('deleted');expect(host.querySelector('[role="combobox"]').textContent).toContain('BTCUSDT');
});
test('large editable limit requires workload confirmation and preserves blank maximum as fixed minimum',async()=>{
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'RUNNING'});await render();await act(async()=>button('3. Búsqueda automática').click());
 const change=async(input,value)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
 await change(host.querySelector('input[type="number"]'),'512');
 await change(host.querySelector('[aria-label="Variación por ventana %: min"]'),'1');await change(host.querySelector('[aria-label="Variación por ventana %: max"]'),'10');
 await change(host.querySelector('[aria-label="Volumen 24 h · millones USDT: max"]'),'');
 expect(host.textContent).toContain('Muestreada');expect(host.textContent).toContain('Valores fijos efectivos:');
 await act(async()=>button('Iniciar búsqueda robusta').click());expect(window.futuraBacktest.optimize).not.toHaveBeenCalled();expect(document.querySelector('[role="dialog"]').textContent).toContain('768 MB');
 await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Iniciar búsqueda grande').click());const payload=window.futuraBacktest.optimize.mock.calls[0][0];expect(payload.search.maxCandidates).toBe('512');expect(payload.config.minVolume).toBe(100000000);expect(payload.search.ranges.minVolume).toBeUndefined();
});



test('saved continuation reaches manual and robust jobs, remains persisted and autofill is absent',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({entryStrategy:'VOLATILITY_CONTINUATION',strategyVersion:1}));
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'RUNNING'});
 await render();expect(host.textContent).toContain('Continuación');expect(host.textContent).toContain('Subida → LONG');await manual();await act(async()=>button('Hacer backtesting').click());expect(window.futuraBacktest.start.mock.calls[0][0].entryStrategy).toBe('VOLATILITY_CONTINUATION');await act(async()=>button('Cancelar prueba').click());
 await act(async()=>button('3. Búsqueda automática').click());expect(button('✨ Autocompletar parámetros')).toBeUndefined();expect(host.textContent).toContain('Subida → LONG');
 expect(JSON.parse(localStorage.getItem('fs-backtest-draft-v1')).entryStrategy).toBe('VOLATILITY_CONTINUATION');
 await act(async()=>button('Iniciar búsqueda robusta').click());if(document.querySelector('[role="dialog"]'))await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Iniciar búsqueda grande').click());
 expect(window.futuraBacktest.optimize.mock.calls[0][0].config.entryStrategy).toBe('VOLATILITY_CONTINUATION');expect(mockCreateCandidate).not.toHaveBeenCalled();
});

test('successful continuation remains research-only and cannot promote a reversal alert',async()=>{
 mockCreateCandidate.mockClear();const c={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',entryStrategy:'VOLATILITY_CONTINUATION',strategyVersion:1,budget:50,leverage:2};
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'r'});window.futuraBacktest.result=jest.fn().mockResolvedValue({id:'r',runs:[],search:{passed:true,selectedId:'winner',ranking:[{id:'winner',config:c}]}});
 await render();await act(async()=>button('3. Búsqueda automática').click());expect(button('Crear alerta para este par').disabled).toBe(true);expect(host.textContent).toContain('alerta especial de Continuación');await act(async()=>button('Crear alerta para este par').click());expect(mockCreateCandidate).not.toHaveBeenCalled();
});

test('technical filters persist across tabs and are passed to both research jobs',async()=>{
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'IDLE'});
 await render();const toggle=()=>[...host.querySelectorAll('label')].find(l=>l.textContent==='EMA').querySelector('input');
 await act(async()=>toggle().click());
 expect(JSON.parse(localStorage.getItem('fs-backtest-draft-v1')).technicalFilters.ema.enabled).toBe(true);
 await manual();await act(async()=>button('Hacer backtesting').click());expect(window.futuraBacktest.start.mock.calls[0][0].technicalFilters.ema.fast).toBe(20);
 await act(async()=>button('Cancelar prueba').click());await act(async()=>button('1. Datos comunes').click());expect(toggle().checked).toBe(true);
 await act(async()=>button('Buscar configuraciones robustas').click());await act(async()=>button('Iniciar búsqueda robusta').click());
 expect(window.futuraBacktest.optimize.mock.calls[0][0].config.technicalFilters.ema.enabled).toBe(true);
});


test('stage 3 filters survive navigation, decimal editing and both research payloads',async()=>{
 window.futuraBacktest.optimize=jest.fn().mockResolvedValue({status:'IDLE'});
 await render();
 for(const label of ['Estocástico','ATR','Bollinger'])await act(async()=>[...host.querySelectorAll('label')].find(l=>l.textContent===label).querySelector('input').click());
 const input=host.querySelector('input[value="0.1"]');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'0,25');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));});
 const f=JSON.parse(localStorage.getItem('fs-backtest-draft-v1')).technicalFilters;
 expect(f.atr.minPercent).toBe(.25);expect(f.stochastic.enabled).toBe(true);expect(f.bollinger.enabled).toBe(true);
 await manual();await act(async()=>button('Hacer backtesting').click());expect(window.futuraBacktest.start.mock.calls[0][0].technicalFilters).toEqual(f);
 await act(async()=>button('Cancelar prueba').click());await act(async()=>button('1. Datos comunes').click());expect(host.textContent).toContain('ATR mínimo %');
 await act(async()=>button('3. Búsqueda automática').click());await act(async()=>button('Iniciar búsqueda robusta').click());if(document.querySelector('[role="dialog"]'))await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Iniciar búsqueda grande').click());
 expect(window.futuraBacktest.optimize.mock.calls[0][0].config.technicalFilters).toEqual(f);
});

test('loading an indicator combination preserves common data, manual parameters and automatic ranges',async()=>{
 const filters={version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'},rsi:{enabled:false,period:7,lower:40,upper:60,rule:'MOMENTUM'}};
 window.futuraBacktest.indicatorPresets=jest.fn().mockResolvedValue([]);
 window.futuraBacktest.saveIndicatorPreset=jest.fn().mockResolvedValue({id:'p',name:'Nuevo',filters});
 window.futuraBacktest.indicatorPreset=jest.fn().mockResolvedValue({id:'p',name:'Nuevo',filters});
 await render();const before=JSON.parse(localStorage.getItem('fs-backtest-draft-v1'));
 const input=[...host.querySelectorAll('label')].find(l=>l.textContent==='Nombre de combinación').parentElement.querySelector('input');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Nuevo');input.dispatchEvent(new Event('input',{bubbles:true}));});
 await act(async()=>button('Guardar combinación').click());await act(async()=>button('Cargar combinación').click());
 const after=JSON.parse(localStorage.getItem('fs-backtest-draft-v1'));
 expect(after.technicalFilters).toEqual(filters);delete after.technicalFilters;delete before.technicalFilters;expect(after).toEqual(before);
});

test('EMA independent hides volatility fields, preserves drafts and uses research IPC only',async()=>{
 localStorage.setItem('fs-backtest-draft-v1',JSON.stringify({entryStrategy:'INDICATORS_EMA_CROSS',signalMode:'DIRECTIONAL_WINDOW',moveMin:4,windowMinutes:60,technicalFilters:{version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'}}}));
 await render();await manual();expect(host.querySelector('input[name="moveMin"]')).toBeNull();expect(host.querySelector('input[name="windowMinutes"]')).toBeNull();expect(JSON.parse(localStorage.getItem('fs-backtest-draft-v1'))).toMatchObject({moveMin:4,windowMinutes:60});expect(host.querySelector('input[name="minVolume"]').disabled).toBe(false);
 await act(async()=>button('Hacer backtesting').click());expect(window.futuraBacktest.start.mock.calls[0][0]).toMatchObject({entryStrategy:'INDICATORS_EMA_CROSS',technicalFilters:{timeframe:5,ema:{rule:'CROSS'}}});expect(mockCreateCandidate).not.toHaveBeenCalled();
});

test('side navigation and guide preference preserve drafts without starting research',async()=>{
 await render();expect(host.querySelector('nav[aria-label="Secciones de backtesting"]').querySelectorAll('button')).toHaveLength(5);
 expect(host.querySelector('[aria-label="Guía ilustrativa de la estrategia"]')).not.toBeNull();
 const before=JSON.parse(localStorage.getItem('fs-backtest-draft-v1'));
 await act(async()=>button('Ocultar guía').click());expect(host.querySelector('[aria-label="Guía ilustrativa de la estrategia"]')).toBeNull();
 await manual();await act(async()=>button('1. Datos comunes').click());expect(button('Mostrar guía')).toBeDefined();
 expect(JSON.parse(localStorage.getItem('fs-backtest-draft-v1'))).toEqual(before);
 await act(async()=>button('Mostrar guía').click());expect(host.querySelector('[aria-label="Guía ilustrativa de la estrategia"]')).not.toBeNull();
 expect(window.futuraBacktest.start).not.toHaveBeenCalled();expect(window.futuraBacktest.cancel).not.toHaveBeenCalled();
});
test('results pane remains mounted across internal navigation',async()=>{
 window.futuraBacktest.results.mockResolvedValue([{id:'saved',symbol:'BTCUSDT'}]);window.futuraBacktest.result=jest.fn().mockResolvedValue({...savedFixture(),id:'saved'});
 await render();await act(async()=>button('Resultados · disponible').click());const pane=host.querySelector('[data-testid="backtest-results-scroll"]');
 await manual();expect(host.querySelector('[data-testid="backtest-results-scroll"]')).toBe(pane);
 await act(async()=>button('Resultados · disponible').click());expect(host.querySelector('[data-testid="backtest-results-scroll"]')).toBe(pane);
});

test('indicator preset name survives changing sections before saving',async()=>{
 window.futuraBacktest.indicatorPresets=jest.fn().mockResolvedValue([]);await render();
 const input=[...host.querySelectorAll('input')].find(n=>n.parentElement.parentElement.textContent.includes('Nombre de combinación'));
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'EMA pendiente');input.dispatchEvent(new Event('input',{bubbles:true}));});
 await manual();await act(async()=>button('1. Datos comunes').click());
 expect([...host.querySelectorAll('input')].some(n=>n.value==='EMA pendiente')).toBe(true);
});

test('automatic search restores its scroll position after visiting another section',async()=>{
 await render();await act(async()=>button('3. Búsqueda automática').click());
 const panel=button('Iniciar búsqueda robusta').closest('.MuiPaper-root');panel.scrollTop=137;act(()=>panel.dispatchEvent(new Event('scroll',{bubbles:true})));
 await manual();await act(async()=>button('3. Búsqueda automática').click());
 expect(button('Iniciar búsqueda robusta').closest('.MuiPaper-root').scrollTop).toBe(137);expect(window.futuraBacktest.start).not.toHaveBeenCalled();
});

test.each([true,false])('candidate result is beside the mode selector, with no old top completion strip: %s',async passed=>{
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',candidatePassed:passed,message:'Old completion strip'});
 await render();await act(async()=>button('3. Búsqueda automática').click());
 const label=passed?'Se encontró un candidato':'No se ha encontrado ningún candidato';
 const row=button('Búsqueda individual').parentElement;expect(row.textContent).toContain(label);expect(row.textContent).toContain('Comparador');expect(host.textContent).not.toContain('Old completion strip');
});

test('candidate promotion accepts percentage independently of the original research budget',async()=>{
 const c={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',capital:1000,budget:50,leverage:2};
 window.futuraBacktest.state.mockResolvedValue({status:'DONE',resultId:'pct'});window.futuraBacktest.result=jest.fn().mockResolvedValue({id:'pct',runs:[],search:{passed:true,selectedId:'winner',ranking:[{id:'winner',config:c}]}});
 await render();await act(async()=>button('3. Búsqueda automática').click());const unit=[...host.querySelectorAll('select')].find(s=>s.querySelector('option[value="PERCENT"]'));
 await act(async()=>{unit.value='PERCENT';unit.dispatchEvent(new Event('change',{bubbles:true}));});
 const input=[...host.querySelectorAll('input')].find(i=>i.value==='50'&&i.closest('.MuiFormControl-root')?.textContent.includes('Disponible por posición'));
 expect(input).toBeTruthy();await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'10');input.dispatchEvent(new Event('input',{bubbles:true}));});
 await act(async()=>input.dispatchEvent(new FocusEvent('focusout',{bubbles:true})));
 await act(async()=>button('Crear alerta para este par').click());expect(mockCreateCandidate).toHaveBeenCalledWith(c,'pct',{unit:'PERCENT',amount:'10'});expect(c.budget).toBe(50);expect(window.futuraBacktest.start).not.toHaveBeenCalled();expect(host.textContent).toContain('capital 1000 USDT');
});
