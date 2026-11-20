const {warmupMs}=require('./backtest-indicators');
const {validateConfig,validateCandles,signals,simulate,runBacktest,DAY}=require('./backtest-engine');
const RANGES={windowMinutes:[1,1440,true],orders:[1,12,true],step:[.1,20],factor:[1,3],tp:[0,100],sl:[.1,90],trailing:[0,30],callback:[.01,10],minVolume:[0,1e12],minPrice:[0,1e6],moveMin:[.01,100],moveMax:[.01,200],fastHours:[.5,24],slowHours:[1,24],surge:[.1,1000],cooldown:[0,1440]};
const date=t=>new Date(t).toISOString().slice(0,10);
function validateSearch(base,input){
 const config=validateConfig(base),s=input||{},ranges={};
 const count=Number(s.maxCandidates??1024),minTrades=20,maxDrawdown=20;
 if(!Number.isInteger(count)||count<2||count>2048)throw Error('Búsqueda: elegí 2–2048 combinaciones.');
 if((config.endTime-config.startTime)/DAY<120)throw Error('La búsqueda necesita al menos 120 días para separar ajuste, validación y prueba final.');
 for(const [key,r] of Object.entries(s.ranges||{})){
  if(config.entryStrategy==='INDICATORS_EMA_CROSS'&&['moveMin','windowMinutes','moveMax','surge','fastHours','slowHours'].includes(key))continue;
  if(key==='maxHours')continue; // Ignore duration ranges in older saved drafts.
  if(!RANGES[key])throw Error('Parámetro de búsqueda no permitido: '+key);
  if(key==='slowHours'&&config.mode==='FAST')continue;
  if(['WINDOW_CHANGE','DIRECTIONAL_WINDOW'].includes(config.signalMode)&&['surge','moveMax'].includes(key))continue;
  if(config.signalMode==='DIRECTIONAL_WINDOW'&&['fastHours','slowHours'].includes(key))continue;
  const [low,high,integer]=RANGES[key],a=Number(r.min),b=r.max===undefined||r.max===null||r.max===''?a:Number(r.max),step=a===b?1:Number(r.step);
  if((r.min===undefined||r.min===''||r.min===null)||![a,b,step].every(Number.isFinite)||a<low||b>high||a>b||step<=0||(integer&&![a,b,step].every(Number.isInteger)))throw Error('Rango inválido: '+key);
  const n=Math.floor((b-a)/step+1e-8)+1;
  if(n>101)throw Error('Máximo 101 valores por parámetro: '+key);
  const values=Array.from({length:n},(_,i)=>Number((a+i*step).toFixed(8)));
  if(['fastHours','slowHours'].includes(key)&&values.some(v=>Math.abs(v*60-Math.round(v*60))>1e-7))throw Error('Las ventanas deben representar minutos enteros.');
  ranges[key]={min:a,max:b,step,values};
 }
 if((ranges.orders?.values||[config.orders]).every(v=>v===1)){delete ranges.step;delete ranges.factor;}
 if((ranges.trailing?.values||[config.trailing]).every(v=>v===0))delete ranges.callback;
 if(!Object.values(ranges).some(r=>r.values.length>1))throw Error('Activá al menos un rango con dos valores distintos.');
 const combinations=Object.values(ranges).reduce((n,r)=>n*r.values.length,1);
 if(!Number.isSafeInteger(combinations)||combinations>1e12)throw Error('Demasiadas combinaciones posibles: reducí los rangos.');
 return {ranges,maxCandidates:s.autoLimit===true?Math.max(2,Math.min(count,combinations)):count,autoLimit:s.autoLimit===true,evaluationPolicy:'PROFIT_WITH_WARNINGS',minTrades,maxDrawdown,combinations,seed:20261027};
}
function splitPeriods(c){
 const days=(c.endTime-c.startTime)/DAY,a=c.startTime+Math.floor(days*.5)*DAY,b=c.startTime+Math.floor(days*.75)*DAY;
 return {train:{start:c.start,end:date(a-DAY)},validation:{start:date(a),end:date(b-DAY)},test:{start:date(b),end:c.end}};
}
function canonical(c){const out={...c};if(c.orders===1){out.step=.5;out.factor=1;}if(c.trailing===0)out.callback=.02;if(c.mode==='FAST')out.slowHours=5;return out;}
function candidates(base,s){
 const entries=Object.entries(s.ranges),limit=Math.min(s.combinations,s.maxCandidates),indices=new Set();let seed=s.seed>>>0;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 if(s.combinations<=limit)for(let i=0;i<s.combinations;i++)indices.add(i);
 else {indices.add(0);indices.add(s.combinations-1);while(indices.size<limit)indices.add(Math.floor(random()*s.combinations));}
 const configs=[],seen=new Set();let invalid=0,duplicates=0;
 for(let index of indices){const c={...base};for(const [key,r] of entries){c[key]=r.values[index%r.values.length];index=Math.floor(index/r.values.length);}
  try{const valid=canonical(validateConfig(c)),key=JSON.stringify(valid);if(seen.has(key)){duplicates++;continue;}seen.add(key);configs.push(valid);}catch{invalid++;}
 }
 return {configs,invalid,duplicates,sampled:indices.size,exhaustive:indices.size===s.combinations};
}
function summary(runs){
 const metrics=runs.map(r=>r.metrics);
 return {net:Math.min(...metrics.map(m=>m.net)),equityNet:Math.min(...metrics.map(m=>m.totalNet??m.net)),openPositions:Math.max(...metrics.map(m=>m.openPositions||0)),returnPercent:Math.min(...metrics.map(m=>m.returnPercent)),drawdown:Math.max(...metrics.map(m=>m.maxDrawdownPercent)),trades:Math.min(...metrics.map(m=>m.trades)),exhaustions:Math.max(...metrics.map(m=>m.marginExhaustions)),paths:runs.map(r=>({scenario:r.scenario,...r.metrics}))};
}
function qualifies(s,settings){return s.net>0&&(s.equityNet??s.net)>0&&s.exhaustions===0&&s.drawdown<100;}
function score(s){return s.returnPercent-.5*s.drawdown;}
function neighbors(c,settings){
 const out=[],seen=new Set();
 for(const [key,r] of Object.entries(settings.ranges)){
  if((c.orders===1&&['step','factor'].includes(key))||(c.trailing===0&&key==='callback'))continue;
  const i=r.values.indexOf(c[key]);for(const j of [i-1,i+1]){
   if(i<0||j<0||j>=r.values.length)continue;
   try{const n=canonical(validateConfig({...c,[key]:r.values[j]})),id=JSON.stringify(n);if(id!==JSON.stringify(c)&&!seen.has(id)){seen.add(id);out.push(n);}}catch{}
  }
 }
 return out;
}
async function searchRobust(rows,funding,input,searchInput,report=()=>{},hooks={}){
 const passes=hooks.qualifies||qualifies;
 const base=validateConfig(input),settings=validateSearch(base,searchInput),periods=splitPeriods(base);
 validateCandles(rows,base.startTime-warmupMs(base),base.endTime);
 const generated=candidates(base,settings);if(!generated.configs.length)throw Error('Ninguna combinación cumple las reglas del grid, SL y trailing. Revisá los límites.');
 const regimes=base.mode==='COMPARE'?['FAST','SLOW']:[base.mode],ranked=[];
 // Views retain candle objects without copying the three-year data set. Each
 // segment starts flat, with its own preceding 24h signal warmup and capital.
 const views={};for(const [name,p] of Object.entries(periods)){const c=validateConfig({...base,...p});const start=Math.max(0,Math.round((c.startTime-warmupMs(c)-rows[0].t)/60000)),end=Math.round((c.endTime-rows[0].t)/60000);views[name]={rows:rows.slice(start,end),funding:funding.filter(f=>f.time>=c.startTime&&f.time<c.endTime),period:p};}
 let cachedKey='',cachedSignals;
 const evaluate=async(c,segment)=>{
  if(hooks.evaluate)return hooks.evaluate(c,segment,periods[segment]);
  const v=views[segment],cfg=validateConfig({...c,...v.period,fee:Math.min(1,c.fee),slippage:Math.min(2,c.slippage)});cfg.fee=c.fee;cfg.slippage=c.slippage;
  const key=JSON.stringify([segment,c.entryStrategy,c.strategyVersion,c.technicalFilters,c.signalMode,c.windowMinutes,c.mode,c.minVolume,c.minPrice,c.moveMin,c.moveMax,c.fastHours,c.slowHours,c.surge]);
  if(key!==cachedKey){cachedSignals=signals(v.rows,cfg);cachedKey=key;}
  const runs=['OHLC','OLHC'].map(s=>simulate(v.rows,v.funding,cfg,c.mode,s,cachedSignals,{collect:false}));
  return summary(runs);
 };
 const unique=new Map();for(const config of generated.configs)for(const mode of regimes){const c=canonical({...config,mode});unique.set(JSON.stringify(c),c);}
 let done=0;const total=unique.size;
 for(const c of unique.values()){
  const mode=c.mode,train=await evaluate(c,'train');ranked.push({id:++done,config:c,train});
  report(`Ajuste ${done}/${total} · ${mode==='FAST'?'Rápido':mode==='SLOW'?'Lento':mode==='BOTH'?'LONG / SHORT':mode} · quedan validación y prueba final`,{phase:'Evaluación de combinaciones',determinate:true,completed:done,total});
 }
 ranked.sort((a,b)=>Number(passes(b.train,settings))-Number(passes(a.train,settings))||score(b.train)-score(a.train)||a.id-b.id);
 // Training chooses a bounded shortlist; no test/holdout observation is used
 // for ranking. The final candidate is frozen before the test is opened.
 const finalists=ranked.slice(0,5);
 for(let i=0;i<finalists.length;i++){const f=finalists[i];report(`Validación ${i+1}/${finalists.length}`,{phase:'Validación',determinate:false});f.validation=await evaluate(f.config,'validation');f.validationPassed=passes(f.train,settings)&&passes(f.validation,settings);}
 const selected=[...finalists].sort((a,b)=>Number(b.validationPassed)-Number(a.validationPassed)||score(b.validation)-score(a.validation)||a.id-b.id)[0];
 const near=neighbors(selected.config,settings),neighborResults=[];
 for(let i=0;i<near.length;i++){report(`Sensibilidad: vecino ${i+1}/${near.length}`,{phase:'Sensibilidad y costos',determinate:false});neighborResults.push({config:near[i],validation:await evaluate(near[i],'validation')});}
 const neighborPassed=neighborResults.filter(n=>passes(n.validation,settings)).length;
 report('Validando con el doble de comisión y deslizamiento…',{phase:'Sensibilidad y costos',determinate:false});
 const stress=await evaluate({...selected.config,fee:selected.config.fee*2,slippage:selected.config.slippage*2},'validation');
 if(hooks.prepareOnly)return {base,settings,periods,generated:{...generated,configs:undefined},tested:total,ranking:ranked,selected,neighbors:neighborResults,neighborPassed,stress,eligible:selected.validationPassed&&near.length>0&&neighborPassed/near.length>=.6&&passes(stress,settings),evaluate,detail:()=>hooks.detail?hooks.detail(validateConfig({...selected.config,...periods.test})):runBacktest(views.test.rows,views.test.funding,validateConfig({...selected.config,...periods.test}))};
 report('Prueba final reservada: configuración congelada…',{phase:'Prueba final',determinate:false});
 const test=await evaluate(selected.config,'test');
 const passed=selected.validationPassed&&near.length>0&&neighborPassed/near.length>=.6&&passes(stress,settings)&&passes(test,settings);
 const warnings=[];
 for(const [label,m] of [['Ajuste',selected.train],['Validación',selected.validation],['Costos duplicados',stress],['Prueba final',test]])if(m.openPositions)warnings.push(`${label}: hay una posición abierta al final; no cuenta como cierre ni acierto. El patrimonio incluye su valoración flotante.`);
 for(const [label,m] of [['Ajuste',selected.train],['Validación',selected.validation],['Costos duplicados',stress],['Prueba final',test]]){if(m.trades<settings.minTrades)warnings.push(`${label}: ${m.trades} cierres; poca evidencia (referencia: ${settings.minTrades}).`);if(m.drawdown>settings.maxDrawdown)warnings.push(`${label}: caída de ${m.drawdown.toFixed(2)}%; retroceso elevado (referencia: ${settings.maxDrawdown}%).`);}
 const reasons=[];
 if(!selected.validationPassed)reasons.push('No superó ajuste y validación con ganancia neta y margen suficiente.');
 if(!near.length||neighborPassed/near.length<.6)reasons.push('Menos del 60% de vecinos válidos superó la validación, o no hubo vecinos válidos.');
 if(!passes(stress,settings))reasons.push('No superó la validación con costos duplicados.');
 if(!passes(test,settings))reasons.push('No superó la prueba final reservada.');
 const finalConfig=validateConfig({...selected.config,...periods.test});
 const result=hooks.detail?await hooks.detail(finalConfig):runBacktest(views.test.rows,views.test.funding,finalConfig);
 result.kind='ROBUST_SEARCH';result.search={version:3,baseConfig:base,settings,periods,generated:{...generated,configs:undefined},tested:total,ranking:ranked,selectedId:selected.id,neighbors:neighborResults,neighborPassed,stress,test,passed,reasons,warnings,objective:'Menor retorno de OHLC/OLHC menos la mitad de la mayor caída porcentual. Selección sin consultar la prueba final.',holdoutUsedForSelection:false};
 result.limitations=['Búsqueda exploratoria: pasar estos controles no garantiza rentabilidad ni estima probabilidad futura.','División cronológica 50/25/25; posiciones reiniciadas en cada tramo. No es walk-forward continuo.','Repetir búsquedas mirando la prueba final convierte ese período en datos de ajuste. Validar después con datos nuevos.',...(result.limitations||[]).filter(t=>!t.startsWith('No es optimización'))];
 return result;
}
module.exports={validateSearch,splitPeriods,candidates,summary,qualifies,neighbors,score,searchRobust};
