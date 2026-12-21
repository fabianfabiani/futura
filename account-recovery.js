// Independent read-only recovery. A flat position is not a fill receipt.
const {createHash}=require('node:crypto');
const digest=s=>createHash('sha256').update(s).digest('hex');
const done=new Set(['STOPPED','FINISHED']);
const terminal=new Set(['FILLED','CANCELED','EXPIRED','REJECTED','EXPIRED_IN_MATCH']);
function inventory(store){
 const issues=[];
 const add=(kind,row)=>issues.push({kind,symbol:row.symbol,status:row.phase||row.status||'PENDING'});
 const pending=store.get('pending',null);
 if(pending)add('Envío',pending);
 for(const [kind,key,active] of [
  ['Trailing','trailing',r=>!done.has(r.status)],
  ['Protección','protections',r=>!r.closed],
  ['Grid','gridExecutions',r=>!['FINISHED','CANCELED'].includes(r.status)],
  ['DCA','dcaPlans',r=>r.status!=='CANCELED'],
  ['Edición','externalOrderEdits',r=>!['CONFIRMED','FAILED','ABSENT_RECONCILED'].includes(r.phase)],
  ['Orden','history',r=>r.workingLimit||r.reconciliationPending]
 ])for(const row of (store.select?store.select(key,active):store.get(key,[]).filter(active)))add(kind,row);
 return issues;
}
function eligible(row,store,now){
 if(row.status!=='CLOSING'||!row.id||!row.closeId||!row.symbol||!['LONG','SHORT'].includes(row.direction)||
   !Number.isSafeInteger(row.closePreparedAt)||row.closePreparedAt<=0||now-row.closePreparedAt<60000||
   !Number.isFinite(Number(row.quantity))||!Math.abs(Number(row.quantity))||store.get('pending',null))return false;
 return !inventory(store).some(i=>i.symbol===row.symbol&&(i.kind!=='Trailing'||i.status!=='CLOSING'));
}
function recoveryStatus(store){
 const issues=inventory(store);
 const stuck=store.get('trailing',[]).filter(r=>r.status==='CLOSING');
 return {issues,canIsolate:stuck.length>0&&stuck.length===issues.length&&stuck.every(r=>eligible(r,store,Date.now())),
  recent:store.get('recoveredClosures',[]).slice(0,8)};
}
function createRecovery({store,client,now=Date.now}){
 const observations=new Map();
 let task=null;
 async function inspect(row,binding){
  const prior=observations.get(row.id);
  observations.delete(row.id);
  const {symbol,closeId}=row;
  const query={symbol,origClientOrderId:closeId};
  const valid=()=>store.get('keyFingerprint',null)===binding.key&&store.get('credentialRevision',0)===binding.revision;
  const belongs=o=>o?.symbol===symbol&&o.clientOrderId===closeId&&o.type==='MARKET'&&o.reduceOnly===true&&
   o.side===(row.direction==='LONG'?'SELL':'BUY')&&Number(o.origQty)===Math.abs(Number(row.quantity));
  let order;
  try{
   order=await client.signed('/fapi/v1/order',query);
   if(!order)return;
  }catch(e){
   if(e.code!==-2013)throw e;
   const startTime=row.closePreparedAt-60000;
   const history=await client.signed('/fapi/v1/allOrders',{symbol,startTime,endTime:Math.min(now(),startTime+6*86400000),limit:1000});
   if(!Array.isArray(history)||history.length>=1000||history.some(o=>o?.symbol!==symbol||!o.clientOrderId))return;
   const matches=history.filter(o=>o.clientOrderId===closeId);
   if(matches.length>1)return;
   order=matches[0]||null;
  }
  if(order!==null&&(!belongs(order)||!terminal.has(order.status)))return;
  if(order?.status==='FILLED'&&Number(order.executedQty)!==Number(order.origQty))return;
  const account=await client.snapshot();
  if(!Array.isArray(account?.positions)||account.positions.some(p=>!p?.symbol||p.symbol===symbol))return;
  const normal=await client.signed('/fapi/v1/openOrders',{symbol});
  const conditional=await client.signed('/fapi/v1/openAlgoOrders',{symbol});
  if(![normal,conditional].every(list=>Array.isArray(list)&&list.length===0)||!valid())return;
  const evidence=JSON.stringify([binding.key,binding.revision,closeId,symbol,row.closePreparedAt,row.quantity,row.direction,order?.status,order?.executedQty]);
  if(!prior||prior.evidence!==evidence||now()-prior.at>180000){
   observations.set(row.id,{at:now(),evidence});return true;
  }
  if(now()-prior.at<5000){observations.set(row.id,prior);return true;}
  // Re-read the current store after every asynchronous check. Do not
  // overwrite a more recent order or a transition made by the engine.
  const latest=store.get('trailing',[]);
  const current=latest.find(r=>r.id===row.id);
  if(!current||['symbol','direction','closeId','closePreparedAt','quantity'].some(k=>current[k]!==row[k])||
     !eligible(current,store,now())||!valid())return;
  const outcome=order?.status||'UNKNOWN',at=now();
  const message=outcome==='UNKNOWN'?'Sin posición ni órdenes. Resultado histórico desconocido.':'Ciclo sin exposición. Estado de la orden en Binance · '+outcome;
  Object.assign(current,{status:'FINISHED',historicalOutcome:outcome,reconciledAt:at,message});
  store.set({trailing:latest,recoveredClosures:[{at,symbol,outcome},...store.get('recoveredClosures',[])].slice(0,100)});
  observations.delete(row.id);
 }
 let cursor=0;
 async function pass(){
  const binding={key:store.get('keyFingerprint',null),revision:store.get('credentialRevision',0)};
  if(!binding.key||store.get('legacyBindingUncertain',false)){observations.clear();return;}
  const candidates=store.get('trailing',[]).filter(r=>eligible(r,store,now()));
  for(const id of observations.keys())if(!candidates.some(r=>r.id===id))observations.delete(id);
  if(!candidates.length)return;
  const row=candidates.find(r=>observations.has(r.id))||candidates[cursor++%candidates.length];
  return inspect(row,binding);
 }
 return {run(){
  if(!task)task=pass().finally(()=>{task=null;});
  return task;
 }};
}

// A credential fingerprint identifies a key, not the Binance account. Only
// an authenticated, exact UID match permits retaining active cycles.
async function identify(client){
 const response=await client.accountIdentity();
 const uid=response?.uid;
 if(!Number.isSafeInteger(uid)||uid<=0)throw Error('Binance no devolvió una identidad verificable.');
 return digest('Binance:REAL:'+uid);
}
module.exports={createRecovery,inventory,recoveryStatus,identify};
