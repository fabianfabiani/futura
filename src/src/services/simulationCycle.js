export function simulationCycle(position,history){
 if(!position.closedAt||position.closeReason==='PARCIAL'||!(position.quantity>0))return null;
 const partials=history.filter(p=>p.parentPositionId===position.id&&p.closeReason==='PARCIAL');
 if(partials.length!==(position.reductions||[]).length)return null;
 const slices=[...partials,position],pnl=slices.reduce((sum,p)=>sum+Number(p.pnl),0),notional=slices.reduce((sum,p)=>sum+Number(p.exitPrice)*Number(p.quantity),0),quantity=slices.reduce((sum,p)=>sum+Number(p.quantity),0);
 const entryNotional=(position.fills||[]).reduce((sum,f)=>sum+Number(f.quantity)*Number(f.price),0);
 const level=Math.max(1,...(position.grid||[]).filter(o=>o.status==='FILLED').map(o=>Number(o.index)+1));
 if(!Number.isFinite(pnl)||!Number.isFinite(level)||!(entryNotional>0))return null;
 return {id:'SIMULATION:cycle:'+position.id,environment:'SIMULATION',kind:'CLOSE_FULL',cycleComplete:true,symbol:position.symbol,side:position.side,time:position.closedAt,pnl,quantity,notional,price:notional/quantity,change:(notional-entryNotional)/entryNotional*(position.side==='LONG'?100:-100),level,orderId:position.id,fillId:position.id};
}
