import React,{createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {useTrading} from './TradingContext';
import {useMarket} from './MarketContext';
import {useRealAccount} from './RealAccountContext';
import {automaticConfig} from '../services/automaticConfig';
const C=createContext({enabled:false,stop:()=>{},records:[]});
export function AutomaticTradingProvider({children}){
 const {settings}=useTrading(),market=useMarket(),account=useRealAccount();
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[records,setRecords]=useState([]);
 const [activationError,setActivationError]=useState('');
 const [noticeSince,setNoticeSince]=useState(()=>Date.now());
 const clearNotice=()=>{setNoticeSince(Date.now());setMessage('');setActivationError('');};
 const token=useRef(null),mounted=useRef(true),arming=useRef(false),generation=useRef(0),queue=useRef([]),processing=useRef(false),seen=useRef(new Set());
 let config,error='';try{config=automaticConfig(settings,market.profiles);}catch(e){error=e.message;}
 const signature=JSON.stringify(config||error),current=useRef(null);
 current.current={mode:settings.mode,signature,config,scanning:market.scanning,connected:market.status==='connected',account};
 const call=async(method,input)=>{const api=window.binanceDemo;if(!api?.[method])throw Error('Abrí el ejecutable actualizado para usar automático REAL.');const r=await api[method](input);if(!r.ok)throw Error(r.error);return r.data;};
 async function stop(reason='Automático REAL detenido.'){
  generation.current++;token.current=null;queue.current=[];
  if(mounted.current){setEnabled(false);setMessage(reason);}
  try{await call('automaticStop');}catch(e){if(mounted.current)setMessage(reason+' No se confirmó la comunicación; no se enviarán señales nuevas.');}
 }
 async function arm(){
  if(arming.current)return;arming.current=true;setBusy(true);setMessage('');setActivationError('');const attempt=++generation.current,snapshot=current.current;
  try{
   if(snapshot.mode!=='REAL'||!snapshot.scanning||!snapshot.connected)throw Error('Seleccioná REAL e iniciá Escanear con conexión antes de activar.');
   // The backend verifies a fresh authenticated snapshot. A stale UI warning
   // must not prevent that authoritative check.
   if(!snapshot.config)throw Error(error);
   const result=await call('automaticArm',snapshot.config);
   if(!mounted.current||attempt!==generation.current||snapshot.signature!==current.current.signature||current.current.mode!=='REAL'||!current.current.scanning||!current.current.connected){await call('automaticStop');return;}
   token.current={value:result.token,at:result.armedAt,signature:snapshot.signature};seen.current=new Set((market.alerts||[]).map(a=>a.id));
   setEnabled(true);setRecords(result.records||[]);setMessage('Automático REAL activo. Solo alertas nuevas de los perfiles confirmados.');
  }catch(e){if(mounted.current){setMessage(e.message);setActivationError(e.message);}}finally{arming.current=false;if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{mounted.current=true;call('automaticStop').then(s=>{if(mounted.current)setRecords(s.records||[]);}).catch(()=>{});return()=>{mounted.current=false;generation.current++;token.current=null;queue.current=[];call('automaticStop').catch(()=>{});};},[]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{
  const active=token.current;if(!active)return;
  if(settings.mode!=='REAL'||!market.scanning){stop('Automático detenido por cambio de modo, escaneo o conexión.');return;}
  if(!current.current.connected){setMessage('Automático en pausa: reconectando el escáner.');return;}
  if(signature===active.signature){setMessage('Automático activo.');process();return;}
  if(!config){setMessage('Automático en pausa: configuración incompleta.');return;}
  call('automaticUpdate',{token:active.value,config}).then(()=>{
   if(!mounted.current||active!==token.current||signature!==current.current.signature)return;
   active.signature=signature;setMessage('Automático activo; configuración actualizada para las próximas entradas.');process();
  }).catch(e=>{if(active===token.current&&signature===current.current.signature)setMessage('Automático en pausa: '+e.message);});
 },[settings.mode,signature,market.scanning,market.status]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{
  if(!enabled)return;
  let pending=false,closed=false;
  const timer=setInterval(async()=>{
   const active=token.current;if(!active||pending)return;pending=true;
   try{const s=await call('automaticPulse',{token:active.value});if(!closed&&active===token.current){setRecords(s.records||[]);if(!s.enabled)stop(s.message||'Automático detenido por el motor.');else process();}}
   catch(e){if(!closed&&active===token.current)setMessage('Automático en espera de comunicación: '+e.message);}
   finally{pending=false;}
  },2000);
  return()=>{closed=true;clearInterval(timer);};
 },[enabled]); // eslint-disable-line react-hooks/exhaustive-deps
 async function process(){
  if(processing.current)return;processing.current=true;
  try{while(queue.current.length&&token.current&&token.current.signature===current.current.signature&&current.current.connected&&current.current.scanning){
   const active=token.current,a=queue.current.shift();if(a.timestamp<active.at)continue;
   try{
    const r=await call('automaticSignal',{token:active.value,alert:a});
    if(!mounted.current||active!==token.current)break;
    setRecords(old=>[r,...old.filter(x=>x.id!==r.id)].slice(0,500));setMessage(`${a.symbol}: ${r.message}`);current.current.account.refresh();
    // REVIEW remains visible for this symbol; continue processing other pairs.
   }catch(e){if(mounted.current&&active===token.current)setMessage(`${a.symbol}: ${e.message}`);break;}
  }}finally{processing.current=false;}
 }
 useEffect(()=>{
  if(!token.current)return;
  const active=token.current;
  for(const a of [...(market.alerts||[])].reverse())if(!seen.current.has(a.id)){
   seen.current.add(a.id);
   if(a.timestamp>=active.at)queue.current.push(a);
  }
  if(seen.current.size>2000)seen.current=new Set((market.alerts||[]).map(a=>a.id));
  process();
 },[market.alerts,enabled]); // eslint-disable-line react-hooks/exhaustive-deps
 const value=useMemo(()=>({enabled,paused:enabled&&(!current.current.connected||!config||token.current?.signature!==signature),busy,message,activationError,records,config,error,arm,stop,noticeSince,clearNotice}),[enabled,busy,message,activationError,records,signature,error,noticeSince,market.status]); // eslint-disable-line react-hooks/exhaustive-deps
 return <C.Provider value={value}>{children}</C.Provider>;
}
export const useAutomaticTrading=()=>useContext(C);
