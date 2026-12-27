import {mergeAlerts} from '../services/portableAlerts';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {alertFilters} from '../services/strategyProfiles';
import {observeMoves} from '../services/observedMoves';
import binance from '../services/binanceService';
import alertSound from '../services/alertSound';
import { loadHistoryCache, readSymbolHistory } from '../services/historyCache';

import {candidateAlert, exclusiveBudget, routedProfiles} from '../services/candidateAlert';
import {createClosedWindowScanner} from '../services/closedWindowScanner';
import {createAlertScanner,eligible} from '../services/scannerWarmup';
import {changePair, directions, forbidden} from '../services/pairRules';
import { PROFILE_KEY, signalSettings, soundSettings } from '../services/alertProfiles';

const C = createContext(null);
const DEFAULT = { threshold: 5, windowMinutes: 30, minPrice: 0, minVolume: 0, whitelist: '',
  soundEnabled: true, longSound: 'ascenso', shortSound: 'descenso', soundVolume: 70 };

export function MarketProvider({ children }) {
  const [settings, setSettingsState] = useState(() => {
    try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem('fs-settings') || '{}') }; }
    catch { return DEFAULT; }
  });
  const settingsRef = useRef(settings);const generalVolume=useRef(null);
  const setGlobalAlertVolume=value=>{generalVolume.current=value==null?null:Math.max(0,Math.min(100,Number(value)));};
  const profileSound=value=>soundSettings({...value,...(generalVolume.current==null?{}:{soundVolume:generalVolume.current})});
  const [profiles, setProfilesState] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(PROFILE_KEY)); return Array.isArray(saved) ? saved.map(p => ({ ...p, ...signalSettings(p), ...soundSettings({ ...settings, ...p }) })) : null; } catch { return null; }
  });
  const profilesRef = useRef(profiles);
  const currentProfiles = () => profilesRef.current ?? [{ ...signalSettings(settingsRef.current), ...soundSettings(settingsRef.current), id: 'legacy', name: 'Alerta 1', enabled: true }];
  const setProfiles = value => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(value));
    const previous = currentProfiles();
    const signature = p => p ? JSON.stringify({ ...signalSettings(p), entryLogic:p.entryLogic,maxPrice:p.maxPrice,maxVolume:p.maxVolume,watchSymbols:p.watchSymbols,enabled: p.enabled }) : null;
    const changed=JSON.stringify(previous.map(signature))!==JSON.stringify(value.map(signature));
    profilesRef.current = value; setProfilesState(value);
    if(changed){scannerRef.current?.refresh(); exclusiveScannerRef.current?.refresh();}
  };
  const importAlerts = (text,symbols) => {
    const previous=currentProfiles();
    const next=mergeAlerts(previous,text,symbols);
    setProfiles(next);
    return next.length-previous.length;
  };
  const saveProfile = (value, id) => {
    const previous = currentProfiles();
    const savedExclusive=previous.find(p=>p.id===id&&p.exclusiveSymbol);
    const rule = savedExclusive ? {...soundSettings(value),strategy:{...savedExclusive.strategy,budget:exclusiveBudget(value.strategy?.budget||savedExclusive.strategy.budget)}} : { ...signalSettings(value), ...soundSettings(value) };
    Object.assign(rule,directions(value));
    if(!savedExclusive)Object.assign(rule,alertFilters(value));
    const existing = previous.find(p => p.id === id);
    const number = Math.max(Number(localStorage.getItem('fs-alert-sequence') || 1), ...previous.map(p => Number(p.name.replace(/[^0-9]/g, '')) || 0)) + 1;
    const next = existing ? previous.map(p => p.id === id ? { ...p, ...rule,...(!savedExclusive&&(p.entryLogic||'REVERSAL')!==rule.entryLogic?{enabled:false}:{}) } : p) : [...previous, { ...rule, id: Date.now() + '-' + Math.random(), name: 'Alerta ' + number, enabled: rule.entryLogic!=='MOMENTUM' }];
    const noAutomatic=String(value.noAutomatic??settingsRef.current.noAutomatic??'').toUpperCase().split(/[\s,;]+/).filter(Boolean);
    if(noAutomatic.some(s=>! /^[\p{L}\p{N}]{1,40}USDT$/u.test(s)))throw Error('No automático: usá pares completos, por ejemplo BTCUSDT.');
    setSettings({...settingsRef.current,noAutomatic:[...new Set(noAutomatic)].join(', ')});
    setProfiles(next); if (!existing) localStorage.setItem('fs-alert-sequence', String(number));
    return existing?.id || next[next.length - 1].id;
  };
  const createCandidateAlert = (config, sourceId, budget) => {
    const rule=candidateAlert(config,sourceId,budget), previous=currentProfiles();
    if(previous.some(p=>p.exclusiveSymbol===rule.exclusiveSymbol))throw Error('Ya existe una alerta exclusiva para '+rule.exclusiveSymbol+'. Eliminá la anterior en Config. alertas antes de reemplazarla.');
    const id='backtest-'+Date.now()+'-'+Math.random();
    setProfiles([...previous,{...rule,...soundSettings(settingsRef.current),id,enabled:false}]);
    return id;
  };
  const [postBlocks,setPostBlocks]=useState({});
  useEffect(()=>{
    if(!window.binanceDemo?.strategyState)return;
    let live=true,running=false;
    const read=async()=>{if(running)return;running=true;try{
      const r=await window.binanceDemo.strategyState({});
      if(live&&r?.ok)setPostBlocks(old=>JSON.stringify(old)===JSON.stringify(r.data.blocked)?old:r.data.blocked);
    }catch{}finally{running=false;}};
    read();const timer=setInterval(read,3000);
    return ()=>{live=false;clearInterval(timer);};
  },[]);
  const updatePair = async(symbol,id,mode) => {
    if(mode==='AUTO'&&postBlocks[symbol]){
      const result=await window.binanceDemo.releasePair({symbol,token:postBlocks[symbol].id});
      if(!result.ok)throw Error(result.error);
      setPostBlocks(result.data.blocked);
    }
    const next=changePair(currentProfiles(),settingsRef.current,symbol,id,mode);
    if(next.settings!==settingsRef.current)setSettings(next.settings);
    else setProfiles(next.profiles);
  };
  const toggleProfile = id => setProfiles(currentProfiles().map(p => p.id === id ? { ...p, enabled: !p.enabled } : p));
  const deleteProfile = id => setProfiles(currentProfiles().filter(p => p.id !== id));
  const isAlertEnabled = alert => routedProfiles(currentProfiles(),alert.symbol).some(p => p.enabled && p.id === (alert.profileId || 'legacy'));

  const [market, setMarket] = useState({});
  const marketRef = useRef({});
  const [status, setStatus] = useState('connecting');
  const [scanning, setScanning] = useState(false);
  const scanRef = useRef(false);
  const scannerRef = useRef(null);
  const exclusiveScannerRef = useRef(null);
  const [scannerDiagnostics,setScannerDiagnostics]=useState({});
  const activeSymbols = useRef(new Set());
  const [alerts, setAlerts] = useState([]);
  const [dayHours, setDayHours] = useState(0);
  const preferDay=useRef(false);
  const [dayLoading,setDayLoading]=useState(false);
  useEffect(()=>{
    if(![48,72,96].includes(dayHours)){setDayLoading(false);return;}
    const controller=new AbortController(),{signal}=controller;
    let timer;
    async function refresh(){
      if(signal.aborted)return;
      const rows=Object.values(marketRef.current).sort((a,b)=>Math.abs(b.change24h)-Math.abs(a.change24h));
      preferDay.current=true;setDayLoading(true);
      let delay=60000;
      for(const {symbol} of rows){
        if(signal.aborted)return;
        try{
          const field='h'+dayHours, price=await binance.getReferencePrice(symbol,dayHours,signal);
          if(signal.aborted)return;
          if(price){
            const at=readSymbolHistory(symbol).times?.[field]||Date.now();
            setHistory(old=>old[symbol]?.times?.[field]===at?old:{...old,[symbol]:{...old[symbol],[field]:price,times:{...old[symbol]?.times,[field]:at}}});
          }
        }catch(e){if(signal.aborted)return;if(e.retryAfterMs){delay=e.retryAfterMs+1000;break;}}
      }
      if(!signal.aborted){preferDay.current=false;setDayLoading(false);timer=setTimeout(refresh,rows.length?delay:1500);}
    }
    refresh();
    return ()=>{preferDay.current=false;controller.abort();clearTimeout(timer);};
  },[dayHours]);
  const [history, setHistory] = useState(loadHistoryCache);
  const [historyStatus, setHistoryStatus] = useState('loading');
  const [historyRetryAt, setHistoryRetryAt] = useState(0);
  const [historyProgress, setHistoryProgress] = useState({ done: 0, total: 0 });
  const retryHistoryRef = useRef(() => {});
  const [audioStatus, setAudioStatus] = useState('pending');
  const [audioError, setAudioError] = useState('');
  const [exclusiveError,setExclusiveError]=useState('');
  const lastTick = useRef(0);
  const [lastUpdate, setLastUpdate] = useState(0);

  const setSettings = value => {
    const changedSignal = ['threshold', 'windowMinutes', 'minPrice', 'minVolume', 'whitelist']
      .some(key => value[key] !== settingsRef.current[key]);
    settingsRef.current = value;
    setSettingsState(value);
    localStorage.setItem('fs-settings', JSON.stringify(value));
    if (changedSignal) {scannerRef.current?.refresh(); exclusiveScannerRef.current?.refresh();}
  };

  const enableAudio = async () => {
    try { await alertSound.unlock(); setAudioStatus('ready'); setAudioError(''); }
    catch (error) { setAudioStatus('error'); setAudioError(error.message); }
  };
  const testSound = async (type, draft) => {
    const s = profileSound(draft || settingsRef.current);
    setAudioStatus('testing');
    setAudioError('');
    try {
      if(s.voiceEnabled)await alertSound.announce(type,'BRUSDT',s.soundVolume??70,s.voiceStyle);
      else await alertSound.play(type === 'LONG' ? s.longSound || 'ascenso' : s.shortSound || 'descenso', s.soundVolume ?? 70);
      setAudioStatus('ready');
      return true;
    } catch (error) {
      setAudioStatus('error'); setAudioError(error.message);
      return false;
    }
  };

  useEffect(() => {
    let live = true;
    let retryTimer;
    let historyTimer;
    let historyBusy = false;
    const controller = new AbortController();
    const soundReady = () => { if (live) { setAudioStatus('ready'); setAudioError(''); } };
    const soundFailed = error => { if (live) { setAudioStatus('error'); setAudioError(error.message); } };
    const reservations=new Map();
    const observed=observeMoves(), observationTimer=setInterval(observed.flush,5000);
    const emitSignal=(rule,tick,change,now)=>{
      if(!live)return;
      const momentum=rule.entryLogic==='MOMENTUM';
      if(momentum&&change<=0)return;
      const type=momentum?'LONG':change>0?'SHORT':'LONG';
      const momentumReserved=(reservations.get(tick.symbol)||0)>now&&!momentum&&!rule.exclusiveSymbol&&currentProfiles().some(p=>p.enabled&&p.entryLogic==='MOMENTUM'&&!forbidden(p,tick.symbol,'LONG'));
      const alert={...(momentumReserved?{momentumReserved:true}:{}),id:rule.id+':'+tick.symbol+'-'+(tick.closedAt||now),profileId:rule.id,profileName:rule.name,...(momentum?{momentum:true,exchangeTime:tick.exchangeTime}:{}),type,direction:change>0?'UP':'DOWN',symbol:tick.symbol,change,volume24h:tick.volume24h,price:tick.price,timestamp:now,...(tick.closedAt?{closedAt:tick.closedAt,signalMode:'CLOSED_WINDOW'}:{}),sound:profileSound(rule)};
      window.dispatchEvent(new CustomEvent('futura-information-signal',{detail:alert}));
      setAlerts(old=>[alert,...old].slice(0,1000));
      const s=alert.sound;
      const manual=momentumReserved||forbidden(rule,tick.symbol,type)||String(settingsRef.current.noAutomatic||'').toUpperCase().split(/[\s,;]+/).includes(tick.symbol);
      if(s.soundEnabled&&s.soundVolume>0)(manual?alertSound.announce(type,tick.symbol,s.soundVolume,'dalia',false,true):s.voiceEnabled?(rule.exclusiveSymbol?alertSound.announce(type,tick.symbol,s.soundVolume,s.voiceStyle,true):alertSound.announce(type,tick.symbol,s.soundVolume,s.voiceStyle)):alertSound.play(type==='LONG'?s.longSound:s.shortSound,s.soundVolume)).then(soundReady).catch(soundFailed);
    };
    const exclusive=createClosedWindowScanner({rules:currentProfiles,load:(symbol,signal)=>binance.getClosedWindow(symbol,signal),emit:emitSignal,onError:message=>{if(live)setExclusiveError(message);}});
    exclusiveScannerRef.current=exclusive;
    const scanner=createAlertScanner({rules:currentProfiles,load:(symbol,minutes,signal)=>binance.getAlertWindow(symbol,minutes,signal),emit:emitSignal});
    scannerRef.current=scanner;
    let connectionWasHealthy=false;

    const refreshHistory = async () => {
      if (!live || historyBusy) return;
      historyBusy = true;
      setHistoryStatus('loading');
      setHistoryRetryAt(0);
      const symbols = [...activeSymbols.current].sort((a, b) =>
        Math.abs(marketRef.current[b]?.change24h || 0) - Math.abs(marketRef.current[a]?.change24h || 0));
      let index = 0;
      let completed = 0;
      setHistoryProgress({ done: 0, total: symbols.length });
      let failed = false;
      let retryAfterMs = 0;
      const worker = async () => {
        while (live && !retryAfterMs && index < symbols.length) {
          // Startup alert windows take priority over decorative 1h/4h/12h data.
          if(scanner.busy()||preferDay.current){await new Promise(resolve=>setTimeout(resolve,250));continue;}
          const symbol = symbols[index++];
          try {
            const [h1, h4, h12] = await Promise.all([1, 4, 12].map(hours =>
              binance.getReferencePrice(symbol, hours, controller.signal)));
            if (!live) return;
            const cached = readSymbolHistory(symbol);
            setHistory(old => ({ ...old, [symbol]: { ...old[symbol],h1, h4, h12, at: cached.at || Date.now(), times: {...old[symbol]?.times,...cached.times} } }));
          } catch (error) {
            if (live && !failed) console.warn('No se pudo cargar el historial de ' + symbol, error);
            failed = true;
            retryAfterMs = Math.max(retryAfterMs, error.retryAfterMs || 0);
          }
          completed++;
          if (live) setHistoryProgress({ done: completed, total: symbols.length });
          // Pace public REST requests; publish each result as it arrives.
          if (live) await new Promise(resolve => setTimeout(resolve, 250));
        }
      };
      await Promise.all(Array.from({ length: 3 }, worker));
      historyBusy = false;
      if (!live) return;
      setHistoryStatus(retryAfterMs ? 'limited' : failed ? 'partial' : 'ready');
      const delay = retryAfterMs ? Math.max(1000, retryAfterMs + 1000) : failed ? 30000 : 60000;
      if (retryAfterMs) setHistoryRetryAt(Date.now() + delay);
      historyTimer = setTimeout(refreshHistory, delay);
    };
    retryHistoryRef.current = () => {
      if (historyBusy) return;
      clearTimeout(historyTimer);
      refreshHistory();
    };

    const initialize = async () => {
      try {
        const symbols = activeSymbols.current.size ? [...activeSymbols.current]
          : await binance.getActiveUsdtPerpetuals(controller.signal);
        // StrictMode/unmount may cancel an earlier request before it resolves.
        if (!live) return;
        activeSymbols.current = new Set(symbols);
        localStorage.setItem('fs-active-symbols', JSON.stringify({ symbols, at: Date.now() }));
        binance.connect(tick => {
          if (!live || !activeSymbols.current.has(tick.symbol)) return false;
          marketRef.current[tick.symbol] = tick;
          lastTick.current = tick.timestamp;
          for(const p of currentProfiles()){
            if(p.enabled&&p.entryLogic==='MOMENTUM'&&!forbidden(p,tick.symbol,'LONG')&&eligible(p,tick))reservations.set(tick.symbol,Math.max(reservations.get(tick.symbol)||0,tick.timestamp+60000*p.windowMinutes));
          }
          observed.accept(tick);
          scanner.accept(tick);
          return true;
        }, value => {
          if (!live) return;
          setStatus(value);
          if(value==='connected')connectionWasHealthy=true;
          else if(value!=='waiting'&&connectionWasHealthy){connectionWasHealthy=false;observed.reset();scanner.disconnected();}
        });
        refreshHistory();
      } catch (error) {
        if (!live) return;
        console.error(error);
        setStatus(error.retryAfterMs ? 'limited' : 'error');
        retryTimer = setTimeout(initialize, Math.max(10000, error.retryAfterMs || 0));
      }
    };
    // Refresh the allowlist independently of announcements. Only normal market
    // ticks enter the scanner, never price history or events from RADAR.
    let refreshing=false,lastForced=0;
    const refreshSymbols=async force=>{
      if(!live||refreshing||!activeSymbols.current.size||!binance.getContractRules)return;
      if(force&&Date.now()-lastForced<10000)return;
      if(force)lastForced=Date.now();
      refreshing=true;
      try{
        const info=await binance.getContractRules(force);
        if(!live)return;
        const next=new Set(info.symbols.filter(s=>s.quoteAsset==='USDT'&&s.contractType==='PERPETUAL'&&s.status==='TRADING').map(s=>s.symbol));
        if(!next.size)return;
        for(const symbol of activeSymbols.current)if(!next.has(symbol))delete marketRef.current[symbol];
        activeSymbols.current=next;
        localStorage.setItem('fs-active-symbols',JSON.stringify({symbols:[...next],at:Date.now()}));
      }catch{/* Retain the last verified set during network outages. */}finally{refreshing=false;}
    };
    const off=window.futuraRadar?.listen(({type,value})=>{if(type==='refresh'&&!activeSymbols.current.has(value))void refreshSymbols(true);});
    const metadataTimer=setInterval(()=>void refreshSymbols(false),60000);
    initialize().then(()=>refreshSymbols(false));
    const publishTimer = setInterval(() => {
      setMarket({ ...marketRef.current });
      setLastUpdate(lastTick.current);
      setScannerDiagnostics(scanner.snapshot());
    }, 1000);
    return () => {
      live = false;
      controller.abort();
      clearTimeout(retryTimer);
      clearTimeout(historyTimer);
      clearInterval(publishTimer);clearInterval(metadataTimer);off?.();
      clearInterval(observationTimer);observed.reset();
      scanner.dispose();exclusive.dispose();scannerRef.current=null;
      binance.disconnect();
      retryHistoryRef.current = () => {};
    };
  }, []);

  useEffect(() => { localStorage.removeItem('fs-alerts'); }, []);

  const start = () => {
    if (currentProfiles().some(p => p.enabled && profileSound(p).soundEnabled && profileSound(p).soundVolume > 0)) enableAudio();
    if (status !== 'connected' || !lastTick.current || Date.now() - lastTick.current > 15000) return;
    scannerRef.current?.start();exclusiveScannerRef.current?.start();
    scanRef.current = true;
    setScanning(true);
  };
  const stop = () => {
    scanRef.current = false;
    setScanning(false);
    scannerRef.current?.stop();exclusiveScannerRef.current?.stop();
  };

  return <C.Provider value={{ postBlocks,updatePair, setGlobalAlertVolume, profiles: profiles ?? currentProfiles(), exclusiveError, createCandidateAlert, importAlerts, saveProfile, toggleProfile, deleteProfile, isAlertEnabled, settings, setSettings, market, status, scanning, start, stop,
    alerts, setAlerts, history, setDayHours, dayLoading, historyStatus, historyRetryAt, historyProgress,
    retryHistory: () => retryHistoryRef.current(), audioStatus, audioError, enableAudio, testSound, lastUpdate, scannerDiagnostics }}>{children}</C.Provider>;
}

export const useMarket = () => useContext(C);
