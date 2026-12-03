const mockSelect=jest.fn();
jest.mock('../context/TradingContext',()=>({useTrading:()=>({setSelectedSymbol:mockSelect})}));
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import MissedAlerts,{AutomaticNotice} from './MissedAlerts';
let mockAuto,mockMarket,mockReal={};
jest.mock('../context/RealAccountContext',()=>({useRealAccount:()=>mockReal}));
jest.mock('../context/AutomaticTradingContext',()=>({useAutomaticTrading:()=>mockAuto}));
jest.mock('../context/MarketContext',()=>({useMarket:()=>mockMarket}));
test('notice replaces last failure on a new alert and reports confirmed success',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div'),root=createRoot(host);
 mockMarket={alerts:[]};mockAuto={enabled:true,records:[{id:'a',symbol:'AGTUSDT',status:'SKIPPED',message:'Fondos insuficientes',at:1}]};
 try{act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('Fondos insuficientes');mockMarket.alerts=[{id:'b',symbol:'BTCUSDT',timestamp:2}];act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('BTCUSDT');expect(host.textContent).not.toContain('Fondos insuficientes');mockAuto.records.unshift({id:'b',symbol:'BTCUSDT',status:'DONE',at:3});act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('Entrada confirmada.');}finally{act(()=>root.unmount());}
});
test('history retains skipped and review with reasons but excludes successful entries',()=>{
 const host=document.createElement('div'),root=createRoot(host);mockAuto={records:[{id:'a',symbol:'AGTUSDT',status:'SKIPPED',message:'Motor ocupado',at:1},{id:'b',symbol:'ETHUSDT',status:'REVIEW',message:'Entrada ejecutada; falta grid',at:2},{id:'c',symbol:'BTCUSDT',status:'DONE',at:3}]};
 try{act(()=>root.render(<MissedAlerts/>));expect(host.textContent).toContain('Motor ocupado');expect(host.textContent).toContain('Entrada ejecutada; falta grid');expect(host.textContent).not.toContain('BTCUSDT');expect(host.querySelector('tbody tr').textContent).toContain('ETHUSDT');}finally{act(()=>root.unmount());}
});


test('clear button hides missed alerts persistently without deleting engine records',()=>{
 localStorage.clear();const host=document.createElement('div');let root=createRoot(host);
 mockAuto={clearNotice:jest.fn(),records:[{id:'clear-a',symbol:'AGTUSDT',status:'SKIPPED',message:'Motor ocupado',at:1}]};
 act(()=>root.render(<MissedAlerts/>));act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Limpiar alertas').click());
 expect(mockAuto.clearNotice).toHaveBeenCalledTimes(1);expect(host.querySelectorAll('tbody tr')).toHaveLength(0);expect(mockAuto.records).toHaveLength(1);
 act(()=>root.unmount());root=createRoot(host);act(()=>root.render(<MissedAlerts/>));expect(host.querySelectorAll('tbody tr')).toHaveLength(0);
 mockAuto.records=[...mockAuto.records,{id:'new-a',symbol:'ETHUSDT',status:'SKIPPED',message:'Nueva alerta',at:2}];
 act(()=>root.render(<MissedAlerts/>));expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
 act(()=>root.unmount());localStorage.clear();
});


test('startup and clear cutoff hide old notices but allow later alerts',()=>{
 const host=document.createElement('div'),root=createRoot(host);mockAuto={noticeSince:100,enabled:true,records:[{id:'old',at:90,status:'SKIPPED',symbol:'AGTUSDT',message:'Anterior'}]};mockMarket={alerts:[{id:'old',timestamp:90,symbol:'AGTUSDT'}]};
 try{act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toBe('');mockMarket.alerts.unshift({id:'new',timestamp:101,symbol:'ETHUSDT'});act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('ETHUSDT');mockAuto.noticeSince=102;act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toBe('');}finally{act(()=>root.unmount());}
});

test('new alert remains visible despite prior activation rejection',()=>{
 const host=document.createElement('div'),root=createRoot(host);mockAuto={activationError:'SL pendiente JCTUSDT',enabled:false,records:[]};mockMarket={alerts:[{id:'new',timestamp:200,symbol:'BTCUSDT'}]};
 try{act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('BTCUSDT');expect(host.textContent).not.toContain('SL pendiente JCTUSDT');}finally{act(()=>root.unmount());}
});

test('entry warning disappears only after a newer account confirms the symbol is closed, retaining history',()=>{
 const host=document.createElement('div'),root=createRoot(host);mockMarket={alerts:[]};mockAuto={records:[{id:'cyber',at:100,status:'REVIEW',symbol:'CYBERUSDT',message:'Entrada ejecutada; grid no activado'}]};
 try{mockReal={account:{receivedAt:99,positions:[]}};act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('grid no activado');
 mockReal={account:{receivedAt:101,positions:[{symbol:'CYBERUSDT',quantity:'1'}]}};act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('grid no activado');
 mockReal={account:{receivedAt:102,positions:[]}};act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toBe('');expect(mockAuto.records).toHaveLength(1);
 }finally{mockReal={};act(()=>root.unmount());}
});


test('queued entries are visible and clearing does not hide their later outcome',()=>{
 localStorage.clear();const host=document.createElement('div'),root=createRoot(host);mockAuto={records:[{id:'queued',symbol:'ETHUSDT',status:'PROCESSING',message:'En cola',at:1}]};act(()=>root.render(<MissedAlerts/>));expect(host.textContent).toContain('En proceso');act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Limpiar alertas').click());expect(host.textContent).toContain('ETHUSDT');mockAuto.records[0]={...mockAuto.records[0],status:'SKIPPED',message:'Fondos insuficientes'};act(()=>root.render(<MissedAlerts/>));expect(host.textContent).toContain('Fondos insuficientes');act(()=>root.unmount());
});

test('new LONG signal replaces activation warning and opens its chart',()=>{const host=document.createElement('div'),root=createRoot(host);mockAuto={enabled:false,activationError:'TP y SL inválidos',records:[]};mockMarket={alerts:[{id:'x',symbol:'ETHUSDT',type:'LONG',timestamp:10}]};try{act(()=>root.render(<AutomaticNotice/>));expect(host.textContent).toContain('LONG ETHUSDT');expect(host.textContent).not.toContain('TP y SL');act(()=>host.querySelector('button').click());expect(mockSelect).toHaveBeenCalledWith('ETHUSDT');}finally{act(()=>root.unmount());}});
