// Research-only filters. EMA seeded by SMA; RSI uses Wilder smoothing.
// UTC higher-timeframe candles are consumed only at their closing minute.
const MINUTE=60000,DAY=86400000;
const FILTERS=['ema','rsi','stochastic','atr','bollinger'];
function enabled(c){return FILTERS.some(key=>c?.technicalFilters?.[key]?.enabled);}
function validateFilters(c){
 const f=c.technicalFilters;if(f===undefined)return undefined;
 if(!f||typeof f!=='object'||Array.isArray(f)||f.version!==1)throw Error('Versión de filtros técnicos no compatible.');
 for(const key of Object.keys(f))if(!['version','timeframe',...FILTERS].includes(key))throw Error('Filtro técnico no compatible: '+key);
 const timeframe=Number(f.timeframe);
 if(![1,5,15,30,60].includes(timeframe))throw Error('Temporalidad técnica inválida.');
 const out={version:1,timeframe};
 const number=(v,min,max,integer=false)=>{const n=Number(v);if(v===''||v==null||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error('Parámetro técnico fuera de rango.');return n;};
 for(const key of FILTERS){
  if(!['ema','rsi'].includes(key)&&f[key]===undefined)continue; // Preserve old saved filter objects.
  const x=f[key]??{enabled:false};if(typeof x.enabled!=='boolean')throw Error('Activación de filtro inválida.');
  if(!x.enabled){out[key]={enabled:false};continue;}
  if(c.signalMode!=='DIRECTIONAL_WINDOW')throw Error('Los filtros requieren variación por ventana.');
  if(key==='ema'){
   const fast=number(x.fast,2,199,true),slow=number(x.slow,3,200,true);
   if(fast>=slow||!['ALIGNMENT','CROSS','PRICE_SLOPE'].includes(x.rule))throw Error('Revisá períodos y regla de EMA.');
   out.ema={enabled:true,fast,slow,rule:x.rule};
  }else if(key==='rsi'){
   const period=number(x.period,2,100,true),lower=number(x.lower,1,99),upper=number(x.upper,1,99);
   if(lower>=upper||!['MOMENTUM','REVERSION','CROSS'].includes(x.rule))throw Error('Revisá niveles y regla de RSI.');
   out.rsi={enabled:true,period,lower,upper,rule:x.rule};
  }else if(key==='stochastic'){
   const period=number(x.period,2,200,true),smooth=number(x.smooth,1,50,true),d=number(x.d,1,50,true),lower=number(x.lower,1,99),upper=number(x.upper,1,99);
   if(lower>=upper||!['MOMENTUM','REVERSION','CROSS'].includes(x.rule))throw Error('Revisá niveles y regla del Estocástico.');
   out.stochastic={enabled:true,period,smooth,d,lower,upper,rule:x.rule};
  }else if(key==='atr'){
   const period=number(x.period,2,200,true),minPercent=number(x.minPercent,0,100),maxPercent=number(x.maxPercent,0,100);
   if(minPercent>maxPercent||maxPercent===0)throw Error('Revisá el rango ATR % (máximo mayor que cero).');
   out.atr={enabled:true,period,minPercent,maxPercent};
  }else{
   const period=number(x.period,2,200,true),deviations=number(x.deviations,.1,5);
   if(!['BREAKOUT','REVERSION','REENTRY','EXPANSION','CONTRACTION'].includes(x.rule))throw Error('Regla de Bollinger inválida.');
   out.bollinger={enabled:true,period,deviations,rule:x.rule};
  }
 }
 return out;
}
function warmupMs(c){
 if(!enabled(c))return DAY;
 const f=c.technicalFilters,period=Math.max(f.ema?.enabled?f.ema.slow:0,f.rsi?.enabled?f.rsi.period+1:0,f.stochastic?.enabled?f.stochastic.period+f.stochastic.smooth+f.stochastic.d-2:0,f.atr?.enabled?f.atr.period+1:0,f.bollinger?.enabled?f.bollinger.period:0);
 // Five periods reduce seed sensitivity; round to UTC days for cached archives.
 return Math.max(1,Math.ceil((5*period+2)*f.timeframe/1440))*DAY;
}
function emaState(period){let count=0,sum=0,value=null;return close=>{if(++count<=period){sum+=close;if(count===period)value=sum/period;}else value+=(close-value)*2/(period+1);return value;};}
function rsiState(period){let last=null,count=0,gain=0,loss=0;return close=>{
 if(last===null){last=close;return null;}const change=close-last;last=close;count++;
 if(count<=period){gain+=Math.max(change,0);loss+=Math.max(-change,0);if(count<period)return null;if(count===period){gain/=period;loss/=period;}}
 else{gain=(gain*(period-1)+Math.max(change,0))/period;loss=(loss*(period-1)+Math.max(-change,0))/period;}
 return gain+loss===0?50:100*gain/(gain+loss);
};}
// Bounded rolling state: no full indicator series or future observations.
function smaState(period){const values=[];let index=0,sum=0;return value=>{if(values.length===period)sum-=values[index];values[index]=value;sum+=value;index=(index+1)%period;return values.length===period?sum/period:null;};}
function stochasticState(period,smooth,d){
 const highs=[],lows=[],kMean=smaState(smooth),dMean=smaState(d);let index=-1;
 return b=>{index++;
  while(highs.length&&highs[0].i<=index-period)highs.shift();while(lows.length&&lows[0].i<=index-period)lows.shift();
  while(highs.length&&highs.at(-1).v<=b.h)highs.pop();while(lows.length&&lows.at(-1).v>=b.l)lows.pop();
  highs.push({i:index,v:b.h});lows.push({i:index,v:b.l});if(index<period-1)return null;
  const range=highs[0].v-lows[0].v,raw=range===0?50:Math.max(0,Math.min(100,100*(b.c-lows[0].v)/range)),k=kMean(raw);
  if(k===null)return null;const value=dMean(k);return value===null?null:{k,d:value};
 };
}
function atrState(period){let previous=null,count=0,sum=0,value=null;return b=>{
 if(previous===null){previous=b.c;return null;}
 const tr=Math.max(b.h-b.l,Math.abs(b.h-previous),Math.abs(b.l-previous));previous=b.c;
 if(++count<=period){sum+=tr;if(count===period)value=sum/period;}else value=(value*(period-1)+tr)/period;
 return value;
};}
function bollingerState(period,deviations){
 const values=[];let index=0,anchor=null,sum=0,squares=0,count=0;
 return close=>{
  if(anchor===null)anchor=close;
  if(values.length===period){const old=values[index]-anchor;sum-=old;squares-=old*old;}
  values[index]=close;index=(index+1)%period;const delta=close-anchor;sum+=delta;squares+=delta*delta;
  // Rebase once per window to limit cancellation for very small or large prices.
  if(++count%period===0){anchor=close;sum=0;squares=0;for(const v of values){const x=v-anchor;sum+=x;squares+=x*x;}}
  if(values.length<period)return null;
  const meanDelta=sum/period,middle=anchor+meanDelta,sd=Math.sqrt(Math.max(0,squares/period-meanDelta*meanDelta));
  return {middle,upper:middle+deviations*sd,lower:middle-deviations*sd,width:middle>0?200*deviations*sd/middle:0};
 };
}
function technicalMask(rows,c){
 if(!enabled(c))return null;
 const f=c.technicalFilters,tf=f.timeframe,span=tf*MINUTE,mask=new Uint8Array(rows.length);
 const fast=f.ema.enabled?emaState(f.ema.fast):null,slow=f.ema.enabled?emaState(f.ema.slow):null,rsi=f.rsi.enabled?rsiState(f.rsi.period):null;
 const stochastic=f.stochastic?.enabled?stochasticState(f.stochastic.period,f.stochastic.smooth,f.stochastic.d):null;
 const atr=f.atr?.enabled?atrState(f.atr.period):null,bollinger=f.bollinger?.enabled?bollingerState(f.bollinger.period,f.bollinger.deviations):null;
 let bucket=null,count=0,first=0,high=0,low=0,previous=null,current=null;
 for(let i=0;i<rows.length;i++){
  const b=rows[i],start=Math.floor(b.t/span)*span;
  if(start!==bucket){bucket=start;count=0;first=b.t;high=b.h;low=b.l;}count++;high=Math.max(high,b.h);low=Math.min(low,b.l);
  const closed=b.t+MINUTE===start+span&&first===start&&count===tf;
  if(closed){previous=current;current={close:b.c,fast:fast?.(b.c)??null,slow:slow?.(b.c)??null,rsi:rsi?.(b.c)??null,stochastic:stochastic?.({h:high,l:low,c:b.c})??null,atr:atr?.({h:high,l:low,c:b.c})??null,bollinger:bollinger?.(b.c)??null};}
  if(!current)continue;
  let long=true,short=true;
  if(f.ema.enabled){
   if(current.fast===null||current.slow===null){long=false;short=false;}
   else if(f.ema.rule==='ALIGNMENT'){long=current.close>current.fast&&current.fast>current.slow;short=current.close<current.fast&&current.fast<current.slow;}
   else if(f.ema.rule==='PRICE_SLOPE'){long=previous?.fast!=null&&current.close>current.fast&&current.fast>previous.fast;short=previous?.fast!=null&&current.close<current.fast&&current.fast<previous.fast;}
   else{long=closed&&previous?.slow!=null&&previous.fast<=previous.slow&&current.fast>current.slow;short=closed&&previous?.slow!=null&&previous.fast>=previous.slow&&current.fast<current.slow;}
  }
  if(f.rsi.enabled){
   let up=false,down=false;const x=current.rsi,p=previous?.rsi;
   if(x!==null){
    if(f.rsi.rule==='MOMENTUM'){up=x>=f.rsi.upper;down=x<=f.rsi.lower;}
    else if(f.rsi.rule==='REVERSION'){up=x<=f.rsi.lower;down=x>=f.rsi.upper;}
    else{up=closed&&p!=null&&p<f.rsi.upper&&x>=f.rsi.upper;down=closed&&p!=null&&p>f.rsi.lower&&x<=f.rsi.lower;}
   }long=long&&up;short=short&&down;
  }
  if(f.stochastic?.enabled){
   const x=current.stochastic,p=previous?.stochastic;let up=false,down=false;
   if(x){
    if(f.stochastic.rule==='MOMENTUM'){up=x.k>=f.stochastic.upper&&x.k>x.d;down=x.k<=f.stochastic.lower&&x.k<x.d;}
    else if(f.stochastic.rule==='REVERSION'){up=x.k<=f.stochastic.lower;down=x.k>=f.stochastic.upper;}
    else{up=closed&&p!=null&&p.k<=p.d&&x.k>x.d;down=closed&&p!=null&&p.k>=p.d&&x.k<x.d;}
   }long=long&&up;short=short&&down;
  }
  if(f.atr?.enabled){const percent=100*current.atr/current.close,ok=current.atr!==null&&percent>=f.atr.minPercent&&percent<=f.atr.maxPercent;long=long&&ok;short=short&&ok;}
  if(f.bollinger?.enabled){
   const x=current.bollinger,p=previous?.bollinger;let up=false,down=false;
   if(x&&x.width>0){
    if(f.bollinger.rule==='BREAKOUT'){up=current.close>x.upper;down=current.close<x.lower;}
    else if(f.bollinger.rule==='REVERSION'){up=current.close<x.lower;down=current.close>x.upper;}
    else if(f.bollinger.rule==='REENTRY'){up=closed&&p!=null&&previous.close<p.lower&&current.close>=x.lower&&current.close<=x.upper;down=closed&&p!=null&&previous.close>p.upper&&current.close<=x.upper&&current.close>=x.lower;}
    else if(p){up=down=f.bollinger.rule==='EXPANSION'?x.width>p.width:x.width<p.width;}
   }long=long&&up;short=short&&down;
  }
  mask[i]=(long?1:0)|(short?2:0);
 }
 return mask;
}
module.exports={enabled,validateFilters,warmupMs,emaState,rsiState,stochasticState,atrState,bollingerState,technicalMask};
