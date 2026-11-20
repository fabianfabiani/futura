const SCALE=10n**18n;
const decimal=value=>{if(!/^\d+(\.\d{1,18})?$/.test(String(value)))throw Error('Cantidad de ejecución inválida.');const [a,b='']=String(value).split('.');return BigInt(a)*SCALE+BigInt(b.padEnd(18,'0'));};
// Only start from an app entry verified to have started with a flat symbol.
// Missing anchors, partial windows and reversals must never invent closed positions.
function buildClosedHistory(trades,anchors){
 const rows=[...trades].sort((a,b)=>a.time-b.time||(BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0));
 const starts=new Map(anchors.map(a=>[a.fillKey||String(a.orderId),a]));
 const closed=[];let cycle=null,remaining=0n;
 for(const t of rows){
  if(!cycle){const anchor=starts.get(t.fillKey||String(t.orderId));if(!anchor||anchor.side!==t.side)continue;
   cycle={id:anchor.id,symbol:t.symbol,side:t.side==='BUY'?'LONG':'SHORT',openedAt:t.time,entryQuantity:0,exitQuantity:0,entryNotional:0,exitNotional:0,gross:0,fees:{},fills:[],anchor};remaining=0n;
  }
  const entrySide=cycle.side==='LONG'?'BUY':'SELL',q=decimal(t.quantity),isEntry=t.side===entrySide;
  if(!q||(!isEntry&&q>remaining)){cycle=null;remaining=0n;continue;}
  remaining+=isEntry?q:-q;
  const quantity=Number(t.quantity),notional=quantity*Number(t.price);
  if(isEntry){cycle.entryQuantity+=quantity;cycle.entryNotional+=notional;}
  else{cycle.exitQuantity+=quantity;cycle.exitNotional+=notional;}
  cycle.gross+=Number(t.realizedPnl);cycle.fees[t.commissionAsset]=(cycle.fees[t.commissionAsset]||0)+Number(t.commission);cycle.fills.push(t);
  if(remaining===0n){
   const entryPrice=cycle.entryNotional/cycle.entryQuantity,exitPrice=cycle.exitNotional/cycle.exitQuantity;
   const usdtOnly=Object.keys(cycle.fees).every(asset=>asset==='USDT'||cycle.fees[asset]===0);
   closed.push({...cycle,anchor:undefined,closedAt:t.time,entryPrice,exitPrice,distancePercent:(exitPrice-entryPrice)/entryPrice*(cycle.side==='LONG'?100:-100),net:usdtOnly?cycle.gross-(cycle.fees.USDT||0):null});cycle=null;
  }
 }
 return closed.reverse();
}

// A stable end position lets us recover exact flat boundaries in a complete fill
// window. A reversal allocates realized PnL to the closing part and splits fees.
function reconstructObservedHistory(trades,position,knownAnchors=[]){
 const rows=[...trades].sort((a,b)=>a.time-b.time||(BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0));
 const signed=v=>String(v).startsWith('-')?-decimal(String(v).slice(1)):decimal(v);
 const format=q=>{const a=q/SCALE,b=(q%SCALE).toString().padStart(18,'0').replace(/0+$/,'');return a.toString()+(b?'.'+b:'');};
 let balance=position?signed(position.quantity):0n;
 for(const t of rows)balance-=(t.side==='BUY'?1n:-1n)*decimal(t.quantity);
 const parts=[],anchors=[],known=new Map(knownAnchors.map(a=>[String(a.orderId),a]));
 for(const t of rows){
  const dir=t.side==='BUY'?1n:-1n,q=decimal(t.quantity),opposite=balance!==0n&&(balance>0n)!==(dir>0n),held=balance<0n?-balance:balance;
  const close=opposite?(q<held?q:held):0n;
  const chunks=close>0n&&close<q?[close,q-close]:[q];
  let allocatedFee=0;
  chunks.forEach((quantity,index)=>{
   const fillKey=t.id+':'+index,fee=index===chunks.length-1?Number(t.commission)-allocatedFee:Number(t.commission)*Number(quantity)/Number(q);allocatedFee+=fee;
   const part={...t,fillKey,quantity:format(quantity),commission:String(fee),realizedPnl:index===0?t.realizedPnl:'0',...(chunks.length>1?{splitExecution:true}: {})};
   if(balance===0n){const original=index===0?known.get(String(t.orderId)):null;anchors.push({...original,id:original?.id||'binance-'+t.symbol+'-'+t.orderId+(index?'-reversal-'+t.id:''),orderId:t.orderId,side:t.side,fillKey});}
   parts.push(part);balance+=dir*quantity;
  });
 }
 return buildClosedHistory(parts,anchors);
}

function externalAnchors(trades,position){
 const signed=v=>String(v).startsWith('-')?-decimal(String(v).slice(1)):decimal(v);
 let remaining=position?signed(position.quantity):0n;const anchors=[];
 const rows=[...trades].sort((a,b)=>b.time-a.time||(BigInt(a.id)>BigInt(b.id)?-1:1));
 for(const t of rows){remaining-=(t.side==='BUY'?1n:-1n)*decimal(t.quantity);if(remaining===0n)anchors.push({id:'binance-'+t.symbol+'-'+t.orderId,orderId:t.orderId,side:t.side});}
 return anchors;
}
function executionRows(fills){
 const grouped=new Map();
 for(const f of fills){
  let row=grouped.get(f.orderId);
  if(!row){row={id:f.orderId,label:f.label,side:f.side,type:f.orderType,quantity:0,filled:0,notional:0,fees:{},status:'FILLED',time:f.time};grouped.set(f.orderId,row);}
  row.filled+=Number(f.quantity);row.notional+=Number(f.quantity)*Number(f.price);row.fees[f.commissionAsset]=(row.fees[f.commissionAsset]||0)+Number(f.commission);row.time=Math.max(row.time,f.time);
  row.splitExecution=!!(row.splitExecution||f.splitExecution);row.quantity=row.splitExecution?row.filled:f.orderQuantity?Number(f.orderQuantity):row.filled;row.percent=100*row.filled/row.quantity;row.price=row.executionPrice=row.notional/row.filled;
  if(row.percent<100)row.status=f.orderStatus||'PARTIAL';
 }
 return [...grouped.values()];
}
function openCosts(position,records,data){
 const entries=records.filter(r=>r.symbol===position.symbol&&r.action==='OPEN'&&Number(r.executedQty)>0).sort((a,b)=>b.createdAt-a.createdAt);
 const entry=entries[0];
 if(!entry||entry.takerCommissionRate==null||!data||data.limitReached)return {};
 const rows=data.executions.filter(t=>t.time>=entry.createdAt);
 const start=rows.filter(t=>String(t.orderId)===String(entry.orderId));
 if(start.reduce((a,t)=>a+decimal(t.quantity),0n)!==decimal(entry.executedQty))return {};
 const direction=Number(position.quantity)>0?'BUY':'SELL';
 const size=rows.reduce((a,t)=>a+(t.side===direction?1n:-1n)*decimal(t.quantity),0n);
 if(size!==decimal(String(position.quantity).replace(/^-/,''))||rows.some(t=>t.commissionAsset!=='USDT'&&Number(t.commission)!==0))return {};
 const incoming=rows.filter(t=>t.side===direction),total=incoming.reduce((a,t)=>a+Number(t.quantity),0);
 if(!total)return {};
 return {takerCommissionRate:entry.takerCommissionRate,openCommissionUsdt:incoming.reduce((a,t)=>a+Number(t.commission),0)*Math.abs(Number(position.quantity))/total};
}
async function readClosedHistory(client,records,{symbol}={},grids=[]){
 const snapshot=client.historyPositions?()=>client.historyPositions(symbol):client.snapshot?()=>client.snapshot():null;
 const before=snapshot?await snapshot():null;
 const data=await client.executions({symbol,complete:true});
 if(data.limitReached)return {...data,cycles:[],realized:require('./realized-ledger').realizedRows(data.executions)};
 const entries=records.filter(r=>r.symbol===symbol&&r.action==='OPEN'&&Number(r.executedQty)>0&&r.createdAt>=data.startTime&&r.createdAt<=data.endTime);
 const anchors=[];
 for(const entry of entries){
  const remote=Number.isSafeInteger(entry.orderId)?{symbol,clientOrderId:entry.id,side:entry.side,orderId:entry.orderId,executedQty:entry.executedQty}:await client.signed('/fapi/v1/order',{symbol,origClientOrderId:entry.id});
  if(remote.symbol!==symbol||remote.clientOrderId!==entry.id||remote.side!==entry.side||!/^\d+$/.test(String(remote.orderId)))throw Error('No se pudo verificar la entrada del historial.');
  const filled=data.executions.filter(t=>String(t.orderId)===String(remote.orderId)).reduce((n,t)=>n+decimal(t.quantity),0n);
  if(filled!==decimal(remote.executedQty)||!filled)continue;
  anchors.push({...entry,orderId:String(remote.orderId)});
 }
 // Reverse the complete observed window from a stable authenticated position.
 // Only exact flat boundaries become external anchors, never a guessed first fill.
 let observedCycles=null;
 if(before){const after=await snapshot();const p=a=>a.positions.find(p=>p.symbol===symbol);const identity=p=>p?[p.quantity,p.entryPrice,p.updateTime]:null;if(JSON.stringify(identity(p(before)))===JSON.stringify(identity(p(after)))){
  if(data.executions.every(t=>!t.positionSide||t.positionSide==='BOTH')&&after.positions.filter(p=>p.symbol===symbol).every(p=>!p.positionSide||p.positionSide==='BOTH'))observedCycles=reconstructObservedHistory(data.executions,p(after),anchors);
 }}
 let metadata=[];
 try{const rows=await client.signed('/fapi/v1/allOrders',{symbol,startTime:data.startTime,endTime:data.endTime,limit:1000});if(Array.isArray(rows))metadata=rows;}catch{/* Preserve verified fills even if order metadata is temporarily unavailable. */}
 const byOrder=new Map(metadata.map(o=>[String(o.orderId),o]));
 const cycles=(observedCycles||buildClosedHistory(data.executions,anchors)).map(c=>{
  const grid=grids.find(g=>g.sourceEntryId===c.id),entrySide=c.side==='LONG'?'BUY':'SELL';
  const fills=c.fills.map(f=>{
   const record=records.find(r=>String(r.orderId)===String(f.orderId)),order=byOrder.get(String(f.orderId));
   const level=grid?.levels.find(l=>String(l.orderId)===String(f.orderId));
   const label=f.side!==entrySide?'Cierre':level?`G${level.index+1}`:String(f.orderId)===String(c.fills[0].orderId)?(grid?'G1':'Entrada'):'Manual';
   return {...f,label,orderType:order?.type||record?.entryType||(level?'LIMIT':undefined),orderQuantity:order?.origQty||record?.quantity||level?.quantity,orderStatus:order?.status};
  });
  return {...c,fills,orders:executionRows(fills)};
 });
 return {...data,cycles,realized:require('./realized-ledger').realizedRows(data.executions,cycles),reconciled:!before||observedCycles!==null};
}
function createHistoryCache({read,store,scope,now=Date.now,canRead=()=>true,anchors=()=>[]}){
 const inflight=new Map(),attempts=new Map(),watched=new Set(),revisions=new Map(),expected=new Map(),dirty=new Set();let generation=0;const incoming=new Map();let streamTimer;
 function flush(){clearTimeout(streamTimer);streamTimer=null;const owner=scope();for(const [key,fills] of incoming){incoming.delete(key);if(!key.startsWith(owner+':'))continue;const symbol=fills[0].symbol,cached=store.getEntry?store.getEntry(key):store.get()[key];const data=cached?.data||{symbol,cycles:[],executions:[]};const map=new Map((data.executions||[]).map(f=>[String(f.id),f]));for(const f of fills)map.set(String(f.id),f);const executions=[...map.values()].sort((a,b)=>a.time-b.time).slice(-10000);const known=anchors(symbol).filter(a=>a.action==='OPEN'&&a.orderId!=null&&Number(a.executedQty)>0&&executions.filter(f=>String(f.orderId)===String(a.orderId)).reduce((sum,f)=>sum+decimal(f.quantity),0n)===decimal(a.executedQty));const cycles=new Map((data.cycles||[]).map(c=>[c.id,c]));for(const c of buildClosedHistory(executions,known))cycles.set(c.id,c);const ledger=require('./realized-ledger');const updated={...data,executions,cycles:[...cycles.values()].sort((a,b)=>b.closedAt-a.closedAt)};updated.realized=ledger.mergeRealized(data.realized||[],ledger.realizedRows(executions,updated.cycles));const value={...cached,savedAt:cached?.savedAt||0,generation:cached?.generation??-1,revision:-1,data:updated};if(store.setEntry)store.setEntry(key,value);else store.set({...store.get(),[key]:value});}}
 function invalidate(symbols){if(symbols?.length){for(const symbol of symbols){dirty.add(symbol);revisions.set(symbol,(revisions.get(symbol)||0)+1);attempts.delete(scope()+':'+symbol);}}else{generation++;attempts.clear();}}
 async function get({symbol,force=false,maxAge=300000}={}){
  if(typeof symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))throw Error('Par inválido.');
  watched.add(symbol);
  const owner=scope(),key=owner+':'+symbol,cached=store.getEntry?store.getEntry(key):store.get()[key];
  const stale=!cached||cached.generation!==generation||(cached.revision||0)!==(revisions.get(symbol)||0)||now()-cached.savedAt>maxAge;
  if(canRead()&&(force||stale)&&!inflight.has(key)&&(force||!attempts.has(key)||now()-attempts.get(key)>(expected.has(symbol)?1500:15000))){
   attempts.set(key,now());const version=generation,revision=revisions.get(symbol)||0;
   const task=Promise.resolve().then(()=>read({symbol})).then(data=>{
    if(scope()!==owner)throw Error('Cambió la cuenta del historial.');
    const latestCached=revision===(revisions.get(symbol)||0)?cached:(store.getEntry?store.getEntry(key):store.get()[key]);
    const identity=r=>r.symbol&&r.side&&Number.isFinite(r.openedAt)&&Number.isFinite(r.closedAt)?[r.symbol,r.side,r.openedAt,r.closedAt,r.fills?.[0]?.id||''].join(':'):r.id;
    const cycles=new Map((latestCached?.data.cycles||cached?.data.cycles||[]).map(r=>[identity(r),r]));
    for(const row of data.cycles){const key=identity(row),previous=cycles.get(key);cycles.set(key,previous?{...row,id:previous.id}:row);}
    const target=expected.get(symbol),settled=data.reconciled!==false&&(!target||data.executions?.some(t=>String(t.id)===target.id)||now()-target.at>15000);
    if(settled&&revision===(revisions.get(symbol)||0)){dirty.delete(symbol);expected.delete(symbol);}
    const ledger=require('./realized-ledger');
    const streamExecutions=revision===(revisions.get(symbol)||0)?[]:(latestCached?.data.executions||[]);
    const merged={...data,executions:[...new Map([...(data.executions||[]),...streamExecutions].map(f=>[String(f.id),f])).values()].sort((a,b)=>a.time-b.time),realized:ledger.mergeRealized(latestCached?.data.realized||ledger.realizedRows(latestCached?.data.executions,latestCached?.data.cycles),data.realized||ledger.realizedRows(data.executions,data.cycles)),cycles:[...cycles.values()].sort((a,b)=>b.closedAt-a.closedAt)};
    const entry={savedAt:now(),generation:version,revision:settled?revision:-1,data:merged};
    if(store.setEntry)store.setEntry(key,entry);else store.set({...store.get(),[key]:entry});return merged;
   }).finally(()=>inflight.delete(key));inflight.set(key,task);task.catch(()=>{});
  }
  if(cached)return {...cached.data,cached:true,refreshing:inflight.has(key)};
  return inflight.get(key)||{symbol,cycles:[],executions:[],refreshing:true,deferred:true};
 }
 let refreshTask=null;const queued=new Set();
 async function refresh(symbols=[],force=false){
  for(const symbol of symbols)queued.add(symbol);if(refreshTask)return refreshTask;
  refreshTask=(async()=>{do{const batch=[...queued];queued.clear();await refreshSerial(batch,force);}while(queued.size&&canRead());})().finally(()=>{refreshTask=null;});return refreshTask;
 }
 async function refreshSerial(symbols=[],force=false){
  const owner=scope();const saved=(store.keys?store.keys():Object.keys(store.get())).filter(k=>k.startsWith(owner+':')).map(k=>k.slice(owner.length+1));
  const active=new Set(symbols);
  for(const symbol of new Set([...dirty,...symbols,...watched,...saved])){if(!canRead()||scope()!==owner)break;try{const maxAge=active.has(symbol)?300000:86400000,meta=store.getMeta?.(owner+':'+symbol);if(!force&&meta&&meta.generation===generation&&(meta.revision||0)===(revisions.get(symbol)||0)&&now()-meta.savedAt<=maxAge)continue;await get({symbol,force,maxAge});await inflight.get(scope()+':'+symbol);}catch{/* Background retry leaves persistent data intact. */}}
 }
 function getAll({symbols=[],force=false,environment='REAL',limit,offset,view}={}){
  const owner=scope(),prefix=owner+':';
  const saved=(store.keys?store.keys():Object.keys(store.get())).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length));
  const selected=new Set([...saved,...symbols]);
  void refresh(symbols,force).catch(()=>{});
  if(store.page)return {environment,symbol:null,...store.page(prefix,{limit,offset,view}),refreshing:[...selected].some(s=>inflight.has(prefix+s))};
  const entries=Object.entries(store.get()).filter(([k])=>k.startsWith(prefix)).map(([,v])=>v.data);
  return {environment,symbol:null,realized:entries.flatMap(d=>d.realized||require('./realized-ledger').realizedRows(d.executions,d.cycles)),cycles:entries.flatMap(d=>d.cycles||[]).sort((a,b)=>b.closedAt-a.closedAt),limitReached:entries.some(d=>d.limitReached),refreshing:[...selected].some(s=>inflight.has(prefix+s))};
 }
 return {get,getAll,invalidate,refresh,flush,observe:fill=>{if(fill?.symbol&&fill.id){expected.set(fill.symbol,{id:String(fill.id),at:now()});invalidate([fill.symbol]);if(fill.time&&fill.side&&Number(fill.quantity)>0&&Number(fill.price)>0){const key=scope()+':'+fill.symbol;incoming.set(key,[...(incoming.get(key)||[]),fill]);if(!streamTimer){streamTimer=setTimeout(()=>{try{flush();}catch{/* REST reconciliation retains the authoritative fallback. */}},100);streamTimer.unref?.();}}}},needsRefresh:()=>dirty.size>0};
}
function historyPage(data,input={}){
 if(data.limit===15&&Number.isSafeInteger(data.total))return data;
 if(input.limit!==15)return data;
 const ledger=input.view==='realized'?(data.realized||require('./realized-ledger').realizedRows(data.executions,data.cycles)):null;
 const total=(ledger||data.cycles).length,requested=Number.isSafeInteger(input.offset)&&input.offset>=0?input.offset:0;
 const offset=Math.min(requested,Math.max(0,Math.ceil(total/15)-1)*15);
 return {...data,view:input.view,total,offset,limit:15,realized:ledger?ledger.slice(offset,offset+15):data.realized,cycles:data.cycles.slice(offset,offset+15)};
}
module.exports={reconstructObservedHistory,historyPage,buildClosedHistory,readClosedHistory,createHistoryCache,externalAnchors,executionRows,openCosts};
