const test=require('node:test'),assert=require('node:assert/strict');
const {validateComparison,compareStrategies}=require('./backtest-comparator');
const {validateConfig,DAY,MINUTE}=require('./backtest-engine');
const {searchRobust}=require('./backtest-search');
const config={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-05-01',mode:'BOTH',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30,capital:1000,budget:100,leverage:2,orders:3,step:2,factor:1.2,tp:1,sl:20,trailing:0,callback:.02,fee:.05,slippage:.03,maintenance:.5,minVolume:0,minPrice:0,moveMin:.3,moveMax:200,fastHours:2,slowHours:5,surge:1,cooldown:0};
const variants=['VOLATILITY_REVERSAL','VOLATILITY_CONTINUATION'].map(entryStrategy=>({entryStrategy,name:entryStrategy}));
const input={config,variants,maxDrawdown:20,search:{maxCandidates:8,ranges:{orders:{min:2,max:4,step:1}}}};
const c=validateConfig(config),rows=Array.from({length:(c.endTime-c.startTime+DAY)/MINUTE},(_,i)=>({t:c.startTime-DAY+i*MINUTE,o:100,h:100,l:100,c:100,v:1000}));
const metric=(net=20,drawdown=2)=>({net,equityNet:net,returnPercent:net/10,drawdown,trades:25,exhaustions:0,paths:[]});
const detail=config=>({config,runs:[],limitations:[]});
test('global winner frozen before one holdout; failure never opens another',async()=>{
 const calls=[];let finalNet=50;
 const execute=()=>compareStrategies(rows,[],input,()=>{},{detail,evaluate:(c,segment)=>{calls.push([c.entryStrategy,segment]);return metric(segment==='test'?finalNet:c.entryStrategy===variants[1].entryStrategy?30:20);}});
 const a=await execute();assert.equal(a.comparison.selectedVariantId,'2');assert.equal(a.comparison.passed,true);assert.equal(calls.filter(x=>x[1]==='test').length,1);assert.equal(calls.at(-1)[1],'test');
 calls.length=0;finalNet=-10;const b=await execute();assert.equal(b.comparison.selectedVariantId,'2');assert.equal(b.comparison.passed,false);assert.equal(calls.filter(x=>x[1]==='test').length,1);assert.equal(b.comparison.holdoutUsedForSelection,false);
});
test('drawdown is mandatory only in comparator, including stress and sensitivity',async()=>{
 let tests=0;const evaluate=(c,segment)=>{if(segment==='test')tests++;return metric(20,21);};
 const r=await compareStrategies(rows,[],input,()=>{},{evaluate,detail});assert.equal(r.comparison.passed,false);assert.equal(tests,0);assert.equal(r.comparison.selectedVariantId,null);
 const individual=await searchRobust(rows,[],config,input.search,()=>{},{evaluate,detail});assert.equal(individual.search.passed,true);
 const stress=await compareStrategies(rows,[],input,()=>{},{detail,evaluate:(c)=>metric(20,c.fee>config.fee?21:2)});assert.equal(stress.comparison.selectedVariantId,null);
});
test('4 variants each evaluate 600; snapshots and independent limits preserved',async()=>{
 const filters={version:1,timeframe:1,ema:{enabled:true,fast:2,slow:3,rule:'ALIGNMENT'}};
 const x={...input,search:{maxCandidates:600,ranges:{step:{min:.1,max:3,step:.1},tp:{min:.1,max:2,step:.1}}},variants:[...variants,...variants.map(v=>({...v,name:v.name+' EMA',filters}))]};
 const checkpoints=[];const r=await compareStrategies(rows,[],x,()=>{},{detail,evaluate:()=>metric(),checkpoint:r=>checkpoints.push(r)});
 assert.equal(r.comparison.tested,2400);assert.equal(r.comparison.planned,2400);assert.ok(r.comparison.ranking.every(v=>v.tested===600&&v.limit===600));assert.equal(checkpoints.length,4);assert.equal(checkpoints[0].comparison.completed,1);assert.equal(checkpoints[0].comparison.status,'RUNNING');
 filters.ema.fast=100;assert.equal(r.comparison.ranking.find(v=>v.filters.ema.enabled).filters.ema.fast,2);
 const validated=validateComparison({...input,variants:variants.map((v,i)=>({...v,maxCandidates:i?2048:2}))});assert.deepEqual(validated.variants.map(v=>v.search.maxCandidates),[2,2048]);
});
test('reject duplicates, invalid limits, invalid drawdown and legacy mode before running',()=>{
 for(const patch of [{maxDrawdown:0},{maxDrawdown:100},{variants:[variants[0],variants[0]]},{variants:[{...variants[0],maxCandidates:2049},variants[1]]},{config:{...config,signalMode:'LEGACY'}}])assert.throws(()=>validateComparison({...input,...patch}));
 assert.equal(validateComparison({...input,search:{...input.search,maxCandidates:undefined}}).variants[0].search.maxCandidates,1024);
});
test('real engine comparison without signals has no winner or invented holdout',async()=>{const r=await compareStrategies(rows,[],input);assert.equal(r.comparison.passed,false);assert.equal(r.comparison.test,undefined);assert.deepEqual(r.runs,[]);});

test('2048 is applied to each variant, not divided or capped at 256',async()=>{
 const r=await compareStrategies(rows,[],{...input,search:{maxCandidates:2048,ranges:{step:{min:.1,max:3,step:.1},tp:{min:1,max:10,step:.1}}}},()=>{},{detail,evaluate:()=>metric()});
 assert.equal(r.comparison.planned,4096);assert.equal(r.comparison.tested,4096);assert.ok(r.comparison.ranking.every(v=>v.tested===2048&&!v.generated.exhaustive));
});
test('neighbors exceeding comparator drawdown reject robustness',async()=>{
 const r=await compareStrategies(rows,[],input,()=>{},{detail,evaluate:c=>metric(c.orders===3?30:20,c.orders===3?2:25)});
 assert.equal(r.comparison.selectedVariantId,null);assert.ok(r.comparison.ranking.every(v=>v.neighborPassed===0));
});

test('independent EMA variants coexist, preserve snapshots and ignore volatility ranges',async()=>{
 const filters={version:1,timeframe:1,ema:{enabled:true,fast:2,slow:3,rule:'CROSS'}};
 const v={entryStrategy:'INDICATORS_EMA_CROSS',name:'EMA',filters};
 const r=await compareStrategies(rows,[],{...input,variants:[variants[0],v],search:{maxCandidates:2048,ranges:{orders:{min:2,max:4,step:1},moveMin:{min:1,max:2,step:.5}}}},()=>{},{detail,evaluate:()=>metric()});
 assert.equal(r.comparison.ranking.find(x=>x.name==='EMA').tested,3);assert.equal(r.comparison.tested,12);
 assert.throws(()=>validateComparison({...input,variants:[variants[0],{...v,filters:null}]}),/Cruce/);
});

test('comparator carries percentage sizing to every segment without carrying capital across variants',async()=>{
 const seen=[];await compareStrategies(rows,[],{...input,config:{...config,budgetMode:'PERCENT',budget:10}},()=>{},{detail,evaluate:(c,segment)=>{seen.push(c);return metric();}});
 assert.ok(seen.length>0);assert.ok(seen.every(c=>c.budgetMode==='PERCENT'&&c.budget===10&&c.capital===1000));
});
