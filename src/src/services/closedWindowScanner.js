// Exclusive research signals use confirmed 1m closes, not rolling extrema.
export function closedWindowSignal(rule,rows){
 const last=rows.at(-1),n=Number(rule.windowMinutes);
 if(!last||rows.length<Math.max(1440,n+1))return null;
 const start=Math.max(0,rows.length-Math.max(1440,n+1));
 for(let i=start+1;i<rows.length;i++)if(rows[i].t!==rows[i-1].t+60000)return null;
 const volume=rows.slice(-1440).reduce((v,r)=>v+r.v,0),change=(last.c/rows[rows.length-1-n].c-1)*100;
 if(last.c<rule.minPrice||volume<rule.minVolume||Math.abs(change)+1e-10<rule.threshold||(rule.direction==='UP'&&change<0)||(rule.direction==='DOWN'&&change>0))return null;
 return {symbol:rule.exclusiveSymbol,price:last.c,volume24h:volume,closedAt:last.t+59999,change};
}
export function createClosedWindowScanner({rules,load,emit,onError=()=>{},now=Date.now,socket=url=>new WebSocket(url)}){
 let active=false,disposed=false;const feeds=new Map(),seen=new Map();
 function stopFeed(f){f.dead=true;clearTimeout(f.retry);clearTimeout(f.watchdog);f.controller.abort();if(f.ws){f.ws.onclose=null;f.ws.close();}}
 function connect(rule){
  const f={dead:false,controller:new AbortController(),rows:[],ready:false,buffer:[]};feeds.set(rule.id,f);
  const retry=error=>{if(f.dead)return;stopFeed(f);onError(rule.exclusiveSymbol+': '+(error?.message||'Reconectando velas de alerta'));f.retry=setTimeout(()=>{if(active&&!disposed&&rules().some(r=>r.id===rule.id&&r.enabled))connect(rule);},Math.max(5000,Number(error?.retryAfterMs)||0));};
  const watchdog=()=>{clearTimeout(f.watchdog);f.watchdog=setTimeout(()=>retry(Error('Sin actualización de velas')),30000);};
  const accept=row=>{
   if(!Number.isSafeInteger(row.t)||row.t%60000||![row.c,row.v].every(Number.isFinite)||row.c<=0||row.v<0)return;
   if(!f.ready){f.buffer.push(row);return;}
   if(f.rows.length&&row.t>f.rows.at(-1).t+60000){retry(Error('Falta una vela: recuperando histórico antes de emitir señales'));return;}
   const existing=f.rows.findIndex(r=>r.t===row.t);if(existing>=0)f.rows[existing]=row;else f.rows.push(row);
   f.rows.sort((a,b)=>a.t-b.t);f.rows=f.rows.slice(-1441);
   const close=row.t+59999;if(close>now()+1000||now()-close>15000||close<=(seen.get(rule.id)||0))return;
   seen.set(rule.id,close);
   const tick=closedWindowSignal(rule,f.rows);if(tick&&tick.closedAt===close)emit(rule,tick,tick.change,now());
  };
  try{
   f.ws=socket('wss://fstream.binance.com/market/ws/'+rule.exclusiveSymbol.toLowerCase()+'@kline_1m');
   f.ws.onmessage=e=>{if(f.dead)return;watchdog();try{const k=JSON.parse(e.data).k;if(k?.x===true&&k.s===rule.exclusiveSymbol)accept({t:Number(k.t),c:Number(k.c),v:Number(k.q)});}catch{}};
   f.ws.onclose=()=>retry();f.ws.onerror=()=>retry();watchdog();
   load(rule.exclusiveSymbol,f.controller.signal).then(rows=>{if(f.dead)return;f.rows=rows.slice(-1441);f.ready=true;onError('');const buffered=f.buffer;f.buffer=[];for(const row of buffered)accept(row);},retry);
  }catch(e){retry(e);}
 }
 function refresh(){for(const f of feeds.values())stopFeed(f);feeds.clear();if(active&&!disposed)for(const rule of rules().filter(r=>r.enabled&&r.exclusiveSymbol))connect(rule);}
 return {start(){active=true;refresh();},stop(){active=false;refresh();},refresh,dispose(){disposed=true;active=false;refresh();}};
}
