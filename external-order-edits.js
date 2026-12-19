const {randomUUID}=require('node:crypto');
const TYPES=new Set(['STOP','TAKE_PROFIT','STOP_MARKET','TAKE_PROFIT_MARKET']);
const terminal=new Set(['CONFIRMED','FAILED','ABSENT_RECONCILED']);
const truth=v=>v===true||v==='true';
const decimal=v=>{if(!/^\d+(\.\d{1,18})?$/.test(String(v)))throw Error('Precio o cantidad inválido.');const [a,b='']=String(v).split('.');return BigInt(a)*10n**18n+BigInt(b.padEnd(18,'0'));};
function createExternalEdits({client,store,credentialRevision=()=>0,now=Date.now}){
 const list=()=>store.get();
 const save=r=>{store.set([r,...list().filter(x=>x.id!==r.id)].filter((x,i)=>!terminal.has(x.phase)||i<100));return r;};
 const pending=()=>list().some(r=>!terminal.has(r.phase));
 const protective=r=>r.cancel===true||truth(r.params?.closePosition)||truth(r.params?.reduceOnly);
 // A close-only edit cannot open exposure on another symbol. Unknown opening
 // conditionals still block globally, since their account exposure is unknown.
 const blocks=symbol=>list().some(r=>!terminal.has(r.phase)&&(!protective(r)||r.symbol===symbol));
 const position=async symbol=>{const p=(await client.snapshot()).positions.find(p=>p.symbol===symbol&&Number(p.quantity)!==0);return p?JSON.stringify([p.quantity,p.entryPrice,p.updateTime]):null;};
 const query=async r=>client.signed('/fapi/v1/algoOrder',{clientAlgoId:r.oldId});
 async function reconcileAbsent(r,error){
  if(error.code!==-2013||!protective(r))throw error;
  if(!r.missingSince){r.missingSince=now();save(r);throw error;}
  if(now()-r.missingSince<10000)throw error;
  const before=await position(r.symbol);
  // Never release an unresolved protection of the unchanged original position.
  if(before===r.position&&before!==null)throw error;
  const [old,normal,algos]=await Promise.all([query(r),client.signed('/fapi/v1/openOrders',{symbol:r.symbol}),client.signed('/fapi/v1/openAlgoOrders',{symbol:r.symbol})]);
  if(old.symbol!==r.symbol||old.clientAlgoId!==r.oldId||old.algoStatus!=='CANCELED'||!Array.isArray(normal)||!Array.isArray(algos))throw error;
  if([...normal,...algos].some(o=>[r.oldId,r.params.clientAlgoId].includes(o.clientAlgoId||o.clientOrderId)))throw error;
  if(before!==null){
   const [qty]=JSON.parse(before),side=Number(qty)>0?'SELL':'BUY';
   // A separately configured protective order may intentionally use a different
   // Binance trigger basis. Confirm that live order, not the obsolete settings.
   const protects=o=>o?.symbol===r.symbol&&o.algoStatus==='NEW'&&(o.orderType||o.type)===r.params.type&&o.side===side&&o.positionSide==='BOTH'&&['MARK_PRICE','CONTRACT_PRICE'].includes(o.workingType)&&Number(o.triggerPrice)>0&&(truth(o.closePosition)||truth(o.reduceOnly)&&Number(o.quantity)>=Math.abs(Number(qty)));
   const substitute=algos.find(o=>protects(o)&&typeof o.clientAlgoId==='string'&&o.clientAlgoId);
   if(!substitute)throw Error('La posición cambió pero falta una protección equivalente confirmada; modificación pendiente.');
   const verified=await client.signed('/fapi/v1/algoOrder',{clientAlgoId:substitute.clientAlgoId});
   if(!protects(verified)||verified.clientAlgoId!==substitute.clientAlgoId)throw Error('La protección actual cambió durante la conciliación.');
  }
  // Independent final lookup and stable position, same credential revision.
  try{await client.signed('/fapi/v1/algoOrder',{clientAlgoId:r.params.clientAlgoId});throw Error('La orden reapareció; requiere conciliación.');}catch(e){if(e.code!==-2013)throw e;}
  if(await position(r.symbol)!==before||r.revision!==credentialRevision())throw Error('Cambió la cuenta o posición durante la conciliación.');
  return save({...r,phase:'ABSENT_RECONCILED',reconciledAt:now(),message:'Orden de cierre no encontrada en consultas repetidas; original cancelada y posición original cambiada o cerrada. No se reenvió ni se atribuyó ejecución.',resolution:{oldStatus:'CANCELED',replacementStatus:'NOT_FOUND',position:before}});
 }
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
   try{await client.signed('/fapi/v1/algoOrder',r.params,'POST');}catch(e){r.phase=e.definitiveRejection?'FAILED':'UNKNOWN';
    r.failureCode=e.code??'UNKNOWN';r.httpStatus=e.httpStatus??null;save(r);
    if(!e.definitiveRejection)throw Error('Reemplazo pendiente de verificar. '+e.message);
    throw e;}
  }
  if(['SENDING','UNKNOWN'].includes(r.phase)){
   let o;try{o=await client.signed('/fapi/v1/algoOrder',{clientAlgoId:r.params.clientAlgoId});}catch(error){return reconcileAbsent(r,error);}
   if(o.symbol!==r.symbol||o.clientAlgoId!==r.params.clientAlgoId||(o.orderType||o.type)!==r.params.type||o.side!==r.params.side||o.positionSide!==r.params.positionSide||o.workingType!==r.params.workingType||truth(o.closePosition)!==truth(r.params.closePosition)||(!truth(r.params.closePosition)&&truth(o.reduceOnly)!==truth(r.params.reduceOnly))||(['STOP','TAKE_PROFIT'].includes(r.params.type)&&(decimal(o.price)!==decimal(r.params.price)||o.timeInForce!==r.params.timeInForce))||decimal(o.triggerPrice)!==decimal(r.params.triggerPrice)||(!truth(r.params.closePosition)&&decimal(o.quantity)!==decimal(r.params.quantity)))throw Error('La nueva orden no tiene confirmación verificable.');
   if(!['NEW','FINISHED','TRIGGERED','CANCELED','EXPIRED','REJECTED'].includes(o.algoStatus))throw Error('La nueva orden requiere revisión.');
   r.phase=o.algoStatus==='NEW'?'CONFIRMED':'FAILED';r.confirmedStatus=o.algoStatus;save(r);
   if(r.phase==='FAILED')throw Error('El reemplazo no está activo en Binance ('+o.algoStatus+').');
  }
  return r;
 }
 async function edit(input,cancel=false){
  if(typeof input.symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol)||typeof input.clientAlgoId!=='string'||!input.clientAlgoId)throw Error('Orden condicional inválida.');
  const existing=list().find(r=>r.oldId===input.clientAlgoId&&!terminal.has(r.phase));
  if(existing){const advanced=await advance(existing);return {change:{phase:advanced.phase,clientAlgoId:advanced.params?.clientAlgoId}};}
  if(blocks(input.symbol))throw Error('Hay una modificación de orden pendiente de verificar para '+input.symbol+'.');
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
   // Query responses also contain defaults which are not valid order inputs.
   if(truth(o.priceProtect))params.priceProtect='true';
   if(params.timeInForce==='GTD'){
    if(!(Number(o.goodTillDate)>now()+600000))throw Error('Vencimiento GTD demasiado próximo.');
    params.goodTillDate=String(o.goodTillDate);
   }
   if(o.selfTradePreventionMode&&o.selfTradePreventionMode!=='NONE'&&['GTC','GTD','IOC'].includes(params.timeInForce))
    params.selfTradePreventionMode=o.selfTradePreventionMode;
   // Validate against the trigger source before canceling a live protection.
   if(input.expectedPosition){
    const quote=params.workingType==='MARK_PRICE'?await client.markPrice(o.symbol):await client.contractPrice(o.symbol);
    const reference=decimal(params.workingType==='MARK_PRICE'?quote.markPrice:quote.price);
    const above=type.startsWith('STOP')===(o.side==='BUY');
    if(!reference||(above?p<=reference:p>=reference))throw Error('El precio ya alcanzó el nivel solicitado. Se conserva la orden anterior.');
   }
  }
  const r={id:randomUUID(),symbol:o.symbol,oldId:o.clientAlgoId,params,cancel,position:await position(o.symbol),revision:credentialRevision(),phase:'CANCELING',createdAt:now()};if(input.expectedPosition){
   const e=input.expectedPosition;
   if(r.position!==JSON.stringify([e.quantity,e.entryPrice,e.updateTime]))throw Error('La posición cambió antes de modificar la protección.');
  }
  save(r);
  try{await client.signed('/fapi/v1/algoOrder',{clientAlgoId:o.clientAlgoId},'DELETE');}catch(e){if(e.definitiveRejection){r.phase='FAILED';save(r);}throw e;}
  await advance(r);return {change:{phase:r.phase,clientAlgoId:r.params?.clientAlgoId}};
 }
 async function monitor(){const errors=[];for(const r of list().filter(r=>!terminal.has(r.phase)))try{await advance(r);}catch(e){errors.push(e.message);}return errors;}
 // Foreground verification must never advance READY (which can POST a replacement).
 async function reconcile(symbol){const errors=[];for(const r of list().filter(r=>r.symbol===symbol&&['SENDING','UNKNOWN'].includes(r.phase)))try{await advance(r);}catch(e){errors.push(e.message);}return errors;}
 return {edit,pending,blocks,monitor,reconcile};
}
module.exports={createExternalEdits};
