import { chartLevels, distance,placeOrderLabels,compactOrderLabel } from './ChartOrders';
test('position and reentry distances share current-price reference, without leverage', () => {
 expect(distance(100, 102)).toBe(' · -1.96% actual');
 expect(distance(102, 100)).toBe(' · +2.00% actual');
 expect(distance(100, 0)).toBe('');
});
test('real conditional and limit orders retain separate levels and identifiers', () => {
 const levels = chartLevels({ averagePrice: 100, quantity: 1, grid: [], orders: [{ id: 'order:1', type: 'LIMIT', price: '98', quantity: '2' }, { id: 'algo:1', type: 'STOP_MARKET', triggerPrice: '90', price: '0', quantity: '0' }] });
 expect(levels.map(o => o.price)).toEqual([100, 98, 90]);
 expect(levels.map(o => o.id)).toEqual(['POSITION','order:1','algo:1']);
});

import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import ChartOrders from './ChartOrders';
test('external SL beyond visible scale stays labelled, and replacement removes old identifier',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const originalRAF=global.requestAnimationFrame,originalCancel=global.cancelAnimationFrame;let frame;
 global.requestAnimationFrame=fn=>{frame=fn;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host);
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:price=>price>.55?-100:100}}};
 const position={id:'CT',side:'SHORT',averagePrice:.518,currentPrice:.517,liquidationPrice:6.77,orders:[{id:'old',type:'STOP_MARKET',triggerPrice:.54}],grid:[]};
 act(()=>root.render(<ChartOrders api={api} position={position} readOnly live/>));act(()=>frame());
 const next={...position,orders:[{id:'new',type:'STOP_MARKET',triggerPrice:.6}]};
 act(()=>root.render(<ChartOrders api={api} position={next} readOnly live/>));act(()=>frame());
 expect(host.textContent).toContain('↑ SL');expect(host.querySelector('[aria-label="Mover SL"]').hasAttribute('title')).toBe(false);expect(chartLevels(next).find(l=>l.id==='new').price).toBe(.6);expect(host.querySelector('[aria-label="Mover LIQ"]').hasAttribute('title')).toBe(false);
 act(()=>root.unmount());global.requestAnimationFrame=originalRAF;global.cancelAnimationFrame=originalCancel;
});

test('REAL dragging only offers owned TP/SL, snaps tick and exposes cancellation only for owned orders',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame;const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;global.requestAnimationFrame=f=>{frame=f;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host),edit=jest.fn(),visual=jest.fn(),scale={applyOptions:jest.fn(),options:()=>({autoScale:true})};
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:p=>p,coordinateToPrice:y=>y,priceScale:()=>scale}}};
 const position={id:'BTC',side:'LONG',averagePrice:100,currentPrice:100,orders:[{id:'own',type:'STOP_MARKET',triggerPrice:90,editableProtection:'SL',priceTick:'0.5'},{id:'external',type:'TAKE_PROFIT_MARKET',triggerPrice:110}],grid:[]};
 act(()=>root.render(<ChartOrders api={api} position={position} real live onEdit={edit} onVisualPrice={visual}/>));act(()=>frame());const button=host.querySelector('[aria-label="Mover SL"]');expect(button.disabled).toBe(false);expect(host.querySelector('[aria-label="Mover TP"]').disabled).toBe(true);expect(host.querySelector('[aria-label="Cancelar SL"]')).not.toBeNull();expect(host.querySelector('[aria-label="Cancelar TP"]')).toBeNull();
 button.setPointerCapture=()=>{};button.releasePointerCapture=()=>{};
 const event=(name,y)=>{const e=new Event(name,{bubbles:true});Object.assign(e,{button:0,pointerId:1,clientY:y});act(()=>button.dispatchEvent(e));};
 event('pointerdown',90);event('pointermove',94.2);expect(edit).not.toHaveBeenCalled();event('pointerup',94.2);expect(edit).toHaveBeenCalledWith('BTC','SL','own',94.5);expect(visual).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({price:94.5})]));expect(host.textContent).not.toContain('Actualizando');
 act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;
});


test('REAL local grid drag remains enabled alongside its TP SL and uses contract tick',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame;const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;global.requestAnimationFrame=f=>{frame=f;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host),edit=jest.fn(),scale={applyOptions:jest.fn(),options:()=>({autoScale:true})};
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:p=>p,coordinateToPrice:y=>y,priceScale:()=>scale}}};
 const position={id:'BTC',side:'SHORT',averagePrice:100,currentPrice:100,chartEditsBlocked:true,orders:[{id:'own',type:'STOP_MARKET',triggerPrice:120,editableProtection:'SL',priceTick:'0.5'}],grid:[{id:'g1',index:1,status:'PENDING',local:true,price:102,quantity:1,priceTick:'0.5'}]};
 act(()=>root.render(<ChartOrders api={api} position={position} real live onEdit={edit}/>));act(()=>frame());
 expect(host.querySelector('[aria-label="Mover SL"]').disabled).toBe(false);
 const button=host.querySelector('[aria-label="Mover G1 local"]');expect(button.disabled).toBe(false);expect(host.querySelector('[aria-label="Cancelar G1 local"]')).not.toBeNull();button.setPointerCapture=()=>{};button.releasePointerCapture=()=>{};
 const event=(name,y)=>{const e=new Event(name,{bubbles:true});Object.assign(e,{button:0,pointerId:1,clientY:y});act(()=>button.dispatchEvent(e));};
 event('pointerdown',102);event('pointermove',108.2);event('pointerup',108.2);expect(edit).toHaveBeenCalledWith('BTC','GRID','g1',108.5);
 act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;
});


test('drag submits final release coordinate and shows rejection beside chart',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame;const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;global.requestAnimationFrame=f=>{frame=f;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host),edit=jest.fn().mockResolvedValue({ok:false,error:'El SL debe quedar después de las reentradas.'}),scale={applyOptions:jest.fn(),options:()=>({autoScale:true})};
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:p=>p,coordinateToPrice:y=>y,priceScale:()=>scale}}};
 const position={id:'BTC',side:'SHORT',averagePrice:100,currentPrice:100,orders:[],grid:[{id:'g1',index:1,status:'PENDING',local:true,price:102,quantity:1,priceTick:'0.5'}]};
 act(()=>root.render(<ChartOrders api={api} position={position} real live onEdit={edit}/>));act(()=>frame());
 const b=host.querySelector('[aria-label="Mover G1 local"]');b.setPointerCapture=()=>{};b.releasePointerCapture=()=>{};
 const send=(type,y)=>{const e=new Event(type,{bubbles:true});Object.assign(e,{button:0,pointerId:1,clientY:y});b.dispatchEvent(e);};
 await act(async()=>{send('pointerdown',102);send('pointermove',106);send('pointerup',108.2);});
 expect(edit).toHaveBeenCalledWith('BTC','GRID','g1',108.5);expect(host.querySelector('[role="alert"]').textContent).toContain('El SL debe quedar');
 act(()=>frame());expect(host.querySelector('[aria-label="Mover G1 local"]').disabled).toBe(false);
 act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;
});

test('pending real drag keeps hand and every cancel cross visible and queues a second price-only move',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame,resolveFirst;const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;global.requestAnimationFrame=f=>{frame=f;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host),edit=jest.fn().mockImplementationOnce(()=>new Promise(r=>resolveFirst=r)).mockResolvedValue(true),scale={applyOptions:jest.fn(),options:()=>({autoScale:false})};
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:p=>p,coordinateToPrice:y=>y,priceScale:()=>scale}}};
 const position={id:'BTC',side:'SHORT',averagePrice:100,currentPrice:100,orders:[],grid:[{id:'g2',index:2,status:'PENDING',price:102,quantity:1,priceTick:'0.5'},{id:'g3',index:3,status:'PENDING',price:110,quantity:2,priceTick:'0.5'}]};
 act(()=>root.render(<ChartOrders api={api} position={position} real live onEdit={edit}/>));act(()=>frame());
 const b=host.querySelector('[aria-label="Mover G2"]');b.setPointerCapture=()=>{};b.releasePointerCapture=()=>{};
 const send=(type,y)=>{const e=new Event(type,{bubbles:true});Object.assign(e,{button:0,pointerId:1,clientY:y});b.dispatchEvent(e);};
 await act(async()=>{send('pointerdown',102);send('pointermove',106);send('pointerup',106);});act(()=>frame());
 expect(b.disabled).toBe(false);expect(b.style.cursor).toBe('grab');expect(host.querySelectorAll('[aria-label^="Cancelar G"]').length).toBe(2);expect(host.textContent).toContain('G2 | +6.00% | 1');expect(b.hasAttribute('title')).toBe(false);
 await act(async()=>{send('pointerdown',106);send('pointermove',109);send('pointerup',109);});
 expect(edit).toHaveBeenCalledTimes(1);await act(async()=>resolveFirst(true));expect(edit).toHaveBeenLastCalledWith('BTC','GRID','g2',109);
 act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;
});

test('Binance external conditional order supports price-only drag with its ALGO identity',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let frame;
 const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;global.requestAnimationFrame=f=>{frame=f;return 1;};global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host),edit=jest.fn().mockResolvedValue({ok:true,replacementClientId:'new-stop'}),scale={applyOptions:jest.fn(),options:()=>({autoScale:true})};
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:p=>p,coordinateToPrice:y=>y,priceScale:()=>scale}}};
 const position={id:'BTC',side:'SHORT',averagePrice:100,orders:[{id:'external',type:'STOP_MARKET',triggerPrice:120,quantity:7,editableProtection:'ALGO',priceTick:'0.5'}]};
 try{
  act(()=>root.render(<ChartOrders api={api} position={position} real live onEdit={edit}/>));act(()=>frame());
  const b=host.querySelector('[aria-label="Mover SL"]');expect(b.disabled).toBe(false);b.setPointerCapture=()=>{};b.releasePointerCapture=()=>{};
  await act(async()=>{for(const [type,y] of [['pointerdown',120],['pointermove',125],['pointerup',125]]){const e=new Event(type,{bubbles:true});Object.assign(e,{button:0,pointerId:1,clientY:y});b.dispatchEvent(e);}});
  expect(edit).toHaveBeenCalledWith('BTC','ALGO','external',125);expect(position.orders[0].quantity).toBe(7);
  const replaced={...position,orders:[{...position.orders[0],id:'new-order',clientAlgoId:'new-stop',triggerPrice:125}]};
  await act(async()=>root.render(<ChartOrders api={api} position={replaced} real live onEdit={edit}/>));act(()=>frame());
  expect(host.querySelectorAll('[aria-label="Mover SL"]')).toHaveLength(1);
 }finally{act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;}
});

test('planned grid levels are read-only and confirmed grid replaces its projection',()=>{
 const levels=chartLevels({provisionalLevels:[{label:'G1',price:'100',quantity:'1'},{label:'G2',price:'98',quantity:'2'}],averagePrice:100,grid:[{id:'real',index:2,status:'PENDING',price:98,quantity:2,priceTick:.1}]});
 expect(levels.some(l=>l.kind==='PREVIEW')).toBe(false);
 const planned=chartLevels({provisionalLevels:[{label:'G2',price:'98',quantity:'2'}]});
 expect(planned[0]).toMatchObject({kind:'PREVIEW',editable:false,label:'G2 · previsto',price:98});
});

test('dense labels stay separated within pane and overflow into another lane',()=>{
 const rows=Array.from({length:30},(_,id)=>({id,y:99}));const placed=placeOrderLabels(rows,100);
 expect(placed).toHaveLength(30);
 for(const row of placed){expect(row.labelY).toBeGreaterThanOrEqual(0);expect(row.labelY+18).toBeLessThanOrEqual(100);}
 for(let lane=0;lane<6;lane++){const labels=placed.filter(l=>l.lane===lane);for(let i=1;i<labels.length;i++)expect(labels[i].labelY-labels[i-1].labelY).toBeGreaterThanOrEqual(20);}
});
test('compact order displays distance and quantity without redundant price',()=>{
 expect(compactOrderLabel({label:'G2',kind:'GRID',price:102,quantity:7},100,{})).toBe('G2 | +2.00% | 7');
});

test('waiting or pending trailing never draws an activation level alongside TP and SL',()=>{
 const p={side:'LONG',averagePrice:0.0856,currentPrice:0.0834,quantity:24715,
  trailingState:{status:'WAITING',activationPercent:'0.65'},tpPrice:0.0864,slPrice:0.075};
 const trail={kind:'TRAILING',enabled:true,activationPercent:'0.65'};
 for(const extra of [{},{pendingConfiguration:[trail]},{pendingConfiguration:[trail],configurationFailure:'timeout'},
   {trailingActive:true,trailingStopPrice:0.086,currentPrice:0.089}]){
  expect(chartLevels({...p,...extra}).map(l=>l.label)).toEqual(['PROM','TP','SL']);
 }
 const labels=chartLevels({...p,pendingConfiguration:[trail,{kind:'TP',price:'0.09',enabled:true}]}).map(l=>l.label);
 expect(labels).toContain('TP · pendiente');
 expect(labels.some(l=>l.startsWith('TRAIL'))).toBe(false);
});
test.each([['LONG',102,101],['SHORT',98,99]])('only a profitable %s stop tracks the engine after activation',(side,mark,stop)=>{
 const p={side,quantity:2,averagePrice:100,currentPrice:mark,trailingActive:true,trailingStopPrice:stop};
 const trail=pos=>chartLevels(pos).filter(l=>l.kind==='TRAIL');
 expect(trail(p)).toMatchObject([{price:stop}]);
 const state={status:'ACTIVE',stopPrice:String(stop),activationPercent:'0.65'};
 expect(trail({...p,trailingState:state})).toMatchObject([{price:stop}]);
 expect(trail({...p,trailingState:{...state,status:'STOPPED'}})).toEqual([]);
 expect(trail({...p,trailingStopPrice:100})).toEqual([]);
 expect(trail({...p,currentPrice:200-mark})).toEqual([]);
 expect(trail({...p,takerCommissionRate:0.001,openCommissionUsdt:2})).toEqual([]);
});

test('REAL chart adds the stop only on activation and removes it when rearmed',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const raf=global.requestAnimationFrame,cancel=global.cancelAnimationFrame;
 let frame;
 global.requestAnimationFrame=fn=>{frame=fn;return 1;};
 global.cancelAnimationFrame=()=>{};
 const host=document.createElement('div'),root=createRoot(host);
 const api={current:{chart:{panes:()=>[{getHeight:()=>200}],priceScale:()=>({width:()=>70})},candle:{priceToCoordinate:p=>p*1000}}};
 const render=(status,currentPrice)=>{
  const position={id:'SKYAIUSDT:BOTH',side:'LONG',averagePrice:.0856,currentPrice,quantity:24715,
   orders:[{id:'fixed',type:'TAKE_PROFIT_MARKET',triggerPrice:'.0864'}],
   trailingState:{status,activationPercent:'0.65',stopPrice:status==='ACTIVE'?'.08615':null}};
  act(()=>root.render(<ChartOrders api={api} position={position} real readOnly live/>));
  act(()=>frame());
  expect(host.textContent).toContain('TP');
 };
 try{
  render('WAITING',.0834);expect(host.textContent).not.toContain('TRAIL');
  render('ACTIVE',.0862);expect(host.textContent).toContain('TRAIL');
  render('WAITING',.0858);expect(host.textContent).not.toContain('TRAIL');
 }finally{
  act(()=>root.unmount());global.requestAnimationFrame=raf;global.cancelAnimationFrame=cancel;
 }
});
