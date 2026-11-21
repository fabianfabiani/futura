const prefix = 'fs-chart-view-v1:';
const sameDay=(a,b)=>new Date(a).toDateString()===new Date(b).toDateString();
export function saveViewport(key, range, candles, priceRange, autoScale, now=Date.now()) {
 if(!range||!candles.length||!Number.isFinite(range.from)||!Number.isFinite(range.to))return;
 try{localStorage.setItem(prefix+key,JSON.stringify({range,anchor:candles[candles.length-1].time,index:candles.length-1,priceRange,autoScale,lastSeen:now}));}catch{}
}
export function readViewport(key,candles,now=Date.now()){
 try{
  const saved=JSON.parse(localStorage.getItem(prefix+key));
  if(!saved||!candles.length||!Number.isFinite(saved.range?.from)||!Number.isFinite(saved.range?.to)||saved.range.to<=saved.range.from)return null;
  const index=candles.findIndex(c=>c.time===saved.anchor);
  const recent=Number.isFinite(saved.lastSeen)&&now>=saved.lastSeen&&now-saved.lastSeen<7200000&&sameDay(now,saved.lastSeen)&&index>=0&&Number.isFinite(saved.index);
  if(!recent)return {...saved,recenter:true,autoScale:true};
  const offset=index-saved.index;return {...saved,recenter:false,range:{from:saved.range.from+offset,to:saved.range.to+offset}};
 }catch{return null;}
}
// Preserve the horizontal span; reserve room for overlay labels as well as 17%.
export function latestViewport(count,range,width=800,labelWidth=0){
 const span=range&&Number.isFinite(range.to-range.from)&&range.to>range.from?range.to-range.from:100;
 const pixels=Math.min(Math.max(0,width-24),Math.max(width*.17,labelWidth+16));
 const gap=span*pixels/Math.max(1,width),to=count-1+gap;
 return {from:to-span,to};
}
