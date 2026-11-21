const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createBacktestService}=require('./backtest-service');
const base={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-01-02',mode:'COMPARE',capital:1000,budget:100,leverage:2,orders:3,step:2,factor:1.8,tp:1,sl:20,trailing:0,callback:.02,maxHours:24,fee:0,slippage:0,maintenance:.5,minVolume:0,minPrice:0,moveMin:4,moveMax:6,fastHours:2,slowHours:5,surge:80,cooldown:0};
function setup(fetchImpl){const values=new Map(),workers=[];class FakeWorker extends EventEmitter{constructor(file,options){super();this.options=options;workers.push(this);}async terminate(){this.terminated=true;return 0;}}const store={get:(k,d)=>values.has(k)?values.get(k):d,set:(k,v)=>values.set(k,v)};return {service:createBacktestService({directory:'.verify-backtest',store,WorkerImpl:FakeWorker,fetchImpl}),workers,values};}
test('only one worker runs; cancel ignores late result and allows another run',async()=>{const {service:s,workers:w}=setup();s.start(base);assert.throws(()=>s.start(base),/curso/);assert.deepEqual(w[0].options.env,{});await s.cancel();assert.equal(s.state().status,'CANCELED');s.start(base);w[0].emit('message',{type:'result',result:{config:base}});assert.equal(s.state().status,'RUNNING');assert.equal(s.results().length,0);w[1].emit('message',{type:'result',result:{config:base,createdAt:1}});assert.equal(s.state().status,'DONE');assert.equal(s.result(s.state().resultId).config.symbol,'BTCUSDT');});
test('failed workers release lock and expose failure',()=>{const {service:s,workers:w}=setup();s.start(base);w[0].emit('error',Error('failure'));assert.equal(s.state().status,'ERROR');s.start(base);w[1].emit('exit',1);assert.equal(s.state().status,'ERROR');s.start(base);w[2].emit('message',{type:'error',message:'Historical gap'});assert.equal(s.state().message,'Historical gap');});
test('same pair can have distinct research profiles and deleting one preserves results',()=>{const {service:s}=setup();const a=s.saveProfile({name:'Rapido',config:base}),b=s.saveProfile({name:'Lento',config:{...base,mode:'SLOW'}});assert.notEqual(a.id,b.id);assert.equal(s.profiles().length,2);s.saveProfile({id:a.id,name:'Rapido editado',config:base});assert.equal(s.profiles().length,2);s.deleteProfile(a.id);assert.deepEqual(s.profiles().map(p=>p.id),[b.id]);});
test('result retention is bounded to last eight completed runs',()=>{const {service:s,workers:w}=setup();let first;for(let i=0;i<10;i++){const job=s.start(base);if(!i)first=job.id;w.at(-1).emit('message',{type:'result',result:{config:base,createdAt:i}});}assert.equal(s.results().length,8);assert.throws(()=>s.result(first),/disponible/);});
test('catalog excludes inactive/non USDT contracts and caches public calls',async()=>{let calls=0;const symbol=(s,extra={})=>({symbol:s,status:'TRADING',contractType:'PERPETUAL',quoteAsset:'USDT',marginAsset:'USDT',...extra});const {service:s}=setup(async url=>{calls++;return {ok:true,json:async()=>url.endsWith('exchangeInfo')?{symbols:[symbol('BTCUSDT'),symbol('BADUSDT',{status:'SETTLING'}),symbol('ZZUSDT')]}:[{symbol:'ZZUSDT',quoteVolume:'123'}]};});const [a,b]=await Promise.all([s.catalog(),s.catalog()]);assert.equal(calls,2);assert.deepEqual(a.symbols.map(s=>s.symbol),['BTCUSDT','ZZUSDT']);assert.equal(a,b);await s.catalog();assert.equal(calls,2);});
test('optimizer validates ranges before launching, shares lock and persists search result',async()=>{
 const {service:s,workers:w}=setup(),config={...base,start:'2024-01-01',end:'2024-12-31'},search={maxCandidates:4,minTrades:20,maxDrawdown:20,ranges:{orders:{min:2,max:4,step:1}}};
 assert.throws(()=>s.optimize({config,search:{...search,maxCandidates:2049}}));assert.equal(w.length,0);
 s.optimize({config,search});assert.equal(w[0].options.workerData.search.maxCandidates,4);assert.throws(()=>s.start(base),/curso/);
 w[0].emit('message',{type:'progress',message:'Ajuste 1/4'});assert.equal(s.state().message,'Ajuste 1/4');
 w[0].emit('message',{type:'result',result:{config,kind:'ROBUST_SEARCH',search:{passed:false}}});
 assert.equal(s.results()[0].kind,'ROBUST_SEARCH');assert.match(s.state().message,/ningún/);
 s.optimize({config,search});await s.cancel();assert.equal(w[1].terminated,true);
});

test('deleting a result changes only that result, retaining other results and profiles',()=>{
 const {service:s,workers:w,values}=setup();const profile=s.saveProfile({name:'Keep',config:base});
 const a=s.start(base);w.at(-1).emit('message',{type:'result',result:{config:base,createdAt:1}});
 const b=s.start(base);w.at(-1).emit('message',{type:'result',result:{config:base,createdAt:2}});
 assert.throws(()=>s.deleteResult(null),/inválido/);assert.throws(()=>s.deleteResult('missing'),/disponible/);
 s.deleteResult(b.id);assert.equal(s.state().status,'IDLE');assert.deepEqual(s.results().map(x=>x.id),[a.id]);assert.deepEqual(s.profiles(),[profile]);
 assert.deepEqual([...values.keys()].sort(),['profiles','results']);assert.throws(()=>s.result(b.id),/disponible/);
 s.start(base);s.deleteResult(a.id);assert.equal(s.state().status,'RUNNING');w.at(-1).emit('message',{type:'result',result:{config:base,createdAt:3}});assert.equal(s.results().length,1);
});

test('technical deadline terminates worker and never stores late result',async()=>{
 const values=new Map();let w;class FakeWorker extends EventEmitter{constructor(){super();w=this;}async terminate(){this.terminated=true;this.emit('exit',1);return 1;}}
 const s=createBacktestService({directory:'.verify-backtest',store:{get:(k,d)=>values.get(k)||d,set:(k,v)=>values.set(k,v)},WorkerImpl:FakeWorker,maxRunMs:10});
 s.start(base);await new Promise(r=>setTimeout(r,35));assert.equal(w.terminated,true);assert.equal(s.state().status,'ERROR');assert.match(s.state().message,/2 horas/);w.emit('message',{type:'result',result:{config:base}});assert.equal(s.results().length,0);
});
test('cancel interrupts a busy real worker and retains memory cap for expanded search',async()=>{
 const {Worker}=require('node:worker_threads');let options;
 class BusyWorker extends Worker{constructor(file,o){options=o;super('while(true){Math.sqrt(Math.random())}',{eval:true,resourceLimits:o.resourceLimits});}}
 const s=createBacktestService({directory:'.verify-backtest',store:{get:(k,d)=>d,set:()=>{}},WorkerImpl:BusyWorker});
 s.optimize({config:{...base,start:'2024-01-01',end:'2024-12-31'},search:{maxCandidates:2048,ranges:{factor:{min:1,max:2,step:.01},tp:{min:1,max:11,step:.1}}}});
 assert.equal(options.resourceLimits.maxOldGenerationSizeMb,768);const start=Date.now();await s.cancel();assert.ok(Date.now()-start<5000);assert.equal(s.state().status,'CANCELED');
});

test('continuation is retained by profiles and worker results without rewriting historical records',()=>{
 const {service:s,workers:w,values}=setup(),old={id:'old',config:{...base},createdAt:1};values.set('results',[old]);const before=JSON.stringify(old);
 const config={...base,signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,entryStrategy:'VOLATILITY_CONTINUATION',strategyVersion:1};
 const profile=s.saveProfile({name:'Continuación',config});assert.equal(profile.config.entryStrategy,config.entryStrategy);s.start(profile.config);assert.equal(w[0].options.workerData.config.entryStrategy,config.entryStrategy);
 w[0].emit('message',{type:'result',result:{config:profile.config,createdAt:2}});assert.equal(s.results()[0].entryStrategy,config.entryStrategy);assert.equal(JSON.stringify(s.result('old')),before);assert.equal(s.results()[1].strategyVersion,undefined);
 assert.equal(s.recommend,undefined);
});


test('stage 3 filters persist in profiles and reach manual and robust workers unchanged',async()=>{
 const {service:s,workers:w}=setup(),technicalFilters={version:1,timeframe:15,ema:{enabled:false},rsi:{enabled:false},stochastic:{enabled:true,period:14,smooth:3,d:3,lower:20,upper:80,rule:'REVERSION'},atr:{enabled:true,period:14,minPercent:.25,maxPercent:3},bollinger:{enabled:true,period:20,deviations:2,rule:'REENTRY'}};
 const config={...base,start:'2024-01-01',end:'2024-12-31',signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,technicalFilters};
 const profile=s.saveProfile({name:'Stage3',config});assert.deepEqual(profile.config.technicalFilters,technicalFilters);
 s.start(profile.config);assert.deepEqual(w.at(-1).options.workerData.config.technicalFilters,technicalFilters);await s.cancel();
 s.optimize({config:profile.config,search:{maxCandidates:2,ranges:{orders:{min:2,max:3,step:1}}}});assert.deepEqual(w.at(-1).options.workerData.config.technicalFilters,technicalFilters);await s.cancel();
});

const presetInput={name:'Rápido',filters:{version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'},rsi:{enabled:false,period:7,lower:40,upper:60,rule:'MOMENTUM'}}};
test('indicator presets retain dormant parameters and snapshot only technical settings',()=>{
 const {service:s,values}=setup();values.set('results',[{id:'old',config:base}]);values.set('profiles',[{id:'profile',config:base}]);
 const input=structuredClone({...presetInput,capital:999,symbol:'ETHUSDT'}),p=s.saveIndicatorPreset(input);
 assert.deepEqual(Object.keys(p).sort(),['createdAt','filters','id','name','version']);assert.deepEqual(p.filters,presetInput.filters);
 input.filters.ema.fast=8;p.filters.rsi.period=88;
 assert.equal(s.indicatorPreset(p.id).filters.ema.fast,3);assert.equal(s.indicatorPreset(p.id).filters.rsi.period,7);
 const listed=s.indicatorPresets();listed[0].name='Changed';assert.equal(s.indicatorPresets()[0].name,'Rápido');
 s.deleteIndicatorPreset(p.id);assert.equal(s.indicatorPresets().length,0);assert.equal(values.get('results')[0].id,'old');assert.equal(values.get('profiles')[0].id,'profile');
 assert.throws(()=>s.indicatorPreset(p.id),/disponible/);
});
test('duplicate names, invalid parameters and full storage cannot overwrite presets',()=>{
 const {service:s,values}=setup();s.saveIndicatorPreset(presetInput);const before=JSON.stringify(values.get('indicatorPresets'));
 for(const input of [{...presetInput,name:' rápido '},{...presetInput,name:' '},{...presetInput,name:'Broken',filters:{...presetInput.filters,capital:100}},{...presetInput,name:'Broken',filters:{...presetInput.filters,ema:{enabled:false,fast:9,slow:3,rule:'CROSS'}}}])assert.throws(()=>s.saveIndicatorPreset(input));
 assert.equal(JSON.stringify(values.get('indicatorPresets')),before);
 values.set('indicatorPresets',Array.from({length:100},(_,i)=>({id:String(i),name:String(i)})));assert.throws(()=>s.saveIndicatorPreset(presetInput),/100/);
});
test('preset persistence failures propagate without changing profiles or existing results',()=>{
 const s=createBacktestService({directory:'.verify-backtest',store:{get:(k,d)=>d,set:()=>{throw Error('Disk full');}}});
 assert.throws(()=>s.saveIndicatorPreset(presetInput),/Disk full/);assert.deepEqual(s.indicatorPresets(),[]);
});

test('comparator keeps per-variant limits, snapshots presets and saves incomplete cancellations',async()=>{
 const {service:s,workers:w,values}=setup();const config={...base,end:'2025-05-01',mode:'BOTH',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30};
 const input={config,maxDrawdown:15,search:{maxCandidates:1024,ranges:{orders:{min:2,max:4,step:1}}},variants:['VOLATILITY_REVERSAL','VOLATILITY_CONTINUATION'].map(entryStrategy=>({entryStrategy,maxCandidates:2048}))};
 s.compare(input);assert.equal(w[0].options.workerData.comparison.variants[0].maxCandidates,2048);input.variants[0].maxCandidates=2;assert.equal(w[0].options.workerData.comparison.variants[0].maxCandidates,2048);assert.throws(()=>s.start(base),/curso/);assert.throws(()=>s.compare(input),/curso/);
 w[0].emit('message',{type:'checkpoint',result:{kind:'STRATEGY_COMPARISON',config,runs:[],comparison:{ranking:[{id:'1'}],completed:1,total:2,tested:3}}});
 await s.cancel();const id=s.state().resultId;assert.ok(id);assert.equal(s.result(id).comparison.status,'INCOMPLETE');assert.equal(s.result(id).comparison.selectedVariantId,null);assert.equal(s.result(id).comparison.ranking.length,1);
 w[0].emit('message',{type:'result',result:{config,comparison:{passed:true}}});assert.equal(s.result(id).comparison.passed,false);assert.deepEqual([...values.keys()],['results']);
 s.compare(input);w[1].emit('message',{type:'error',message:'Datos insuficientes'});assert.equal(s.state().status,'ERROR');assert.equal(s.result(s.state().resultId).comparison.status,'INCOMPLETE');
});

test('market activity shares research resource lock and cancellation ignores late results',async()=>{const {service:s,workers:w}=setup();const input={symbol:'BTCUSDT',start:'2026-09-01',end:'2026-09-02',minutes:30,threshold:3};s.activity(input);assert.equal(s.state().kind,'MARKET_ACTIVITY');assert.deepEqual(w[0].options.env,{});assert.throws(()=>s.start(base),/curso/);await s.cancel();w[0].emit('message',{type:'result',result:{bins:[]}});assert.equal(s.state().status,'CANCELED');assert.equal(s.results().length,0);s.activity(input);w[1].emit('message',{type:'result',result:{bins:[{hour:1}]}});assert.equal(s.state().status,'DONE');assert.deepEqual(s.activityResult().bins,[{hour:1}]);assert.equal(s.results().length,0);});

test('saved result summaries distinguish approved candidates from unsuccessful and manual runs',()=>{
 const {service:s,workers:w}=setup();
 for(const entry of [{kind:'ROBUST_SEARCH',search:{passed:true}},{kind:'ROBUST_SEARCH',search:{passed:false}},{kind:'STRATEGY_COMPARISON',comparison:{passed:true,status:'COMPLETE',reason:'ok'}},{kind:'STRATEGY_COMPARISON',comparison:{passed:true,status:'INCOMPLETE',reason:'partial'}},{}]){s.start(base);w.at(-1).emit('message',{type:'result',result:{config:base,...entry}});}
 assert.deepEqual(s.results().map(r=>r.candidatePassed),[undefined,false,true,false,true]);
});
