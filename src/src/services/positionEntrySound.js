// Position changes are confirmed account data, never optimistic order previews.
// Seed quietly on startup/reconnect; a partial fill opens a cycle only once.
export function createPositionEntryTracker(notify) {
  let initialized=false, keys=new Set();
  const identities=positions=>new Set((positions||[]).filter(p=>Number(p.quantity)!==0).map(p=>`${p.symbol}:${p.positionSide}:${Math.sign(Number(p.quantity))}`));
  function update(positions, silent=false) {
    const next=identities(positions);
    if(initialized&&!silent)for(const key of next)if(!keys.has(key))notify();
    keys=next;initialized=true;
  }
  return {
    reset(){initialized=false;keys.clear();},
    suspend(){initialized=false;},
    reconcile: update,
    observe(positions){if(initialized)update(positions);}
  };
}
