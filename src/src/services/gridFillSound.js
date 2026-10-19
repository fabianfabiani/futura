// Notify once when an order first executes; snapshots/reconnects cannot replay it.
export function createGridFillTracker(notify){
 let initialized=false;const seen=new Set();
 return {reset(){initialized=false;seen.clear();},observe(grids){
  for(const g of grids||[])for(const l of g.levels||[]){
   const key=g.id+':'+l.clientOrderId;
   if(!(Number(l.executedQty)>0)||seen.has(key))continue;
   seen.add(key);if(initialized)notify();
  }
  initialized=true;
 }};
}
