import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {useMarket} from './MarketContext';
import {useTrading} from './TradingContext';
import binance from '../services/binanceService';
import alertSound from '../services/alertSound';
import {sessionContext} from '../services/marketSessions';
import {createVolatilityDetector,DEFAULT_LEVELS,WATCH_KEY,WATCH_STATE,validateLevels} from '../services/volatilityWatch';
const C=createContext(null),read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
export function VolatilityWatchProvider({children}){
 const {market,scanning}=useMarket(),{settings}=useTrading();const [levels,setLevels]=useState(()=>{try{return validateLevels(read(WATCH_KEY,DEFAULT_LEVELS));}catch{return DEFAULT_LEVELS;}}),[pending,setPending]=useState(()=>read('fs-volatility-pending-v1',[]).filter(r=>Date.now()-r.timestamp<30*86400000).slice(-1000)),[error,setError]=useState('');
 const [history,setHistory]=useState(()=>read('fs-volatility-history-v1',read('fs-volatility-pending-v1',[])).filter(r=>Date.now()-r.timestamp<30*86400000).slice(-1000));
 const clearHistory=()=>setHistory([]);
 useEffect(()=>{try{localStorage.setItem('fs-volatility-history-v1',JSON.stringify(history));}catch{setError('No se pudo guardar el historial de volatilidad.');}},[history]);
 const detector=useRef(createVolatilityDetector(read(WATCH_STATE,{}))),latest=useRef(market),ready=useRef(new Set()),loading=useRef(false),controller=useRef(null),generation=useRef(0),retry=useRef(0),previousState=useRef('');latest.current=market;
 const save=next=>{const valid=validateLevels(next);localStorage.setItem(WATCH_KEY,JSON.stringify(valid));setLevels(valid);};
 useEffect(()=>{const d=detector.current;generation.current++;controller.current?.abort();controller.current=new AbortController();ready.current.clear();d.reset();return()=>controller.current?.abort();},[levels,scanning]);
 useEffect(()=>{if(!scanning)return;const d=detector.current,now=Date.now(),active=levels.filter(r=>r.enabled);if(!active.length)return;
  const missing=Object.values(market).find(t=>now-t.timestamp<=15000&&!ready.current.has(t.symbol));
  if(missing&&!loading.current&&now>=retry.current){loading.current=true;const epoch=generation.current,minutes=Math.max(...active.map(r=>r.minutes));binance.getAlertWindow(missing.symbol,minutes,controller.current.signal).then(points=>{if(epoch!==generation.current)return;for(const m of new Set(active.map(r=>r.minutes)))d.seed(missing.symbol,m,points);ready.current.add(missing.symbol);setError('');}).catch(e=>{if(epoch!==generation.current)return;retry.current=Date.now()+Math.max(15000,e.retryAfterMs||0);setError('Precarga de avisos pendiente: '+e.message);}).finally(()=>{loading.current=false;});}
  const emitted=[];for(const t of Object.values(market))if(ready.current.has(t.symbol))emitted.push(...d.accept(t,levels,now));
  if(emitted.length){setHistory(old=>{const next=[...old,...emitted.map(e=>({...e,id:e.key+':'+e.timestamp}))].filter(r=>now-r.timestamp<30*86400000).slice(-1000);return next;});for(const event of emitted)window.dispatchEvent(new CustomEvent('futura-information-signal',{detail:event}));setPending(old=>{const map=new Map(old.map(r=>[r.key,r]));for(const e of emitted){const prev=map.get(e.key);map.set(e.key,{...e,count:(prev?.count||0)+1,sessions:sessionContext(e.timestamp)});}const next=[...map.values()].filter(r=>now-r.timestamp<30*86400000).slice(-1000);try{localStorage.setItem('fs-volatility-pending-v1',JSON.stringify(next));}catch{setError('No se pudieron conservar los avisos pendientes.');}return next;});for(const e of emitted)alertSound.informative?.(`volatility-${e.level}-${e.type.toLowerCase()}`,settings.alertVolume??70).catch(e=>setError(e.message));}
  const serialized=JSON.stringify(d.snapshot());if(serialized!==previousState.current){try{localStorage.setItem(WATCH_STATE,serialized);previousState.current=serialized;}catch{setError('No se pudo guardar la protección contra avisos repetidos.');}}
 },[market,scanning,levels,settings.alertVolume]);
 const acknowledge=key=>setPending(old=>{const next=old.filter(r=>r.key!==key&&r.level!==key);localStorage.setItem('fs-volatility-pending-v1',JSON.stringify(next));return next;});
 return <C.Provider value={{levels,save,pending,history,clearHistory,acknowledge,error,warming:scanning&&levels.some(r=>r.enabled)&&ready.current.size<Object.keys(market).length}}>{children}</C.Provider>;
}
export const useVolatilityWatch=()=>useContext(C);
