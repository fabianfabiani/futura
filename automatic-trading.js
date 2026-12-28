const momentum=require('./momentum');
const {gridDistancePercents}=require('./dca-plan');
const {randomUUID}=require('node:crypto');
const {validateProtection}=require('./demo-protection');
function validateAutomaticConfig(input={},requireProfiles=true){
 const c=structuredClone(input),finite=v=>Number.isFinite(Number(v));
 if(c.entryType!=='MARKET'||Number(c.firstPricePercent)!==0)throw Error('Automático REAL requiere entrada Mercado y First price 0 en esta versión.');
 if(!Number.isInteger(c.maxOpenPositions)||c.maxOpenPositions<1||c.maxOpenPositions>50)throw Error('Máximo de posiciones inválido (1 a 50).');
 if(!Number.isInteger(c.leverage)||c.leverage<1||c.leverage>125||!['CROSSED','ISOLATED'].includes(c.marginType))throw Error('Apalancamiento o margen inválido.');
 if(!c.budget||!['USDT','PERCENT'].includes(c.budget.unit)||!/^\d+(\.\d{1,18})?$/.test(String(c.budget.amount))||Number(c.budget.amount)<=0||c.budget.unit==='PERCENT'&&Number(c.budget.amount)>100)throw Error('Presupuesto automático inválido.');
 if(c.protection&&(String(c.protection.slPercent??'').trim()===''||Number(c.protection.slPercent)===0))c.protection.slEnabled=false;
 c.protection=validateProtection(c.protection);
 if(c.riskUSDT!=null&&(!/^\d+(\.\d{1,8})?$/.test(String(c.riskUSDT))||!(Number(c.riskUSDT)>0)||c.grid||c.protection.slEnabled===false))throw Error('Riesgo inválido. Requiere SL y sin grid.');
 c.noAutomatic=Array.isArray(c.noAutomatic)?c.noAutomatic:[];
 if(c.noAutomatic.some(s=>typeof s!=='string'||! /^[\p{L}\p{N}]{1,40}USDT$/u.test(s)))throw Error('Lista No automático inválida.');
 c.reservedSymbols=Array.isArray(c.reservedSymbols)?c.reservedSymbols:[];
 if(c.reservedSymbols.length>100||c.reservedSymbols.some(s=>typeof s!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(s)))throw Error('Pares exclusivos inválidos.');
 if(requireProfiles){
 if(!Array.isArray(c.profiles)||!c.profiles.length||c.profiles.length>100)throw Error('Activá al menos un perfil de alerta (máximo 100).');
 c.profiles=c.profiles.map(p=>{
  if(typeof p.id!=='string'||!p.id||p.id.length>100||p.enabled!==true||!['UP','DOWN','BOTH'].includes(p.direction)||![p.threshold,p.windowMinutes,p.minPrice,p.minVolume].every(finite)||Number(p.threshold)<=0||Number(p.windowMinutes)<=0||Number(p.minPrice)<0||Number(p.minVolume)<0)throw Error('Perfil de alerta inválido.');
  const sides=[p.onlyLong,p.onlyShort].map(v=>String(v||'').toUpperCase().split(/[\s,;]+/).filter(Boolean));
  if(sides.some(xs=>xs.length>1000||xs.some(x=>!/^[\p{L}\p{N}]{1,40}USDT$/u.test(x)))||sides[0].some(x=>sides[1].includes(x)))throw Error('Revisá Solo LONG y Solo SHORT en Config. alertas.');
  const [onlyLong,onlyShort]=sides;
  const whitelist=String(p.whitelist||'').split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);
  if(whitelist.length>1000||whitelist.some(x=>!/^[\p{L}\p{N}]{1,40}USDT$/u.test(x)))throw Error('Lista blanca REAL inválida.');
  let exclusive={};
  if(p.exclusiveSymbol){
   if(!c.reservedSymbols.includes(p.exclusiveSymbol)||p.signalMode!=='CLOSED_WINDOW'||!Number.isInteger(Number(p.windowMinutes))||Number(p.windowMinutes)>1440)throw Error('Alerta exclusiva inválida.');
   const strategy=validateAutomaticConfig({...p.strategy,maxOpenPositions:c.maxOpenPositions},false);
   exclusive={exclusiveSymbol:p.exclusiveSymbol,signalMode:'CLOSED_WINDOW',strategy};
  }else if(p.strategy){
   if(!Number.isInteger(p.limit)||p.limit<1||p.limit>50)throw Error('Límite por alerta inválido.');
   const strategy=validateAutomaticConfig({...p.strategy,maxOpenPositions:c.maxOpenPositions},false);
   if(p.momentum&&strategy.protection.slEnabled===false)throw Error('Momentum LONG requiere SL.');
   exclusive={strategy,limit:p.limit,blockAfterClose:p.blockAfterClose===true,skipDefense:p.skipDefense===true};
  }
  return {...exclusive,...momentum.limits(p),onlyLong,onlyShort,id:p.id,name:String(p.name||p.id).slice(0,100),direction:p.direction,threshold:Number(p.threshold),windowMinutes:Number(p.windowMinutes),minPrice:Number(p.minPrice),minVolume:Number(p.minVolume),whitelist};
 });
 if(new Set(c.profiles.filter(p=>p.exclusiveSymbol).map(p=>p.exclusiveSymbol)).size!==c.profiles.filter(p=>p.exclusiveSymbol).length)throw Error('Par exclusivo duplicado.');
 if(new Set(c.profiles.map(p=>p.id)).size!==c.profiles.length)throw Error('Perfiles duplicados.');
 } else c.profiles=[];
 if(c.grid){
  const {count,factor}=c.grid;
  if(!Number.isInteger(count)||count<1||count>20||!/^\d+(\.\d{1,18})?$/.test(String(factor))||Number(factor)<1||Number(factor)>10)throw Error('Grid automático inválido (hasta 20 reentradas, factor 1 a 10).');
  const distances=gridDistancePercents(c.grid);
  if(c.protection.slEnabled!==false&&Number(distances.at(-1))>=Number(c.protection.slPercent))throw Error('Las reentradas deben quedar antes del SL; reducí órdenes/separación o revisá SL.');
 }
 return c;
}
function createAutomaticTrading({client,orders,store,tracker,credentialRevision=()=>0,now=Date.now,onStop=()=>{}}){
 const leaseMs=30000;let stoppedReason='Automático REAL detenido.';
 let session=null,busy=false,generation=0;const seen=new Map();let activeTask=null;const waitingSymbols=new Set();
 const records=()=>{const all=store.get(),kept=all.filter(r=>r.status==='PROCESSING'||now()-r.at<=10*24*60*60*1000);if(kept.length!==all.length)store.set(kept);return structuredClone(kept);};
 const save=r=>store.set([structuredClone(r),...records().filter(x=>x.id!==r.id)]);
 for(const r of records().filter(x=>x.status==='PROCESSING'))save({...r,status:'REVIEW',message:'Reinicio durante operación: verificá la última orden y sus protecciones. No se repite la alerta.'});
 const reportStop=message=>{try{onStop({at:now(),message});}catch{/* Diagnostic failure must never keep trading enabled. */}};
 function stop(message='Automático REAL detenido. Posiciones y grids existentes siguen gestionándose.') {const wasEnabled=!!session;generation++;session=null;stoppedReason=message;if(wasEnabled)reportStop(message);return state(message);}
 function state(message){
  if(session&&(now()<session.armedAt||session.revision!==credentialRevision())){
   stoppedReason=session.revision!==credentialRevision()?'Automático detenido: cambió la cuenta.':now()<session.armedAt?'Automático detenido: cambió el reloj.':'Automático detenido: la interfaz no respondió durante 30 segundos.';
   session=null;reportStop(stoppedReason);
  }
  const paused=!!session&&now()>session.leaseUntil;
  return {enabled:!!session,paused,armedAt:session?.armedAt,token:session?.token,config:session?.config,records:records().slice(0,500),message:message||(paused?'Automático en pausa: esperando comunicación de la interfaz.':!session?stoppedReason:undefined)};
 }
 function guard(token,allowPaused=false){const s=state();if(!session||session.token!==token)throw Error(!session?stoppedReason:'La sesión automática cambió.');if(s.paused&&!allowPaused)throw Error(s.message);}
 async function arm(input){
  if(busy)throw Error('Esperá que termine la operación automática en curso.');
  session=null;const epoch=++generation;
  const config=validateAutomaticConfig(input);
  if(client.environment!=='REAL')throw Error('El motor no es REAL.');
  let account=await client.snapshot();
  if(orders.reconcileFlat)account=await orders.reconcileFlat(account);
  if(!Array.isArray(account.positions)||!account.assets?.some(a=>a.asset==='USDT'))throw Error('No se pudo verificar la cuenta Futures.');
  if((await client.signed('/fapi/v1/positionSide/dual')).dualSidePosition!==false||(await client.signed('/fapi/v1/multiAssetsMargin')).multiAssetsMargin!==false)throw Error('Automático requiere One-way y Single-Asset.');
  if(orders.verifyAutomaticReady)account=await orders.verifyAutomaticReady();else orders.checkAutomaticReady?.(account);
  if(epoch!==generation)throw Error('La activación fue cancelada.');
  session={token:randomUUID(),config,armedAt:now(),leaseUntil:now()+leaseMs,revision:credentialRevision()};
  return state();
 }
 function pulse({token}={}){if(!state().enabled||session.token!==token)return {...state(),enabled:false};guard(token,true);session.leaseUntil=now()+leaseMs;return state();}
 function update({token,config}={}){
  guard(token,true);const next=validateAutomaticConfig(config);
  session={...session,config:next,updatedAt:now()};return state();
 }
 async function acceptSignal(input={}){
  guard(input.token,true);const frozen=session;
  const a=input.alert,p=frozen.config.profiles.find(p=>p.id===a?.profileId);
  if(a&&typeof a.id==='string'&&a.id.length<=220&&/^[\p{L}\p{N}]{1,40}USDT$/u.test(a.symbol)&&Number.isSafeInteger(a.timestamp)&&a.timestamp>=frozen.armedAt&&a.timestamp<frozen.updatedAt){
   if(seen.has(a.id))return {status:'DUPLICATE',message:'Alerta ya procesada.'};
   seen.set(a.id,now());const skipped={id:a.id,symbol:a.symbol,profileId:a.profileId,profileName:p?.name||a.profileName,direction:a.type,at:now(),alertAt:a.timestamp,status:'SKIPPED',message:'La configuración cambió después de esta alerta; se esperan señales nuevas.'};save(skipped);return skipped;
  }
  if(!a||typeof a.id!=='string'||a.id.length>220||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(a.symbol)||!Number.isSafeInteger(a.timestamp)||a.timestamp<frozen.armedAt||a.timestamp>now()+1000||!p)throw Error('Alerta antigua o de un perfil no habilitado.');
  if(frozen.config.noAutomatic.includes(a.symbol))throw Error('Par configurado en No automático; disponible para operación manual.');
  if(p.onlyLong.includes(a.symbol)&&a.type!=='LONG'||p.onlyShort.includes(a.symbol)&&a.type!=='SHORT')throw Error('Par configurado en Solo '+(p.onlyLong.includes(a.symbol)?'LONG':'SHORT')+' para esta alerta.');
  if(p.exclusiveSymbol?p.exclusiveSymbol!==a.symbol:frozen.config.reservedSymbols.includes(a.symbol))throw Error('Este par está reservado para su alerta exclusiva.');
  if(p.exclusiveSymbol&&(a.signalMode!=='CLOSED_WINDOW'||!Number.isSafeInteger(a.closedAt)||a.closedAt%60000!==59999||now()-a.closedAt>15000||a.closedAt>now()+1000))throw Error('La alerta exclusiva requiere una vela cerrada reciente.');
  tracker?.guard(p,a);
  const change=Number(a.change),price=Number(a.price),volume=Number(a.volume24h);
  if(![change,price,volume].every(Number.isFinite)||price<=0||volume<0||Math.abs(change)<p.threshold||!momentum.matches(p,{...a,price,volume24h:volume})||p.direction==='UP'&&change<0||p.direction==='DOWN'&&change>0||a.type!==(p.momentum?'LONG':change>0?'SHORT':'LONG'))throw Error('La alerta no cumple el perfil activado.');
  const contenders=frozen.config.profiles;
  function priority(tick){
    if(p.exclusiveSymbol)return;
    const first=momentum.owner(contenders,tick);
    if(first&&first.id!==p.id||!p.momentum&&a.momentumReserved)momentum.skip('Par reservado para Momentum LONG.');
  }
  priority(a);
  if(p.momentum)momentum.checkTime(a,p.momentum,now(),client.serverNow());
  for(const [id,at] of seen)if(now()-at>600000)seen.delete(id);
  if(seen.has(a.id))return {status:'DUPLICATE',message:'Alerta ya procesada.'};
  seen.set(a.id,now());
  const record={id:a.id,symbol:a.symbol,profileId:p.id,profileName:p.name,direction:a.type,at:now(),alertAt:a.timestamp,status:'PROCESSING',message:'En cola: esperando al motor de órdenes.',timings:{receivedAt:now()}};
  if(now()-a.timestamp>15000){save({...record,status:'SKIPPED',message:'La alerta venció esperando al motor (más de 15 segundos); no se envió una orden.'});return records()[0];}
  if(waitingSymbols.size>=50){const skipped={...record,status:'SKIPPED',message:'Cola automática completa (50 pares); no se envió una orden.'};save(skipped);return skipped;}
  if(waitingSymbols.has(a.symbol)){const skipped={...record,status:'SKIPPED',message:'Este par ya tiene una entrada automática en curso o en cola.'};save(skipped);return skipped;}
  waitingSymbols.add(a.symbol);save(record);
  const previous=activeTask;let finish;
  const task=new Promise(resolve=>finish=resolve);activeTask=task;
  if(previous)await previous;
  busy=true;
  record.timings.startedAt=now();record.timings.queueMs=now()-record.at;record.message='Validando entrada, presupuesto y límites de Binance.';
  try{
   save(record);
   // Acceptance freezes the signal trigger. Market/risk checks still use fresh
   // exchange data in executeAutomatic; do not calculate a different trigger here.
   const check=(stage)=>{try{
    guard(frozen.token,stage==='GRID');
    if(stage==='GRID')return;
    if(session!==frozen)throw Error('Cambió la configuración mientras la señal esperaba.');
    tracker?.guard(p,a);
    if(p.momentum)momentum.checkTime(a,p.momentum,now(),client.serverNow());
    const maxAge=120000;
    if(now()-a.timestamp>maxAge)throw Error('La señal superó dos minutos en cola o preparación; no se envió una orden.');
   }catch(error){if(stage!=='GRID')error.automaticSkip=true;throw error;}};
   record.acceptedSignal={at:a.timestamp,change,price,volume,side:a.type};
   check.timing=stage=>{if(['preparedAt','sentAt','acknowledgedAt','settingsAt','gridStartedAt','gridCompletedAt'].includes(stage))record.timings[stage]=now();};
   check();
   check();
   const signal={symbol:a.symbol,side:a.type==='LONG'?'BUY':'SELL',id:a.id,alertProfile:{id:p.id,name:p.name,momentum:!!p.momentum,block:!!p.blockAfterClose,skipDefense:!!p.skipDefense}};
   if(p.momentum){
     const metrics=await momentum.confirmation(client,p,a);
     record.momentum=metrics;
     signal.checkMarket=async (quantity,mark)=>{
      if(mark!==undefined&&(!(Number(mark)>0)||Math.abs(Number(mark)/a.price-1)*100>p.momentum.slippage))momentum.skip('El precio de marca se alejó de la señal.');
      const book=await client.momentumBook(a.symbol);
      record.executionEstimate=momentum.bookCheck(book,p,a,metrics,quantity,client.serverNow());
     };
   }else if(!p.exclusiveSymbol&&contenders.some(r=>r.momentum)){
     const verifyPriority=async()=>{
       const ticker=await client.dayTicker(a.symbol);
       const tick={symbol:a.symbol,price:Number(ticker.lastPrice),volume24h:Number(ticker.quoteVolume)};
       if(ticker.symbol!==a.symbol||!(tick.price>0)||!Number.isFinite(tick.volume24h))momentum.skip('No se pudo verificar la reserva de Momentum.');
       priority(tick);
     };
     await verifyPriority();signal.checkMarket=verifyPriority;
   }
   check();
   signal.capitalKey=p.strategy?p.id:'general';
   const selected=p.strategy?{...p.strategy,maxOpenPositions:frozen.config.maxOpenPositions}:frozen.config;
   const result=await orders.executeAutomatic(p.momentum?{...selected,deviation:p.momentum.slippage}:selected,signal,check);
   const completed={...record,completedAt:now(),durationMs:now()-record.at,status:'DONE',message:'Entrada confirmada'+(result.grid?' y grid activado.':'.'),orderId:result.entry.id,gridId:result.grid?.id};save(completed);return completed;
  }catch(e){
   const failed={...record,completedAt:now(),durationMs:now()-record.at,status:e.automaticSkip?'SKIPPED':'REVIEW',message:e.message};save(failed);
   return failed; // A symbol failure does not revoke the account-wide session.
  }finally{busy=false;waitingSymbols.delete(a.symbol);if(activeTask===task)activeTask=null;finish();}
 }
 // Validation failures must be durable too: previously they escaped before save(record).
 async function signal(input={}){
  try{return await acceptSignal(input);}catch(error){
   const a=input.alert;
   if(a&&typeof a.id==='string'&&a.id.length<=220&&typeof a.symbol==='string'&&/^[\p{L}\p{N}]{1,40}USDT$/u.test(a.symbol)&&!records().some(r=>r.id===a.id)){
    save({id:a.id,symbol:a.symbol,profileId:a.profileId,profileName:session?.config.profiles.find(p=>p.id===a.profileId)?.name||a.profileName,direction:a.type,at:now(),alertAt:a.timestamp,status:'SKIPPED',message:error.message,phase:'ACCEPTANCE'});
   }
   throw error;
  }
 }
 return {arm,stop,state,pulse,signal,update};
}
module.exports={createAutomaticTrading,validateAutomaticConfig};
