function cycleEvent(c,environment,scope,grids=[]){
 if(!c||c.net==null||!Number.isFinite(c.net)||!(c.exitQuantity>0)||!(c.exitPrice>0)||!Number.isFinite(c.closedAt))return null;
 const grid=grids.find(g=>g.sourceEntryId===c.id&&g.symbol===c.symbol),entrySide=c.side==='LONG'?'BUY':'SELL';
 let level=1;
 for(const f of c.fills||[]){if(f.side!==entrySide||!(Number(f.quantity)>0))continue;const l=grid?.levels?.find(l=>String(l.orderId)===String(f.orderId)),label=/^G(\d+)$/.exec(f.label||'');level=Math.max(level,l?l.index+1:label?Number(label[1]):1);}
 return {id:environment+':cycle:'+scope+':'+c.id,kind:'CLOSE_FULL',cycleComplete:true,symbol:c.symbol,side:c.side,environment,time:c.closedAt,pnl:c.net,change:c.distancePercent,notional:c.exitNotional,quantity:c.exitQuantity,price:c.exitPrice,orderId:c.id,fillId:c.id,level};
}
function createCycleNotifications({store,publish,celebrate,now=Date.now}){const born=now();let seen=store.get('seen',[]);return {observe(cycles,environment,scope,grids=[]){for(const c of cycles||[]){if(!c||c.closedAt<born||c.closedAt>now()+5000)continue;const e=cycleEvent(c,environment,scope,grids);if(!e||e.time<born||seen.includes(e.id))continue;seen=[...seen,e.id].slice(-5000);store.set('seen',seen);publish(e);if(e.pnl>0&&e.level>=3)celebrate(e);}}};}
module.exports={cycleEvent,createCycleNotifications};
