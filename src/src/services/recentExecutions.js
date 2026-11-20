export function mergeExecutions(previous,rows){
 const map=new Map(previous.map(r=>[r.key,r]));
 for(const row of rows){if(!row||!row.id||!row.symbol||!(Number(row.price)>0)||!(Number(row.quantity)>0)||!Number.isFinite(Number(row.time)))continue;const key=`${row.environment}:${row.symbol}:${row.id}`;map.set(key,{...map.get(key),...row,key,notional:Number(row.price)*Number(row.quantity)});}
 return [...map.values()].sort((a,b)=>b.time-a.time||b.key.localeCompare(a.key)).slice(0,20);
}
export function realFill(event,grids=[]){
 if(event.environment!=='REAL'||!event.delta?.fill)return null;
 const {fill,order}=event.delta;let level=null;
 for(const grid of grids.filter(g=>g.symbol===fill.symbol)){
  const known=grid.levels?.find(l=>(l.clientOrderId&&l.clientOrderId===order?.clientOrderId)||(l.orderId!=null&&String(l.orderId)===String(fill.orderId)));
  if(known&&Number.isInteger(known.index))level=known.index+1;
  if(grid.sourceEntryId&&grid.sourceEntryId===order?.clientOrderId)level=1;
 }
 return {...fill,clientOrderId:order?.clientOrderId,environment:'REAL',level,type:order?.type||'—',status:order?.status||'Confirmada',origin:'Binance · evento confirmado'};
}
export function simulationExecutions(positions,closed){
 const rows=[];
 for(const p of [...closed,...positions]){
  for(const f of p.fills||[])rows.push({...f,environment:'SIMULATION',symbol:p.symbol,time:f.timestamp,side:p.side,level:f.kind==='ENTRY'&&(p.strategy?.gridEnabled||p.grid?.length)?1:f.kind==='GRID'&&Number.isInteger(f.gridIndex)?f.gridIndex+1:null,type:f.kind,origin:'Simulación',status:'Ejecutada'});
 }
 for(const p of closed)if(p.closedAt&&p.exitPrice>0)rows.push({id:`close:${p.id}:${p.closedAt}`,environment:'SIMULATION',symbol:p.symbol,time:p.closedAt,price:p.exitPrice,quantity:p.quantity,side:p.side==='LONG'?'SELL':'BUY',type:p.closeReason||'Cierre',origin:'Simulación',status:'Ejecutada'});
 return mergeExecutions([],rows);
}
