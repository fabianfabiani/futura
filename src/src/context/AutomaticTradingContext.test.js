import React,{act} from 'react';import {createRoot} from 'react-dom/client';

import {AutomaticTradingProvider,useAutomaticTrading} from './AutomaticTradingContext';

import RealAutomaticButton from '../components/RealAutomaticButton';

import {DEFAULT_TRADING_SETTINGS} from '../services/gridMath';

let mockSettings,mockMarket,current,mockAccount;const mockRefresh=jest.fn();

jest.mock('./TradingContext',()=>({useTrading:()=>({settings:mockSettings})}));

jest.mock('./MarketContext',()=>({useMarket:()=>mockMarket}));

jest.mock('./RealAccountContext',()=>({useRealAccount:()=>mockAccount}));

function Probe(){current=useAutomaticTrading();return null;}

let root,host;

beforeEach(()=>{localStorage.clear();global.IS_REACT_ACT_ENVIRONMENT=true;jest.useFakeTimers();jest.setSystemTime(100000);host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);

 mockAccount={account:{receivedAt:Date.now()},error:'',refresh:mockRefresh};
 mockSettings={...DEFAULT_TRADING_SETTINGS,mode:'REAL',sizeUnit:'MARGIN_USDT',gridEnabled:false};mockMarket={scanning:true,status:'connected',alerts:[],profiles:[{id:'p',name:'Alerta 1',enabled:true,direction:'BOTH',threshold:3,windowMinutes:30,minPrice:0,minVolume:0,whitelist:''}]};

 window.binanceDemo={automaticUpdate:jest.fn().mockResolvedValue({ok:true,data:{enabled:true}}),automaticStop:jest.fn().mockResolvedValue({ok:true,data:{enabled:false,records:[]}}),automaticArm:jest.fn().mockImplementation(async()=>({ok:true,data:{enabled:true,token:'t',armedAt:Date.now(),records:[]}})),automaticPulse:jest.fn().mockResolvedValue({ok:true,data:{enabled:true,records:[]}}),automaticSignal:jest.fn().mockResolvedValue({ok:true,data:{id:'a',symbol:'BTCUSDT',status:'DONE',message:'Entrada confirmada'}})};

});

afterEach(()=>{act(()=>root.unmount());host.remove();delete window.binanceDemo;jest.useRealTimers();});

const render=()=>act(async()=>root.render(<AutomaticTradingProvider><Probe/><RealAutomaticButton/></AutomaticTradingProvider>));

const button=t=>[...document.querySelectorAll('button')].find(b=>b.textContent===t);

test('automatic activates directly, ignores old alerts and stays enabled after a skipped alert',async()=>{

 mockMarket.alerts=[{id:'old',timestamp:99999}];await render();

 await act(async()=>button('Automático').click());expect(current.enabled).toBe(true);expect(document.querySelector('[role="dialog"]')).toBeNull();expect(window.binanceDemo.automaticSignal).not.toHaveBeenCalled();

 window.binanceDemo.automaticSignal.mockResolvedValueOnce({ok:true,data:{id:'a',status:'SKIPPED',message:'Leverage mismatch'}});

 jest.setSystemTime(100001);mockMarket.alerts=[{id:'a',profileId:'p',timestamp:100001,symbol:'BTCUSDT',type:'SHORT',change:4,price:100,volume24h:1000},...mockMarket.alerts];await render();expect(current.enabled).toBe(true);expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(1);

 jest.setSystemTime(100002);mockMarket.alerts=[{...mockMarket.alerts[0],id:'b',timestamp:100002},...mockMarket.alerts];await render();expect(current.enabled).toBe(true);expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(2);

 await act(async()=>button('Automático').click());expect(current.enabled).toBe(false);

});

test('valid configuration updates keep automatic active but stopped scanner disarms',async()=>{await render();await act(async()=>current.arm());mockSettings={...mockSettings,tpPercent:2};await render();expect(current.enabled).toBe(true);expect(window.binanceDemo.automaticUpdate).toHaveBeenCalledTimes(1);mockMarket={...mockMarket,scanning:false};await render();expect(current.enabled).toBe(false);});

test('lost heartbeat disarms and activation in progress can be canceled',async()=>{

 await render();await act(async()=>current.arm());window.binanceDemo.automaticPulse.mockResolvedValue({ok:false,error:'network unavailable'});await act(async()=>jest.advanceTimersByTime(2000));expect(current.enabled).toBe(true);window.binanceDemo.automaticPulse.mockResolvedValue({ok:true,data:{enabled:false,message:'Cuenta cambiada'}});await act(async()=>jest.advanceTimersByTime(2000));expect(current.enabled).toBe(false);

 let release;window.binanceDemo.automaticArm.mockImplementation(()=>new Promise(r=>release=r));let pending;act(()=>{pending=current.arm();});await act(async()=>current.stop());await act(async()=>{release({ok:true,data:{enabled:true,token:'late',armedAt:Date.now()}});await pending;});expect(current.enabled).toBe(false);

});





test('market disconnect during activation rejects a late authorization',async()=>{

 await render();let release;window.binanceDemo.automaticArm.mockImplementation(()=>new Promise(r=>release=r));let pending;

 act(()=>{pending=current.arm();});mockMarket={...mockMarket,status:'disconnected'};await render();

 await act(async()=>{release({ok:true,data:{enabled:true,token:'late',armedAt:Date.now()}});await pending;});

 expect(current.enabled).toBe(false);expect(window.binanceDemo.automaticStop).toHaveBeenCalledTimes(2);

});





test('temporary market outage pauses dispatch and resumes fresh signals without disarming',async()=>{

 await render();await act(async()=>current.arm());const stops=window.binanceDemo.automaticStop.mock.calls.length;

 mockMarket={...mockMarket,status:'disconnected',alerts:[{id:'a',profileId:'p',timestamp:100001,symbol:'BTCUSDT',type:'SHORT',change:4,price:100,volume24h:1000}]};await render();

 expect(current.enabled).toBe(true);expect(window.binanceDemo.automaticSignal).not.toHaveBeenCalled();expect(window.binanceDemo.automaticStop).toHaveBeenCalledTimes(stops);

 mockMarket={...mockMarket,status:'connected'};await render();expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(1);expect(current.enabled).toBe(true);

});

test('temporarily incomplete settings pause entries and valid correction resumes automatic',async()=>{

 await render();await act(async()=>current.arm());window.binanceDemo.automaticUpdate.mockResolvedValueOnce({ok:false,error:'Configuración incompleta'});mockSettings={...mockSettings,leverage:0};await render();expect(current.enabled).toBe(true);

 mockMarket.alerts=[{id:'a',profileId:'p',timestamp:100001,symbol:'BTCUSDT',type:'SHORT',change:4,price:100,volume24h:1000}];await render();expect(window.binanceDemo.automaticSignal).not.toHaveBeenCalled();

 mockSettings={...mockSettings,leverage:5};await render();expect(current.enabled).toBe(true);expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(1);

});


test('stale UI warning allows fresh backend verification and preserves activation errors',async()=>{
 mockAccount={account:{receivedAt:1},error:'temporary network warning',refresh:mockRefresh};await render();
 window.binanceDemo.automaticArm.mockResolvedValueOnce({ok:false,error:'SL pendiente JCTUSDT'});
 await act(async()=>current.arm());expect(window.binanceDemo.automaticArm).toHaveBeenCalledTimes(1);expect(current.enabled).toBe(false);expect(current.activationError).toBe('SL pendiente JCTUSDT');
 await act(async()=>current.arm());expect(current.enabled).toBe(true);expect(current.activationError).toBe('');
});

test('fresh simultaneous alerts reach the serialized backend without waiting for a previous grid',async()=>{
 await render();await act(async()=>current.arm());const finish=[];window.binanceDemo.automaticSignal.mockImplementation(()=>new Promise(resolve=>finish.push(resolve)));
 mockMarket.alerts=['BTCUSDT','ETHUSDT','SOLUSDT'].map((symbol,i)=>({id:'burst'+i,symbol,profileId:'p',timestamp:100001,type:'SHORT',change:4,price:100,volume24h:1000}));jest.setSystemTime(100001);
 await render();expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(3);
 await render();expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(3);
 await act(async()=>finish.forEach((resolve,i)=>resolve({ok:true,data:{id:'burst'+i,status:'DONE',message:'Confirmada'}})));expect(current.records).toHaveLength(3);
});


test('IPC failures remain visible after heartbeat and remount without retrying the order',async()=>{
 await render();await act(async()=>current.arm());window.binanceDemo.automaticSignal.mockRejectedValueOnce(Error('IPC timeout'));
 mockMarket.alerts=[{id:'lost',symbol:'ETHUSDT',profileName:'Alerta 1',profileId:'p',timestamp:100001,type:'SHORT',change:4,price:100,volume24h:1000}];jest.setSystemTime(100001);await render();
 expect(current.records[0]).toMatchObject({id:'lost',status:'REVIEW'});expect(current.records[0].message).toContain('IPC timeout');await act(async()=>jest.advanceTimersByTime(2000));expect(current.records[0].id).toBe('lost');expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(1);
 act(()=>root.unmount());root=createRoot(host);await render();expect(current.records[0].id).toBe('lost');
});

test('skipped bursts do not force extra account snapshots',async()=>{
 await render();await act(async()=>current.arm());mockRefresh.mockClear();window.binanceDemo.automaticSignal.mockResolvedValue({ok:true,data:{id:'skip',status:'SKIPPED',message:'Posición abierta'}});
 jest.setSystemTime(100001);mockMarket.alerts=[{id:'skip',timestamp:100001,symbol:'BTCUSDT',profileId:'p',type:'SHORT',change:4,price:100,volume24h:1000}];await render();expect(mockRefresh).not.toHaveBeenCalled();
});
