const test=require('node:test'),assert=require('node:assert/strict');
const {emaState,rsiState,technicalMask,validateFilters,warmupMs}=require('./backtest-indicators');
const {validateConfig,signals,runBacktest,MINUTE,DAY}=require('./backtest-engine');
const base={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-01-03',entryStrategy:'VOLATILITY_CONTINUATION',strategyVersion:1,signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30,mode:'BOTH',capital:1000,budget:100,leverage:2,orders:3,step:.5,factor:1.8,tp:1,sl:5,trailing:.65,callback:.15,fee:.05,slippage:.03,maintenance:.5,minVolume:0,minPrice:0,moveMin:.3,moveMax:6,fastHours:2,slowHours:5,surge:80,cooldown:0};
const filters=(patch={})=>({version:1,timeframe:5,ema:{enabled:true,fast:10,slow:20,rule:'ALIGNMENT'},rsi:{enabled:true,period:14,lower:45,upper:55,rule:'MOMENTUM'},...patch});
const rows=Array.from({length:4320},(_,i)=>{const o=100+4*Math.sin((i-1)/70),c=100+4*Math.sin(i/70);return {t:Date.UTC(2025,0,1)+i*MINUTE,o,h:Math.max(o,c)+.1,l:Math.min(o,c)-.1,c,v:100000};});
test('EMA SMA seed and Wilder RSI have explicit numerical reference values',()=>{
 const ema=emaState(3);assert.deepEqual([1,2,3,4,5].map(ema),[null,null,2,3,4]);
 const rsi=rsiState(3),v=[1,2,3,2,4].map(rsi);assert.deepEqual(v.slice(0,3),[null,null,null]);assert.ok(Math.abs(v[3]-66.66666666666667)<1e-10);assert.ok(Math.abs(v[4]-83.33333333333333)<1e-10);
 assert.equal([1,1,1,1].map(rsiState(3)).at(-1),50);
});
test('disabled filters preserve both baseline signals and simulated results',()=>{
 const c=validateConfig(base),off=validateConfig({...base,technicalFilters:filters({ema:{enabled:false},rsi:{enabled:false}})});
 assert.deepEqual(signals(rows,off),signals(rows,c));assert.deepEqual(runBacktest(rows,[],off).runs,runBacktest(rows,[],c).runs);assert.equal(warmupMs(off),DAY);
});
test('higher timeframe uses only complete UTC candles and is causal',()=>{
 const c=validateConfig({...base,technicalFilters:filters()}),full=technicalMask(rows,c);
 for(const end of [1441,1444,1445,1487,2100])assert.deepEqual(technicalMask(rows.slice(0,end),c),full.slice(0,end));
 for(let i=1440;i<2000;i++)if((rows[i].t+MINUTE)%(5*MINUTE)!==0)assert.equal(full[i],full[i-1]);
 const mutated=rows.map((b,i)=>i<2000?b:{...b,c:999});assert.deepEqual(technicalMask(mutated,c).slice(0,2000),full.slice(0,2000));
 const sig=signals(rows,c);assert.ok(sig.some(Boolean));assert.ok(sig.filter(Boolean).length<signals(rows,validateConfig(base)).filter(Boolean).length);
});
test('technical conjunction never introduces a signal rejected by either enabled filter',()=>{
 const both=signals(rows,validateConfig({...base,technicalFilters:filters()})),ema=signals(rows,validateConfig({...base,technicalFilters:filters({rsi:{enabled:false}})})),rsi=signals(rows,validateConfig({...base,technicalFilters:filters({ema:{enabled:false}})}));
 both.forEach((s,i)=>{if(s){assert.deepEqual(s,ema[i]);assert.deepEqual(s,rsi[i]);}});
});
test('cross confirmations are not repeated inside the next incomplete candle',()=>{
 for(const key of ['ema','rsi']){
  const f=filters();f[key].rule='CROSS';f[key==='ema'?'rsi':'ema'].enabled=false;
  const mask=technicalMask(rows,validateConfig({...base,technicalFilters:f}));assert.ok(mask.some(Boolean));
  mask.forEach((value,i)=>{if(value)assert.equal((rows[i].t+MINUTE)%(5*MINUTE),0);});
 }
});
test('EMA 200 on hourly candles requires extended history and missing coverage fails',()=>{
 const c=validateConfig({...base,technicalFilters:filters({timeframe:60,ema:{enabled:true,fast:50,slow:200,rule:'ALIGNMENT'},rsi:{enabled:false}})});
 assert.equal(warmupMs(c),42*DAY);assert.throws(()=>runBacktest(rows,[],c),/cobertura/);
});
test('invalid filters fail before research starts, with no silent rule fallback',()=>{
 for(const f of [filters({version:2}),filters({timeframe:7}),filters({ema:{enabled:true,fast:50,slow:20,rule:'ALIGNMENT'}}),filters({rsi:{enabled:true,period:14,lower:60,upper:40,rule:'MOMENTUM'}}),filters({rsi:{enabled:true,period:14,lower:30,upper:70,rule:'unknown'}})])assert.throws(()=>validateFilters({...base,technicalFilters:f}));
});

test('enabled filters retain next-minute entry timing and LONG/SHORT selection',()=>{
 for(const mode of ['LONG','SHORT']){
  const c=validateConfig({...base,mode,technicalFilters:filters()}),sig=signals(rows,c),result=runBacktest(rows,[],c);
  assert.ok(result.runs.every(r=>r.metrics.trades>0));
  for(const r of result.runs)for(const t of r.trades){assert.equal(t.side,mode);const i=(t.openedAt-rows[0].t)/MINUTE;assert.equal(sig[i-1]?.side,mode);}
 }
});

const {stochasticState,atrState,bollingerState}=require('./backtest-indicators');
const stage3={stochastic:{enabled:true,period:14,smooth:3,d:3,lower:20,upper:80,rule:'REVERSION'},atr:{enabled:true,period:14,minPercent:.01,maxPercent:5},bollinger:{enabled:true,period:20,deviations:1.5,rule:'BREAKOUT'}};
const only=(key,patch={})=>filters({ema:{enabled:false},rsi:{enabled:false},[key]:{...stage3[key],...patch}});
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test('ATR includes price gaps and uses Wilder seed and smoothing',()=>{
 const atr=atrState(3),bars=[{h:11,l:9,c:10},{h:13,l:12,c:12},{h:12,l:10,c:11},{h:11,l:8,c:9},{h:15,l:14,c:14}];
 const a=bars.map(atr);assert.deepEqual(a.slice(0,3),[null,null,null]);approx(a[3],8/3);approx(a[4],34/9);
});
test('Stochastic smooths raw K and D and defines a flat range as 50',()=>{
 const calculate=stochasticState(3,2,2),bars=[2,4,6,8,4,2].map(c=>({h:10,l:0,c})),v=bars.map(calculate);
 assert.deepEqual(v.slice(0,4),[null,null,null,null]);approx(v[4].k,60);approx(v[4].d,65);approx(v[5].k,30);approx(v[5].d,45);
 const flat=stochasticState(2,1,1);flat({h:1,l:1,c:1});assert.deepEqual(flat({h:1,l:1,c:1}),{k:50,d:50});
});
test('Bollinger uses population deviation and matches direct calculation across rolling windows and price scales',()=>{
 for(const scale of [1e-8,1,1e8]){
  const calculate=bollingerState(20,2),values=Array.from({length:2000},(_,i)=>scale*(100+Math.sin(i/3)));
  values.forEach((v,i)=>{const actual=calculate(v);if(i<19){assert.equal(actual,null);return;}
   const window=values.slice(i-19,i+1),mean=window.reduce((s,x)=>s+x,0)/20,sd=Math.sqrt(window.reduce((s,x)=>s+(x-mean)**2,0)/20);
   for(const [key,expected] of Object.entries({middle:mean,upper:mean+2*sd,lower:mean-2*sd}))assert.ok(Math.abs(actual[key]-expected)<scale*1e-10);
  });
 }
 const flat=bollingerState(2,2);flat(10);assert.deepEqual(flat(10),{middle:10,upper:10,lower:10,width:0});
});
test('new filters disabled preserve all existing baseline and EMA/RSI behavior',()=>{
 for(const f of [filters(),filters({ema:{enabled:false},rsi:{enabled:false}})]){
  const old=validateConfig({...base,technicalFilters:f}),next=validateConfig({...base,technicalFilters:{...f,...Object.fromEntries(Object.keys(stage3).map(k=>[k,{enabled:false}]))}});
  assert.deepEqual(signals(rows,next),signals(rows,old));assert.deepEqual(runBacktest(rows,[],next).runs,runBacktest(rows,[],old).runs);
 }
});
test('each stage 3 rule is causal, non-vacuous and never creates a new volatility signal',()=>{
 const rules={stochastic:['REVERSION','MOMENTUM','CROSS'],atr:[null],bollinger:['BREAKOUT','REVERSION','REENTRY','EXPANSION','CONTRACTION']};
 for(const [key,list] of Object.entries(rules))for(const rule of list){
  const c=validateConfig({...base,technicalFilters:only(key,rule?{rule}:{})}),full=technicalMask(rows,c);
  assert.ok(full.some(Boolean),`${key}/${rule} must have confirmations`);
  for(const end of [1441,1444,1445,1587,2300])assert.deepEqual(technicalMask(rows.slice(0,end),c),full.slice(0,end));
  const mutated=rows.map((b,i)=>i<2000?b:{...b,h:999,l:1,c:900});assert.deepEqual(technicalMask(mutated,c).slice(0,2000),full.slice(0,2000));
  if(['CROSS','REENTRY'].includes(rule))full.forEach((value,i)=>{if(value)assert.equal((rows[i].t+MINUTE)%(5*MINUTE),0);});
  const original=signals(rows,validateConfig(base));signals(rows,c).forEach((s,i)=>{if(s)assert.deepEqual(s,original[i]);});
 }
});
test('ATR thresholds use percentage of price and do not affect simulated exits or grid settings',()=>{
 const config=validateConfig({...base,technicalFilters:only('atr',{minPercent:0,maxPercent:100})});
 const a=runBacktest(rows,[],config),b=runBacktest(rows,[],base);assert.deepEqual(a.runs,b.runs);
 const reject=validateConfig({...base,technicalFilters:only('atr',{minPercent:99,maxPercent:100})});assert.ok(!signals(rows,reject).some(Boolean));
});
test('hourly aggregation uses full high/low not just final minute, with exact ATR gate',()=>{
 const bars=Array.from({length:15},(_,i)=>({t:i*MINUTE,o:100,c:100,h:i===5?120:101,l:99,v:1}));
 const c=validateConfig({...base,technicalFilters:only('atr',{period:2,minPercent:11.5,maxPercent:11.5})});
 const mask=technicalMask(bars,c);assert.equal(mask[13],0);assert.equal(mask[14],3); // TR 21 then 2 => ATR 11.5 / 100
});
test('new filter invalid settings are rejected and warming includes slow stochastic and ATR',()=>{
 const invalid=[only('stochastic',{smooth:0}),only('stochastic',{lower:80,upper:20}),only('stochastic',{d:1.5}),only('atr',{minPercent:2,maxPercent:1}),only('atr',{period:201}),only('bollinger',{deviations:0}),only('bollinger',{rule:'UNKNOWN'})];
 invalid.forEach(f=>assert.throws(()=>validateConfig({...base,technicalFilters:f})));
 const c=validateConfig({...base,technicalFilters:{...only('stochastic',{period:200,smooth:50,d:50}),timeframe:60}});assert.equal(warmupMs(c),63*DAY);
});

test('rolling stochastic matches direct high-low and simple-average reference on oscillating data',()=>{
 const state=stochasticState(14,3,3),raw=[],ks=[];
 rows.slice(0,700).forEach((b,i)=>{const actual=state(b);if(i<13){assert.equal(actual,null);return;}
  const window=rows.slice(i-13,i+1),high=Math.max(...window.map(x=>x.h)),low=Math.min(...window.map(x=>x.l));raw.push(100*(b.c-low)/(high-low));
  if(raw.length<3){assert.equal(actual,null);return;}const k=raw.slice(-3).reduce((s,x)=>s+x,0)/3;ks.push(k);
  if(ks.length<3){assert.equal(actual,null);return;}approx(actual.k,k);approx(actual.d,ks.slice(-3).reduce((s,x)=>s+x,0)/3);
 });
});
test('all enabled confirmations combine by intersection, leaving the original signal side intact',()=>{
 const all=validateConfig({...base,technicalFilters:filters(stage3)}),mask=technicalMask(rows,all);
 const individuals=['ema','rsi',...Object.keys(stage3)].map(key=>technicalMask(rows,validateConfig({...base,technicalFilters:{...filters({ema:{enabled:false},rsi:{enabled:false}}),[key]:all.technicalFilters[key]}})));
 mask.forEach((v,i)=>assert.equal(v,individuals.reduce((bits,x)=>bits&x[i],3)));
});
