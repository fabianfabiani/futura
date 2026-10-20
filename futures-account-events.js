const numeric = v => typeof v === 'string' && v.length<128 && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v) && Number.isFinite(Number(v));
const symbol = v => typeof v === 'string' && /^[\p{L}\p{N}]{1,40}USDT$/u.test(v);
const terminal = new Set(['FILLED','CANCELED','EXPIRED','EXPIRED_IN_MATCH','REJECTED']);
// Whitelist fields rather than forwarding exchange payloads over IPC.
function normalizeAccountEvent(data) {
 if (!Number.isSafeInteger(data.E) || !Number.isSafeInteger(data.T)) return null;
 const base={eventTime:data.E,transactionTime:data.T};
 if(data.e==='ACCOUNT_UPDATE'){
  const a=data.a;if(!a||!Array.isArray(a.P)||!Array.isArray(a.B))return null;
  const positions=a.P.filter(p=>symbol(p.s)&&['BOTH','LONG','SHORT'].includes(p.ps)&&[p.pa,p.ep,p.up].every(numeric)&&(!Number(p.pa)||Number(p.ep)>0)).map(p=>({symbol:p.s,positionSide:p.ps,quantity:p.pa,entryPrice:p.ep,unrealizedProfit:p.up,...(numeric(p.bep)?{breakEvenPrice:p.bep}:{}),...(numeric(p.iw)?{isolatedWallet:p.iw}:{}),...(['cross','isolated'].includes(p.mt)?{marginType:p.mt==='cross'?'CROSSED':'ISOLATED'}:{})}));
  const assets=a.B.filter(b=>typeof b.a==='string'&&/^[A-Z0-9]{1,20}$/.test(b.a)&&numeric(b.wb)).map(b=>({asset:b.a,walletBalance:b.wb}));
  return {...base,positions,assets};
 }
 if(data.e==='ORDER_TRADE_UPDATE'){
  const o=data.o;
  if(!o||!symbol(o.s)||!Number.isSafeInteger(o.i)||o.i<0||typeof o.c!=='string'||o.c.length>100||!['BUY','SELL'].includes(o.S)||!['BOTH','LONG','SHORT'].includes(o.ps)||!['NEW','PARTIALLY_FILLED',...terminal].includes(o.X)||![o.q,o.p,o.z,o.ap].every(numeric)||Number(o.q)<=0||Number(o.z)<0||Number(o.z)>Number(o.q)||typeof o.o!=='string')return null;
  const fill=o.x==='TRADE'&&Number.isSafeInteger(o.t)&&o.t>=0&&numeric(o.L)&&Number(o.L)>0&&numeric(o.l)&&Number(o.l)>0?{id:String(o.t),orderId:String(o.i),symbol:o.s,side:o.S,price:o.L,quantity:o.l,time:Number.isSafeInteger(o.T)?o.T:data.T,commission:numeric(o.n)?o.n:'0',commissionAsset:o.N||'USDT',realizedPnl:numeric(o.rp)?o.rp:'0'}:null;
  return {...base,...(fill?{fill}:{}),order:{id:'order:'+o.i,orderId:o.i,clientOrderId:o.c,symbol:o.s,side:o.S,positionSide:o.ps,type:o.o,status:o.X,price:o.p,quantity:o.q,filled:o.z,averagePrice:o.ap,timeInForce:o.f,triggerPrice:numeric(o.sp)?o.sp:'0',reduceOnly:o.R===true,closePosition:o.cp===true,...(['MARK_PRICE','CONTRACT_PRICE'].includes(o.wt)?{workingType:o.wt}:{})}};
 }
 return null;
}
function createOrderObservations({now=Date.now}={}) {
 const rows=new Map();let live=false;
 return {
  accept(state){
   if(state.state!=='LIVE'){live=false;rows.clear();return;}
   live=true;const d=state.delta,o=d?.order;if(!o)return;
   const key=o.symbol+':'+o.clientOrderId,old=rows.get(key);
   if(old&&(d.eventTime<old.eventTime||Number(o.filled)<Number(old.order.filled)||terminal.has(old.order.status)&&o.status!==old.order.status))return;
   rows.set(key,{order:structuredClone(o),eventTime:d.eventTime,at:now()});
   if(rows.size>2000)rows.delete(rows.keys().next().value);
  },
  get({symbol,origClientOrderId}){
   const item=rows.get(symbol+':'+origClientOrderId);
   if(!live||!item||now()-item.at>30000||now()<item.at)return null;
   const o=item.order;
   return {symbol:o.symbol,clientOrderId:o.clientOrderId,orderId:o.orderId,side:o.side,positionSide:o.positionSide,type:o.type,timeInForce:o.timeInForce,status:o.status,price:o.price,origQty:o.quantity,executedQty:o.filled,avgPrice:o.averagePrice};
  }
 };
}
module.exports={normalizeAccountEvent,createOrderObservations};
