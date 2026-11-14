// Exchange-hosted ladders. Every send/amend intent is persisted before I/O.
// Recovery queries the original client id; it never retries an ambiguous POST.
function createNativeGrid({client,save,list,protection,trailing,n,text,S,identity,same,now,credentialRevision,validateOrder}) {
 const terminal=new Set(['FILLED','CANCELED','EXPIRED','REJECTED','EXPIRED_IN_MATCH']);
 const sent=l=>!!l.sentAt;
 const open=l=>sent(l)&&!terminal.has(l.exchangeStatus);
 function remember(r,l,o){
  validateOrder(r,{...l,executedQty:'0'},o);
  // A delayed exchange response cannot undo an already confirmed fill.
  if(n(o.executedQty)<n(l.executedQty||'0') || (l.exchangeStatus==='FILLED'&&o.status!=='FILLED'))return o;
  const filled=n(o.executedQty);
  // Some order acknowledgements omit avgPrice. Only derive it from actual
  // cumulative execution value, never from the requested limit price.
  let avgPrice=filled===0n?'0':o.avgPrice;
  if(filled>0n&&(avgPrice==null||n(avgPrice)===0n)&&o.cumQuote!=null&&n(o.cumQuote)>0n)avgPrice=text(n(o.cumQuote)*S/filled);
  if(avgPrice==null||(filled>0n&&n(avgPrice)===0n))throw Object.assign(Error('Falta el precio ejecutado de la reentrada; pendiente de consultar la misma orden.'),{code:'MISSING_EXECUTION_PRICE'});
  n(avgPrice);
  Object.assign(l,{orderId:o.orderId,exchangeStatus:o.status,executedQty:o.executedQty,executionPrice:avgPrice,cumQuote:o.cumQuote??text(n(avgPrice)*n(o.executedQty)/S),status:o.status==='FILLED'?'FILLED':terminal.has(o.status)?(n(o.executedQty)?'PARTIAL':'UNFILLED'):'PENDING'});
  save(r);return o;
 }
 async function query(r,l,preferStream=false){
  const input={symbol:r.symbol,origClientOrderId:l.clientOrderId};
  const observed=preferStream&&!l.amendment&&client.observedOrder?.(input);
  const o=(observed&&n(observed.executedQty)>=n(l.executedQty||'0')&&n(observed.price)===n(l.price)?observed:null)||await client.signed('/fapi/v1/order',input);
  // REST is authoritative for price amendments made in Binance. Validate
  // immutable identity and quantity before adopting the changed limit price.
  const candidate={...l,price:o.price};
  validateOrder(r,candidate,o);
  l.price=o.price;
  delete l.amendment;
  return remember(r,l,o);
 }
 async function cancelOne(r,l){
  if(!sent(l)){l.status='SKIPPED';save(r);return;}
  if(terminal.has(l.exchangeStatus))return;
  let o=await query(r,l);
  if(!terminal.has(o.status))o=remember(r,l,await client.signed('/fapi/v1/order',{symbol:r.symbol,origClientOrderId:l.clientOrderId},'DELETE'));
  if(!terminal.has(o.status))throw Error('Cancelación de reentrada pendiente de confirmar.');
 }
 async function cancel(r){
  r.stopRequested=true;save(r);
  // Continue cancelling independent levels even if one request fails.
  const errors=[];
  for(let i=0;i<r.levels.length;i+=3){
   const results=await Promise.allSettled(r.levels.slice(i,i+3).map(l=>cancelOne(r,l)));
   errors.push(...results.filter(x=>x.status==='rejected').map(x=>x.reason));
  }
  if(errors.length){r.status='PAUSED';r.message=errors[0].message;save(r);throw errors[0];}
  r.status='CANCELED';r.remainingBudget='0';r.message='Reentradas canceladas.';save(r);return r;
 }
 async function deploy(r){
  const p=(await client.snapshot()).positions.find(p=>p.symbol===r.symbol);
  if(!p||(Number(p.quantity)>0)!==(r.direction==='LONG')){await cancel(r);throw Error('La posición cerró antes de colocar las reentradas.');}
  const waiting=r.levels.filter(l=>l.status==='WAITING');
  for(let i=0;i<waiting.length;i+=3){
   // Independent, budgeted levels can be submitted together. Await all replies
   // before cleanup; never replay a timed-out POST or leave a late reply orphaned.
   const results=await Promise.allSettled(waiting.slice(i,i+3).map(async l=>{
   if(r.credentialRevision!==credentialRevision())throw Error('Cambió la cuenta del grid.');
   l.status='SENDING';l.sentAt=now();save(r);
   try{
    const response=await client.signed('/fapi/v1/order',{symbol:r.symbol,side:r.direction==='LONG'?'BUY':'SELL',positionSide:'BOTH',type:'LIMIT',timeInForce:'GTC',quantity:l.quantity,price:l.price,newClientOrderId:l.clientOrderId,newOrderRespType:'RESULT'},'POST');
    try{remember(r,l,response);}catch(error){if(error.code!=='MISSING_EXECUTION_PRICE')throw error;await query(r,l);}
   }
   catch(e){
    l.status=e.definitiveRejection?'REJECTED':'UNKNOWN';if(e.definitiveRejection)l.exchangeStatus='REJECTED';
    save(r);throw e;
   }
   }));
   const failed=results.find(result=>result.status==='rejected');
   if(failed){r.status='PAUSED';r.message=failed.reason.message;r.deploymentError=failed.reason.message;return save(r);}
  }
  const after=(await client.snapshot()).positions.find(p=>p.symbol===r.symbol);
  if(!after||(Number(after.quantity)>0)!==(r.direction==='LONG'))return cancel(r);
  r.message='Grid en Binance.';return save(r);
 }
 async function sync(r){
  if(r.credentialRevision!==credentialRevision())throw Error('Cambió la cuenta del grid.');
  if(r.stopRequested)return cancel(r);
  const initial=(await client.snapshot()).positions.find(p=>p.symbol===r.symbol);
  if(!initial||(Number(initial.quantity)>0)!==(r.direction==='LONG'))return cancel(r);
  const prior=r.expected;
  for(const l of r.levels.filter(l=>sent(l)&&!terminal.has(l.exchangeStatus)))await query(r,l,true);
  const changed=r.levels.some(l=>n(l.executedQty||'0')!==n(l.appliedQty||'0'));
  // A fresh account snapshot was already read above. Only re-read after fills
  // or a pending rebase; idle grids should not duplicate account REST traffic.
  let position=changed||r.rebasePending?(await client.snapshot()).positions.find(p=>p.symbol===r.symbol):initial;
  if(!position||(Number(position.quantity)>0)!==(r.direction==='LONG'))return cancel(r);
  const expected=n(String(r.basePosition.quantity).replace(/^-/,''))+r.levels.reduce((a,l)=>a+n(l.executedQty||'0'),0n);
  if(n(String(position.quantity).replace(/^-/,''))!==expected){
   // A newer fill may have arrived between order queries and the snapshot.
   // Re-read once before treating this as an external resize.
   for(const l of r.levels.filter(l=>sent(l)&&l.exchangeStatus!=='REJECTED'))await query(r,l);
   const check=n(String(r.basePosition.quantity).replace(/^-/,''))+r.levels.reduce((a,l)=>a+n(l.executedQty||'0'),0n);
   position=(await client.snapshot()).positions.find(p=>p.symbol===r.symbol);
   if(!position||(Number(position.quantity)>0)!==(r.direction==='LONG'))return cancel(r);
   if(n(String(position.quantity).replace(/^-/,''))!==check){
    // Order and account reads are not atomic. Require a stable discrepancy
    // across maintenance passes before treating it as an external resize.
    const mismatch=JSON.stringify([identity(position),text(check)]);
    if(r.positionMismatch===mismatch)return cancel(r);
    r.positionMismatch=mismatch;save(r);return r;
   }
  }
  delete r.positionMismatch;
  if(changed||r.rebasePending||r.levels.some(l=>n(l.executedQty||'0')!==n(l.appliedQty||'0'))){
   // Aggregate simultaneous/partial fills into one position rebase.
   if(!r.rebasePending){r.rebasePending={previous:prior,position:identity(position),fillId:r.id+':'+r.levels.map(l=>l.executedQty||'0').join(':')};save(r);}
   const task=r.rebasePending;
   if(!same(task.position,position)){
    // Finish the previous identity adoption before rebasing a later fill.
    const group=protection.active(r.symbol);
    if(group&&same({symbol:r.symbol,quantity:group.quantity,entryPrice:group.entryPrice,updateTime:group.positionVersion},task.position))task.previous=task.position;
    task.position=identity(position);task.fillId=r.id+':'+r.levels.map(l=>l.executedQty||'0').join(':');save(r);
   }
   await protection.rebaseGrid({symbol:r.symbol,groupId:r.groupId,...task,settings:r.protectionSettings});
   const t=trailing?.list().find(t=>t.id===r.groupId);
   if(t&&!['STOPPED','FINISHED'].includes(t.status))trailing.update(t.id,{quantity:position.quantity,entryPrice:position.entryPrice,positionVersion:Number(position.updateTime),status:'WAITING',bestPrice:null,stopPrice:null,lastEvent:0,message:'Promedio actualizado por grid.'});
   r.expected=identity(position);for(const l of r.levels)l.appliedQty=l.executedQty||'0';delete r.rebasePending;save(r);
  }
  if(r.levels.some(l=>l.status==='REJECTED')){r.status='PAUSED';r.message=r.deploymentError||'Binance rechazó un nivel; se conservan las demás órdenes.';return save(r);}
  if(r.levels.every(l=>terminal.has(l.exchangeStatus)||l.status==='SKIPPED')){r.status='FINISHED';r.remainingBudget='0';}
  if(r.levels.some(l=>l.status==='WAITING')){
   if(r.levels.some(l=>['UNKNOWN','SENDING','REJECTED'].includes(l.status))){r.status='PAUSED';r.message=r.deploymentError||'Un nivel requiere revisión; se conservan las órdenes confirmadas.';return save(r);}
   r.status='ACTIVE';await deploy(r);return r;
  }
  r.status=r.levels.every(l=>terminal.has(l.exchangeStatus))?'FINISHED':'ACTIVE';
  r.message='Grid en Binance.';save(r);return r;
 }
 async function control(r,input){
  if(r.credentialRevision!==credentialRevision())throw Error('Cambió la cuenta del grid.');
  if(['CANCEL','PAUSE'].includes(input.action)){r.cancelReason=['TRAILING_EXIT','POSITION_CLOSE'].includes(input.reason)?input.reason:'USER_REQUEST';r.cancelRequestedAt=now();save(r);return cancel(r);}
  if(input.action==='RESUME')throw Error('Las reentradas ya están alojadas en Binance.');
  const l=r.levels.find(l=>l.clientOrderId===input.clientOrderId);
  if(!l)throw Error('Reentrada no disponible.');
  if(input.action==='CANCEL_LEVEL'){await cancelOne(r,l);await sync(r);return save(r);}
  if(input.action!=='MOVE_LEVEL')throw Error('Acción de grid inválida.');
  await query(r,l);
  if(!open(l))throw Error('La reentrada ya no está pendiente.');
  const contract=(await client.exchangeInfo()).symbols.find(c=>c.symbol===r.symbol),pf=contract?.filters.find(f=>f.filterType==='PRICE_FILTER'),price=n(input.price);
  if(!pf||!price||price%n(pf.tickSize)||price<n(pf.minPrice)||(n(pf.maxPrice)&&price>n(pf.maxPrice)))throw Error('Precio fuera del paso o rango del contrato.');
  const group=protection.active(r.symbol),sl=group?.legs.find(x=>x.kind==='SL');
  if(sl&&(r.direction==='LONG'?price<=n(sl.params.triggerPrice):price>=n(sl.params.triggerPrice)))throw Error('La reentrada debe quedar antes del SL.');
  const previous=l.price;l.amendment={price:text(price)};save(r);
  try{
   const o=await client.signed('/fapi/v1/order',{symbol:r.symbol,orderId:l.orderId,side:r.direction==='LONG'?'BUY':'SELL',quantity:l.quantity,price:text(price)},'PUT');
   l.price=text(price);remember(r,l,o);delete l.amendment;save(r);
  }catch(e){l.price=previous;if(e.definitiveRejection){delete l.amendment;save(r);throw e;}save(r);await query(r,l);if(n(l.price)!==price)throw Error('Binance no confirmó el nuevo precio.');}
  return {change:{phase:'CONFIRMED'}};
 }
 // Serialize the entire ladder, including deployment. Reload after waiting so a
 // stale poll cannot overwrite an amendment or mistake unsent levels for recovery.
 const jobs=new Map();
 const exclusive=fn=>(row,...args)=>{
  const previous=jobs.get(row.id)||Promise.resolve();
  const job=previous.catch(()=>{}).then(()=>fn(list().find(r=>r.id===row.id)||row,...args));
  jobs.set(row.id,job);
  job.finally(()=>{if(jobs.get(row.id)===job)jobs.delete(row.id);}).catch(()=>{});
  return job;
 };
 return {deploy:exclusive(deploy),sync:exclusive(sync),cancel:exclusive(cancel),control:exclusive(control)};
}
module.exports={createNativeGrid};
