import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import RealProtectionControls from './RealProtectionControls';
let root,host,engine,position;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
position={id:'BTCUSDT:BOTH',symbol:'BTCUSDT',orders:[{id:'algo:1',clientAlgoId:'owned',symbol:'BTCUSDT',editableProtection:'SL',status:'NEW',triggerPrice:'90',closePosition:true}]};
engine={capabilities:{create:true},actions:{moveProtection:jest.fn().mockResolvedValue({change:{phase:'CONFIRMED'}})}};});
afterEach(()=>{act(()=>root.unmount());host.remove();});
const render=()=>act(()=>root.render(<RealProtectionControls engine={engine} position={position}/>));
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
async function review(){
 render();
 act(()=>Simulate.mouseDown(host.querySelector('[role=combobox]'),{button:0}));
 act(()=>document.querySelector('[role=option]').click());
 const field=[...host.querySelectorAll('input')].find(e=>e.value==='90');
 act(()=>Simulate.change(field,{target:{value:'95'}}));
 act(()=>button('Revisar cambio TP / SL').click());
}
test('review and cancel do not send; explicit confirmation sends once',async()=>{
 await review();expect(engine.actions.moveProtection).not.toHaveBeenCalled();
 act(()=>button('Cancelar').click());expect(engine.actions.moveProtection).not.toHaveBeenCalled();
 act(()=>button('Revisar cambio TP / SL').click());
 await act(async()=>button('Confirmar cambio REAL').click());
 expect(engine.actions.moveProtection).toHaveBeenCalledTimes(1);
 expect(engine.actions.moveProtection).toHaveBeenCalledWith(position,position.orders[0],'95');
 expect(host.textContent).toContain('confirmado por Binance');
});
test('replacement outside app invalidates visible confirmation',async()=>{
 await review();position={...position,orders:[]};render();
 expect(button('Confirmar cambio REAL').disabled).toBe(true);
 expect(engine.actions.moveProtection).not.toHaveBeenCalled();
});
