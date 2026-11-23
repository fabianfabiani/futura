import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {VolatilityWatchProvider,useVolatilityWatch} from './VolatilityWatchContext';
import {DEFAULT_LEVELS,WATCH_KEY} from '../services/volatilityWatch';
let mockMarket={},snapshot;
jest.mock('./MarketContext',()=>({useMarket:()=>({market:mockMarket,scanning:true})}));
jest.mock('./TradingContext',()=>({useTrading:()=>({settings:{alertVolume:0}})}));
jest.mock('../services/binanceService',()=>({getAlertWindow:async()=>[{price:100,startedAt:Date.now()-1000}]}));
jest.mock('../services/alertSound',()=>({informative:async()=>{}}));
function Probe(){snapshot=useVolatilityWatch();return null;}
test('volatility history persists all emitted levels independently of acknowledgement and never enters trading alerts',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();localStorage.setItem(WATCH_KEY,JSON.stringify(DEFAULT_LEVELS.map(r=>({...r,enabled:true}))));
 const host=document.createElement('div');let root=createRoot(host);
 const render=()=>act(async()=>root.render(<VolatilityWatchProvider><Probe/></VolatilityWatchProvider>));
 mockMarket={TESTUSDT:{symbol:'TESTUSDT',price:100,timestamp:Date.now()}};await render();
 for(const price of [150,170,200]){mockMarket={TESTUSDT:{symbol:'TESTUSDT',price,timestamp:Date.now()}};await render();}
 expect(snapshot.history.map(e=>e.level)).toEqual([1,2,3]);expect(snapshot.history.every(e=>e.kind==='INFORMATION_ONLY')).toBe(true);
 await act(async()=>{for(const e of snapshot.pending)snapshot.acknowledge(e.key);});expect(snapshot.pending).toHaveLength(0);expect(snapshot.history).toHaveLength(3);
 act(()=>root.unmount());root=createRoot(host);await render();expect(snapshot.history).toHaveLength(3);
 act(()=>snapshot.clearHistory());expect(snapshot.history).toHaveLength(0);expect(JSON.parse(localStorage.getItem('fs-volatility-history-v1'))).toEqual([]);act(()=>root.unmount());
});

test('existing pending notifications migrate to persistent history before acknowledgement',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();mockMarket={};
 localStorage.setItem('fs-volatility-pending-v1',JSON.stringify([{key:'old',level:1,timestamp:Date.now(),kind:'INFORMATION_ONLY'}]));
 const host=document.createElement('div');let root=createRoot(host);const render=()=>act(async()=>root.render(<VolatilityWatchProvider><Probe/></VolatilityWatchProvider>));await render();act(()=>snapshot.acknowledge('old'));act(()=>root.unmount());root=createRoot(host);await render();expect(snapshot.pending).toHaveLength(0);expect(snapshot.history[0].key).toBe('old');act(()=>root.unmount());
});
