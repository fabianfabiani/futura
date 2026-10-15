import React,{act} from 'react';import {createRoot} from 'react-dom/client';
import {AutomaticTradingProvider,useAutomaticTrading} from './AutomaticTradingContext';
import RealAutomaticButton from '../components/RealAutomaticButton';
import {DEFAULT_TRADING_SETTINGS} from '../services/gridMath';
let mockSettings,mockMarket,current;const mockRefresh=jest.fn();
jest.mock('./TradingContext',()=>({useTrading:()=>({settings:mockSettings})}));
jest.mock('./MarketContext',()=>({useMarket:()=>mockMarket}));
jest.mock('./RealAccountContext',()=>({useRealAccount:()=>({account:{receivedAt:Date.now()},error:'',refresh:mockRefresh})}));
function Probe(){current=useAutomaticTrading();return null;}
let root,host;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;jest.useFakeTimers();jest.setSystemTime(100000);host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
 mockSettings={...DEFAULT_TRADING_SETTINGS,mode:'REAL',sizeUnit:'MARGIN_USDT',gridEnabled:false};mockMarket={scanning:true,status:'connected',alerts:[],profiles:[{id:'p',name:'Alerta 1',enabled:true,direction:'BOTH',threshold:3,windowMinutes:30,minPrice:0,minVolume:0,whitelist:''}]};
 window.binanceDemo={automaticStop:jest.fn().mockResolvedValue({ok:true,data:{enabled:false,records:[]}}),automaticArm:jest.fn().mockImplementation(async()=>({ok:true,data:{enabled:true,token:'t',armedAt:Date.now(),records:[]}})),automaticPulse:jest.fn().mockResolvedValue({ok:true,data:{enabled:true,records:[]}}),automaticSignal:jest.fn().mockResolvedValue({ok:true,data:{id:'a',symbol:'BTCUSDT',status:'DONE',message:'Entrada confirmada'}})};
});
afterEach(()=>{act(()=>root.unmount());host.remove();delete window.binanceDemo;jest.useRealTimers();});
const render=()=>act(async()=>root.render(<AutomaticTradingProvider><Probe/><RealAutomaticButton/></AutomaticTradingProvider>));
const button=t=>[...document.querySelectorAll('button')].find(b=>b.textContent===t);
test('automatic needs review and explicit real-money activation; old alerts never fire',async()=>{
 mockMarket.alerts=[{id:'old',timestamp:99999}];await render();expect(current.enabled).toBe(false);
 act(()=>button('Automático').click());expect(window.binanceDemo.automaticArm).not.toHaveBeenCalled();expect(document.body.textContent).toContain('Subida → SHORT');
 await act(async()=>button('Activar con dinero REAL').click());expect(current.enabled).toBe(true);expect(window.binanceDemo.automaticSignal).not.toHaveBeenCalled();
 jest.setSystemTime(100001);mockMarket.alerts=[{id:'a',profileId:'p',timestamp:100001,symbol:'BTCUSDT',type:'SHORT',change:4,price:100,volume24h:1000},...mockMarket.alerts];await render();expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(1);await render();expect(window.binanceDemo.automaticSignal).toHaveBeenCalledTimes(1);
});
test('configuration or profile changes and stopped scanner disarm',async()=>{await render();await act(async()=>current.arm());mockSettings={...mockSettings,tpPercent:2};await render();expect(current.enabled).toBe(false);expect(window.binanceDemo.automaticStop).toHaveBeenCalled();await act(async()=>current.arm());mockMarket={...mockMarket,scanning:false};await render();expect(current.enabled).toBe(false);});
test('lost heartbeat disarms and activation in progress can be canceled',async()=>{
 await render();await act(async()=>current.arm());window.binanceDemo.automaticPulse.mockResolvedValue({ok:false,error:'lease expired'});await act(async()=>jest.advanceTimersByTime(2000));expect(current.enabled).toBe(false);
 let release;window.binanceDemo.automaticArm.mockImplementation(()=>new Promise(r=>release=r));let pending;act(()=>{pending=current.arm();});await act(async()=>current.stop());await act(async()=>{release({ok:true,data:{enabled:true,token:'late',armedAt:Date.now()}});await pending;});expect(current.enabled).toBe(false);
});
test('changing config while confirmation is open disables activation',async()=>{await render();act(()=>button('Automático').click());mockSettings={...mockSettings,entryMargin:7};await render();expect(button('Activar con dinero REAL').disabled).toBe(true);});

test('market disconnect during activation rejects a late authorization',async()=>{
 await render();let release;window.binanceDemo.automaticArm.mockImplementation(()=>new Promise(r=>release=r));let pending;
 act(()=>{pending=current.arm();});mockMarket={...mockMarket,status:'disconnected'};await render();
 await act(async()=>{release({ok:true,data:{enabled:true,token:'late',armedAt:Date.now()}});await pending;});
 expect(current.enabled).toBe(false);expect(window.binanceDemo.automaticStop).toHaveBeenCalledTimes(2);
});
