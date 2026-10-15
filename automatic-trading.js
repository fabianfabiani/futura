const {randomUUID}=require('node:crypto');
const {validateProtection}=require('./demo-protection');
function validateAutomaticConfig(input={},requireProfiles=true){
 const c=structuredClone(input),finite=v=>Number.isFinite(Number(v));
 if(c.entryType!=='MARKET'||Number(c.firstPricePercent)!==0)throw Error('Automático REAL requiere entrada Mercado y First price 0 en esta versión.');
 if(!Number.isInteger(c.maxOpenPositions)||c.maxOpenPositions<1||c.maxOpenPositions>50)throw Error('Máximo de posiciones inválido (1 a 50).');
 if(!Number.isInteger(c.leverage)||c.leverage<1||c.leverage>125||!['CROSSED','ISOLATED'].includes(c.marginType))throw Error('Apalancamiento o margen inválido.');
 if(!c.budget||!['USDT','PERCENT'].includes(c.budget.unit)||!/^\d+(\.\d{1,18})?$/.test(String(c.budget.amount))||Number(c.budget.amount)<=0||c.budget.unit==='PERCENT'&&Number(c.budget.amount)>100)throw Error('Presupuesto automático inválido.');
 c.protection=validateProtection(c.protection);
 if(requireProfiles){
 if(!Array.isArray(c.profiles)||!c.profiles.length||c.profiles.length>100)throw Error('Activá al menos un perfil de alerta (máximo 100).');
 c.profiles=c.profiles.map(p=>{
  if(typeof p.id!=='string'||!p.id||p.id.length>100||p.enabled!==true||!['UP','DOWN','BOTH'].includes(p.direction)||![p.threshold,p.windowMinutes,p.minPrice,p.minVolume].every(finite)||Number(p.threshold)<=0||Number(p.windowMinutes)<=0||Number(p.minPrice)<0||Number(p.minVolume)<0)throw Error('Perfil de alerta inválido.');
  const whitelist=String(p.whitelist||'').split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);
  if(whitelist.length>1000||whitelist.some(x=>!/^[\p{L}\p{N}]{1,40}USDT$/u.test(x)))throw Error('Lista blanca REAL inválida.');
  return {id:p.id,name:String(p.name||p.id).slice(0,100),direction:p.direction,threshold:Number(p.threshold),windowMinutes:Number(p.windowMinutes),minPrice:Number(p.minPrice),minVolume:Number(p.minVolume),whitelist};
 });
 if(new Set(c.profiles.map(p=>p.id)).size!==c.profiles.length)throw Error('Perfiles duplicados.');
 } else c.profiles=[];
 if(c.grid){
  const {count,stepPercent,factor}=c.grid;
  if(!Number.isInteger(count)||count<1||count>20||!/^\d+(\.\d{1,18})?$/.test(String(stepPercent))||!/^\d+(\.\d{1,18})?$/.test(String(factor))||Number(stepPercent)<=0||Number(factor)<1||Number(factor)>10)throw Error('Grid automático inválido (hasta 20 reentradas, factor 1 a 10).');
  if(Number(stepPercent)*count>=Number(c.protection.slPercent))throw Error('Las reentradas deben quedar antes del SL; reducí órdenes/separación o revisá SL.');
 }
 return c;
}
function createAutomaticTrading({client,orders,store,credentialRevision=()=>0,now=Date.now}){
 let session=null,busy=false,generation=0;const seen=new Map();
 const records=()=>structuredClone(store.get());
 const save=r=>store.set([structuredClone(r),...records().filter(x=>x.id!==r.id)].slice(0,500));
 for(const r of records().filter(x=>x.status==='PROCESSING'))save({...r,status:'REVIEW',message:'Reinicio durante operación: verificá la última orden y sus protecciones. No se repite la alerta.'});
 function stop(message='Automático REAL detenido. Posiciones y grids existentes siguen gestionándose.') {generation++;session=null;return state(message);}
 function state(message){
  if(session&&(now()>session.leaseUntil||now()<session.armedAt||session.revision!==credentialRevision()))session=null;
  return {enabled:!!session,armedAt:session?.armedAt,token:session?.token,config:session?.config,records:records(),...(message?{message}:{})};
 }
 function guard(token){state();if(!session||session.token!==token)throw Error('Automático REAL detenido o sin conexión con la interfaz.');}
 async function arm(input){
  if(busy)throw Error('Esperá que termine la operación automática en curso.');
  session=null;const epoch=++generation;
  const config=validateAutomaticConfig(input);
  if(client.environment!=='REAL')throw Error('El motor no es REAL.');
  const account=await client.snapshot();
  if(!Array.isArray(account.positions)||!account.assets?.some(a=>a.asset==='USDT'))throw Error('No se pudo verificar la cuenta Futures.');
  if((await client.signed('/fapi/v1/positionSide/dual')).dualSidePosition!==false||(await client.signed('/fapi/v1/multiAssetsMargin')).multiAssetsMargin!==false)throw Error('Automático requiere One-way y Single-Asset.');
  orders.checkAutomaticReady?.(account);
  if(epoch!==generation)throw Error('La activación fue cancelada.');
  session={token:randomUUID(),config,armedAt:now(),leaseUntil:now()+10000,revision:credentialRevision()};
  return state();
 }
 function pulse({token}={}){guard(token);session.leaseUntil=now()+10000;return state();}
 async function signal(input={}){
  guard(input.token);const frozen=session;
  const a=input.alert,p=frozen.config.profiles.find(p=>p.id===a?.profileId);
  if(!a||typeof a.id!=='string'||a.id.length>220||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(a.symbol)||!Number.isSafeInteger(a.timestamp)||a.timestamp<frozen.armedAt||now()-a.timestamp>15000||a.timestamp>now()+1000||!p)throw Error('Alerta antigua o de un perfil no habilitado.');
  const change=Number(a.change),price=Number(a.price),volume=Number(a.volume24h);
  if(![change,price,volume].every(Number.isFinite)||price<=0||volume<0||Math.abs(change)<p.threshold||price<p.minPrice||volume<p.minVolume||p.direction==='UP'&&change<0||p.direction==='DOWN'&&change>0||p.whitelist.length&&!p.whitelist.includes(a.symbol)||a.type!==(change>0?'SHORT':'LONG'))throw Error('La alerta no cumple el perfil activado.');
  for(const [id,at] of seen)if(now()-at>60000)seen.delete(id);
  if(seen.has(a.id))return {status:'DUPLICATE',message:'Alerta ya procesada.'};
  seen.set(a.id,now());
  const record={id:a.id,symbol:a.symbol,profileId:p.id,profileName:p.name,direction:a.type,at:now(),status:'PROCESSING'};
  if(busy){save({...record,status:'SKIPPED',message:'Hay otra entrada en curso; no se encola una señal que puede vencer.'});return records()[0];}
  busy=true;save(record);
  try{
   const check=(stage)=>{guard(frozen.token);if(stage!=='GRID'&&now()-a.timestamp>15000)throw Error('La señal venció antes de enviar.');};
   const result=await orders.executeAutomatic(frozen.config,{symbol:a.symbol,side:a.type==='LONG'?'BUY':'SELL',id:a.id},check);
   const completed={...record,status:'DONE',message:'Entrada confirmada'+(result.grid?' y grid activado.':'.'),orderId:result.entry.id,gridId:result.grid?.id};save(completed);return completed;
  }catch(e){
   const failed={...record,status:e.automaticSkip?'SKIPPED':'REVIEW',message:e.message};save(failed);
   if(!e.automaticSkip)stop();return failed;
  }finally{busy=false;}
 }
 return {arm,stop,state,pulse,signal};
}
module.exports={createAutomaticTrading,validateAutomaticConfig};
