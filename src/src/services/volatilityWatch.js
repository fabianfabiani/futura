import {parts} from './marketSessions';
export const WATCH_KEY='fs-volatility-watch-v1',WATCH_STATE='fs-volatility-watch-state-v1';
export const DEFAULT_LEVELS=[50,70,100].map((up,i)=>({level:i+1,enabled:false,up,down:[30,40,50][i],minutes:30,color:['yellow','red','red'][i],daily:true}));
export function validateLevels(levels){if(!Array.isArray(levels)||levels.length!==3)throw Error('Se requieren tres niveles.');return levels.map((r,i)=>{const n={...r,level:i+1,up:Number(r.up),down:Number(r.down),minutes:Number(r.minutes)};if(!(n.up>0&&n.up<=10000&&n.down>0&&n.down<100&&Number.isInteger(n.minutes)&&n.minutes>=1&&n.minutes<=1440)||!['red','yellow','green'].includes(n.color))throw Error('Revisá porcentajes, ventana (1–1440 minutos) y color. La bajada debe ser menor que 100%.');return n;});}
// Each time window has shared extrema; emitting never resets its reference.
export function createVolatilityDetector(saved={}){
 const windows=new Map();let day=saved.day||'',seen=new Set(saved.seen||[]);const latches=new Map(Object.entries(saved.latches||{}));
 function reference(symbol,minutes){const key=symbol+':'+minutes;if(!windows.has(key))windows.set(key,{lows:[],highs:[],last:0});return windows.get(key);}
 function add(r,price,time,minutes){if(time<r.last)return;const p={price,time},cut=time-minutes*60000;r.lows=r.lows.filter(p=>p.time>=cut);r.highs=r.highs.filter(p=>p.time>=cut);while(r.lows.length&&r.lows.at(-1).price>=price)r.lows.pop();while(r.highs.length&&r.highs.at(-1).price<=price)r.highs.pop();r.lows.push(p);r.highs.push(p);r.last=time;}
 return {seed(symbol,minutes,points){const r=reference(symbol,minutes);for(const p of [...points].sort((a,b)=>a.startedAt-b.startedAt))if(p.price>0)add(r,p.price,p.startedAt,minutes);},snapshot(){return {day,seen:[...seen],latches:Object.fromEntries(latches)};},reset(){windows.clear();},accept(tick,levels,now){
  if(!(tick.price>0)||!Number.isFinite(tick.price)||now-tick.timestamp>15000||tick.timestamp>now+1000)return [];
  const today=parts(now).date;if(day!==today){day=today;seen=new Set();latches.clear();}
  const active=levels.filter(r=>r.enabled),changes=new Map();
  for(const minutes of new Set(active.map(r=>r.minutes))){const r=reference(tick.symbol,minutes);add(r,tick.price,now,minutes);changes.set(minutes,{up:100*(tick.price/r.lows[0].price-1),down:100*(tick.price/r.highs[0].price-1)});}
  const hits=[];
  for(const r of active)for(const direction of ['up','down']){const change=changes.get(r.minutes)[direction],key=tick.symbol+':'+r.level+':'+direction,eligible=direction==='up'?change>=r.up-1e-9:change<=-r.down+1e-9;
   if(!eligible){latches.delete(key);continue;}if(latches.has(key))continue;latches.set(key,true);if(!r.daily||!seen.has(tick.symbol+':'+r.level))hits.push({...r,change,direction,key,symbol:tick.symbol,type:direction==='up'?'SHORT':'LONG',timestamp:now,kind:'INFORMATION_ONLY'});
  }
  // One announcement per scan event; lower crossings remain latched.
  const winner=hits.sort((a,b)=>b.level-a.level||Math.abs(b.change)-Math.abs(a.change))[0];if(!winner)return [];for(const hit of hits)seen.add(tick.symbol+':'+hit.level);return [winner];
 }};
}
