// Non-financial chart cache; durable fills are scoped to the credential owner.
function createChartExecutions({store,scope,read,canRead=()=>true,environment,now=Date.now}) {
 const data=store.get('data',{}),fresh=new Map(),pending=new Map();let timer;
 const key=symbol=>scope()+':'+symbol;
 function flush(){clearTimeout(timer);store.set('data',data);}
 function merge(k,rows){
  const map=new Map((data[k]||[]).map(r=>[r.id,r]));
  for(const r of rows)map.set(String(r.id),{...map.get(String(r.id)),...r,id:String(r.id)});
  data[k]=[...map.values()].sort((a,b)=>b.time-a.time).slice(0,10000);
  clearTimeout(timer);timer=setTimeout(()=>{try{store.set('data',data);}catch{}},1000);timer.unref?.();
 }
 const result=(symbol,k)=>({environment,symbol,executions:data[k]||[],receivedAt:now(),limitReached:(data[k]||[]).length>=10000});
 return {
  flush,
  observe(delta){if(delta?.fill)merge(key(delta.fill.symbol),[delta.fill]);},
  async read(input){
   const symbol=input?.symbol;if(typeof symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))throw Error('Par USDT inválido.');
   const k=key(symbol);
   if(input.cachedOnly===true)return result(symbol,k);
   if(now()-(fresh.get(k)||0)<15000||!canRead())return result(symbol,k);
   if(!pending.has(k))pending.set(k,(async()=>{try{const response=await read(input);if(k!==key(symbol))throw Error('La cuenta cambió.');merge(k,response.executions);fresh.set(k,now());return {...result(symbol,k),limitReached:response.limitReached||data[k].length>=10000};}catch(error){if(k===key(symbol)&&data[k]?.length)return {...result(symbol,k),cached:true};throw error;}finally{pending.delete(k);}})());
   return pending.get(k);
  }
 };
}
module.exports={createChartExecutions};
