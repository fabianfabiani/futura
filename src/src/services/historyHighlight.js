const storageKey='fs-history-highlight-seen-v1';
let fallback=[];
// Called only by the mounted Historial view. Persist consumption at first display,
// so leaving the tab cannot restart an already shown animation.
export function claimHistoryHighlight(row){
 if(!row?.id)return false;
 const key=JSON.stringify([row.id,row.symbol,row.side,row.openedAt,row.closedAt]);
 let seen;try{const saved=JSON.parse(localStorage.getItem(storageKey)||'[]');seen=Array.isArray(saved)?saved:[];}catch{seen=fallback;}
 if(seen.includes(key))return false;
 fallback=[...seen,key].slice(-5000);
 try{localStorage.setItem(storageKey,JSON.stringify(fallback));}catch{/* Session fallback if browser storage is unavailable. */}
 return true;
}
