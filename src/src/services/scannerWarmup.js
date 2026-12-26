import {matchesBounds} from './strategyProfiles';
import {routedProfiles} from './candidateAlert';
import {scanRule} from './alertProfiles';
export const eligible=(rule,tick)=>rule.enabled&&matchesBounds(rule,tick)&&((rule.whitelist||'').split(',').map(s=>s.trim().toUpperCase()).includes(tick.symbol)||(tick.price>=rule.minPrice&&tick.volume24h>=rule.minVolume));
export function seedReference(points,minutes,now,after=0){
 const ordered=points.filter(p=>p.startedAt>=Math.max(after,now-minutes*60000)&&p.startedAt<=now&&p.price>0).sort((a,b)=>a.startedAt-b.startedAt);
 const lows=[],highs=[];
 for(const point of ordered){
  while(lows.length&&lows.at(-1).price>=point.price)lows.pop();
  while(highs.length&&highs.at(-1).price<=point.price)highs.pop();
  lows.push(point);highs.push(point);
 }
 const last=ordered.at(-1);return last?{...last,lastAt:last.startedAt,lows,highs}:undefined;
}
// Historical extrema initialize the reference only. Only a fresh live tick can
// emit a signal; historical crossings are never replayed as trades.
export function createAlertScanner({rules,load,emit,now=Date.now}){
 let active=false,disposed=false,generation=0,workers=0,retryAt=0,controller=new AbortController();
 const states=new Map(),latest=new Map(),lastSignals=new Map();let queue=[];
 const diagnostics={resets:0,lastReset:0,reason:'Sin iniciar',loaded:0,failed:0,lastError:''};
 function reset(reason){generation++;controller.abort();controller=new AbortController();states.clear();queue=[];retryAt=0;diagnostics.loaded=0;diagnostics.failed=0;diagnostics.lastError='';diagnostics.reason=reason;diagnostics.lastReset=now();}
 const signature=r=>JSON.stringify([r.threshold,r.windowMinutes,r.minPrice,r.minVolume,r.whitelist,r.direction,r.enabled,r.entryLogic,r.maxVolume,r.maxPrice,r.watchSymbols]);
 function process(rule,tick,state){
  const result=scanRule(rule,tick,state.reference,now());state.reference=result.reference;
  if(result.change!==undefined){lastSignals.set(state.key,now());emit(rule,tick,result.change,now());}
 }
 function pump(){
  while(!disposed&&active&&workers<2&&queue.length&&now()>=retryAt)launch(queue.shift());
 }
 function launch(task){
   const epoch=generation,signal=controller.signal;workers++;
   load(task.symbol,task.minutes,signal).then(points=>finish(points,null),error=>finish([],error)).finally(()=>{workers--;pump();});
   function finish(points,error){
    if(disposed||!active||epoch!==generation)return;
    if(error){
      diagnostics.failed++;diagnostics.lastError=error.message;retryAt=Math.max(retryAt,now()+(error.retryAfterMs||0));
      if(error.retryAfterMs){for(const waiting of queue){diagnostics.failed++;for(const state of waiting.states)state.status='partial';}queue=[];}
    }
    else diagnostics.loaded++;
    const tick=latest.get(task.symbol);
    for(const state of task.states){
     if(states.get(state.key)!==state)continue;
     const current=rules().find(r=>r.id===state.rule.id);
     if(!current||signature(current)!==state.signature){states.delete(state.key);continue;}
     const livePoints=[...(state.reference?.lows||[]),...(state.reference?.highs||[])];
     state.reference=seedReference([...points,...livePoints],current.windowMinutes,now(),lastSignals.get(state.key)||0);
     state.status=error?'partial':'ready';
     if(tick&&now()-tick.timestamp<=15000&&eligible(current,tick))process(current,tick,state);
    }
   }
 }
 function accept(tick){
  latest.set(tick.symbol,tick);if(!active||disposed)return;
  const missing=[];
  for(const rule of routedProfiles(rules(),tick.symbol).filter(r=>!r.exclusiveSymbol)){
   if(!eligible(rule,tick))continue;
   const key=rule.id+':'+tick.symbol,sig=signature(rule);let state=states.get(key);
   if(!state||state.signature!==sig||(state.status==='partial'&&retryAt>0&&now()>=retryAt)){state={key,rule,signature:sig,status:'loading',reference:state?.signature===sig?state.reference:undefined};states.set(key,state);missing.push(state);}
   if(state.status==='loading')state.reference=scanRule({...rule,threshold:Infinity},tick,state.reference,now()).reference;
   else process(rule,tick,state);
  }
  if(missing.length){if(now()<retryAt){for(const state of missing)state.status='partial';}else queue.push({symbol:tick.symbol,minutes:Math.max(...missing.map(s=>s.rule.windowMinutes)),states:missing});}
  pump();
 }
 function snapshot(){
  const enabled=rules().filter(r=>r.enabled);let eligiblePairs=0,discarded=0;
  for(const tick of latest.values()){if(routedProfiles(rules(),tick.symbol).some(r=>eligible(r,tick)))eligiblePairs++;else if(enabled.length)discarded++;}
  return {...diagnostics,eligible:eligiblePairs,discarded,pending:[...states.values()].filter(s=>s.status==='loading').length,retryAt};
 }
 return {accept,snapshot,busy:()=>workers>0||queue.length>0,
  start(){reset('Inicio: recuperando ventana anterior');active=true;for(const tick of latest.values())if(now()-tick.timestamp<=15000)accept(tick);},
  stop(){active=false;reset('Detenido');},
  disconnected(){diagnostics.resets++;reset('Reconexión: recuperando ventana anterior');},
  refresh(){if(active){reset('Configuración modificada');for(const tick of latest.values())if(now()-tick.timestamp<=15000)accept(tick);}},
  dispose(){active=false;disposed=true;controller.abort();queue=[];states.clear();}
 };
}
