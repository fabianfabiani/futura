const { validateAutomaticConfig } = require('./automatic-trading');
const { createGridExecution } = require('./grid-execution');
const { randomUUID } = require('node:crypto');
const { validateProtection, buildProtection } = require('./demo-protection');
const { assessEntry, sizeBudget, checkBudget } = require('./demo-risk');
const { diagnoseDemo } = require('./demo-diagnostics');
const { samePosition, validateTrailing } = require('./futures-trailing');
const { matches: matchesDcaPosition } = require('./dca-state');
const { buildDcaPlan, addDcaCosts, gridDistancePercents } = require('./dca-plan');
const terminal = new Set(['FILLED', 'CANCELED', 'EXPIRED', 'EXPIRED_IN_MATCH', 'REJECTED']);
// Retry only preparation before a grid has been persisted/dispatched. Never replay
// an entry or an uncertain grid POST. A fresh preview revalidates the position.
async function prepareGridWithCooldown(run,{guard,canRetry,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}) {
 const deadline=now()+180000;
 for(let attempt=0;;attempt++){
  guard();
  try{return await run();}catch(error){
   const rateLimited=error.httpStatus===429||error.code==='RATE_LIMIT';
   if(!rateLimited||attempt>=2||!canRetry()||!Number.isFinite(error.retryAt)||error.retryAt>deadline)throw error;
   while(now()<error.retryAt){guard();await sleep(Math.min(1000,error.retryAt-now()));}
   guard();
  }
 }
}
function validateQuantity(quantity, filters) {
  const text = String(quantity);
  if (!/^\d+(\.\d{1,18})?$/.test(text) || !(Number(text) > 0)) throw Error('Cantidad inválida. Usá unidades del activo.');
  const scaled = value => {
    const [whole, fraction = ''] = String(value).split('.');
    return BigInt(whole) * 10n ** 18n + BigInt(fraction.padEnd(18, '0'));
  };
  const qty = scaled(text);
  for (const f of filters.filter(f => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(f.filterType))) {
    if (qty < scaled(f.minQty) || qty > scaled(f.maxQty) ||
        (scaled(f.stepSize) > 0n && qty % scaled(f.stepSize) !== 0n)) throw Error('Cantidad fuera de los límites o paso permitido por Binance.');
  }
  if (!filters.some(f => f.filterType === 'LOT_SIZE')) throw Error('Faltan reglas de cantidad.');
  return text;
}
const SCALE = 10n ** 36n;
function decimal(value) {
  if (!/^\d+(\.\d{1,36})?$/.test(String(value))) throw Error('Cantidad o porcentaje inválido.');
  const [a,b='']=String(value).split('.'); return BigInt(a)*SCALE+BigInt(b.padEnd(36,'0'));
}
function format(value) { return `${value/SCALE}.${String(value%SCALE).padStart(36,'0')}`.replace(/\.?0+$/,'') || '0'; }
function reductionQuantity(position, percent, filters, defenseQuantity) {
  const pct=decimal(percent), original=decimal(String(position.quantity).replace(/^-/,''));
  if(!pct || pct>=100n*SCALE)throw Error('Reducir requiere más de 0% y menos de 100%. Para todo, usá Cerrar posición.');
  const gcd=(a,b)=>b?gcd(b,a%b):a;let step=1n;
  for(const f of filters.filter(f=>['LOT_SIZE','MARKET_LOT_SIZE'].includes(f.filterType))){const v=decimal(f.stepSize);if(v)step=step/gcd(step,v)*v;}
  const quantity=(defenseQuantity===undefined?original*pct/(100n*SCALE):decimal(defenseQuantity))/step*step;
  if(!quantity||quantity>=original)throw Error('El lote de Binance no permite esta reducción parcial.');
  validateQuantity(format(quantity),filters);validateQuantity(format(original-quantity),filters);
  return format(quantity);
}
function createDemoOrders({ adjustCapital, client, journal, protection, trailing, dca, gridStore, defenseStore, strategyTracker, credentialRevision, gridExecutionMode="EXCHANGE", credentialBinding, onOrderPlan=()=>{}, externalEditStore, symbolSettingsStore, leverageDiagnosticStore }) {
  let symbolMemory={},diagnosticMemory=[];
  const preferences=symbolSettingsStore||{get:()=>symbolMemory,set:v=>symbolMemory=v};
  const leverageLogs=leverageDiagnosticStore||{get:()=>diagnosticMemory,set:v=>diagnosticMemory=v};
  const leveragePlan=require('./leverage-plan');
  const logLeverage=row=>leverageLogs.set([{...row,at:Date.now()},...leverageLogs.get()].slice(0,200));
  let editMemory=[];const externalEdits=require('./external-order-edits').createExternalEdits({client,credentialRevision,store:externalEditStore||{get:()=>editMemory,set:r=>editMemory=r}});
  let busy = false;
  let background = null, manualWaiting = false, automaticWaiting = 0;
  const yieldMaintenance=()=>!!background&&(manualWaiting||automaticWaiting>0||!!trailing?.triggered().length);
  // A read/maintenance cycle is not an open position. Wait for it once, without
  // retrying a submitted order or releasing its durable journal.
  async function foreground(fn) {
    if (manualWaiting) throw Error('Ya hay una solicitud de envío o consulta en curso.');
    manualWaiting = true;
    try { if (background) await background.catch(() => {}); return await fn(); }
    finally { manualWaiting = false; }
  }
  function maintenance(fn, urgent = false) {
    if (manualWaiting || busy || background || (automaticWaiting && !urgent)) return Promise.resolve(null);
    const task = fn(); background = task;
    return task.finally(() => { if (background === task) background = null; });
  }

  // Wait only before dispatch. Never retry a POST or clear an uncertain journal.
  async function automaticEntry(config, signal, check) {
    automaticWaiting++;
    const started = Date.now();
    try {
      while (busy || manualWaiting || background) {
        try { check(); } catch (error) { error.automaticSkip = true; throw error; }
        if (Date.now() - started >= 120000) throw Object.assign(Error('La alerta superó dos minutos esperando al motor; no se envió una orden.'), {automaticSkip:true});
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      try { check(); } catch (error) { error.automaticSkip = true; throw error; }
      return await executeAutomatic(adjustCapital?adjustCapital(config,signal):config, signal, check);
    } finally { automaticWaiting--; }
  }

  const strategyReviews=new Map();
  const grid = gridStore ? createGridExecution({client,store:gridStore,protection,trailing,validateQuantity,credentialRevision,executionMode:gridExecutionMode,shouldYield:yieldMaintenance}) : null;
  const defense=defenseStore&&client.environment==='REAL'?require('./defensive-reduction').createDefense({
    store:defenseStore,skipInherited:symbol=>strategyTracker?.skipDefense(symbol),binding:credentialBinding,grids:()=>grid?.list()||[],history:()=>journal.history?.()||[],
    readLedger:(...args)=>require('./defense-loss').readLossLedger(client,...args),
    canCancel:symbol=>!yieldMaintenance()&&!journal.get()&&!!grid?.hasActive(symbol)&&
      !trailing?.list().some(r=>r.symbol===symbol&&['REVIEW','TRIGGERED','CLOSING'].includes(r.status)),
    cancelGrid:async(g,expected,check)=>{
      const current=(await client.snapshot()).positions.find(p=>p.symbol===g.symbol);
      if(!current||['quantity','entryPrice','updateTime'].some(k=>String(current[k])!==String(expected[k])))throw Error('Cambió la posición del grid.');
      check();
      await grid.control({id:g.id,action:'CANCEL'});
    },
    now:()=>client.serverNow?.()??Date.now(),canSend:symbol=>!yieldMaintenance()&&!journal.get()&&!grid?.hasActive(symbol)&&
      !trailing?.list().some(r=>r.symbol===symbol&&['REVIEW','TRIGGERED','CLOSING'].includes(r.status))
  }):null;
  async function runDefense(){
    if(!defense||busy||journal.get()||yieldMaintenance())return;
    busy=true;
    try{await defense.run((input,guard)=>submit(input,false,null,true,guard));}finally{busy=false;}
  }
  async function configureDefense(input){
    if(!defense||busy||journal.get())throw Error('Verificá la conexión REAL y las órdenes pendientes.');
    busy=true;
    try{const a=await client.snapshot();return defense.configure(input,a.positions,a.assets?.find(x=>x.asset==='USDT')?.walletBalance);}finally{busy=false;}
  }
  async function remember(entry, order, localRejection = false) {
    if (entry.trailingId && !localRejection && (order.symbol !== entry.symbol || order.clientOrderId !== entry.id ||
        !['NEW', 'PARTIALLY_FILLED', ...terminal].includes(order.status) || !/^\d+(\.\d+)?$/.test(String(order.executedQty)))) {
      throw Error('La confirmación del cierre trailing no coincide con la orden registrada.');
    }
    if(['CLOSE','REDUCE','ADD'].includes(entry.action)&&!localRejection&&(order.symbol!==entry.symbol||order.clientOrderId!==entry.id||order.side!==entry.side||order.type!==(entry.entryType||'MARKET')||order.reduceOnly!==(['CLOSE','REDUCE'].includes(entry.action))||decimal(order.origQty)!==decimal(entry.quantity)||decimal(order.executedQty)>decimal(entry.quantity)||!['NEW','PARTIALLY_FILLED',...terminal].includes(order.status)))throw Error('La respuesta no coincide con la reducción registrada.');
    if((entry.autoSignalId||entry.strategyId)&&!localRejection&&(order.symbol!==entry.symbol||order.clientOrderId!==entry.id||order.side!==entry.side||order.type!==(entry.entryType||'MARKET')||decimal(order.origQty)!==decimal(entry.quantity)||decimal(order.executedQty)>decimal(entry.quantity)||!['NEW','PARTIALLY_FILLED',...terminal].includes(order.status)))throw Error('La respuesta no coincide con la entrada automática.');
    const record = { ...entry,...(entry.gridIntent?{confirmedOrder:order}:{}), ...(Number.isSafeInteger(order.orderId)?{orderId:order.orderId}:{}), protectionError: undefined, reconciliationPending: false, status: order.status || 'UNKNOWN',
      executedQty: order.executedQty || '0', workingLimit:entry.entryType==='LIMIT'&&!terminal.has(order.status), updatedAt: Date.now() };
    // Preserve a repair marker across crashes until the retry has completed.
    if(!entry.reconciliationPending)journal.record?.(entry.action==='OPEN'&&entry.protection&&terminal.has(record.status)&&Number(record.executedQty)>0?{...record,reconciliationPending:true,confirmedOrder:order}:record);
    if ((terminal.has(record.status)||entry.entryType==='LIMIT') && !entry.closedDuringLimit && entry.action === 'OPEN' && entry.protection && Number(record.executedQty) > 0) {
      try {
        let group=protection.active(entry.symbol);
        if(entry.reconciliationPending&&entry.entryType!=='LIMIT'){const position=(await client.snapshot()).positions.find(p=>p.symbol===entry.symbol);if(!position||Math.sign(Number(position.quantity))!==(entry.side==='BUY'?1:-1)||decimal(String(position.quantity).replace(/^-/,''))!==decimal(record.executedQty)||journal.history?.().some(r=>r.symbol===entry.symbol&&r.action==='OPEN'&&r.createdAt>entry.createdAt)||(group&&record.protectionGroupId&&group.id!==record.protectionGroupId))throw Object.assign(Error('El ciclo cambió durante la recuperación; no se modifica otra posición.'),{reviewRequired:true});}
        if(entry.entryType==='LIMIT'){
          const position=(await client.snapshot()).positions.find(p=>p.symbol===entry.symbol);
          if(!position||Math.sign(Number(position.quantity))!==(entry.side==='BUY'?1:-1)||decimal(String(position.quantity).replace(/^-/,''))!==decimal(record.executedQty))throw Error('Ejecución límite pendiente de conciliar con la posición.');
          if(group&&record.protectionGroupId!==group.id)throw Error('El ciclo de protección cambió durante la entrada límite.');
          if(group&&group.legs.some(l=>l.status!=='NEW'))group=await protection.resume(entry.symbol);
          if(group&&!samePosition({...group,positionVersion:Number(group.positionVersion)},position)){
            await protection.rebaseGrid({symbol:entry.symbol,groupId:group.id,previous:{...group,updateTime:group.positionVersion},position,fillId:entry.id+':'+record.executedQty,settings:entry.protection});
            const row=trailing?.list().find(r=>r.id===group.id);if(row&&!['STOPPED','FINISHED'].includes(row.status))trailing.update(row.id,{quantity:position.quantity,entryPrice:position.entryPrice,positionVersion:Number(position.updateTime),status:'WAITING',bestPrice:null,stopPrice:null,lastEvent:0});
          }
        }
        if(!group){try{group=await protection.install(entry.symbol,entry.protection);}finally{if(entry.entryType==='LIMIT')record.protectionGroupId=protection.active(entry.symbol)?.id;}}
        if(entry.reconciliationPending&&entry.entryType!=='LIMIT'&&group.legs.some(l=>l.status!=='NEW'))group=await protection.resume(entry.symbol);
        record.protectionGroupId=group.id;
        if (trailing && entry.protection.trailing && (!record.workingLimit)) trailing.sync(protection.list(), (await client.snapshot()).positions);
      } catch (error) {
        record.protectionError = 'Entrada ejecutada; TP/SL incompletos: ' + error.message;
        record.reconciliationPending=!error.reviewRequired;record.confirmedOrder=order;
        journal.record?.(record);
      }
    }
    if(entry.defenseStep&&terminal.has(record.status)&&decimal(record.executedQty)===0n)defense?.result(entry,record);
    if(terminal.has(record.status)&&entry.action==='REDUCE'&&decimal(record.executedQty)>0n){
      try {
        const position=(await client.snapshot()).positions.find(p=>p.symbol===entry.symbol);
        const remaining=decimal(String(entry.previousPosition.quantity).replace(/^-/,''))-decimal(record.executedQty);
        if(!position||(Number(position.quantity)>0)!==(Number(entry.previousPosition.quantity)>0)||decimal(String(position.quantity).replace(/^-/,''))!==remaining||decimal(position.entryPrice)!==decimal(entry.previousPosition.entryPrice))throw Object.assign(Error('La posición cambió fuera de la reducción; revisá TP/SL y trailing.'),{reviewRequired:true});
        if(entry.protectionGroupId){
          await protection.adoptReduction({symbol:entry.symbol,groupId:entry.protectionGroupId,previous:entry.previousPosition,position,orderId:entry.id});
          const row=trailing?.list().find(r=>r.id===entry.protectionGroupId);
          if(row&&!['STOPPED','FINISHED'].includes(row.status))trailing.update(row.id,{quantity:position.quantity,entryPrice:position.entryPrice,positionVersion:Number(position.updateTime),...(row.status==='REVIEW'?{status:row.bestPrice?'ACTIVE':'WAITING'}:{}),message:'Cantidad actualizada por reducción confirmada.'});
        }
        defense?.result(entry,record,position);
      }catch(error){record.protectionError=error.message;journal.record?.(record);if(!error.reviewRequired)throw error;defense?.result(entry,record);}
    }
    if((terminal.has(record.status)||entry.entryType==='LIMIT')&&!entry.closedDuringLimit&&entry.action==='ADD'&&decimal(record.executedQty)>0n&&String(entry.reconciledExecutedQty)!==String(record.executedQty)){
      try{
        if(!Number.isSafeInteger(order.orderId))throw Error('Falta identificador de la ejecución del aporte.');
        // Query this order, not the account's last trade: Binance can return
        // older/unrelated fills when using the latter as a cursor.
        const trades=await client.signed('/fapi/v1/userTrades',{symbol:entry.symbol,orderId:order.orderId,limit:1000});
        if(!Array.isArray(trades)||trades.length>=1000||new Set(trades.map(t=>String(t.id))).size!==trades.length||trades.some(t=>!/^\d+$/.test(String(t.id))||String(t.orderId)!==String(order.orderId))||trades.reduce((n,t)=>n+decimal(t.qty),0n)!==decimal(record.executedQty))throw Error('Ejecuciones del aporte pendientes de conciliar.');
        const position=(await client.snapshot()).positions.find(p=>p.symbol===entry.symbol);
        const expected=decimal(String(entry.previousPosition.quantity).replace(/^-/,''))+decimal(record.executedQty);
        if(!position||(Number(position.quantity)>0)!==(Number(entry.previousPosition.quantity)>0)||decimal(String(position.quantity).replace(/^-/,''))!==expected)throw Object.assign(Error('La posición no coincide con el aporte; revisá sus protecciones.'),{reviewRequired:true});
        if(entry.protectionGroupId)await protection.adoptAddition({symbol:entry.symbol,groupId:entry.protectionGroupId,previous:entry.reconciledPosition||entry.previousPosition,position,orderId:entry.entryType==='LIMIT'?entry.id+':'+record.executedQty:entry.id});
        record.reconciledPosition={...position};record.reconciledExecutedQty=record.executedQty;
        const row=trailing?.list().find(r=>r.id===entry.protectionGroupId);
        if(row&&!['STOPPED','FINISHED'].includes(row.status))trailing.update(row.id,{quantity:position.quantity,entryPrice:position.entryPrice,positionVersion:Number(position.updateTime),status:'WAITING',bestPrice:null,stopPrice:null,lastEvent:0,message:'Promedio actualizado por aporte; trailing reiniciado.'});
      }catch(error){
        // The exchange has already confirmed the terminal order. Keep repair
        // work durable, but do not mislabel it as an uncertain send globally.
        record.protectionError=error.message;
        record.reconciliationPending=!error.reviewRequired;
        record.confirmedOrder=order;
        journal.record?.(record);
      }
    }
    if(entry.action==='CLOSE'&&record.status==='FILLED'&&decimal(record.executedQty)===decimal(entry.quantity)) {
      for(const old of journal.history?.().filter(r=>r.symbol===entry.symbol&&r.gridIntent&&!r.gridId&&r.createdAt<=entry.createdAt)||[]) {
        journal.record?.({...old,gridIntentCanceled:true,reconciliationPending:false,protectionError:undefined});
      }
    }
    if (terminal.has(record.status)||entry.entryType==='LIMIT') {
      if(record.status==='FILLED'&&!entry.closedDuringLimit&&!entry.gridIntentCanceled&&entry.gridIntent&&(!entry.gridIntent.deferred||entry.reconciliationPending)&&!entry.gridId&&!record.protectionError){
        try {
          if(entry.gridIntent.revision!== (credentialRevision?.()??0))throw Object.assign(Error('Cambió la cuenta del grid pendiente.'),{reviewRequired:true});
          const existing=grid?.list().find(g=>g.sourceEntryId===entry.id);
          if(existing)record.gridId=existing.id;
          else {
            const position=(await client.snapshot()).positions.find(p=>p.symbol===entry.symbol);
            if(!position||Math.sign(Number(position.quantity))!==(entry.side==='BUY'?1:-1)||decimal(String(position.quantity).replace(/^-/,''))!==decimal(record.executedQty))throw Object.assign(Error('La posición cambió antes de recuperar el grid.'),{reviewRequired:true});
            const review=await grid.preview({symbol:entry.symbol,...entry.gridIntent.input});
            const plan=await grid.activate(review.token,()=>{if(entry.gridIntent.revision!==(credentialRevision?.()??0))throw Error('Cambió la cuenta del grid.');},entry.id);
            record.gridId=plan.id;
          }
        }catch(error){record.protectionError='Entrada confirmada; grid pendiente: '+error.message;record.reconciliationPending=!error.reviewRequired;record.confirmedOrder=order;}
      }
      journal.record?.(record);
      defense?.cycle(entry,record);
      if (entry.trailingId) trailing.finishOrder(entry, record);
      if(journal.get()?.id===entry.id)journal.set(null);
    }
    return record;
  }
  async function reconcileEntry(entry) {
    if(entry.credentialFingerprint&&entry.credentialFingerprint!==credentialBinding?.()?.fingerprint)throw Error('La cuenta del envío pendiente no coincide con las credenciales actuales. No se consultó ni repitió el envío.');
    try {
      const order = await client.signed('/fapi/v1/order', {symbol:entry.symbol,origClientOrderId:entry.id});
      return await remember(entry,order);
    } catch(error) {
      // A single not-found response is insufficient after a timed-out POST.
      // Require an expired send window, two separated observations and complete
      // exchange history plus an empty position/order set. Never resend the entry.
      const now=Date.now(),revision=credentialRevision?.()??0;
      if(error.code!==-2013)throw error;
      if(entry.credentialRevision!==undefined&&entry.credentialRevision!==revision)throw Error('El envío pendiente de '+entry.symbol+' pertenece a otra revisión de claves. No se puede confirmar su ausencia con estas credenciales. Conservá el registro para diagnosticarlo; no vuelvas a enviar la orden.');
      const closing=entry.action==='CLOSE';
      const binding=closing?credentialBinding?.():null;
      if(closing){
        const prior=Number(entry.previousPosition?.quantity);
        const legacy=!entry.credentialFingerprint;
        const matchingRecord=journal.history?.().some(r=>r.id===entry.id&&r.symbol===entry.symbol&&r.action==='CLOSE'&&r.createdAt===entry.createdAt&&r.side===entry.side&&r.quantity===entry.quantity&&r.entryType===entry.entryType);
        if(!binding?.fingerprint||binding.revision!==revision||
          (entry.credentialFingerprint&&entry.credentialFingerprint!==binding.fingerprint)||
          (legacy&&(!binding.initialBinding||!matchingRecord))||
          entry.entryType!=='MARKET'||!Number.isFinite(prior)||prior===0||
          Math.abs(prior)!==Number(entry.quantity)||entry.side!==(prior<0?'BUY':'SELL'))
          throw Error('El cierre pendiente de '+entry.symbol+' no tiene identidad de cuenta o datos de origen suficientes. Se conserva para revisión; no se reenvió.');
      }
      if(!['OPEN','CLOSE'].includes(entry.action) || !Number.isSafeInteger(entry.createdAt) ||
          now-entry.createdAt<60000)throw Error('Binance no encuentra el envío pendiente de '+entry.symbol+', pero su tipo o antigüedad requiere revisión del registro antes de liberarlo. No se repitió la orden.');
      if(!entry.notFoundAt || entry.notFoundRevision!==revision || (closing&&entry.notFoundFingerprint!==binding.fingerprint)){
        journal.set({...entry,notFoundAt:now,notFoundRevision:revision,...(closing?{notFoundFingerprint:binding.fingerprint}:{})});
        throw Error('Binance no encuentra el envío; se verificará nuevamente antes de liberar el bloqueo.');
      }
      if(now-entry.notFoundAt<5000)throw error;
      const historicalUnknown=now-entry.createdAt>6*86400000;
      const [history,open,conditional,account]=await Promise.all([
        client.signed('/fapi/v1/allOrders',{symbol:entry.symbol,startTime:closing?entry.createdAt-60000:historicalUnknown?now-6*86400000:entry.createdAt-60000,endTime:closing?Math.min(now,entry.createdAt+6*86400000-60000):now,limit:1000}),
        client.signed('/fapi/v1/openOrders',{symbol:entry.symbol}),client.signed('/fapi/v1/openAlgoOrders',{symbol:entry.symbol}),client.snapshot()
      ]);
      if(!Array.isArray(history)||history.length>=1000||history.some(o=>o.symbol!==entry.symbol||typeof o.clientOrderId!=='string')||
          history.some(o=>o.clientOrderId===entry.id)||!Array.isArray(open)||open.length||!Array.isArray(conditional)||conditional.length||
          !Array.isArray(account.positions)||account.positions.some(p=>p.symbol===entry.symbol)||
          revision!==(credentialRevision?.()??0)||(closing&&credentialBinding?.()?.fingerprint!==binding.fingerprint)||journal.get()?.id!==entry.id)throw Error('No se pudo confirmar la ausencia del envío; se conserva el bloqueo para evitar duplicados.');
      if(historicalUnknown||closing){
        // Old orders can be purged by Binance. Resolve current exposure, never
        // invent a past rejection/fill or replay the original intent.
        const resolved={...entry,status:'RECONCILED_FLAT',historicalOutcome:'UNKNOWN',...(closing?{reconciledCredentialFingerprint:binding.fingerprint,priorStatus:entry.status||'UNKNOWN'}:{}),workingLimit:false,reconciliationPending:false,gridIntentCanceled:true,updatedAt:now,resolution:'Envío ambiguo archivado: Binance confirma el par sin posición ni órdenes abiertas. Resultado histórico desconocido; no se reenvió la orden.'};
        journal.record?.(resolved);
        journal.set(null);
        return resolved;
      }
      return await remember({...entry,resolution:'Binance confirmó ausencia: consultas separadas, historial completo y sin posición ni órdenes pendientes.'},{status:'REJECTED',executedQty:'0'},true);
    }
  }
  async function reconcile() {
    if (busy) throw Error('Hay una operación en curso.');
    busy = true;
    try {
      const entry = journal.get();
      if (!entry) return null;
      return await reconcileEntry(entry);
    } finally { busy = false; }
  }
  async function submit(input = {}, previewOnly = false, trailingRow = null, held = false, beforeDispatch = null) {
    if (!trailingRow && !held && busy) throw Error('Hay una operación en curso.');
    if (!trailingRow && !held) busy = true;
    try {
      if(externalEdits.blocks(input.symbol)){
        const reasons=await externalEdits.reconcile(input.symbol);
        if(externalEdits.blocks(input.symbol))throw Error('Hay una modificación de orden externa pendiente de verificar para '+input.symbol+'.'+(reasons.length?' '+reasons.join(' '):''));
      }
      if (journal.get()) throw Error('Hay una orden pendiente de verificar. Consultá su estado antes de enviar otra.');
      const { symbol, action, side } = input;
      let canceledNative=[];
      const entryType=input.entryType||'MARKET';
      if(!['MARKET','LIMIT'].includes(entryType)||entryType==='LIMIT'&&!['OPEN','ADD'].includes(action))throw Error('Tipo de entrada inválido.');
      if(journal.history?.().some(r=>r.symbol===symbol&&r.workingLimit))throw Error('Ya hay una entrada límite pendiente en este par.');
      if(action!=='CLOSE'&&journal.history?.().some(r=>r.symbol===symbol&&r.reconciliationPending))throw Error('Este par está conciliando su ejecución confirmada.');
      if(action==='OPEN'&&grid?.hasActive(symbol))await grid.reconcileClosed();
      if(grid?.hasActive(symbol)){
        if(action==='CLOSE'){for(const row of grid.list().filter(r=>r.symbol===symbol&&!['FINISHED','CANCELED'].includes(r.status))){const canceled=await grid.control({id:row.id,action:'CANCEL',reason:trailingRow?'TRAILING_EXIT':'POSITION_CLOSE'});if(canceled.executionMode==='EXCHANGE')canceledNative.push(canceled);}}
        else throw Error('El par tiene un grid activo.');
      }
      if (typeof symbol !== 'string' || !/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol) ||
          !['OPEN', 'CLOSE', 'REDUCE', 'ADD'].includes(action)) throw Error('Operación inválida.');
      if (action === 'OPEN' && !['BUY', 'SELL'].includes(side)) throw Error('Lado inválido.');
      const requestedProtection = action === 'OPEN' && input.protection ? validateProtection(input.protection) : null;
      if (requestedProtection && !protection) throw Error('Motor de protección no disponible.');
      if (requestedProtection?.trailing && !trailing) throw Error('Motor de trailing no disponible.');
      if(action==='OPEN'&&protection?.active(symbol))await reconcileFlat(await client.snapshot(),symbol);
      if (action === 'OPEN' && protection?.active(symbol)) throw Error('Quedan protecciones del ciclo anterior por verificar.');
      // Refresh this cycle before validating an addition: Binance edits may have
      // replaced/canceled protective legs since the last maintenance pass.
      if(action==='ADD'&&protection?.active(symbol))await protection.monitor(symbol);
      const [mode,normal,algo,rawAccount,info]=await Promise.all([
        client.signed('/fapi/v1/positionSide/dual'),client.signed('/fapi/v1/openOrders',{symbol}),
        client.signed('/fapi/v1/openAlgoOrders',{symbol}),client.snapshot(),client.exchangeInfo()
      ]);
      if (mode.dualSidePosition !== false) throw Error('Esta etapa requiere modo One-way; no se cambia automáticamente.');
      const observedPosition = rawAccount.positions?.find(p=>p.symbol===symbol);
      const closingSide = Number(observedPosition?.quantity)>0?'SELL':'BUY';
      // External exits may coexist with an addition. They never increase exposure;
      // leave their price and quantity unchanged (a partial TP stays partial).
      const externalExit = order => observedPosition && Number(observedPosition.quantity)!==0 &&
        order.symbol===symbol && order.positionSide==='BOTH' && order.side===closingSide &&
        (([true,'true'].includes(order.reduceOnly) && ['LIMIT','STOP','TAKE_PROFIT','STOP_MARKET','TAKE_PROFIT_MARKET','TRAILING_STOP_MARKET'].includes(order.orderType||order.type)) ||
         ([true,'true'].includes(order.closePosition) && ['TAKE_PROFIT_MARKET','STOP_MARKET'].includes(order.orderType||order.type)));
      const managingPosition = ['CLOSE','REDUCE','ADD'].includes(action);
      if (!Array.isArray(normal) || !Array.isArray(algo) ||
          normal.some(order=>!managingPosition||!externalExit(order)) ||
          algo.some(order=>!managingPosition||!(protection?.owns(order)||externalExit(order)))) {
        throw Error('El par tiene órdenes de entrada pendientes o no pudo verificarse. Revisá sus órdenes antes de continuar.');
      }
      const account = grid ? grid.reserveAccount(rawAccount) : rawAccount;
      const position = account.positions.find(p => p.symbol === symbol);
      if (action === 'OPEN' && position) throw Error('El par ya tiene posición. No se duplica ni se revierte.');
      if (['CLOSE','REDUCE','ADD'].includes(action) && !position) throw Error('No hay posición abierta.');
      const ownFillsDuringCancel=action==='CLOSE'&&input.expectedPosition&&canceledNative.some(g=>{
        if(!g.basePosition||['quantity','entryPrice','updateTime'].some(k=>String(g.expected[k])!==String(input.expectedPosition[k]))||Math.sign(Number(g.basePosition.quantity))!==Math.sign(Number(position.quantity)))return false;
        const base=decimal(String(g.basePosition.quantity).replace(/^-/,'')),quantity=base+g.levels.reduce((a,l)=>a+decimal(l.executedQty||'0'),0n);
        if(quantity!==decimal(String(position.quantity).replace(/^-/,'')))return false;
        const quote=base*decimal(g.basePosition.entryPrice)/SCALE+g.levels.reduce((a,l)=>a+decimal(l.cumQuote||'0'),0n);
        const delta=quote*SCALE/quantity-decimal(position.entryPrice);return (delta<0n?-delta:delta)<=SCALE/100000000n;
      });
      if (['CLOSE','REDUCE','ADD'].includes(action) && input.expectedPosition && !ownFillsDuringCancel && ['quantity','entryPrice','updateTime'].some(key => String(position[key]) !== String(input.expectedPosition[key]))) throw Error('La posición cambió; actualizá la cuenta antes de cerrarla.');
      if (trailingRow && !samePosition(trailingRow, position) && !ownFillsDuringCancel) throw Error('La posición cambió antes del cierre trailing. Revisala.');
      const contract = info.symbols.find(s => s.symbol === symbol && s.status === 'TRADING' &&
        s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT');
      if (!contract) throw Error('Contrato no disponible.');
      const reductionGroup=['REDUCE','ADD'].includes(action)?protection?.active(symbol):null;
      if(action==='ADD'&&reductionGroup)trailing?.sync(protection.list(),rawAccount.positions);
      if(['REDUCE','ADD'].includes(action)){
        if(!input.expectedPosition)throw Error('Revisá la posición antes de reducirla.');
        if(reductionGroup&&(!samePosition({...reductionGroup,positionVersion:Number(reductionGroup.positionVersion)},position)||reductionGroup.legs.some(l=>l.status!=='NEW'&&l.status!=='CANCELED')||reductionGroup.change&&!['CONFIRMED','FAILED'].includes(reductionGroup.change.phase)))throw Error('Verificá las protecciones antes de reducir.');
      }
      if(action==='ADD'&&!input.budget)throw Error('Sumar requiere un presupuesto revisado.');
      if(action==='ADD'&&reductionGroup&&(reductionGroup.legs.some(l=>l.status==='NEW'&&!algo.some(o=>o.clientAlgoId===l.params.clientAlgoId))||['REVIEW','TRIGGERED','CLOSING'].includes(trailing?.list().find(r=>r.id===reductionGroup.id)?.status)))throw Error('Verificá TP/SL y trailing antes de sumar.');
      if(entryType==='LIMIT'){
        const f=contract.filters.find(f=>f.filterType==='PRICE_FILTER'),v=decimal(input.limitPrice);
        if(!f||!v||!decimal(f.tickSize)||v%decimal(f.tickSize)||v<decimal(f.minPrice)||(decimal(f.maxPrice)>0n&&v>decimal(f.maxPrice)))throw Error('Precio límite fuera del paso o rango permitido.');
      }
      const riskClient=entryType==='LIMIT'?{...client,markPrice:async()=>({markPrice:String(input.limitPrice)})}:client;
      const sizingContract=entryType==='LIMIT'?{...contract,filters:contract.filters.filter(f=>f.filterType!=='MARKET_LOT_SIZE')}:contract;
      const sized = ['OPEN','ADD'].includes(action) && input.budget ? await sizeBudget(riskClient, account, sizingContract, input.budget, input.quantityCap) : null;
      let quantity = validateQuantity(action==='REDUCE'?reductionQuantity(position,input.percent,contract.filters,beforeDispatch?.defenseQuantity):action === 'CLOSE' ? String(position.quantity).replace(/^-/, '') : sized?.quantity ?? input.quantity, sizingContract.filters);
      let estimate = ['OPEN','ADD'].includes(action) ? await assessEntry(riskClient, account, sizingContract, quantity, action==='ADD'?String(position.quantity).replace(/^-/,''):'0', sized?.context) : null;
      if (sized) checkBudget(estimate, sized.budgetCap, input.expectedConfig);
      const projected = requestedProtection ? buildProtection({ symbol, quantity: side === 'BUY' ? quantity : '-' + quantity,
        entryPrice: estimate.markPrice }, requestedProtection, contract) : null;
      if(previewOnly&&action==='REDUCE')return {environment:client.environment,symbol,action,quantity,percent:String(input.percent),remainingQuantity:format(decimal(String(position.quantity).replace(/^-/,''))-decimal(quantity)),expectedPosition:{quantity:position.quantity,entryPrice:position.entryPrice,updateTime:position.updateTime}};
      if(action==='REDUCE'&&input.quantityCap!==undefined&&decimal(quantity)>decimal(input.quantityCap))throw Error('La cantidad cambió; revisá nuevamente.');
      if(action==='ADD'&&previewOnly)return {...estimate,environment:client.environment,action,symbol,side:Number(position.quantity)>0?'BUY':'SELL',budgetCap:sized.budgetCap,levels:(reductionGroup?.legs||[]).map(l=>({kind:l.kind,price:l.params.triggerPrice})),expectedPosition:{quantity:position.quantity,entryPrice:position.entryPrice,updateTime:position.updateTime}};
      let lastTradeId;
      if(action==='ADD'){
        const trades=await client.signed('/fapi/v1/userTrades',{symbol,limit:1});
        if(!Array.isArray(trades)||trades.length!==1||!/^\d+$/.test(String(trades[0].id)))throw Error('No se pudo verificar la última ejecución del par.');
        lastTradeId=String(trades[0].id);
        const fresh=(await client.snapshot()).positions.find(p=>p.symbol===symbol);
        if(!fresh||['quantity','entryPrice','updateTime'].some(k=>String(fresh[k])!==String(position[k])))throw Error('La posición cambió antes del aporte.');
      }
      if (previewOnly) return { ...estimate, ...(sized ? { budgetCap: sized.budgetCap } : {}), environment: client.environment, side, levels: projected?.legs.map(leg => ({ kind: leg.kind, price: leg.params.triggerPrice })) || [] };
      if(beforeDispatch){
        const final=await beforeDispatch({quantity});
        if(final?.entryQuantity!==undefined){
          // One fresh calculation BEFORE the journal/POST, never an order retry.
          if(action!=='OPEN'||!sized||decimal(final.entryQuantity)>decimal(quantity))throw Error('Revalidación de entrada inválida.');
          quantity=validateQuantity(final.entryQuantity,sizingContract.filters);
          estimate=final.entryAssessment;
          if(!estimate||estimate.symbol!==symbol)throw Error('Falta la evaluación final del contrato.');
          checkBudget(estimate,sized.budgetCap,input.expectedConfig);
          if(requestedProtection)buildProtection({symbol,quantity:side==='BUY'?quantity:'-'+quantity,entryPrice:estimate.markPrice},requestedProtection,contract);
        }
      }
      const id = 'fs-' + randomUUID().replace(/-/g, '');
      const params = { symbol, side: ['CLOSE','REDUCE'].includes(action) ? (Number(position.quantity) > 0 ? 'SELL' : 'BUY') : action==='ADD'?(Number(position.quantity)>0?'BUY':'SELL'):side,
        type: entryType, quantity, ...(entryType==='LIMIT'?{price:String(input.limitPrice),timeInForce:'GTC'}:{}),newClientOrderId: id, newOrderRespType: 'RESULT',
        ...(['CLOSE','REDUCE'].includes(action) ? { reduceOnly: 'true' } : {}) };
      // Persist BEFORE dispatch. Ambiguous responses never cause an automatic resend.
      const entry = { id, symbol, action, entryType, credentialRevision:credentialRevision?.()??0, credentialFingerprint:credentialBinding?.()?.fingerprint, takerCommissionRate:estimate?.takerCommissionRate, side: params.side, quantity, protection: requestedProtection, createdAt: Date.now(), ...(input.gridIntent?{gridIntent:input.gridIntent}:{}), ...(input.autoSignalId?{autoSignalId:input.autoSignalId}:{}),...(input.strategyId?{strategyId:input.strategyId}:{}),
        ...(['CLOSE','REDUCE','ADD'].includes(action)?{previousPosition:{...position},protectionGroupId:reductionGroup?.id,...(action==='ADD'?{lastTradeId}: {})}:{}),
        ...(trailingRow ? { trailingId: trailingRow.id } : {}) };
      beforeDispatch?.reserve?.(entry);
      journal.set(entry);
      if (trailingRow) trailing.update(trailingRow.id, { closePreparedAt: Date.now(), status: 'CLOSING', closeId: id, message: 'Cierre enviado; esperando confirmación.' });
      journal.record?.({ ...entry, status: 'SENDING', executedQty: '0' });
      try {
        beforeDispatch?.onSend?.();
        const result = await client.signed('/fapi/v1/order', params, 'POST');
        beforeDispatch?.onAck?.();
        return await remember(entry, result);
      } catch (error) {
        if (error.definitiveRejection) {
          await remember(entry, { status: 'REJECTED', executedQty: '0' }, true);
          throw error;
        }
        journal.record?.({ ...entry, status: 'UNKNOWN', executedQty: '0', updatedAt: Date.now() });
        throw Error('Envío sin confirmación. No repitas la orden: usá Verificar última orden.');
      }
    } finally { if (!trailingRow && !held) busy = false; }
  }
  async function monitor() {
    if (busy) throw Error('Hay una operación en curso.');
    busy = true;
    try {
    // Reconcile dispatch uncertainty before yielding to work it blocks.
    let warning = '';
    if (journal.get()) {
      try {
        const entry = journal.get();
        await reconcileEntry(entry);
      }
      catch (error) { warning = error.message; }
    }
    warning = [warning, ...(await externalEdits.monitor())].filter(Boolean).join(' ');
    if(yieldMaintenance())return null;
    for(const entry of journal.history?.().filter(r=>r.workingLimit)||[]){
      if(yieldMaintenance())return null;
      try{
        let order=await client.signed('/fapi/v1/order',{symbol:entry.symbol,origClientOrderId:entry.id});
        if(entry.protectionGroupId&&['NEW','PARTIALLY_FILLED'].includes(order.status)&&!(await client.snapshot()).positions.some(p=>p.symbol===entry.symbol)){
          order=await client.signed('/fapi/v1/order',{symbol:entry.symbol,origClientOrderId:entry.id},'DELETE');
          if(order.status!=='CANCELED')throw Error('Cancelación del remanente límite pendiente.');
          entry.closedDuringLimit=true;
        }
        await remember(entry,order);
      }catch(error){warning=[warning,error.message].filter(Boolean).join(' ');}
    }
    if(grid&&!journal.get())await grid.syncNative();
    if(yieldMaintenance())return null;
    if (protection) {
      for(const entry of journal.history?.().filter(r=>r.reconciliationPending&&!r.workingLimit&&r.confirmedOrder)||[]){
        try{await remember(entry,entry.confirmedOrder);}catch(error){warning=[warning,error.message].filter(Boolean).join(' ');}
      }
      warning = [warning, ...(await protection.monitor(undefined,yieldMaintenance))].filter(Boolean).join(' ');
    }
    if(yieldMaintenance())return null;
    let account = null;
    try {
      account = await client.snapshot();
      await grid?.reconcileClosed(account);
      reconcileResolvedTrailing(account);
      if (trailing && protection) trailing.sync(protection.list().filter(g=>!journal.history?.().some(r=>r.symbol===g.symbol&&r.workingLimit)), account.positions);
      dca?.observe(account.positions);
      if(!journal.get()){strategyTracker?.sync(account.positions);defense?.sync(account.positions,false,account.assets?.find(x=>x.asset==='USDT')?.walletBalance);}
    }
    catch (error) { warning = [warning, error.message].filter(Boolean).join(' '); }
    return { account, warning, grids: grid?.list() || [], dcaPlans: dca?.list() || [], pending: journal.get(), history: journal.history?.() || [], protections: protection?.list() || [], trailing: trailing?.list() || [] };
    } finally { busy = false; }
  }
  async function protect(input = {}) {
    if (busy || journal.get()) throw Error('Primero verificá la operación en curso.');
    if (!protection || typeof input.symbol !== 'string' || !/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol)) throw Error('Par o motor de protección inválido.');
    busy = true;
    try {
      if(input.configure==='LEG'||input.configure==='TRAILING'){
        const position=(await client.snapshot()).positions.find(p=>p.symbol===input.symbol);
        if(!position||!input.expectedPosition||['quantity','entryPrice','updateTime'].some(k=>String(position[k])!==String(input.expectedPosition[k])))throw Error('La posición cambió; abrí nuevamente Configurar.');
        if(input.configure==='LEG')return await (grid?.hasActive(input.symbol)?grid.protectionMove(input,()=>protection.configureLeg(input)):protection.configureLeg(input));
        if(!trailing||typeof input.enabled!=='boolean')throw Error('Configuración de trailing inválida.');
        const previous=trailing.list().find(r=>r.symbol===input.symbol&&!['STOPPED','FINISHED'].includes(r.status));
        if(previous&&(['CLOSING','TRIGGERED'].includes(previous.status)||(previous.status==='REVIEW'&&previous.closeId)))throw Error('El trailing está cerrando o requiere revisión.');
        const valid=input.enabled?validateTrailing(input):{};
        const settings=input.enabled?{activationPercent:valid.activationPercent??valid.tpPercent,callbackPercent:valid.callbackPercent}:{};
        const group=await protection.trailingSettings(input,position);
        trailing.configure(group,position,input.enabled,settings);
        grid?.updateTrailingSettings(input.symbol,{trailing:input.enabled,...settings});
        return {change:{phase:'CONFIRMED'}};
      }
      if(input.expectedPosition){const p=(await client.snapshot()).positions.find(p=>p.symbol===input.symbol);if(!p||['quantity','entryPrice','updateTime'].some(k=>String(p[k])!==String(input.expectedPosition[k])))throw Error('La posición cambió; actualizá antes de configurar TP/SL.');}
      if (input.trailing && !trailing) throw Error('Motor de trailing no disponible.');
      const result = input.resume === true ? await protection.resume(input.symbol) : await protection.install(input.symbol, input);
      if (trailing) trailing.sync(protection.list(), (await client.snapshot()).positions);
      return result;
    } finally { busy = false; }
  }
  async function diagnose(input = {}) {
    if (busy) throw Error('Hay una operación en curso.');
    busy = true;
    try {
      const result=await diagnoseDemo({ client, journal, protection, symbol: input.symbol });
      const recent=leverageLogs.get().filter(r=>!input.symbol||r.symbol===input.symbol).slice(0,5);
      result.leverageDiagnostics=recent;
      for(const [i,r] of recent.entries())result.checks.push({id:'leverage-'+i,label:'Apalancamiento '+r.symbol,status:r.result==='SKIPPED'?'warning':'ok',detail:`Solicitado ${r.requestedLeverage}x; seleccionado ${r.selectedLeverage??'—'}x; límite ${r.exposureLimit??'—'} USDT; Grid ${r.estimatedExposure??'—'} USDT; confirmación ${r.confirmation??'no confirmada'}; ${r.reason||r.result}.`});
      result.checksPassed=result.checks.every(c=>c.status==='ok');return result;
    }
    finally { busy = false; }
  }
  async function moveProtection(input = {}) {
    if(input.kind==='LIMIT')return editLimit(input,false);
    if(input.kind==='ALGO'){if(busy||journal.get())throw Error('Hay una operación pendiente.');busy=true;try{return await externalEdits.edit(input);}finally{busy=false;}}
    if (busy || journal.get()) throw Error('Hay una operación pendiente. Verificá su estado antes de mover niveles.');
    if (!protection || typeof input.symbol !== 'string' || !/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol)) throw Error('Par inválido.');
    busy = true;
    try {
      if(input.expectedPosition){const p=(await client.snapshot()).positions.find(p=>p.symbol===input.symbol);if(!p||!Number(p.quantity)||Math.sign(Number(p.quantity))!==Math.sign(Number(input.expectedPosition.quantity)))throw Error('La posición finalizó o cambió de lado.');}
      return await (grid?.hasActive(input.symbol)?grid.protectionMove(input,()=>protection.move(input)):protection.move(input));
    }
    finally { busy = false; }
  }
  async function editLimit(input,cancel){
    if(busy)throw Error('Ya hay una modificación en curso.');
    busy=true;
    try{
      const match=/^order:(\d+)$/.exec(String(input.orderId));
      if(!match||typeof input.symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol))throw Error('Orden límite inválida.');
      const order=await client.signed('/fapi/v1/order',{symbol:input.symbol,orderId:match[1]});
      if(grid?.list().some(g=>!['CANCELED','FINISHED'].includes(g.status)&&g.levels.some(l=>l.clientOrderId===order.clientOrderId)))throw Error('Reentrada en ejecución: usá Cancelar reentradas para detener el grid.');
      if(String(order.orderId)!==match[1]||order.symbol!==input.symbol||order.type!=='LIMIT'||order.positionSide!=='BOTH'||!['NEW','PARTIALLY_FILLED'].includes(order.status)||!['BUY','SELL'].includes(order.side))throw Error('La orden límite ya no está pendiente.');
      if(input.expectedPrice!==undefined&&decimal(order.price)!==decimal(input.expectedPrice))throw Error('La orden cambió en Binance.');
      let params={symbol:input.symbol,orderId:match[1]};
      if(!cancel){
        const contract=(await client.exchangeInfo()).symbols.find(c=>c.symbol===input.symbol);
        const filter=contract?.filters.find(f=>f.filterType==='PRICE_FILTER');const price=decimal(input.price);
        if(!filter||!price||price%decimal(filter.tickSize)||price<decimal(filter.minPrice)||(decimal(filter.maxPrice)>0n&&price>decimal(filter.maxPrice)))throw Error('Precio límite fuera del paso o rango del contrato.');
        params={...params,side:order.side,quantity:order.origQty,price:String(input.price),...(order.reduceOnly===true?{reduceOnly:'true'}:{})};
      }
      // No automatic mutation retry: retain the exchange order identity.
      const result=await client.signed('/fapi/v1/order',params,cancel?'DELETE':'PUT');
      if(String(result.orderId)!==match[1]||result.symbol!==input.symbol||(!cancel&&decimal(result.price)!==decimal(input.price))||(cancel&&result.status!=='CANCELED'))throw Error('Binance no confirmó el cambio; se consultará la orden.');
      return {...result,change:{phase:'CONFIRMED'}};
    }finally{busy=false;}
  }
  async function previewDca(input = {}, persist = false) {
    if (busy || journal.get()) throw Error('Verificá la operación pendiente antes de calcular DCA.');
    if (typeof input.symbol !== 'string' || !/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol)) throw Error('Par inválido.');
    busy = true;
    try {
      if ((await client.signed('/fapi/v1/positionSide/dual')).dualSidePosition !== false) throw Error('El plan requiere One-way.');
      const rawAccount = await client.snapshot();
      const account = grid ? grid.reserveAccount(rawAccount) : rawAccount;
      const position = account.positions.find(p => p.symbol === input.symbol);
      if (!position) throw Error('No hay posición abierta para planificar DCA.');
      const contract = (await client.exchangeInfo()).symbols.find(s => s.symbol === input.symbol && s.status === 'TRADING' && s.contractType === 'PERPETUAL' && s.quoteAsset === 'USDT');
      if (!contract) throw Error('Contrato no disponible.');
      const group = protection?.active(input.symbol);
      const sl = group?.legs.find(l => l.kind === 'SL' && l.status === 'NEW');
      const plan = buildDcaPlan({ ...input, position, contract, slPrice: sl?.params.triggerPrice, validateQuantity });
      const assessment = await assessEntry(client, account, contract, plan.addedQuantity, plan.initialQuantity);
      const result = addDcaCosts(plan, assessment);
      if (!persist) return result;
      if (!dca) throw Error('Registro DCA no disponible.');
      const latest = (await client.snapshot()).positions.find(p => p.symbol === input.symbol);
      if (!matchesDcaPosition(result, latest)) throw Error('La posición cambió durante el cálculo. Volvé a calcular el plan.');
      // Saving is always recalculated in the main process; renderer levels are ignored.
      return { ...dca.register(result), message: 'Plan DCA guardado en observación; no enviará órdenes.' };
    } finally { busy = false; }
  }
  const timeExitChecks=new Map();
  async function runTrailing() {
    if (!trailing || busy || journal.get()) return;
    busy = true;
    try {
      for(const row of trailing.list().filter(r=>r.status==='CLOSING'&&r.closeId)){
        const key='close:'+row.id;if(Date.now()-(timeExitChecks.get(key)||0)<30000)continue;timeExitChecks.set(key,Date.now());
        try{const order=await client.signed('/fapi/v1/order',{symbol:row.symbol,origClientOrderId:row.closeId});
          if(order.symbol===row.symbol&&order.clientOrderId===row.closeId&&order.type==='MARKET'&&order.reduceOnly===true&&order.side===(row.direction==='LONG'?'SELL':'BUY')&&order.status==='FILLED'&&decimal(order.origQty)===decimal(String(row.quantity).replace(/^-/,'') )&&decimal(order.executedQty)===decimal(order.origQty))trailing.finishOrder({trailingId:row.id,id:row.closeId,quantity:order.origQty},order);
        }catch{/* An unknown close is never resent or silently released. */}
      }
      // Time exits belong to the original protected cycle; grid rebases retain createdAt.
      for(const group of (protection?.list()||[]).filter(g=>!g.closed&&g.settings.maxHours&&Date.now()>=g.createdAt+g.settings.maxHours*3600000)){
        if(Date.now()-(timeExitChecks.get(group.id)||0)<10000)continue;
        timeExitChecks.set(group.id,Date.now());
        const position=(await client.snapshot()).positions.find(p=>p.symbol===group.symbol);
        if(!position)continue;
        if(!samePosition({...group,positionVersion:Number(group.positionVersion)},position))continue;
        await submit({symbol:group.symbol,action:'CLOSE',expectedPosition:position},false,null,true);
        if(journal.get())return;
      }
      for (const row of trailing.triggered()) {
        try {
          const position = (await client.snapshot()).positions.find(p => p.symbol === row.symbol);
          if (!position) { trailing.update(row.id, { status: 'FINISHED', message: 'La posición ya está cerrada.' }); continue; }
          if (!samePosition(row, position)) throw Error('La posición cambió; revisá el cierre trailing.');
          await submit({ symbol: row.symbol, action: 'CLOSE', expectedPosition:position }, false, row);
        } catch (error) {
          if (!journal.get()) {
            const current=trailing.list().find(r=>r.id===row.id);
            // Retry only preparation failures: once an id exists the original
            // close must be reconciled, never replaced by another POST.
            trailing.update(row.id, { status: 'REVIEW', message: error.message, lastClosePreparationError:error.message, lastClosePreparationErrorAt:Date.now(),
              ...(!current?.closeId?{retryAfter:Date.now()+10000}:{}) });
          }
        }
        if (journal.get()) break;
      }
    } finally { busy = false; }
  }
  function stopTrailing(input = {}) {
    if (busy || journal.get()) throw Error('Primero verificá la operación en curso.');
    const row = trailing?.list().find(r => r.id === input.id);
    if (!row || !['WAITING', 'ACTIVE', 'TRIGGERED', 'REVIEW'].includes(row.status)) throw Error('Trailing no disponible para detener.');
    trailing.update(row.id, { status: 'STOPPED', message: 'Trailing detenido por el usuario. El SL permanece en Binance.' });
    return { message: 'Trailing detenido. El SL permanece en Binance.' };
  }
  function reconcileResolvedTrailing(account) {
    if(!trailing||!Array.isArray(account?.positions))return;
    const binding=credentialBinding?.(),revision=credentialRevision?.()??0;
    if(!binding?.fingerprint||binding.revision!==revision)return;
    for(const row of trailing.list().filter(r=>['CLOSING','REVIEW'].includes(r.status)&&r.closeId)){
      if(account.positions.some(p=>p.symbol===row.symbol&&Number(p.quantity)!==0)||journal.get()?.id===row.closeId)continue;
      const group=protection?.list().find(g=>g.id===row.id&&g.symbol===row.symbol);
      if(!group?.closed)continue;
      const resolved=journal.history?.().find(r=>r.id===row.closeId&&r.trailingId===row.id&&r.symbol===row.symbol&&r.action==='CLOSE'&&r.status==='RECONCILED_FLAT'&&r.historicalOutcome==='UNKNOWN');
      if(!resolved||resolved.reconciledCredentialFingerprint!==binding.fingerprint||resolved.credentialRevision!==undefined&&resolved.credentialRevision!==revision||Number(resolved.quantity)!==Math.abs(Number(row.quantity))||resolved.side!==(row.direction==='LONG'?'SELL':'BUY'))continue;
      trailing.update(row.id,{status:'FINISHED',historicalOutcome:'UNKNOWN',reconciledAt:resolved.updatedAt,message:'Ciclo conciliado sin posición ni órdenes pendientes. Resultado del cierre desconocido; no se reenvió.'});
    }
  }
  async function reconcileFlat(account, symbol) {
    const stale=(protection?.list()||[]).filter(g=>!g.closed&&(!symbol||g.symbol===symbol)&&!account.positions.some(p=>p.symbol===g.symbol&&Number(p.quantity)!==0));
    for(const g of stale)await protection.monitor(g.symbol);
    if(stale.length)account=await client.snapshot();
    reconcileResolvedTrailing(account);
    trailing?.sync(protection?.list()||[],account.positions);
    return account;
  }
  function checkAutomaticReady(account,held=false,symbol=null){
    if((busy&&!held)||journal.get()||externalEdits.blocks(symbol))throw Error('Verificá la operación pendiente'+(symbol?' de '+symbol:'')+' antes de activar automático.');
    for(const g of protection?.list()||[]){
      if(!symbol||g.symbol!==symbol)continue;
      if(g.closed)continue;
      const position=account?.positions.find(p=>p.symbol===g.symbol);
      if(g.legs.some(l=>l.status!=='NEW')||g.change&&!['CONFIRMED','FAILED'].includes(g.change.phase)||account&&!samePosition({...g,positionVersion:Number(g.positionVersion)},position))throw Error('Hay una protección o posición propia por verificar: '+g.symbol+(g.message?' · '+g.message:''));
    }
    if(trailing?.list().some(r=>symbol&&r.symbol===symbol&&['REVIEW','CLOSING'].includes(r.status)))throw Error('Hay un trailing pendiente de revisión.');
    if(grid?.list().some(g=>symbol&&g.symbol===symbol&&!['FINISHED','CANCELED'].includes(g.status)&&g.levels.some(l=>(g.executionMode==='EXCHANGE'?['SENDING','UNKNOWN','SETTLING']:['SENDING','UNKNOWN','PENDING','SETTLING']).includes(l.status))))throw Error('Hay una reentrada pendiente de conciliar.');
  }
  async function automaticSettings(config, symbol, account, check, side) {
    const diagnostic={symbol,requestedLeverage:config.leverage,marginType:config.marginType,attempts:[]};
    try {
      if(!Number.isInteger(config.leverage)||config.leverage<1||config.leverage>125)throw Error('Apalancamiento solicitado inválido.');
      let current,inputs;
      const verifyFlat=async()=>{
        check();const [latest,pending]=await Promise.all([client.snapshot(),client.openOrders()]);
        if(!Array.isArray(pending.orders)||latest.positions.some(p=>p.symbol===symbol&&Number(p.quantity)!==0)||pending.orders.some(o=>o.symbol===symbol)||grid?.hasActive(symbol)||protection?.active(symbol))throw Error('No se cambia el apalancamiento/margen de un par con posición, órdenes o un ciclo activo.');
        check();return grid?grid.reserveAccount(latest):latest;
      };
      [current,account,inputs]=await Promise.all([symbolSettings({symbol}),verifyFlat(),leveragePlan.readInputs(client,symbol)]);
      let selected,lastError;
      for(let leverage=config.leverage;leverage>=1;leverage--){
        try{selected=await leveragePlan.evaluate({client,inputs,account,config,side,leverage,confirmedCap:leverage===current.leverage?current.maxNotionalValue:undefined,validateQuantity});break;}
        catch(error){lastError=error;diagnostic.attempts.push({leverage,limit:leveragePlan.limitAt(inputs.brackets,leverage),reason:error.message});}
      }
      if(config.visual&&selected&&selected.leverage!==config.leverage)throw Error('Cambió el apalancamiento efectivo del plan.');
      if(config.originalBudget?.unit==='PERCENT'&&selected){
        const free=decimal(account.assets.find(a=>a.asset==='USDT').availableBalance);
        if(decimal(selected.budget)>free*decimal(config.originalBudget.amount)/(100n*SCALE))throw Error('Cambió el saldo de la simulación.');
      }
      if(!selected)throw Error('El Grid no es compatible ni a 1x: '+lastError.message);
      Object.assign(diagnostic,{selectedLeverage:selected.leverage,exposureLimit:selected.limit,estimatedExposure:selected.exposure});
      let verified=current;
      for(const [field,value,path] of [['marginType',config.marginType,'marginType'],['leverage',selected.leverage,'leverage']]){
        if(verified[field]===value)continue;
        await verifyFlat();let failure;
        try{await client.signed('/fapi/v1/'+path,{symbol,[field]:value},'POST');}catch(error){failure=error;}
        // Read back after either success or timeout; never repeat a setting POST.
        verified=await symbolSettings({symbol});
        if(verified[field]!==value)throw Error('Binance no confirmó '+field+' para '+symbol+(failure?': '+failure.message:'.'));
      }
      const [freshAccount,freshInputs,confirmed]=await Promise.all([verifyFlat(),leveragePlan.readInputs(client,symbol),symbolSettings({symbol})]);
      verified=confirmed;
      if(verified.leverage!==selected.leverage||verified.marginType!==config.marginType)throw Error('Cambió la configuración del par antes de calcular la entrada.');
      diagnostic.confirmation='CONFIRMED';
      preferences.set({...preferences.get(),[symbol]:{requestedLeverage:config.leverage,effectiveLeverage:verified.leverage,marginType:verified.marginType,confirmedAt:Date.now()}});
      // Re-read both bracket and confirmed cap, fees, prices, balance and filters.
      const fixed={...config,budget:{unit:'USDT',amount:selected.budget}};
      const final=await leveragePlan.evaluate({client,inputs:freshInputs,account:freshAccount,config:fixed,side,leverage:verified.leverage,confirmedCap:verified.maxNotionalValue,validateQuantity});
      Object.assign(diagnostic,{exposureLimit:final.limit,estimatedExposure:final.exposure,result:'READY'});logLeverage(diagnostic);
      check();return {...fixed,leverage:verified.leverage,requestedLeverage:config.leverage,leverageDecision:final};
    }catch(error){logLeverage({...diagnostic,result:'SKIPPED',reason:error.message});throw error;}
  }
  async function revalidateLeverage(config,symbol,side,entryQuantityCap,freshAccount){
    if(!config.leverageDecision)return;
    try{
      const [account,inputs,verified]=await Promise.all([freshAccount||client.snapshot(),leveragePlan.readInputs(client,symbol),symbolSettings({symbol})]);
      if(verified.leverage!==config.leverage||verified.marginType!==config.marginType)throw Error('El apalancamiento/margen cambió antes del envío.');
      const result=await leveragePlan.evaluate({client,inputs,account:grid?grid.reserveAccount(account):account,config,side,leverage:verified.leverage,confirmedCap:verified.maxNotionalValue,entryQuantityCap,validateQuantity});
      if(entryQuantityCap&&decimal(result.entryQuantity)>decimal(entryQuantityCap))throw Error('La revalidación no puede aumentar la cantidad revisada.');
      logLeverage({symbol,requestedLeverage:config.requestedLeverage,selectedLeverage:config.leverage,exposureLimit:result.limit,estimatedExposure:result.exposure,confirmation:'CONFIRMED',result:'PRE_SEND_VALIDATED',previousQuantity:entryQuantityCap,entryQuantity:result.entryQuantity,recalculated:entryQuantityCap!==undefined&&decimal(result.entryQuantity)!==decimal(entryQuantityCap)});
      return result;
    }catch(error){logLeverage({symbol,requestedLeverage:config.requestedLeverage,selectedLeverage:config.leverage,result:'SKIPPED',reason:error.message});throw error;}
  }

  async function executeAutomatic(config, signal, check, previewOnly=false) {
    let preflight=true;
    if(busy)throw Object.assign(Error('Motor ocupado; alerta omitida sin enviar una orden.'),{automaticSkip:true});
    busy=true;
    try {
      check();
      const unresolved=journal.get();
      if(unresolved){
        try{await reconcileEntry(unresolved);}catch(error){
          throw Error('Pendiente de verificar '+unresolved.symbol+' ('+unresolved.action+'): '+error.message);
        }
        if(journal.get())throw Error('La orden de '+unresolved.symbol+' sigue pendiente de confirmación; no se envió otra entrada.');
        check();
      }
      let [raw,pending,contracts]=await Promise.all([client.snapshot(),client.openOrders(),client.exchangeInfo()]);
      raw=await reconcileFlat(raw,signal.symbol);
      if(raw.positions.some(p=>p.symbol===signal.symbol&&Number(p.quantity)!==0))throw Object.assign(Error('Par con posición abierta; alerta omitida.'),{automaticSkip:true});
      await grid?.reconcileClosed(raw);
      trailing?.sync(protection?.list()||[],raw.positions);
      checkAutomaticReady(raw,true,signal.symbol);
      preflight=true;
      const occupied=new Set([...raw.positions.map(p=>p.symbol),...pending.orders.map(o=>o.symbol),...(grid?.list()||[]).filter(g=>!['FINISHED','CANCELED'].includes(g.status)).map(g=>g.symbol)]);
      if(occupied.has(signal.symbol)){const reason=raw.positions.some(p=>p.symbol===signal.symbol)?'Binance informa una posición abierta en este par.':pending.orders.some(o=>o.symbol===signal.symbol)?'Binance informa órdenes pendientes en este par.':'Queda un grid anterior pendiente de conciliación en este par.';throw Object.assign(Error(reason),{automaticSkip:true});}
      if(occupied.size>=config.maxOpenPositions)throw Object.assign(Error('Máximo de posiciones/ciclos alcanzado; alerta omitida.'),{automaticSkip:true});
      const account=grid?grid.reserveAccount(raw):raw;
      const contract=contracts.symbols.find(c=>c.symbol===signal.symbol&&c.status==='TRADING'&&c.contractType==='PERPETUAL'&&c.quoteAsset==='USDT');
      if(!contract)throw Object.assign(Error('Contrato no disponible; alerta omitida.'),{automaticSkip:true});
      if(!signal.manual&&!previewOnly)config=await automaticSettings(config,signal.symbol,account,check,signal.side);
      check.timing?.('settingsAt');
      const riskClient=config.entryType==='LIMIT'?{...client,markPrice:async()=>({markPrice:String(config.limitPrice)})}:client;
      const total=await sizeBudget(riskClient,account,contract,config.budget);
      let weight=SCALE,part=SCALE;
      if(config.grid)for(let i=0;i<config.grid.count;i++){part=part*decimal(config.grid.factor)/SCALE;weight+=part;}
      const entryCap=config.grid?.visual?leveragePlan.visualEntryBudget(config.grid.visual,config.leverage,total.context.commission.takerCommissionRate):format(decimal(total.budgetCap)*SCALE/weight);
      const sized=await sizeBudget(riskClient,account,contract,{unit:'USDT',amount:entryCap},config.riskUSDT?config.leverageDecision?.entryQuantity:config.entryQuantityCap,total.context);
      const estimate=await assessEntry(riskClient,account,contract,sized.quantity,'0',sized.context);
      if(estimate.leverage!==config.leverage||estimate.marginType!==config.marginType)throw Error('El apalancamiento/margen de Binance no coincide con Config. operaciones. No se cambia automáticamente.');
      const draft={symbol:signal.symbol,quantity:signal.side==='BUY'?sized.quantity:'-'+sized.quantity,entryPrice:estimate.markPrice,updateTime:Date.now()};
      const protectionPlan=buildProtection(draft,config.protection,contract);
      let gridLevels=[];
      if(config.grid){
        if(!grid)throw Error('Motor grid no disponible.');
        const plan=buildDcaPlan({position:draft,contract,...config.grid,firstNotional:format(decimal(sized.quantity)*decimal(estimate.markPrice)/SCALE*decimal(config.grid.factor)/SCALE),slPrice:protectionPlan.legs.find(l=>l.kind==='SL')?.params.triggerPrice,validateQuantity});
        if(plan.levels.some(l=>l.beforeSL===false))throw Error('El grid no cabe antes del SL según las reglas del contrato.');
        gridLevels=plan.levels;
        const assessment=await assessEntry(client,account,contract,plan.addedQuantity,sized.quantity,config.entryType==='LIMIT'?null:sized.context);
        const costs=addDcaCosts(plan,assessment);
        if(decimal(costs.estimatedMargin)+2n*decimal(costs.estimatedFees)+decimal(estimate.margin)+2n*decimal(estimate.fee)>decimal(total.budgetCap))throw Error('El grid completo supera el presupuesto revisado.');
      }
      if(previewOnly)return {...estimate,environment:client.environment,side:signal.side,budgetCap:total.budgetCap,entryBudget:entryCap,gridLevels,levels:protectionPlan.legs.map(l=>({kind:l.kind,price:l.params.triggerPrice}))};
      if(!previewOnly&&config.grid)onOrderPlan({symbol:signal.symbol,side:signal.side,levels:[{label:'G1',price:estimate.markPrice,quantity:sized.quantity},...gridLevels.map((l,i)=>({label:'G'+(i+2),price:l.price,quantity:l.quantity})),...protectionPlan.legs.map(l=>({label:l.kind,price:l.params.triggerPrice}))]});
      const beforeEntry=async({quantity})=>{
        check();
        const [latest,remote]=await Promise.all([client.snapshot(),client.openOrders()]);
        const slots=new Set([...latest.positions.map(p=>p.symbol),...remote.orders.map(o=>o.symbol),...(grid?.list()||[]).filter(g=>!['FINISHED','CANCELED'].includes(g.status)).map(g=>g.symbol)]);
        if(slots.has(signal.symbol)||slots.size>=config.maxOpenPositions)throw Object.assign(Error('Cambió la ocupación de cuenta; alerta omitida.'),{automaticSkip:true});
        const final=await revalidateLeverage(config,signal.symbol,signal.side,quantity,latest);
        check();
        if(!signal.manual&&signal.checkMarket)await signal.checkMarket(final?.entryQuantity||quantity,final?.entryAssessment?.markPrice);
        check();return final;
      };
      check.timing?.('preparedAt');
      if(!signal.manual&&signal.alertProfile)beforeEntry.reserve=entry=>{check();entry.alertProfile=signal.alertProfile;};
      beforeEntry.onSend=()=>check.timing?.('sentAt');
      beforeEntry.onAck=()=>check.timing?.('acknowledgedAt');
      const gridIntent=config.grid?{deferred:!signal.manual,revision:credentialRevision?.()??0,input:{budget:{unit:'USDT',amount:format(decimal(total.budgetCap)-decimal(entryCap))},...config.grid}}:null;
      preflight=false;
      const entry=await submit({symbol:signal.symbol,action:'OPEN',entryType:config.entryType||'MARKET',limitPrice:config.limitPrice,side:signal.side,budget:{unit:'USDT',amount:entryCap},quantityCap:sized.quantity,expectedConfig:{leverage:config.leverage,marginType:config.marginType},protection:config.protection,...(gridIntent?{gridIntent}:{}),...(signal.manual?{strategyId:signal.id}:{autoSignalId:signal.id})},false,null,true,beforeEntry);
      if(config.entryType==='LIMIT'&&entry.workingLimit)return {entry,grid:null};
      if(entry.status!=='FILLED'||entry.protectionError||journal.get())throw Error(entry.protectionError||'Entrada sin ejecución completa: verificá última orden y protecciones; no se activa el grid.');
      let plan=entry.gridId?grid.list().find(g=>g.id===entry.gridId):null;
      if(config.grid&&!plan){
        const rest=format(decimal(total.budgetCap)-decimal(entryCap));
        try {
          check('GRID');
          check.timing?.('gridStartedAt');
          const revision=credentialRevision?.()??0;
          const guard=()=>{check('GRID');if(revision!==(credentialRevision?.()??0))throw Error('Cambió la cuenta del grid.');};
          plan=await prepareGridWithCooldown(async()=>{
            const review=await grid.preview({symbol:signal.symbol,budget:{unit:'USDT',amount:rest},...config.grid});
            guard();return grid.activate(review.token,guard,entry.id);
          },{guard,canRetry:()=>!grid.list().some(g=>g.sourceEntryId===entry.id||g.symbol===signal.symbol&&!['FINISHED','CANCELED'].includes(g.status)),sleep:async ms=>{
            // Keep manual exits and urgent trailing available during the server pause.
            // Reacquire ownership before the next guard/preview or outer finally.
            busy=false;
            await new Promise(resolve=>setTimeout(resolve,ms));
            while(busy||manualWaiting||background)await new Promise(resolve=>setTimeout(resolve,25));
            busy=true;
          }});
        }catch(error){if(entry.confirmedOrder&&entry.gridIntent)journal.record?.({...entry,reconciliationPending:true,protectionError:error.message});throw Error('Entrada ejecutada; grid pendiente de recuperación: '+error.message);}
      }
      check.timing?.('gridCompletedAt');
      if(plan?.executionMode==='EXCHANGE'&&!['ACTIVE','FINISHED'].includes(plan.status))throw Error('Entrada confirmada; no se completó el grid en Binance: '+plan.message);
      return {entry,grid:plan};
    }catch(error){if(preflight&&!signal.manual)error.automaticSkip=true;throw error;}finally{if(!previewOnly)onOrderPlan({symbol:signal.symbol,levels:[]});busy=false;}
  }
  async function previewStrategy(input={}){
    strategyReviews.clear();
    if(client.environment!=='REAL'||!['BUY','SELL'].includes(input.side)||typeof input.symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(input.symbol))throw Error('Estrategia REAL inválida.');
    const revision=credentialRevision?.();
    const configs=await client.signed('/fapi/v1/symbolConfig',{symbol:input.symbol});
    const current=Array.isArray(configs)&&configs.find(c=>c.symbol===input.symbol);
    const config=validateAutomaticConfig({entryType:'MARKET',firstPricePercent:0,maxOpenPositions:input.maxOpenPositions??5,leverage:current?.leverage,marginType:current?.marginType,budget:input.budget,protection:input.protection,grid:input.grid},false);
    const signal={symbol:input.symbol,side:input.side,manual:true,id:'manual-'+randomUUID()};
    const data=await executeAutomatic(config,signal,()=>{},true);
    if(revision!==credentialRevision?.())throw Error('Las claves cambiaron durante la revisión.');
    const token=randomUUID(),at=Date.now();
    strategyReviews.set(token,{at,revision,signal,config:{...config,budget:{unit:'USDT',amount:data.budgetCap},entryQuantityCap:data.quantity}});
    return {...data,token,at};
  }
  async function submitStrategy({token}={}){
    const review=strategyReviews.get(token);strategyReviews.delete(token);
    if(!review)throw Error('Revisá la estrategia nuevamente.');
    const guard=stage=>{if(review.revision!==credentialRevision?.()||stage!=='GRID'&&(Date.now()-review.at>30000||Date.now()<review.at))throw Error('La revisión venció o cambiaron las claves.');};
    guard();return executeAutomatic(review.config,review.signal,()=>{if(review.revision!==credentialRevision?.())throw Error('Las claves cambiaron durante el envío.');});
  }
  async function symbolSettings({symbol}={}) {
    if(typeof symbol!=='string'||! /^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))throw Error('Par inválido.');
    const rows=await client.signed('/fapi/v1/symbolConfig',{symbol});
    const row=Array.isArray(rows)&&rows.find(r=>r.symbol===symbol);
    if(!row||!Number.isInteger(row.leverage)||!['CROSSED','ISOLATED'].includes(row.marginType))throw Error('No se pudo consultar la configuración del par.');
    return {symbol,leverage:row.leverage,effectiveLeverage:row.leverage,requestedLeverage:preferences.get()[symbol]?.requestedLeverage,marginType:row.marginType,maxNotionalValue:row.maxNotionalValue};
  }
  async function executeManual(input={}) {
    try{return await prepareManual(input);}catch(error){
      // Preflight errors used to exist only in a transient renderer message.
      // Retain a bounded diagnostic without resending or releasing any journal.
      try{logLeverage({symbol:input.symbol,requestedLeverage:input.settings?.leverage,result:'MANUAL_REJECTED',reason:error.message,code:error.code,httpStatus:error.httpStatus});}catch{}
      throw error;
    }
  }
  // Unlike a strategy preview this path never runs maintenance, places
  // protections or changes account settings. Cache only the contract metadata.
  let riskMetadata;
  async function simulationRisk({symbol}={}){
    if(client.environment!=='REAL'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))throw Error('Par inválido.');
    const revision=credentialRevision?.()??0;
    if(!riskMetadata||riskMetadata.symbol!==symbol||revision!==riskMetadata.revision||Date.now()-riskMetadata.at>=60000){
      const [inputs,mode]=await Promise.all([leveragePlan.readInputs(client,symbol),client.signed('/fapi/v1/positionSide/dual')]);
      if(inputs.multi?.multiAssetsMargin!==false||mode?.dualSidePosition!==false)throw Error('La simulación requiere One-way y margen de un solo activo.');
      riskMetadata={symbol,revision,at:Date.now(),contract:inputs.contract,brackets:inputs.brackets,fee:inputs.commission.takerCommissionRate};
    }
    const meta=riskMetadata;
    const raw=await client.snapshot();
    const account=grid?grid.reserveAccount(raw):raw;
    const asset=account.assets.find(a=>a.asset==='USDT');
    return {...meta,at:Date.now(),available:asset?.availableBalance,wallet:asset?.crossWalletBalance,positions:account.positions};
  }
  function visualInput(input){
    const v=input.visual;
    if(!v){
      if(input.grid?.visual)throw Error('Falta la simulación.');
      return input;
    }
    if(!['BUY','SELL'].includes(v.side)||v.symbol!==input.symbol||v.side!==input.side||v.revision!==(credentialRevision?.()??0)||
       !Number.isSafeInteger(v.at)||Date.now()-v.at>30000||Date.now()<v.at||
       !Array.isArray(v.levels)||v.levels.length>20||!decimal(v.entry)||!input.settings||
       v.leverage!==input.settings.leverage||v.marginType!==input.settings.marginType)throw Error('La simulación cambió o venció. Volvé a simular.');
    const levels=v.levels.map(({price,quantity})=>{
      if(!decimal(price)||!decimal(quantity))throw Error('Reentrada inválida.');
      return {price,quantity};
    });
    const size=levels.reduce((total,l)=>total+decimal(l.price)*decimal(l.quantity)/SCALE,decimal(v.entry));
    if(input.budget?.unit==='NOTIONAL'){
      if(size>decimal(input.budget.amount))throw Error('El plan supera el tamaño elegido.');
    }else if(input.budget?.unit!=='PERCENT'||!decimal(input.budget.amount)||decimal(input.budget.amount)>100n*SCALE)throw Error('Presupuesto inválido.');
    return {...input,grid:levels.length?{count:levels.length,factor:'1',visual:{entry:v.entry,levels}}:null,
      budget:{unit:'NOTIONAL',amount:format(size)},originalBudget:input.budget};
  }
  async function prepareManual(input={}) {
    input=visualInput(input);
    if(busy||journal.get())throw Error('Hay un envío pendiente de verificar; no se repetirá la orden.');
    if(client.environment!=='REAL'||!['BUY','SELL'].includes(input.side))throw Error('Entrada REAL inválida.');
    if(input.entryType&&!['MARKET','LIMIT'].includes(input.entryType))throw Error('Tipo de entrada inválido.');
    validateProtection(input.protection);
    const revision=credentialRevision?.();
    const guard=()=>{if(revision!==credentialRevision?.())throw Error('Las claves cambiaron durante el envío.');};
    let current,applied;
    busy=true;
    try {
      current=await symbolSettings(input);
      const desired=input.settings || current;
      if(!Number.isInteger(desired.leverage)||desired.leverage<1||desired.leverage>125||!['CROSSED','ISOLATED'].includes(desired.marginType))throw Error('Apalancamiento o margen inválido.');
      const account=await reconcileFlat(await client.snapshot(),input.symbol);await grid?.reconcileClosed(account);
      applied=await automaticSettings({visual:input.visual,originalBudget:input.originalBudget,leverage:desired.leverage,marginType:desired.marginType,budget:input.budget,grid:input.grid,protection:input.protection,entryType:input.entryType,limitPrice:input.limitPrice},input.symbol,account,guard,input.side,true);
      current={...current,leverage:applied.leverage,effectiveLeverage:applied.leverage,requestedLeverage:desired.leverage,marginType:applied.marginType};

    }finally{busy=false;}
    guard();
    if(input.grid){
      const config=validateAutomaticConfig({entryType:'MARKET',firstPricePercent:0,maxOpenPositions:input.maxOpenPositions??5,leverage:current.leverage,marginType:current.marginType,budget:input.budget.unit==='NOTIONAL'?{unit:'USDT',amount:input.originalBudget?.amount||input.budget.amount}:input.budget,protection:input.protection,grid:input.visual?null:input.grid},false);
      const result=await executeAutomatic({...config,...applied,entryType:input.entryType||'MARKET',limitPrice:input.limitPrice},{symbol:input.symbol,side:input.side,manual:true,id:'manual-'+randomUUID()},guard);
      return {...result,appliedSettings:current};
    }
    const result=await submit({...input,budget:applied.budget,action:'OPEN',strategyId:'manual-'+randomUUID(),expectedConfig:current},false,null,false,async({quantity})=>{guard();return revalidateLeverage(applied,input.symbol,input.side,quantity);});
    return {...result,appliedSettings:current};
  }
  async function gridCommand(method,input){
    if(busy||journal.get())throw Error('Hay una operación pendiente de verificar.');
    if(!grid)throw Error('Motor grid no disponible.');busy=true;
    try{return await grid[method](input);}finally{busy=false;}
  }
  return { capitalTransfer:fn=>maintenance(fn), simulationRisk, isPriorityBusy:()=>busy||manualWaiting||automaticWaiting>0, reconcileFlat:()=>foreground(async()=>{if(busy)throw Error('Hay una operación en curso; esperá que termine antes de activar Automático.');const pending=journal.get();if(pending)throw Error('Hay un envío pendiente de verificar para '+pending.symbol+'. En Config. operaciones → Conexión Binance, pulsá Verificar última orden. No se repetirá el envío.');busy=true;try{return await reconcileFlat(await client.snapshot());}finally{busy=false;}}), leverageDiagnostics:()=>leverageLogs.get(), symbolSettings, executeManual:input=>foreground(()=>executeManual(input)), previewStrategy:input=>foreground(()=>previewStrategy(input)), submitStrategy:input=>foreground(()=>submitStrategy(input)), executeAutomatic:automaticEntry, verifyAutomaticReady:()=>foreground(async()=>{if(busy)throw Error('Hay una operación en curso.');busy=true;try{const account=await client.snapshot();checkAutomaticReady(account,true);return account;}finally{busy=false;}}), checkAutomaticReady, gridState:()=>grid?.list() || [], previewGrid:input=>gridCommand('preview',input), activateGrid:input=>gridCommand('activate',input?.token), controlGrid:input=>foreground(()=>gridCommand('control',input)),
    runGrid:()=>maintenance(async()=>{if(!grid||busy||journal.get()||!grid.list().some(g=>!['FINISHED','CANCELED'].includes(g.status)))return;busy=true;try{await grid.tick();}finally{busy=false;}}),
    saveDca: input => previewDca(input, true), cancelDca: (input = {}) => {
      if (busy || journal.get()) throw Error('Primero verificá la operación pendiente.');
      if (!dca) throw Error('Registro DCA no disponible.');
      return dca.cancel(input.id);
    }, cancelChartOrder:input=>foreground(async()=>{
      if(input.kind==='LIMIT')return editLimit(input,true);
      if(input.kind==='ALGO'){if(busy||journal.get())throw Error('Hay una operación pendiente.');busy=true;try{return await externalEdits.edit(input,true);}finally{busy=false;}}
      if(journal.get())throw Error('Hay un envío pendiente de verificar.');
      if(input.kind==='GRID')return grid.control({id:input.gridId,action:'CANCEL_LEVEL',clientOrderId:input.clientOrderId});
      if(!['TP','SL'].includes(input.kind))throw Error('Orden no cancelable.');
      if(busy)throw Error('Hay una operación en curso.');
      busy=true;
      try {
        // Same confirmed disable path used by position settings: update the grid's
        // stored protection settings so a later DCA cannot resurrect this SL/TP.
        const cancel={...input,configure:'LEG',enabled:false};
        return await (grid?.hasActive(input.symbol)?grid.protectionMove(cancel,()=>protection.configureLeg(cancel)):protection.configureLeg(cancel));
      } finally {busy=false;}
    }), diagnose, defenseState:input=>defense?.view(input), configureDefense:input=>foreground(()=>configureDefense(input)), refreshDefense:()=>defense?.refresh(), runDefense:()=>maintenance(runDefense), runTrailing:()=>maintenance(runTrailing,true), stopTrailing, moveProtection:input=>foreground(()=>moveProtection(input)), previewDca, priceTick: tick => {trailing?.accept(tick);defense?.accept(tick);return grid?.accept(tick);}, trailingSymbols: () => trailing?.symbols() || [],
    submit: input => foreground(()=>submit(input)), preview: input => foreground(()=>submit({ ...input, action: ['REDUCE','ADD'].includes(input.action)?input.action:'OPEN' }, true)), reconcile:()=>foreground(reconcile), monitor:()=>maintenance(monitor,!!journal.get()), protect:input=>foreground(()=>protect(input)) };
}
module.exports = { prepareGridWithCooldown, createDemoOrders, validateQuantity, reductionQuantity };
