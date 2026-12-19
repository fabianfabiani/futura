const terminal = new Set(['FILLED','CANCELED','EXPIRED','EXPIRED_IN_MATCH','REJECTED']);
// Display projection only. Trading commands still validate on the backend.
export function createAccountProjection(now=Date.now) {
 const events=new Map();let revision=0;
 function accept(delta){
  if(!delta||!Number.isSafeInteger(delta.eventTime))return false;
  let changed=false;
  const add=(key,value)=>{
   const old=events.get(key);
   if(old&&(delta.eventTime<old.eventTime||JSON.stringify(value)===JSON.stringify(old.value)))return;
   if(key.startsWith('o:')&&old&&(Number(value.filled)<Number(old.value.filled)||(terminal.has(old.value.status)&&value.status!==old.value.status)))return;
   events.set(key,{value,eventTime:delta.eventTime,transactionTime:delta.transactionTime,at:now(),revision:++revision});changed=true;
  };
  for(const p of delta.positions||[])add('p:'+p.symbol+':'+p.positionSide,p);
  for(const a of delta.assets||[])add('a:'+a.asset,a);
  if(delta.order)add('o:'+delta.order.symbol+':'+delta.order.id,delta.order);
  for(const [key,item] of events)if(now()-item.at>120000)events.delete(key);
  return changed;
 }
 function apply(account){
  if(!account)return account;
  let positions=[...account.positions],assets=[...account.assets],openOrders=[...(account.openOrders||[])],grids=account.grids||[];
  for(const [key,{value:v,transactionTime,at}] of events){
   if(now()-at>120000)continue;
   if(key.startsWith('p:')){
    const i=positions.findIndex(p=>p.symbol===v.symbol&&p.positionSide===v.positionSide),old=positions[i];
    if(Number(old?.updateTime)>transactionTime)continue;
    if(!Number(v.quantity)){if(i>=0)positions.splice(i,1);continue;}
    const same=old&&Number(old.quantity)===Number(v.quantity)&&Number(old.entryPrice)===Number(v.entryPrice);
    // Keep the REST representation used by the engine for the same position.
    const next={...old,...v,updateTime:same?old.updateTime:transactionTime};
    if(same){next.quantity=old.quantity;next.entryPrice=old.entryPrice;}
    if(!same){delete next.openCommissionUsdt;delete next.positionInitialMargin;delete next.liquidationPrice;delete next.maintMargin;next.riskPending=true;}
    else if(next.liquidationPrice!=null)delete next.riskPending;
    if(!(Number(next.markPrice)>0))next.markPrice=v.entryPrice;
    next.notional=String(Number(next.markPrice)*Number(v.quantity));
    // Do not overwrite newer mark-price PnL with an older account event.
    if(old?.markEventTime>transactionTime)next.unrealizedProfit=String((Number(next.markPrice)-Number(v.entryPrice))*Number(v.quantity));
    if(i>=0)positions[i]=next;else positions.push(next);
   }else if(key.startsWith('a:')){
    const i=assets.findIndex(a=>a.asset===v.asset);if(i>=0)assets[i]={...assets[i],...v};else assets.push(v);
   }else{
    const i=openOrders.findIndex(o=>o.symbol===v.symbol&&o.id===v.id),old=openOrders[i];
    if(Number(old?.updateTime)>transactionTime||Number(old?.filled)>Number(v.filled))continue;
    if(terminal.has(v.status)){if(i>=0)openOrders.splice(i,1);}
    else if(i>=0)openOrders[i]={...old,...v};else openOrders.push(v);
    grids=grids.map(g=>g.symbol!==v.symbol?g:{...g,levels:g.levels.map(l=>{
     if(l.clientOrderId!==v.clientOrderId||Number(l.executedQty)>Number(v.filled)||(terminal.has(l.exchangeStatus)&&l.exchangeStatus!==v.status))return l;
     return {...l,orderId:v.orderId,price:v.price,executedQty:v.filled,executionPrice:v.averagePrice,exchangeStatus:v.status,status:v.status==='FILLED'?'FILLED':terminal.has(v.status)?(Number(v.filled)>0?'PARTIAL':'UNFILLED'):'PENDING'};
    })});
   }
  }
  return {...account,positions,assets,openOrders,grids};
 }
 // A successful later REST reconciliation retires older observations. Events
 // arriving during that request always survive; reconnect retires the old epoch.
 return {accept,apply,begin:()=>({revision,at:now()}),settle:(started,resync=false)=>{
  for(const [key,item] of events)if(item.revision<=started.revision&&(resync||started.at-item.at>5000))events.delete(key);
 }};
}
