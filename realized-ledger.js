// Accounting projection only: never submits, cancels or changes orders.
function realizedRows(executions=[],cycles=[]){
 const links=new Map();for(const c of cycles)for(const f of c.fills||[])links.set((f.symbol||c.symbol)+':'+f.id,c.id);
 // Older caches retain complete cycles beyond the rolling execution window.
 // Recover their original fills, coalescing split reversal parts, then prefer
 // authoritative unsplit exchange executions whenever available.
 const recovered=new Map(),parts=new Set(),partCounts=new Map();for(const c of cycles)for(const f of c.fills||[]){const key=f.symbol+':'+f.id,part=key+':'+(f.fillKey||'original');if(parts.has(part))continue;parts.add(part);partCounts.set(key,(partCounts.get(key)||0)+1);const old=recovered.get(key);if(old&&f.splitExecution&&old.splitExecution)recovered.set(key,{...old,commission:String(Number(old.commission)+Number(f.commission)),realizedPnl:String(Number(old.realizedPnl)+Number(f.realizedPnl)),quantity:String(Number(old.quantity)+Number(f.quantity))});else if(!old)recovered.set(key,f);}
 for(const [key,f] of recovered)if(f.splitExecution&&partCounts.get(key)<2)recovered.set(key,{...f,incompleteCommission:true});
 for(const f of executions)recovered.set(f.symbol+':'+f.id,f);
 const rows=new Map();
 for(const f of recovered.values()){
  if(!f.symbol||f.id==null||!Number.isFinite(Number(f.time))||!Number.isFinite(Number(f.realizedPnl))||!Number.isFinite(Number(f.commission)))continue;
  const gross=Number(f.realizedPnl),commission=Number(f.commission),foreignCost=commission!==0&&f.commissionAsset!=='USDT',pendingCost=foreignCost||!!f.incompleteCommission;
  const id=f.symbol+':'+f.id;
  rows.set(id,{id,symbol:f.symbol,executionId:String(f.id),orderId:String(f.orderId),closedAt:Number(f.time),gross,net:gross-(foreignCost?0:commission),fees:{[f.commissionAsset]:commission},pendingCost,realized:true,hasResult:gross!==0,side:f.side,quantity:f.quantity,price:f.price,cycleId:links.get(id)||null});
 }
 return [...rows.values()].sort((a,b)=>b.closedAt-a.closedAt||a.id.localeCompare(b.id));
}
function mergeRealized(previous=[],next=[]){const rows=new Map(previous.map(r=>[r.id,r]));for(const r of next)rows.set(r.id,{...rows.get(r.id),...r});return [...rows.values()].sort((a,b)=>b.closedAt-a.closedAt||a.id.localeCompare(b.id));}
module.exports={realizedRows,mergeRealized};
