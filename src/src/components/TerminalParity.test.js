import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider, createTheme, CssBaseline, Paper } from '@mui/material';
import ActivityPanel from './ActivityPanel';
import ManualTicket from './ManualTicket';
import RealManualTicket from './RealManualTicket';
import { realDetailRows } from './RealActivity';
jest.mock('../context/TradingContext',()=>({useTrading:()=>({})}));
jest.mock('./ContractReview',()=>()=>null);
const position={id:'p',symbol:'TESTUSDT',side:'SHORT',leverage:20,quantity:100,averagePrice:.00452,currentPrice:.0044,pnl:.01,roe:4,grid:[],fills:[],orders:[{id:'sl',type:'STOP_MARKET',triggerPrice:'.005',closePosition:true}],strategy:{marginType:'CROSSED'},usedInitialMargin:.0226,initialMargin:.0226,notional:.44};
function engine(real=false) {return {mode:real?'REAL':'SIMULATION',selectedSymbol:'TESTUSDT',positions:[position],account:{receivedAt:1,available:500},source:{settings:{simulationFeePercent:.05},availableSimulationMargin:500},actions:{createOrder:jest.fn(),closePosition:jest.fn()},queries:{},capabilities:{create:true},selectSymbol:jest.fn(),selectPosition:jest.fn()};}
let host,root;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(()=>{act(()=>root.unmount());host.remove();});
test('SIM and REAL use identical position columns, tabs and localized small prices',()=>{
 const headers=[];for(const real of [false,true]){act(()=>root.render(<ActivityPanel engine={engine(real)}/>));headers.push([...host.querySelectorAll('thead th')].map(c=>c.textContent));expect(host.textContent).toContain('0,00452');expect(host.textContent).toContain('0,01 USDT');expect(host.textContent).toContain('+2,65%');expect([...host.querySelectorAll('[role=tab]')].map(t=>t.textContent)).toEqual(['Posiciones (1)','Pendientes (0)','Ejecuciones','Historial','Últimas ejecuciones']);}
 expect(headers[0]).toEqual(headers[1]);
});
test('REAL expands only with the arrow and never submits from row selection',()=>{
 const e=engine(true);act(()=>root.render(<ActivityPanel engine={e}/>));const row=host.querySelector('tbody tr');act(()=>row.click());expect(e.selectPosition).toHaveBeenCalledWith(position);expect(host.querySelector('table[aria-label]')).toBeNull();e.selectPosition.mockClear();act(()=>row.querySelector('[aria-label]').click());expect(e.selectPosition).not.toHaveBeenCalled();expect(host.querySelector('table[aria-label]').textContent).toContain('STOP_MARKET');expect(e.actions.createOrder).not.toHaveBeenCalled();
});
test('same ticket field order and sections, REAL keeps unsupported entry readonly',()=>{
 const e=engine();e.positions=[];act(()=>root.render(<ManualTicket engine={e} symbol="TESTUSDT" price={.0044}/>));const labels=[...host.querySelectorAll('label')].slice(0,3).map(l=>l.textContent);const r=engine(true);r.positions=[];act(()=>root.render(<RealManualTicket engine={r}/>));expect([...host.querySelectorAll('label')].slice(0,3).map(l=>l.textContent.replace('Apalancamiento máximo','Apalancamiento'))).toEqual(labels);for(const text of ['Grid','TP · Trailing · SL','Plantillas','Guardar'])expect(host.textContent).toContain(text);expect(host.querySelector('[title^="Se aplica al enviar"]')).not.toBeNull();expect(r.actions.createOrder).not.toHaveBeenCalled();
});
test('exchange protections without quantities never acquire invented zero fills or notional',()=>{
 const rows=realDetailRows(position);expect(rows[0]).toMatchObject({quantity:null,notional:null,percent:null,closePosition:true});
 const partial=realDetailRows({...position,orders:[],gridDetails:[{index:1,quantity:'100',executedQty:'25',price:'.005',averagePrice:'.0049',notional:'.5',status:'PARTIAL'}]})[0];expect(partial.percent).toBe(25);expect(partial.executionPrice).toBe(.0049);
});
test('optional offline visual fixture uses only synthetic data',()=>{
 if(!process.env.FS_PARITY_VISUAL)return;
 const fs=require('fs');
 const theme=createTheme({palette:{mode:'dark',background:{default:'#0b0f14',paper:'#151b23'},primary:{main:'#f0b90b'},success:{main:'#0ecb81'},error:{main:'#f6465d'}},typography:{fontFamily:'Segoe UI, sans-serif'}});
 const views=[false,true].map(real=>{const e=engine(real);if(!process.env.FS_OPEN_POSITION_VISUAL)e.positions=[];return <section key={String(real)} style={{width:850,padding:12}}><h2>{real?'REAL':'SIM'} · datos de prueba</h2><div style={{display:'flex',gap:12}}><div style={{flex:1,height:590,background:'#0e141d',padding:20}}>Área del gráfico compartida</div><Paper style={{width:310,padding:10,height:590,overflow:'auto'}}>{real?<RealManualTicket engine={e}/>:<ManualTicket symbol="TESTUSDT" engine={e} price={.0044}/>}</Paper></div><div style={{marginTop:15}}><ActivityPanel engine={engine(real)}/></div></section>;});
 act(()=>root.render(<ThemeProvider theme={theme}><CssBaseline/><div style={{display:'flex'}}>{views}</div></ThemeProvider>));
 const css=[...document.styleSheets].flatMap(sheet=>[...sheet.cssRules].map(rule=>rule.cssText)).join('\n');
 fs.writeFileSync(process.env.FS_PARITY_VISUAL,'<!doctype html><html><head><meta charset="utf-8"><style>'+css+'</style></head><body>'+host.innerHTML+'</body></html>');
});


test('waiting grid projected average is never displayed as an execution',()=>{
 const rows=realDetailRows({orders:[],gridDetails:[{index:1,quantity:'100',executedQty:'0',price:'.005',averagePrice:'.0049',status:'WAITING'}]});
 expect(rows[0].executionPrice).toBeNull();expect(rows[0].filled).toBe(0);
});
