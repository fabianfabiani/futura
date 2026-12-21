import React,{act} from 'react';
import {Simulate} from 'react-dom/test-utils';
import {createRoot} from 'react-dom/client';
import RealManualTicket from './RealManualTicket';
let root,host;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();host=document.createElement('div');root=createRoot(host);});
afterEach(()=>act(()=>root.unmount()));
test('manual REAL sends once on LONG without a second confirmation',async()=>{
 let finish; const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn(()=>new Promise(resolve=>{finish=resolve;}))}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 expect(engine.actions.executeManual).not.toHaveBeenCalled();
 const button=[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG');
 await act(async()=>{button.click();button.click();});
 expect(engine.actions.executeManual).toHaveBeenCalledTimes(1);
 expect(engine.actions.executeManual).toHaveBeenCalledWith(expect.objectContaining({symbol:'BTCUSDT',budget:{unit:'NOTIONAL',amount:'5'}}));
 expect(host.textContent).not.toContain('Enviar orden REAL');
 await act(async()=>finish({symbol:'BTCUSDT',status:'FILLED',executedQty:'0.01'}));
 expect(host.textContent).not.toContain('Ejecutado:');
});

test('REAL draft survives leaving the mode and restoring it without sending',async()=>{
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn()}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 const label=[...host.querySelectorAll('label')].find(l=>l.textContent==='Cantidad USDT');const amount=host.querySelector(`[id="${label.htmlFor}"]`);
 act(()=>Simulate.change(amount,{target:{value:'17.5'}}));
 await act(async()=>root.render(null));
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 expect([...host.querySelectorAll('input')].some(i=>i.value==='17.5')).toBe(true);
 expect(engine.actions.executeManual).not.toHaveBeenCalled();
});

test('open position keeps LONG SHORT and compact close shortcuts without confirmation',async()=>{
 const position={id:'BTCUSDT:BOTH',symbol:'BTCUSDT',side:'SHORT',quantity:1,orders:[],exchangeIdentity:{quantity:'-1',entryPrice:'100',updateTime:1}};
 const engine={selectedSymbol:'BTCUSDT',positions:[position],grids:[],capabilities:{create:true},queries:{},actions:{adjustPosition:jest.fn().mockResolvedValue({status:'FILLED'}),reducePosition:jest.fn().mockResolvedValue({status:'FILLED'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));const button=t=>[...host.querySelectorAll('button')].find(b=>b.textContent===t);
 await act(async()=>button('SHORT').click());expect(engine.actions.adjustPosition).toHaveBeenCalledWith(expect.objectContaining({side:'SHORT'}),'SELL',{unit:'NOTIONAL',amount:'5'},expect.objectContaining({entryType:'MARKET'}));
 await act(async()=>button('LONG').click());expect(engine.actions.adjustPosition).toHaveBeenLastCalledWith(expect.objectContaining({side:'SHORT'}),'BUY',{unit:'NOTIONAL',amount:'5'},expect.objectContaining({entryType:'MARKET'}));
 await act(async()=>button('75%').click());await act(async()=>button('Cerrar').click());expect(engine.actions.reducePosition).toHaveBeenCalledWith(position,'75');
 expect(host.textContent).not.toContain('Revisar aporte');expect(host.textContent).not.toContain('Revisar reducción');
});

test('manual grid sends the complete strategy with one click',async()=>{
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({entry:{symbol:'BTCUSDT',status:'FILLED',executedQty:'0.1'},grid:{levels:[{},{},{}]}})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 act(()=>[...host.querySelectorAll('[role=tab]')].find(b=>b.textContent==='Grid').click());
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());
 expect(engine.actions.executeManual).toHaveBeenCalledWith(expect.objectContaining({grid:{count:3,stepPercent:'0.5',factor:'1.8'},maxOpenPositions:5}));
 expect(host.textContent).not.toContain('Entrada confirmada');
});

test('single order defaults to market and allows selecting LIMIT afterwards',async()=>{
 localStorage.setItem('fs-real-ticket-v1:entryType',JSON.stringify('LIMIT'));localStorage.setItem('fs-real-ticket-v1:BTCUSDT:limitPrice',JSON.stringify('99.5'));
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({status:'NEW',executedQty:'0'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));expect([...host.querySelectorAll('input')].some(i=>i.value==='99.5')).toBe(false);
 act(()=>Simulate.change(host.querySelectorAll('.MuiSelect-nativeInput')[0],{target:{value:'LIMIT'}}));expect([...host.querySelectorAll('input')].some(i=>i.value==='99.5')).toBe(true);
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(engine.actions.executeManual).toHaveBeenCalledWith(expect.objectContaining({entryType:'LIMIT',limitPrice:'99.5'}));
});

test('existing position enables strategy and limit entry and passes limit addition',async()=>{
 const position={id:'BTC',symbol:'BTCUSDT',side:'LONG',orders:[]};
 const engine={selectedSymbol:'BTCUSDT',positions:[position],capabilities:{create:true},queries:{},actions:{adjustPosition:jest.fn().mockResolvedValue({status:'NEW'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 const selects=host.querySelectorAll('.MuiSelect-nativeInput');
 expect(selects[0].disabled).toBe(false);expect(selects[1].disabled).toBe(false);
 act(()=>Simulate.change(selects[0],{target:{value:'LIMIT'}}));
 const label=[...host.querySelectorAll('label')].find(l=>l.textContent==='Precio de entrada');const price=host.querySelector(`[id="${label.htmlFor}"]`);act(()=>Simulate.change(price,{target:{value:'99'}}));
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());
 expect(engine.actions.adjustPosition).toHaveBeenCalledWith(expect.anything(),'BUY',expect.anything(),expect.objectContaining({entryType:'LIMIT',limitPrice:'99'}));
});


test('successful grid recovery clears only its stale activation error',async()=>{
 const engine={selectedSymbol:'BTCUSDT',positions:[],grids:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({symbol:'BTCUSDT',status:'FILLED',protectionError:'Entrada confirmada; grid pendiente: El plan supera el presupuesto con comisiones.'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(host.textContent).toContain('grid pendiente');
 await act(async()=>root.render(<RealManualTicket engine={{...engine,grids:[{symbol:'BTCUSDT',status:'ACTIVE'}]}}/>));expect(host.textContent).not.toContain('grid pendiente');
 engine.actions.executeManual.mockRejectedValue(Error('Saldo insuficiente'));
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(host.textContent).toContain('Saldo insuficiente');
});

test('limit entry requires a price before sending and grid identifies its initial price',async()=>{
 localStorage.setItem('fs-real-ticket-v1:entryType',JSON.stringify('LIMIT'));
 localStorage.setItem('fs-real-ticket-v1:withGrid',JSON.stringify(true));
 const engine={selectedSymbol:'QUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn()}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 expect(host.textContent).toContain('Tipo');expect(host.textContent).toContain('Precio de G1');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());
 expect(engine.actions.executeManual).not.toHaveBeenCalled();expect(host.textContent).toContain('Ingresá el precio');
});

test('slow send stays quiet without retrying',async()=>{
 jest.useFakeTimers();let finish;const engine={selectedSymbol:'QUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn(()=>new Promise(resolve=>finish=resolve))}};
 try{await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());
 act(()=>jest.advanceTimersByTime(15000));expect(host.textContent).not.toContain('todavía no confirmó');expect(engine.actions.executeManual).toHaveBeenCalledTimes(1);
 await act(async()=>finish({status:'FILLED'}));expect(host.textContent).not.toContain('todavía no confirmó');
 }finally{jest.useRealTimers();}
});


test('progressive distance disables fixed spacing, persists and sends separate amount factor',async()=>{
 localStorage.setItem('fs-real-ticket-v1:withGrid','true');localStorage.setItem('fs-real-ticket-v1:gridMultiplier','"1.1"');localStorage.setItem('fs-real-ticket-v1:gridInitial','"2"');
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 const input=label=>{const l=[...host.querySelectorAll('label')].find(l=>l.textContent===label);return host.querySelector(`[id="${l.htmlFor}"]`);};
 expect(input('Separación fija %').disabled).toBe(true);expect(input('Separación inicial %').value).toBe('2');expect(input('Factor de importe').value).toBe('1.8');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());
 expect(engine.actions.executeManual.mock.calls[0][0].grid).toEqual({count:3,stepPercent:'0.5',factor:'1.8',initialStepPercent:'2',distanceMultiplier:'1.1'});
 act(()=>Simulate.change(input('Multiplicador de distancia'),{target:{value:''}}));expect(input('Separación fija %').disabled).toBe(false);
 await act(async()=>root.render(null));await act(async()=>root.render(<RealManualTicket engine={engine}/>));expect(input('Multiplicador de distancia').value).toBe('');expect(input('Separación fija %').value).toBe('0.5');
});

test('protection tabs preserve strategy and only complete grid templates are saved without sending',async()=>{
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn()}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));const button=t=>[...host.querySelectorAll('button')].find(b=>b.textContent===t);
 await act(async()=>button('Plantillas').click());expect(button('Guardar').disabled).toBe(true);
 act(()=>button('Grid').click());
 const field=label=>{const l=[...host.querySelectorAll('label')].find(l=>l.textContent===label);return host.querySelector(`[id="${l.htmlFor}"]`);};
 act(()=>Simulate.change(field('Nombre de plantilla'),{target:{value:'Grid completo'}}));await act(async()=>button('Guardar').click());
 const preset=JSON.parse(localStorage.getItem('fs-real-manual-presets-v1'))[0].values;
 expect(preset).toMatchObject({withGrid:true,gridCount:'4',gridStep:'0.5',gridFactor:'1.8',tpEnabled:true,slEnabled:true,tp:'0.65',sl:'3',entryType:'MARKET',activation:'0.65',callback:'0.02',amount:'5',unit:'USDT'});
 await act(async()=>button('TP · Trailing · SL').click());expect(JSON.parse(localStorage.getItem('fs-real-ticket-v1:withGrid'))).toBe(true);
 expect(engine.actions.executeManual).not.toHaveBeenCalled();expect(host.textContent).not.toContain('Disponible');expect(host.textContent).not.toContain('Revisión de órdenes');
});

test('four tabs select SINGLE or GRID and protection never silently changes the outgoing strategy',async()=>{
 const send=jest.fn().mockResolvedValue({status:'NEW'}),engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:send}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));const click=async text=>act(async()=>[...host.querySelectorAll('button')].find(x=>x.textContent===text).click());
 expect([...host.querySelectorAll('[role=tab]')].map(x=>x.textContent)).toEqual(['Orden única','Grid','TP · Trailing · SL','Plantillas']);
 expect([...host.querySelectorAll('label')].some(x=>x.textContent==='Estrategia')).toBe(false);
 await click('Grid');await click('TP · Trailing · SL');await click('SHORT');expect(send.mock.calls[0][0]).toMatchObject({side:'SELL',grid:{count:3}});
 await click('Orden única');await click('TP · Trailing · SL');await click('LONG');expect(send.mock.calls[1][0].grid).toBeUndefined();expect(send.mock.calls[1][0].entryType).toBe('MARKET');
 expect([...host.querySelectorAll('label')].some(x=>x.textContent==='Precio de entrada')).toBe(false);
});

test('compact protection tab preserves saved protection values when sending',async()=>{
 for(const [key,value] of Object.entries({tp:'5',sl:'25',trailing:true,activation:'0.8',callback:'0.15'}))localStorage.setItem('fs-real-ticket-v1:'+key,JSON.stringify(value));
 const send=jest.fn().mockResolvedValue({status:'NEW'}),engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:send}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));
 const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent===text);
 await act(async()=>button('TP · Trailing · SL').click());
 const panel=host.querySelector('[role=tabpanel]:not([hidden])');
 expect([...panel.querySelectorAll('label')].map(l=>l.textContent)).toEqual(['Take Profit (%)','Stop Loss (%)','Trailing TP','Activación trailing (%)','Back (%)']);
 expect(panel.querySelectorAll('input[type=checkbox]')).toHaveLength(1);
 await act(async()=>button('LONG').click());
 expect(send.mock.calls[0][0].protection).toEqual({tpEnabled:true,slEnabled:true,tpPercent:'5',slPercent:'25',trailing:true,activationPercent:'0.8',callbackPercent:'0.15'});
});

test('grid uses central position limit and templates list deletes only the saved template',async()=>{
 localStorage.setItem('fs-real-ticket-v1:withGrid','true');
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({status:'FILLED'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine} maxOpenPositions={9}/>));
 expect(host.textContent).not.toContain('Máx. posiciones');
 const label=[...host.querySelectorAll('label')].find(l=>l.textContent==='Nombre de plantilla');
 act(()=>Simulate.change(host.querySelector(`[id="${label.htmlFor}"]`),{target:{value:'Grid prueba'}}));
 const button=t=>[...host.querySelectorAll('button')].find(b=>b.textContent===t);
 act(()=>button('Guardar').click());
 act(()=>button('Plantillas').click());
 expect(button('Grid prueba')).toBeTruthy();
 act(()=>button('Grid prueba').click());
 expect(button('Grid').getAttribute('aria-selected')).toBe('true');
 await act(async()=>button('LONG').click());
 expect(engine.actions.executeManual).toHaveBeenCalledWith(expect.objectContaining({maxOpenPositions:9}));
 act(()=>button('Plantillas').click());
 act(()=>host.querySelector('[aria-label="Eliminar plantilla Grid prueba"]').click());
 expect(JSON.parse(localStorage.getItem('fs-real-manual-presets-v1'))).toEqual([]);
 expect(host.textContent).toContain('No hay plantillas Grid guardadas.');
 expect(engine.actions.executeManual).toHaveBeenCalledTimes(1);
});

test('requested leverage stays independent per symbol and is not replaced by confirmed lower leverage',async()=>{
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{symbolSettings:jest.fn(async({symbol})=>({requestedLeverage:symbol==='BTCUSDT'?20:10,effectiveLeverage:symbol==='BTCUSDT'?20:6,leverage:6,marginType:'CROSSED'}))},actions:{executeManual:jest.fn().mockResolvedValue({status:'FILLED',appliedSettings:{requestedLeverage:10,effectiveLeverage:6,leverage:6,marginType:'CROSSED'}})}};
 const field=()=>{const l=[...host.querySelectorAll('label')].find(l=>l.textContent==='Apalancamiento máximo');return host.querySelector(`[id="${l.htmlFor}"]`);};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));expect(field().value).toBe('20');expect(host.textContent).not.toContain('Binance:');
 await act(async()=>root.render(<RealManualTicket engine={{...engine,selectedSymbol:'ARIAUSDT'}}/>));expect(field().value).toBe('10');expect(host.textContent).not.toContain('Binance:');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(field().value).toBe('10');
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));expect(field().value).toBe('20');
});

test('requested leverage can be cleared and edited without an injected default',async()=>{
 const engine={selectedSymbol:'BTCUSDT',positions:[],capabilities:{create:true},queries:{symbolSettings:jest.fn().mockResolvedValue({leverage:20,marginType:'CROSSED'})},actions:{}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));const label=[...host.querySelectorAll('label')].find(l=>l.textContent==='Apalancamiento máximo'),input=host.querySelector(`[id="${label.htmlFor}"]`);expect(input.value).toBe('10');act(()=>Simulate.change(input,{target:{value:''}}));expect(input.value).toBe('');act(()=>Simulate.change(input,{target:{value:'8'}}));expect(input.value).toBe('8');
});

for(const grid of [false,true])for(const side of ['LONG','SHORT'])test(`optional SL allows ${side} ${grid?'Grid':'single'} without protection`,async()=>{
 for(const [key,value] of Object.entries({sl:'',slEnabled:true,tp:'5',tpEnabled:true,singleAmount:'80',amount:'80',unit:'USDT',withGrid:grid,panel:grid?'GRID':'SINGLE'}))localStorage.setItem('fs-real-ticket-v1:'+key,JSON.stringify(value));
 const engine={selectedSymbol:'INITUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({status:'FILLED'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent===side).click());expect(engine.actions.executeManual).toHaveBeenCalledTimes(1);const payload=engine.actions.executeManual.mock.calls[0][0];expect(payload.budget).toEqual({unit:'NOTIONAL',amount:'80'});expect(payload.protection).toEqual(expect.objectContaining({slEnabled:false,slPercent:'0',tpPercent:'5'}));expect(!!payload.grid).toBe(grid);
});
test('trailing activation is editable and sent independently of TP',async()=>{
 for(const [key,value] of Object.entries({panel:'PROTECTION',trailing:true,sl:'',slEnabled:true}))localStorage.setItem('fs-real-ticket-v1:'+key,JSON.stringify(value));
 const engine={selectedSymbol:'INITUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({status:'FILLED'})}};
 await act(async()=>root.render(<RealManualTicket engine={engine}/>));const label=[...host.querySelectorAll('label')].find(l=>l.textContent==='Activación trailing (%)'),input=host.querySelector(`[id="${label.htmlFor}"]`);act(()=>Simulate.change(input,{target:{value:'0,85'}}));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(engine.actions.executeManual.mock.calls[0][0].protection).toEqual(expect.objectContaining({trailing:true,activationPercent:'0.85',slEnabled:false}));expect(host.textContent).not.toContain('vacío queda pendiente');
});

test('an unrelated blank protection draft does not block adding to an existing position',async()=>{
 localStorage.setItem('fs-real-ticket-v1:sl','""');const position={id:'p',symbol:'INITUSDT',side:'LONG',orders:[]};const engine={selectedSymbol:'INITUSDT',positions:[position],capabilities:{create:true},queries:{},actions:{adjustPosition:jest.fn().mockResolvedValue({status:'FILLED'})}};await act(async()=>root.render(<RealManualTicket engine={engine}/>));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(engine.actions.adjustPosition).toHaveBeenCalledTimes(1);
});

test('successful entry notice expires after three seconds',async()=>{jest.useFakeTimers();const engine={selectedSymbol:'INITUSDT',positions:[],capabilities:{create:true},queries:{},actions:{executeManual:jest.fn().mockResolvedValue({status:'FILLED'})}};try{await act(async()=>root.render(<RealManualTicket engine={engine}/>));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='LONG').click());expect(host.textContent).toContain('Entrada ejecutada.');act(()=>jest.advanceTimersByTime(3000));expect(host.textContent).not.toContain('Entrada ejecutada.');}finally{jest.useRealTimers();}});
