const {randomUUID}=require('node:crypto');
const TYPES=new Set(['STOP','TAKE_PROFIT','STOP_MARKET','TAKE_PROFIT_MARKET']);
const terminal=new Set(['CONFIRMED','FAILED']);
const truth=v=>v===true||v==='true';
const decimal=v=>{if(!/^\d+(\.\d{1,18})?$/.test(String(v)))throw Error('Precio o cantidad inválido.');const [a,b='']=String(v).split('.');return BigInt(a)*10n**18n+BigInt(b.padEnd(18,'0'));};
function createExternalEdits({client,store,credentialRevision=()=>0}){
 const list=()=>store.get();
 const save=r=>{store.set([r,...list().filter(x=>x.id!==r.id)].filter((x,i)=>!terminal.has(x.phase)||i<100));return r;};
 const pending=()=>list().some(r=>!terminal.has(r.phase));
 const position=async symbol=>{const p=(await client.snapshot()).positions.find(p=>p.symbol===symbol&&Number(p.quantity)!==0);return p?JSON.stringify([p.quantity,p.entryPrice,p.updateTime]):null;};
 const query=async r=>client.signed('/fapi/v1/algoOrder',{clientAlgoId:r.oldId});
 async function advance(r){
  if(r.revision!==credentialRevision())throw Error('Cambió la cuenta; modificación pendiente de revisión.');
  if(terminal.has(r.phase))return r;
  if(r.phase==='CANCELING'){
   const old=await query(r);if(old.symbol!==r.symbol||old.clientAlgoId!==r.oldId)throw Error('Respuesta de otra orden.');
   if(old.algoStatus!=='CANCELED'){if(old.algoStatus!=='NEW'){r.phase='FAILED';save(r);}throw Error('Cancelación anterior sin confirmar; no se repite el envío.');}
   if(r.cancel){r.phase='CONFIRMED';return save(r);}r.phase='READY';save(r);
  }
  if(r.phase==='READY'){
   if(await position(r.symbol)!==r.position){r.phase='FAILED';save(r);throw Error('La posición cambió; no se recrea la orden anterior.');}
   r.phase='SENDING';save(r);
   try{await client.signed('/fapi/v1/algoOrder',r.params,'POST');}catch(e){r.phase=e.definitiveRejection?'FAILED':'UNKNOWN';save(r);throw e;}
  }
  if(['SENDING','UNKNOWN'].includes(r.phase)){
   const o=await client.signed('/fapi/v1/algoOrder',{clientAlgoId:r.params.clientAlgoId});
   if(o.symbol!==r.symbol||o.clientAlgoId!==r.params.clientAlgoId||(o.orderType||o.type)!==r.params.type||o.side!==r.params.side||o.positionSide!==r.params.positionSide||o.workingType!==r.params.workingType||truth(o.closePosition)!==truth(r.params.closePosition)||(!truth(r.params.closePosition)&&truth(o.reduceOnly)!==truth(r.params.reduceOnly))||(['STOP','TAKE_PROFIT'].includes(r.params.type)&&(decimal(o.price)!==decimal(r.params.price)||o.timeInForce!==r.params.timeInForce))||decimal(o.triggerPrice)!==decimal(r.params.triggerPrice)||(!truth(r.params.closePosition)&&decimal(o.quantity)!==decimal(r.params.quantity)))throw Error('La nueva orden no tiene confirmación verificable.');
   if(!['NEW','FINISHED','TRIGGERED'].includes(o.algoStatus))throw Error('La nueva orden requiere revisión.');
   r.phase='CONFIRMED';save(r);
  }
  return r;
 }
 async function edit(input,cancel=false){
  if(typeof input.symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol)||typeof input.clientAlgoId!=='string'||!input.clientAlgoId)throw Error('Orden condicional inválida.');
  const existing=list().find(r=>r.oldId===input.clientAlgoId&&!terminal.has(r.phase));
  if(existing){await advance(existing);return {change:{phase:existing.phase,clientAlgoId:existing.params?.clientAlgoId}};}
  if(pending())throw Error('Hay una modificación de orden pendiente de verificar.');
  const o=await client.signed('/fapi/v1/algoOrder',{clientAlgoId:input.clientAlgoId});
  const type=o.orderType||o.type;
  if(o.symbol!==input.symbol||o.clientAlgoId!==input.clientAlgoId||o.algoStatus!=='NEW'||o.positionSide!=='BOTH'||!TYPES.has(type)||!['BUY','SELL'].includes(o.side))throw Error('La orden ya no está pendiente o su tipo no permite mover un precio fijo.');
  if(input.expectedTriggerPrice!==undefined&&decimal(o.triggerPrice)!==decimal(input.expectedTriggerPrice))throw Error('El precio de la orden cambió en Binance.');
  const params={symbol:o.symbol,side:o.side,positionSide:o.positionSide,type,algoType:'CONDITIONAL',clientAlgoId:'fse-'+randomUUID().replace(/-/g,''),triggerPrice:String(input.price),workingType:o.workingType||'CONTRACT_PRICE'};
  if(!cancel){
   const c=(await client.exchangeInfo()).symbols.find(c=>c.symbol===o.symbol&&c.status==='TRADING'),f=c?.filters.find(f=>f.filterType==='PRICE_FILTER'),p=decimal(input.price);
   if(!f||!p||!decimal(f.tickSize)||p%decimal(f.tickSize)||p<decimal(f.minPrice)||(decimal(f.maxPrice)>0n&&p>decimal(f.maxPrice)))throw Error('Precio fuera del paso o rango del contrato.');
   if(truth(o.closePosition))params.closePosition='true';else{if(decimal(o.quantity)<=0n)throw Error('Cantidad no verificable.');params.quantity=String(o.quantity);params.reduceOnly=truth(o.reduceOnly)?'true':'false';}
   if(['STOP','TAKE_PROFIT'].includes(type)){if(decimal(o.price)<=0n)throw Error('Precio límite no verificable.');params.price=String(o.price);params.timeInForce=o.timeInForce||'GTC';}
   for(const k of ['priceProtect','selfTradePreventionMode','goodTillDate'])if(o[k]!==undefined&&o[k]!==null)params[k]=String(o[k]);
  }
  const r={id:randomUUID(),symbol:o.symbol,oldId:o.clientAlgoId,params,cancel,position:await position(o.symbol),revision:credentialRevision(),phase:'CANCELING'};save(r);
  try{await client.signed('/fapi/v1/algoOrder',{clientAlgoId:o.clientAlgoId},'DELETE');}catch(e){if(e.definitiveRejection){r.phase='FAILED';save(r);}throw e;}
  await advance(r);return {change:{phase:r.phase,clientAlgoId:r.params?.clientAlgoId}};
 }
 async function monitor(){const errors=[];for(const r of list().filter(r=>!terminal.has(r.phase)))try{await advance(r);}catch(e){errors.push(e.message);}return errors;}
 return {edit,pending,monitor};
}
module.exports={createExternalEdits};
