const { randomUUID } = require('node:crypto');
const { buildDcaPlan, addDcaCosts } = require('./dca-plan');
const { validateProtection } = require('./demo-protection');
const { assessEntry, sizeBudget } = require('./demo-risk');
const END = new Set(['FILLED','EXPIRED','CANCELED','REJECTED','EXPIRED_IN_MATCH']);
const S = 10n ** 36n;
function n(v) {
 const m=String(v).match(/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/);
 if(!m||String(v).length>120)throw Error('Decimal de grid inválido.');
 const exponent=Number(m[3]||0),fraction=m[2]||'';
 if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>100)throw Error('Decimal de grid inválido.');
 const digits=BigInt(m[1]+fraction),shift=36+exponent-fraction.length;
 if(shift>=0)return digits*10n**BigInt(shift);
 const divisor=10n**BigInt(-shift);
 if(digits%divisor)throw Error('Decimal de grid excede la precisión admitida.');
 return digits/divisor;
}
function text(v) {return `${v/S}.${String(v%S).padStart(36,'0')}`.replace(/\.?0+$/,'') || '0';}
const identity = p => ({symbol:p.symbol,quantity:String(p.quantity),entryPrice:String(p.entryPrice),updateTime:p.updateTime});
const same = (a,b) => !!a && !!b && a.symbol===b.symbol && ['quantity','entryPrice','updateTime'].every(k=>String(a[k])===String(b[k]));
function createGridExecution({client,store,protection,trailing,validateQuantity,credentialRevision=()=>0,now=Date.now,executionMode="EXCHANGE",shouldYield=()=>false}) {
 const list=()=>structuredClone(store.get());
 const active=()=>store.active?store.active():list().filter(r=>!['CANCELED','FINISHED'].includes(r.status));
 const save=r=>{const all=list(),previous=all.find(x=>x.id===r.id);if(JSON.stringify(previous)!==JSON.stringify(r))store.set([structuredClone(r),...all.filter(x=>x.id!==r.id)]);return structuredClone(r);};
 const terminal=r=>['CANCELED','FINISHED'].includes(r.status);
 const reserve=r=>terminal(r)||r.executionMode==='EXCHANGE'?0n:n(r.remainingBudget);
 const reviews=new Map(), touches=new Map();
 const native=require('./native-grid').createNativeGrid({client,save,list,protection,trailing,n,text,S,identity,same,now,credentialRevision,validateOrder});
 const nextLevel=r=>r.levels.filter(l=>l.status==='WAITING').sort((a,b)=>{const x=n(a.price),y=n(b.price);return x===y?0:(x<y?-1:1)*(r.direction==='LONG'?-1:1);})[0];
 // Recovery never starts fresh entries. Pending sends are still reconciled by id.
 for(const r of list().filter(r=>r.status==='ACTIVE'&&r.executionMode!=='EXCHANGE'))save({...r,status:'PAUSED',message:'Reinicio: verificá y reanudá el grid.'});
 function reserveAccount(account,except) {
  const reserved=active().filter(r=>r.id!==except).reduce((a,r)=>a+reserve(r),0n);
  return {...account,assets:account.assets.map(a=>a.asset!=='USDT'?a:{...a,availableBalance:text(n(a.availableBalance)>reserved?n(a.availableBalance)-reserved:0n)})};
 }
 async function checkPosition(symbol,expected) {
  const account=await client.snapshot(),position=account.positions.find(p=>p.symbol===symbol);
  if(!position || expected && !same(expected,position))throw Error('La posición cambió o cerró; grid detenido para revisión.');
  return {account,position};
 }
 async function protections(symbol) {
  const group=protection.active(symbol)||await protection.install(symbol,{tpEnabled:false,slEnabled:false});
  if(!group || group.closed || group.legs.some(l=>l.status!=='NEW') || group.change && group.change.phase!=='CONFIRMED')throw Error('El ciclo del par tiene protecciones pendientes de verificar.');
  const remote=await client.signed('/fapi/v1/openAlgoOrders',{symbol});
  if(!Array.isArray(remote) || remote.length!==group.legs.length || group.legs.some(l=>!remote.some(o=>o.clientAlgoId===l.params.clientAlgoId && o.algoStatus==='NEW' && n(o.triggerPrice)===n(l.params.triggerPrice))))throw Error('Las protecciones cambiaron en Binance. Revisalas antes de continuar.');
  return group;
 }
 async function lastTradeId(symbol){
  const trades=await client.signed('/fapi/v1/userTrades',{symbol,limit:1});
  if(!Array.isArray(trades)||trades.length!==1||!/^\d+$/.test(String(trades[0].id)))throw Error('No se pudo identificar la última ejecución del par.');
  return String(trades[0].id);
 }
 async function preview(input={}, fixedFirstNotional=null) {
  const {symbol}=input;
  if(typeof symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))throw Error('Par inválido.');
  if(active().some(r=>r.symbol===symbol))throw Error('Este par ya tiene un grid registrado.');
  const [dual,{account,position},normal,group,contracts,tradeId]=await Promise.all([client.signed('/fapi/v1/positionSide/dual'),checkPosition(symbol),client.signed('/fapi/v1/openOrders',{symbol}),protections(symbol),client.exchangeInfo(),executionMode==='EXCHANGE'?null:lastTradeId(symbol)]);
  if(dual.dualSidePosition!==false)throw Error('El grid requiere One-way.');
  if(!Array.isArray(normal)||normal.length)throw Error('Resolvé las órdenes pendientes antes de activar el grid.');
  if(!same({symbol,quantity:group.quantity,entryPrice:group.entryPrice,updateTime:group.positionVersion},position))throw Error('La protección no corresponde a la posición actual.');
  if(trailing?.list().some(r=>r.symbol===symbol&&!(['STOPPED','FINISHED'].includes(r.status)||r.id===group.id&&['WAITING','ACTIVE'].includes(r.status)&&same({symbol:r.symbol,quantity:r.quantity,entryPrice:r.entryPrice,updateTime:r.positionVersion},position))))throw Error('No se activa un grid con trailing iniciado o pendiente.');
  const contract=contracts.symbols.find(c=>c.symbol===symbol&&c.status==='TRADING'&&c.contractType==='PERPETUAL'&&c.quoteAsset==='USDT');
  if(!contract)throw Error('Contrato no disponible.');
  const available=reserveAccount(account);
  const sized=await sizeBudget(client,available,contract,input.budget);
  const assessment=await assessEntry(client,available,contract,sized.quantity,String(position.quantity).replace(/^-/,''),sized.context);
  const count=Number(input.count),factor=Number(input.factor);
  if(!Number.isInteger(count)||count<1||count>20||!Number.isFinite(factor)||factor<1||factor>10)throw Error('Reentradas o factor inválido.');
  let weight=0n,part=S;for(let i=0;i<count;i++){weight+=part;part=part*n(input.factor)/S;}
  let firstNotional=fixedFirstNotional??text(n(sized.quantity)*n(assessment.markPrice)/weight);
  const makePlan=()=>addDcaCosts(buildDcaPlan({position,contract,count,visual:input.visual,stepPercent:input.stepPercent,initialStepPercent:input.initialStepPercent,distanceMultiplier:input.distanceMultiplier,factor:input.factor,firstNotional,slPrice:group.legs.find(l=>l.kind==='SL')?.params.triggerPrice,validateQuantity}),assessment);
  let plan=makePlan(),needed=n(plan.estimatedMargin)+2n*n(plan.estimatedFees);
  // Round the whole ladder inside its cash cap, including both fees. Never
  // wait for a favourable mark tick to make an over-budget ladder admissible.
  for(let i=0;!input.visual&&!fixedFirstNotional&&needed>n(sized.budgetCap)&&i<8;i++) {
    firstNotional=text(n(firstNotional)*n(sized.budgetCap)/needed-1n);
    plan=makePlan();needed=n(plan.estimatedMargin)+2n*n(plan.estimatedFees);
  }
  if(input.visual&&plan.levels.some(l=>Number(position.quantity)>0?n(l.price)>=n(assessment.markPrice):n(l.price)<=n(assessment.markPrice)))throw Error('El mercado ya cruzó una reentrada del plan.');
  if(plan.levels.some(l=>l.beforeSL===false))throw Error('Todas las reentradas deben quedar antes del SL.');
  if(needed>n(sized.budgetCap))throw Error('El plan supera el presupuesto con comisiones.');
  const entry=n(position.entryPrice),long=Number(position.quantity)>0;
  const protectionSettings={...group.settings};
  for(const kind of ['SL','TP']){
    const leg=group.legs.find(l=>l.kind===kind);
    if(!leg){protectionSettings[kind==='SL'?'slEnabled':'tpEnabled']=false;continue;}
    const price=n(leg.params.triggerPrice),distance=(kind==='TP')===long?price-entry:entry-price;
    if(distance<=0n)throw Error('El nivel de protección no permite reentradas desde este promedio.');
    if(kind==='TP'&&group.settings?.tpMode==='PRICE')protectionSettings.tpPrice=text(price);
    else protectionSettings[kind==='SL'?'slPercent':'tpPercent']=text(distance*100n*S/entry);
  }
  validateProtection(protectionSettings);
  await checkPosition(symbol,identity(position));
  const token=randomUUID(),result={...plan,priceTick:contract.filters.find(f=>f.filterType==='PRICE_FILTER').tickSize,firstNotional,protectionSettings,lastTradeId:tradeId,environment:client.environment,token,budgetCap:sized.budgetCap,estimatedRequired:text(needed),expected:identity(position),groupId:group.id,at:now(),marginType:assessment.marginType,takerCommissionRate:assessment.takerCommissionRate,credentialRevision:credentialRevision()};
  reviews.clear();reviews.set(token,{result,input:structuredClone({...input,budget:{unit:'USDT',amount:sized.budgetCap}})});
  return result;
 }
 async function activate(token,guard=()=>{},sourceEntryId) {
  const review=reviews.get(token);reviews.delete(token);
  if(!review||now()-review.result.at>30000||now()<review.result.at)throw Error('Revisión de grid vencida.');
  const original=review.result;
  let fresh;
  if(executionMode==='EXCHANGE'){
   // Native levels reconcile by their own order IDs. Position identity above
   // detects resizing; an eventually consistent userTrades feed is not a gate.
   const [{account,position},group,configs]=await Promise.all([checkPosition(original.symbol,original.expected),protections(original.symbol),client.signed('/fapi/v1/symbolConfig',{symbol:original.symbol})]);
   const config=Array.isArray(configs)&&configs.find(c=>c.symbol===original.symbol);
   if(!config||Number(config.leverage)!==Number(original.leverage)||config.marginType!==original.marginType||group.id!==original.groupId||original.credentialRevision!==credentialRevision())throw Error('Cambió la cuenta o posición del grid.');
   const available=reserveAccount(account).assets.find(a=>a.asset==='USDT');if(!available||n(available.availableBalance)<n(original.estimatedRequired))throw Error('Saldo insuficiente para colocar todas las reentradas.');
   fresh=original;
  }else{fresh=await preview(review.input,original.firstNotional);reviews.delete(fresh.token);}
  if(JSON.stringify(original.protectionSettings)!==JSON.stringify(fresh.protectionSettings)||original.lastTradeId!==fresh.lastTradeId||original.credentialRevision!==credentialRevision()||!same(original.expected,fresh.expected)||fresh.groupId!==original.groupId||fresh.leverage!==original.leverage||fresh.marginType!==original.marginType||JSON.stringify(fresh.levels)!==JSON.stringify(original.levels))throw Error('El grid cambió; revisá el nuevo cálculo.');
  guard();
  const row=save({...fresh,executionMode,basePosition:fresh.expected,entryOrder:sourceEntryId?{id:sourceEntryId,index:1,kind:'ENTRY',status:'FILLED',quantity:String(fresh.expected.quantity).replace(/^-/,''),executedQty:String(fresh.expected.quantity).replace(/^-/,''),price:fresh.expected.entryPrice,executionPrice:fresh.expected.entryPrice}:null,...(sourceEntryId?{sourceEntryId}:{}),id:randomUUID(),status:'ACTIVE',timeInForce:'GTC',createdAt:now(),remainingBudget:fresh.budgetCap,spent:'0',message:'Grid local activo. Requiere aplicación abierta.',levels:fresh.levels.map(l=>({...l,status:'WAITING',clientOrderId:'fsg-'+randomUUID().replace(/-/g,''),executedQty:'0',applied:false}))});
  return executionMode==='EXCHANGE'?native.deploy(row):row;
 }
 function validateOrder(r,l,o) {
  if(o.symbol!==r.symbol||o.clientOrderId!==l.clientOrderId||n(o.origQty)!==n(l.quantity)||o.side!==(r.direction==='LONG'?'BUY':'SELL')||o.type!=='LIMIT'||o.timeInForce!==(r.timeInForce||'IOC')||!['NEW','PARTIALLY_FILLED',...END].includes(o.status)||n(o.price)!==n(l.price)||o.positionSide!=='BOTH'||(l.orderId!==undefined&&l.orderId!==o.orderId)||!Number.isSafeInteger(o.orderId)||n(o.executedQty)<n(l.executedQty)||n(o.executedQty)>n(l.quantity))throw Error('La respuesta no coincide con la reentrada registrada.');
  return o;
 }
 async function settle(r,l) {
  let o=validateOrder(r,l,await client.signed('/fapi/v1/order',{symbol:r.symbol,origClientOrderId:l.clientOrderId}));
  if(!END.has(o.status)&&r.timeInForce==='GTC') {
    const current=(await client.snapshot()).positions.find(p=>p.symbol===r.symbol);
    const changedWithoutFill=n(o.executedQty)===0n&&!same(r.expected,current);
    if(!current || changedWithoutFill || n(o.executedQty)>0n) {
      o=validateOrder(r,l,await client.signed('/fapi/v1/order',{symbol:r.symbol,origClientOrderId:l.clientOrderId},'DELETE'));
      if(!END.has(o.status))throw Error('Cancelación del resto pendiente de confirmar.');
      if(!current||changedWithoutFill){l.exchangeStatus=o.status;l.executedQty=o.executedQty;l.status='REVIEW';r.status='PAUSED';r.message='Posición cerrada o cambiada; reentrada cancelada para evitar una entrada ajena al ciclo.';save(r);return;}
    }
  }
  l.exchangeStatus=o.status;l.executedQty=o.executedQty;l.orderId=o.orderId;l.averagePrice=o.avgPrice;l.executionPrice=o.avgPrice;l.status=END.has(o.status)?'SETTLING':'PENDING';save(r);
  if(!END.has(o.status))return;
  if(n(l.executedQty)>0n&&!l.applied) {
   const {account,position}=await checkPosition(r.symbol);
   const expectedQty=n(String(r.expected.quantity).replace(/^-/,''))+n(l.executedQty);
   if((Number(position.quantity)>0)!==(r.direction==='LONG')||n(String(position.quantity).replace(/^-/,''))!==expectedQty)throw Error('La posición no coincide con la ejecución del grid. No se enviarán más entradas.');
   const trades=await client.signed('/fapi/v1/userTrades',{symbol:r.symbol,fromId:String(BigInt(r.lastTradeId)+1n),limit:1000});
   if(!Array.isArray(trades)||trades.length>=1000||trades.some(t=>!/^\d+$/.test(String(t.id))||BigInt(t.id)<=BigInt(r.lastTradeId)||String(t.orderId)!==String(o.orderId))||trades.filter(t=>String(t.orderId)===String(o.orderId)).reduce((a,t)=>a+n(t.qty),0n)!==n(l.executedQty))throw Error('Ejecuciones no conciliadas o cambios externos. Grid en revisión.');
   if(!l.nextExpected){l.nextExpected=identity(position);save(r);}
   if(!same(l.nextExpected,position))throw Error('La posición cambió durante la actualización de protecciones.');
   await protection.rebaseGrid({symbol:r.symbol,groupId:r.groupId,previous:r.expected,position,fillId:l.clientOrderId,settings:r.protectionSettings});
   if(trailing){const row=trailing.list().find(t=>t.id===r.groupId);if(row&&!['STOPPED','FINISHED'].includes(row.status))trailing.update(row.id,{quantity:position.quantity,entryPrice:position.entryPrice,positionVersion:Number(position.updateTime),status:'WAITING',bestPrice:null,stopPrice:null,lastEvent:0,message:'Promedio actualizado por grid.'});}
   const rate=n(r.takerCommissionRate),quote=n(o.cumQuote||text(n(o.avgPrice)*n(o.executedQty)/S));
   const cost=quote/BigInt(r.leverage)+2n*((quote*rate+S-1n)/S);
   r.spent=text(n(r.spent)+cost);r.remainingBudget=text(n(r.remainingBudget)>cost?n(r.remainingBudget)-cost:0n);
   r.expected=identity(position);r.lastTradeId=String(trades.reduce((a,t)=>BigInt(t.id)>a?BigInt(t.id):a,BigInt(r.lastTradeId)));l.applied=true;save(r);
  }
  l.status=n(l.executedQty)===n(l.quantity)?'FILLED':n(l.executedQty)>0n?'PARTIAL':'UNFILLED';
  if(l.status!=='FILLED'){r.status='PAUSED';r.message='Nivel parcial o sin liquidez. No se repite automáticamente; revisá antes de continuar.';}
  if(r.levels.every(x=>['FILLED','PARTIAL','UNFILLED','SKIPPED'].includes(x.status))){r.status='FINISHED';r.remainingBudget='0';r.message='Grid completado; protecciones activas.';}
  save(r);
 }
 async function step(r) {
  const pending=r.levels.find(l=>['SENDING','UNKNOWN','PENDING','SETTLING'].includes(l.status));
  if(pending){await settle(r,pending);return;}
  if(r.status!=='ACTIVE')return;
  if(r.credentialRevision!==credentialRevision())throw Error('Las claves cambiaron; cancelá y recalculá el grid.');
  const {account,position}=await checkPosition(r.symbol,r.expected);
  const l=nextLevel(r);if(!l)return;
  const price=n(position.markPrice),limit=n(l.price),touch=touches.get(l.clientOrderId);
  const crossed=!(r.direction==='LONG'?price>limit:price<limit);
  if(!crossed&&!(touch&&now()-touch.at<5000))return;
  const group=await protections(r.symbol);
  if(group.id!==r.groupId)throw Error('Cambió el ciclo de protección.');
  if(trailing?.list().some(t=>t.symbol===r.symbol&&['ACTIVE','TRIGGERED','CLOSING','REVIEW'].includes(t.status)))throw Error('Trailing iniciado: grid pausado.');
  const slLeg=group.legs.find(x=>x.kind==='SL');const sl=slLeg?n(slLeg.params.triggerPrice):null;
  if(sl!==null&&(r.direction==='LONG'?price<=sl:price>=sl))throw Error('SL alcanzado; no se ejecutan reentradas.');
  const normal=await client.signed('/fapi/v1/openOrders',{symbol:r.symbol});
  if(!Array.isArray(normal)||normal.length)throw Error('Hay órdenes externas pendientes en el par.');
  const contract=(await client.exchangeInfo()).symbols.find(c=>c.symbol===r.symbol&&c.status==='TRADING');if(!contract)throw Error('Contrato no disponible.');
  validateQuantity(l.quantity,contract.filters);
  const pf=contract.filters.find(f=>f.filterType==='PRICE_FILTER');
  if(!pf||!n(pf.tickSize)||limit%n(pf.tickSize)||limit<n(pf.minPrice)||(n(pf.maxPrice)&&limit>n(pf.maxPrice)))throw Error('Cambiaron las reglas del precio; recalculá el grid.');
  const estimate=await assessEntry(client,reserveAccount(account,r.id),contract,l.quantity,String(position.quantity).replace(/^-/,''));
  if(n(estimate.takerCommissionRate)!==n(r.takerCommissionRate))throw Error('Cambió la comisión; cancelá y recalculá el grid.');
  if(estimate.leverage!==r.leverage||estimate.marginType!==r.marginType)throw Error('Cambió el apalancamiento o margen.');
  const maxPrice=n(estimate.markPrice)>limit?n(estimate.markPrice):limit;
  const quote=maxPrice*n(l.quantity)/S;
  const required=(quote+BigInt(r.leverage)-1n)/BigInt(r.leverage)+2n*((quote*n(r.takerCommissionRate)+S-1n)/S);
  if(required>n(estimate.available))throw Error('Saldo disponible insuficiente para el nivel con comisiones.');
  if(required>n(r.remainingBudget))throw Error('Presupuesto restante insuficiente.');
  if(await lastTradeId(r.symbol)!==r.lastTradeId)throw Error('Hubo operaciones externas en el par. Grid pausado.');
  await checkPosition(r.symbol,r.expected);
  l.status='SENDING';l.sentAt=now();save(r);
  try{const result=await client.signed('/fapi/v1/order',{symbol:r.symbol,side:r.direction==='LONG'?'BUY':'SELL',positionSide:'BOTH',type:'LIMIT',timeInForce:r.timeInForce||'IOC',quantity:l.quantity,price:l.price,newClientOrderId:l.clientOrderId,newOrderRespType:'RESULT'},'POST');validateOrder(r,l,result);l.status='PENDING';save(r);}
  catch(e){l.status=e.definitiveRejection?'REJECTED':'UNKNOWN';r.status='PAUSED';r.message=e.definitiveRejection?'Binance rechazó la reentrada. Cancelá y recalculá el grid.':'Envío incierto: se consulta el mismo identificador; no se repite.';save(r);return;}
  await settle(r,l);
 }
 // Retire a local cycle only with authenticated proof that nothing remains.
 // Native ladders confirm/cancel their own remaining orders before retiring.
 // Local ladders are retired read-only; unknown sends are never discarded.
 async function reconcileClosed(account) {
  const nativeRows=active().filter(r=>r.executionMode==='EXCHANGE');
  if(nativeRows.length){account=account||await client.snapshot();for(const r of nativeRows.filter(r=>!account.positions.some(p=>p.symbol===r.symbol)))await native.cancel(r);}
  if(!active().some(r=>r.executionMode!=='EXCHANGE'))return;
  account=account||await client.snapshot();
  if(!Array.isArray(account?.positions))throw Error('No se pudo verificar el cierre del grid.');
  for(const r of active().filter(r=>r.executionMode!=='EXCHANGE'&&!account.positions.some(p=>p.symbol===r.symbol))) {
   const [normal,algo]=await Promise.all([client.signed('/fapi/v1/openOrders',{symbol:r.symbol}),client.signed('/fapi/v1/openAlgoOrders',{symbol:r.symbol})]);
   if(!Array.isArray(normal)||!Array.isArray(algo))throw Error('No se pudieron verificar las órdenes del grid anterior.');
   if(normal.length||algo.length)continue;
   let verified=true;
   for(const l of r.levels.filter(l=>['SENDING','UNKNOWN','PENDING','SETTLING','REVIEW'].includes(l.status))) {
    const order=validateOrder(r,l,await client.signed('/fapi/v1/order',{symbol:r.symbol,origClientOrderId:l.clientOrderId}));
    if(!END.has(order.status)){verified=false;break;}
    l.exchangeStatus=order.status;l.executedQty=order.executedQty;l.executionPrice=order.avgPrice;l.status=n(order.executedQty)===n(l.quantity)?'FILLED':n(order.executedQty)>0n?'PARTIAL':'UNFILLED';
   }
   if(!verified)continue;
   const fresh=await client.snapshot();
   if(!Array.isArray(fresh?.positions))throw Error('No se pudo verificar el cierre del grid.');
   if(fresh.positions.some(p=>p.symbol===r.symbol))continue;
   r.status='FINISHED';r.remainingBudget='0';r.closedAt=now();r.message='Ciclo cerrado en Binance; reserva liberada.';
   r.levels=r.levels.map(l=>l.status==='WAITING'?{...l,status:'SKIPPED'}:l);save(r);
  }
 }
 async function tick(){await reconcileClosed();for(const r of active()){if(shouldYield())break;try{if(r.executionMode==='EXCHANGE')await native.sync(r);else await step(r);}catch(e){const latest=list().find(x=>x.id===r.id);if(latest&&!terminal(latest))save({...latest,status:r.executionMode==='EXCHANGE'?latest.status:'PAUSED',message:e.message});}}}
 async function control(input={}) {
  const r=list().find(x=>x.id===input.id);if(!r||terminal(r))throw Error('Grid no disponible.');
  if(r.executionMode==='EXCHANGE')return native.control(r,input);
  const unresolved=r.levels.some(l=>['SENDING','UNKNOWN','PENDING','SETTLING'].includes(l.status));
  if(input.action==='MOVE_LEVEL') {
   if(unresolved)throw Error('Hay una ejecución pendiente de conciliar.');
   const l=r.levels.find(l=>l.clientOrderId===input.clientOrderId);
   if(!l||l.status!=='WAITING')throw Error('La reentrada ya no está pendiente.');
   await checkPosition(r.symbol,r.expected);const group=await protections(r.symbol);
   const contract=(await client.exchangeInfo()).symbols.find(c=>c.symbol===r.symbol),pf=contract?.filters.find(f=>f.filterType==='PRICE_FILTER'),price=n(input.price);
   if(!pf||!price||price%n(pf.tickSize)||price<n(pf.minPrice)||(n(pf.maxPrice)&&price>n(pf.maxPrice)))throw Error('Precio fuera del paso o rango del contrato.');
   const waiting=r.levels.filter(x=>x.status==='WAITING');
   const slLeg=group.legs.find(x=>x.kind==='SL');const sl=slLeg?n(slLeg.params.triggerPrice):null;
   if(sl!==null&&(r.direction==='LONG'?price<=sl:price>=sl))throw Error('La reentrada debe quedar antes del SL.');
   if(waiting.some(x=>x!==l&&n(x.price)===price))throw Error('Ese precio coincide con otra reentrada pendiente.');
   // A drag is a price-only edit. Preserve quantity, budget and strategy.
   l.price=text(price);touches.delete(l.clientOrderId);save(r);return {change:{phase:'CONFIRMED'}};
 }
 if(input.action==='CANCEL_LEVEL'){
   if(unresolved)throw Error('Hay una reentrada enviada pendiente de verificar.');
   const level=r.levels.find(l=>l.clientOrderId===input.clientOrderId);
   if(!level||level.status!=='WAITING')throw Error('La reentrada ya no está pendiente.');
   level.status='SKIPPED';
   if(!r.levels.some(l=>l.status==='WAITING')){r.status='CANCELED';r.remainingBudget='0';}
   return save(r);
  }
  if(input.action==='PAUSE'){r.status='PAUSED';r.message='Grid pausado; las órdenes enviadas se siguen verificando.';return save(r);}
  if(unresolved){
   if(input.action!=='CANCEL'){await tick();throw Error('Primero verificá la reentrada pendiente.');}
   // Stop further entries only after Binance proves every submitted order is terminal.
   for(const l of r.levels.filter(l=>['SENDING','UNKNOWN','PENDING','SETTLING'].includes(l.status))){
    let o=validateOrder(r,l,await client.signed('/fapi/v1/order',{symbol:r.symbol,origClientOrderId:l.clientOrderId}));
    if(!END.has(o.status)&&r.timeInForce==='GTC')o=validateOrder(r,l,await client.signed('/fapi/v1/order',{symbol:r.symbol,origClientOrderId:l.clientOrderId},'DELETE'));
    if(!END.has(o.status))throw Error('Binance aún no confirmó el fin de la reentrada.');
    l.exchangeStatus=o.status;l.executedQty=o.executedQty;l.status='REVIEW';
   }
  }
  if(input.action==='CANCEL'){r.cancelReason=input.reason||'USER_REQUEST';r.status='CANCELED';r.remainingBudget='0';r.levels=r.levels.map(l=>l.status==='WAITING'?{...l,status:'SKIPPED'}:l);r.message=r.levels.some(l=>l.status==='REVIEW')?'Grid detenido. Hubo una ejecución sin conciliar: revisá posición y TP/SL en Binance.':'Reentradas canceladas. La posición y TP/SL permanecen.';return save(r);}
  if(input.action!=='RESUME')throw Error('Acción de grid inválida.');
  if(r.levels.some(l=>l.status==='REJECTED'))throw Error('Cancelá y recalculá el grid rechazado.');
  await checkPosition(r.symbol,r.expected);const group=await protections(r.symbol);if(group.id!==r.groupId)throw Error('Cambió el ciclo de protección.');r.timeInForce='GTC';r.status='ACTIVE';r.message='Grid reanudado.';return save(r);
 }
 function accept(tick) {
   if(!(Number(tick.price)>0)||!Number.isSafeInteger(tick.eventTime)||Math.abs((client.serverNow?.()??now())-tick.eventTime)>5000)return false;
   let hit=false;
   for(const r of active().filter(r=>r.status==='ACTIVE'&&r.symbol===tick.symbol)) {
     const l=nextLevel(r);if(!l)continue;
     if(r.direction==='LONG'?n(tick.price)<=n(l.price):n(tick.price)>=n(l.price)){touches.set(l.clientOrderId,{at:now()});hit=true;}
   }
   return hit;
 }
 async function protectionMove(input,apply) {
   const rows=active().filter(r=>r.symbol===input.symbol);
   if(rows.some(r=>r.levels.some(l=>(r.executionMode==='EXCHANGE'?['SENDING','UNKNOWN','SETTLING']:['SENDING','UNKNOWN','PENDING','SETTLING']).includes(l.status))))throw Error('Hay una reentrada enviada pendiente de conciliar.');
   if(input.kind==='SL'&&input.enabled!==false&&rows.some(r=>r.levels.some(l=>['WAITING','PENDING'].includes(l.status)&&(r.direction==='LONG'?n(l.price)<=n(input.price):n(l.price)>=n(input.price)))))throw Error('El SL debe quedar después de las reentradas pendientes.');
   const settings=new Map();
   for(const r of rows) {
     const g=protection.active(r.symbol),entry=n(g.entryPrice),long=r.direction==='LONG';
     const slLeg=g.legs.find(l=>l.kind==='SL'&&l.status==='NEW'),tpLeg=g.legs.find(l=>l.kind==='TP'&&l.status==='NEW');
     const slEnabled=input.kind==='SL'?input.enabled!==false:!!slLeg,tpEnabled=input.kind==='TP'?input.enabled!==false:!!tpLeg;
     const sl=slEnabled?n(input.kind==='SL'?input.price:slLeg.params.triggerPrice):0n,tp=tpEnabled?n(input.kind==='TP'?input.price:tpLeg.params.triggerPrice):0n;
     const slDistance=long?entry-sl:sl-entry,tpDistance=long?tp-entry:entry-tp;
     if((slEnabled&&slDistance<=0n)||(tpEnabled&&tpDistance<=0n))throw Error('Con reentradas pendientes, TP y SL deben quedar a lados opuestos del promedio.');
     const fixedTP=input.kind==='TP'&&input.configure==='LEG'&&input.enabled&&input.percent===undefined;
     settings.set(r.id,validateProtection({...r.protectionSettings,...g.settings,slEnabled,tpEnabled,slPercent:slEnabled?text(slDistance*100n*S/entry):'1',...(fixedTP||g.settings.tpMode==='PRICE'?{tpMode:'PRICE',tpPrice:text(tp)}:{tpPercent:tpEnabled?text(tpDistance*100n*S/entry):'1'})}));
   }
   let result;
   try { result=await apply(); }
   catch(e){for(const r of rows)save({...r,status:'PAUSED',message:'Cambio de protección pendiente de verificar.'});throw e;}
   for(const r of rows) {
     if(result?.change?.phase==='CONFIRMED')r.protectionSettings=settings.get(r.id);
     else {r.status='PAUSED';r.message='Cambio de protección pendiente de verificar.';}
     save(r);
   }
   return result;
 }
 return {updateTrailingSettings:(symbol,settings)=>{for(const r of active().filter(r=>r.symbol===symbol))save({...r,protectionSettings:{...r.protectionSettings,...settings}});},syncNative:async()=>{for(const r of active().filter(r=>r.executionMode==='EXCHANGE')){if(shouldYield())break;try{await native.sync(r);}catch(e){const latest=list().find(x=>x.id===r.id);if(latest&&!terminal(latest))save({...latest,message:e.message});}}},reconcileClosed,accept,protectionMove,list,preview,activate,control,tick,reserveAccount,hasActive:symbol=>active().some(r=>r.symbol===symbol)};
}
module.exports={createGridExecution};
