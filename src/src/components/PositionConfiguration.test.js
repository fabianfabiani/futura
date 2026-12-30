import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import RealActivity from './RealActivity';
import {ThemeProvider,createTheme,CssBaseline} from '@mui/material';
const position={id:'ETHUSDT:BOTH',symbol:'ETHUSDT',side:'SHORT',quantity:2,averagePrice:100,currentPrice:100,leverage:10,initialMargin:20,orders:[],grid:[],exchangeIdentity:{quantity:'-2',entryPrice:'100',updateTime:1}};
let root,host,engine;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);engine={mode:'REAL',selectedSymbol:'BTCUSDT',positions:[position],account:{receivedAt:1},queries:{},capabilities:{create:true,edit:true},actions:{configurePosition:jest.fn().mockResolvedValue(undefined),closePosition:jest.fn()},selectPosition:jest.fn()};});
afterEach(()=>{act(()=>root.unmount());host.remove();});
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
const theme=createTheme({palette:{mode:'dark',background:{default:'#0b0f14',paper:'#21272d'},primary:{main:'#57c7b1'},error:{main:'#f6465d'}}});
const view=()=><ThemeProvider theme={theme}><CssBaseline/><RealActivity engine={engine}/></ThemeProvider>;
async function open(){await act(async()=>root.render(view()));await act(async()=>host.querySelector('[aria-label="Configurar ETHUSDT"]').click());}
test('Configure edits the row position without selecting the chart or submitting an entry',async()=>{
 await open();expect(engine.selectPosition).not.toHaveBeenCalled();expect(engine.actions.configurePosition).not.toHaveBeenCalled();
 if(process.env.FS_POSITION_VISUAL){
  const css=[...document.styleSheets].flatMap(sheet=>[...sheet.cssRules].map(rule=>rule.cssText)).join('\n');
  require('fs').writeFileSync(process.env.FS_POSITION_VISUAL,'<!doctype html><meta charset="utf-8"><style>'+css+'</style><body>'+document.body.innerHTML.replaceAll('./coin-icons/','./src/public/coin-icons/')+'</body>');
 }
 expect(button('Guardar cambios').disabled).toBe(true);
 act(()=>document.querySelector('[role="dialog"] input[type="checkbox"]').click());
 await act(async()=>button('Guardar cambios').click());
 expect(engine.actions.configurePosition).toHaveBeenCalledWith(position,[{kind:'SL',order:undefined,enabled:true,price:'103',percent:'3'}]);
 expect(engine.actions.closePosition).not.toHaveBeenCalled();expect(document.querySelector('[role="dialog"]')).toBeNull();
});
test('a fill while editing preserves edits and submits against the refreshed size',async()=>{
 await open();act(()=>document.querySelector('[role="dialog"] input[type="checkbox"]').click());
 engine={...engine,positions:[{...position,quantity:3,exchangeIdentity:{...position.exchangeIdentity,quantity:'-3'}}]};
 await act(async()=>root.render(view()));
 expect(button('Guardar cambios').disabled).toBe(false);await act(async()=>button('Guardar cambios').click());expect(engine.actions.configurePosition).toHaveBeenCalledWith(engine.positions[0],expect.any(Array));
});
test('an uncertain result stays visible and cannot resend by double-clicking Save',async()=>{
 engine.actions.configurePosition.mockRejectedValue(Error('Cambio pendiente de confirmar.'));
 await open();act(()=>document.querySelector('[role="dialog"] input[type="checkbox"]').click());
 await act(async()=>{button('Guardar cambios').click();button('Guardar cambios').click();});
 expect(engine.actions.configurePosition).toHaveBeenCalledTimes(1);expect(button('Guardar cambios').disabled).toBe(true);expect(document.body.textContent).toContain('Cambio pendiente de confirmar');
});
test('refresh keeps edited SL but adopts an untouched TP changed remotely',async()=>{
 await open();act(()=>document.querySelector('[role="dialog"] input[type="checkbox"]').click());
 engine={...engine,positions:[{...position,orders:[{id:'remote-tp',type:'TAKE_PROFIT_MARKET',triggerPrice:'97',status:'NEW'}]}]};
 await act(async()=>root.render(view()));
 await act(async()=>button('Guardar cambios').click());
 expect(engine.actions.configurePosition).toHaveBeenCalledWith(engine.positions[0],[{kind:'SL',order:undefined,enabled:true,price:'103',percent:'3'}]);
});

test('safe pre-send position mismatch refreshes and retries once without losing edits',async()=>{engine.refresh=jest.fn();engine.actions.configurePosition.mockRejectedValueOnce(Error('La posición cambió; abrí nuevamente Configurar.')).mockResolvedValue(undefined);await open();act(()=>document.querySelector('[role="dialog"] input[type="checkbox"]').click());await act(async()=>button('Guardar cambios').click());expect(engine.refresh).toHaveBeenCalledTimes(1);expect(engine.actions.configurePosition).toHaveBeenCalledTimes(1);engine={...engine,positions:[{...position,quantity:3,exchangeIdentity:{...position.exchangeIdentity,quantity:'-3',updateTime:2}}]};await act(async()=>root.render(view()));expect(engine.actions.configurePosition).toHaveBeenCalledTimes(2);expect(engine.actions.configurePosition.mock.calls[1][0].quantity).toBe(3);expect(document.querySelector('[role="dialog"]')).toBeNull();});
test('defense alone saves the REAL position identity without editing TP, SL or trailing',async()=>{
 const previous=window.binanceDemo;
 const config={enabled:false,activation:30,levels:[{bounce:5,percent:10},{bounce:10,percent:15},{bounce:15,percent:25}]};
 const save=jest.fn(async input=>({ok:true,data:{...input,revision:'b'}}));
 window.binanceDemo={defenseState:async()=>({ok:true,data:{revision:'a',config}}),configureDefense:save};
 try{
  await open();
  await act(async()=>{await Promise.resolve();});
  const label=[...document.querySelectorAll('label')].find(l=>l.textContent==='Reducción defensiva');
  expect(label.querySelector('input').checked).toBe(false);
  act(()=>label.querySelector('input').click());
  await act(async()=>button('Guardar cambios').click());
  expect(save).toHaveBeenCalledWith({revision:'a',symbol:position.symbol,expectedPosition:position.exchangeIdentity,applyOpen:false,config:{...config,enabled:true}});
  expect(engine.actions.configurePosition).not.toHaveBeenCalled();
 }finally{window.binanceDemo=previous;}
});

test('B and C share a limit, C can run alone and invalid loss steps cannot be saved', async()=>{
 const previous=window.binanceDemo;
 const config={enabled:false,recovery:true,loss:false,waitGrid:true,limit:60,activation:30,levels:[{bounce:5,percent:10},{bounce:10,percent:15},{bounce:15,percent:25}],lossLevels:[1,2,3].map(loss=>({loss,percent:20}))};
 const save=jest.fn(async input=>({ok:true,data:{...input,revision:'b'}}));
 window.binanceDemo={defenseState:async()=>({ok:true,data:{revision:'a',config}}),configureDefense:save};
 const input=text=>{const label=[...document.querySelectorAll('label')].find(l=>l.textContent===text);return label.control||label.querySelector('input');};
 const toggle=text=>act(()=>input(text).click());
 const fill=(label,value)=>act(()=>{const field=input(label);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value);field.dispatchEvent(new Event('input',{bubbles:true}));});
 try{
  await open();toggle('Reducción defensiva');
  expect(input('Esperar a que finalice el grid').checked).toBe(true);
  expect(input('B · Recuperación').checked).toBe(true);
  toggle('C · Pérdida acumulada');expect(input('B · Recuperación').checked).toBe(true);
  fill('Pérdida 2 %','1');expect(button('Guardar cambios').disabled).toBe(true);
  fill('Pérdida 2 %','1,75');fill('Límite conjunto %','55');
  toggle('B · Recuperación');expect(input('C · Pérdida acumulada').checked).toBe(true);
  toggle('Esperar a que finalice el grid');expect(document.body.textContent).toContain('cancelará las reentradas');
  await act(async()=>button('Guardar cambios').click());
  expect(save).toHaveBeenCalledWith(expect.objectContaining({config:expect.objectContaining({enabled:true,recovery:false,loss:true,limit:'55',waitGrid:false,lossLevels:[{loss:1,percent:20},{loss:'1,75',percent:20},{loss:3,percent:20}]})}));
  expect(engine.actions.configurePosition).not.toHaveBeenCalled();
 }finally{window.binanceDemo=previous;}
});
