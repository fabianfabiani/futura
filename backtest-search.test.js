const test=require('node:test'),assert=require('node:assert/strict');
const {validateConfig,runBacktest,signals,simulate,DAY,MINUTE}=require('./backtest-engine');
const {validateSearch,candidates,splitPeriods,summary,searchRobust,qualifies}=require('./backtest-search');
const base={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-05-01',mode:'FAST',capital:1000,budget:100,leverage:2,orders:3,step:2,factor:1.2,tp:1,sl:20,trailing:0,callback:.02,maxHours:24,fee:.05,slippage:.03,maintenance:.5,minVolume:0,minPrice:0,moveMin:.3,moveMax:6,fastHours:2,slowHours:5,surge:1,cooldown:0};
const search={maxCandidates:8,minTrades:20,maxDrawdown:20,ranges:{orders:{min:2,max:4,step:1}}};
function bars(c){return Array.from({length:(c.endTime-c.startTime+DAY)/MINUTE},(_,i)=>({t:c.startTime-DAY+i*MINUTE,o:100,h:100,l:100,c:100,v:1000}));}
test('three years inclusive accepts leap day and rejects oversized periods',()=>{
 assert.doesNotThrow(()=>validateConfig({...base,start:'2022-10-01',end:'2025-09-30'}));
 assert.throws(()=>validateConfig({...base,start:'2022-09-30',end:'2025-09-30'}),/1096/);
});
test('ranges are bounded, reproducible and invalid risk combinations are excluded',()=>{
 const c=validateConfig(base),s=validateSearch(c,{...search,maxCandidates:4,ranges:{orders:{min:1,max:8,step:1},step:{min:1,max:4,step:1}}});
 assert.deepEqual(candidates(c,s),candidates(c,s));assert.equal(candidates(c,s).sampled,4);assert.equal(candidates(c,s).exhaustive,false);
 const invalid=candidates(c,validateSearch(c,{...search,ranges:{step:{min:10,max:11,step:1}}}));assert.equal(invalid.configs.length,0);assert.equal(invalid.invalid,2);
 for(const patch of [{maxCandidates:2049},{ranges:{capital:{min:1,max:2,step:1}}},{ranges:{step:{min:1,max:3,step:0}}}])assert.throws(()=>validateSearch(c,{...search,...patch}));
 assert.throws(()=>validateSearch({...base,end:'2025-02-02'},search),/120/);
});
test('split dates are chronological, disjoint and cover the requested period',()=>{
 const c=validateConfig(base),p=splitPeriods(c);
 assert.equal(p.train.start,base.start);assert.equal(p.test.end,base.end);
 assert.equal(Date.parse(p.validation.start)-Date.parse(p.train.end),DAY);
 assert.equal(Date.parse(p.test.start)-Date.parse(p.validation.end),DAY);
});
test('summary uses the weaker path and higher drawdown, not averages',()=>{
 const s=summary([{scenario:'OHLC',metrics:{net:10,returnPercent:1,maxDrawdownPercent:3,trades:20,marginExhaustions:0}},{scenario:'OLHC',metrics:{net:-5,returnPercent:-.5,maxDrawdownPercent:8,trades:18,marginExhaustions:1}}]);
 assert.equal(s.net,-5);assert.equal(s.drawdown,8);assert.equal(s.trades,18);assert.equal(s.exhaustions,1);
});
test('holdout cannot change selection; stress and neighbors must also qualify',async()=>{
 const rows=bars(validateConfig(base));
 async function execute(testNet,stressNet=10){const calls=[];const result=await searchRobust(rows,[],base,search,()=>{},{evaluate:(c,segment)=>{calls.push({orders:c.orders,segment});const net=segment==='test'?testNet:c.fee>base.fee?stressNet:10+c.orders;return {net,returnPercent:net/10,drawdown:1,trades:30,exhaustions:0,paths:[]};},detail:c=>({config:c,runs:[],limitations:[]})});return {result,calls};}
 const good=await execute(10),bad=await execute(-10),cost=await execute(10,-10);
 assert.equal(good.result.search.passed,true);assert.equal(bad.result.search.passed,false);assert.equal(cost.result.search.passed,false);
 assert.equal(good.result.search.selectedId,bad.result.search.selectedId);
 assert.equal(good.calls.filter(c=>c.segment==='test').length,1);assert.equal(good.calls.at(-1).segment,'test');
 assert.ok(good.result.search.neighbors.length>0);assert.equal(good.result.search.holdoutUsedForSelection,false);
});
test('real search with no trades reports failure, retains holdout charts and never invents a win rate',async()=>{
 const result=await searchRobust(bars(validateConfig(base)),[],base,search);
 assert.equal(result.kind,'ROBUST_SEARCH');assert.equal(result.search.passed,false);assert.equal(result.runs.length,2);
 assert.equal(result.config.start,result.search.periods.test.start);assert.ok(result.candles.length);
 for(const run of result.runs){assert.equal(run.metrics.trades,0);assert.equal(run.metrics.winRate,null);}
});
test('metrics-only simulation is financially identical to detailed simulation',()=>{
 const c=validateConfig({...base,end:'2025-01-02',moveMin:4,moveMax:6,surge:80}),rows=bars(c);
 rows[1440]={...rows[1440],o:185,h:185,l:185,c:185};rows[1410]={...rows[1410],o:176.2,h:176.2,l:176.2,c:176.2};
 const sig=signals(rows,c),a=simulate(rows,[],c,'FAST','OHLC',sig),b=simulate(rows,[],c,'FAST','OHLC',sig,{collect:false});
 assert.ok(a.metrics.trades>0||a.openPosition);assert.deepEqual(a.metrics,b.metrics);assert.equal(b.trades.length,0);assert.equal(b.equity.length,0);
 assert.deepEqual(runBacktest(rows,[],c).runs[0].metrics,a.metrics);
});
test('automatic limit follows inclusive ranges and remains bounded for large grids',()=>{
 const c=validateConfig(base),s=validateSearch(c,{...search,autoLimit:true,maxCandidates:undefined,ranges:{orders:{min:2,max:5,step:1},factor:{min:1,max:3,step:1}}});
 assert.equal(s.combinations,12);assert.equal(s.maxCandidates,12);assert.equal(candidates(c,s).sampled,12);
 const large=validateSearch(c,{...search,autoLimit:true,ranges:{orders:{min:2,max:4,step:1},factor:{min:1,max:2,step:.01}}});
 assert.equal(large.combinations,303);assert.equal(large.maxCandidates,search.maxCandidates);
});

test('profitable candidates with few closes or large drawdown remain visible with warnings',async()=>{
 const rows=bars(validateConfig(base));
 const result=await searchRobust(rows,[],base,{...search,minTrades:500,maxDrawdown:1},()=>{},{evaluate:()=>({net:10,returnPercent:1,drawdown:65,trades:2,exhaustions:0,paths:[]}),detail:c=>({config:c,runs:[],limitations:[]})});
 assert.equal(result.search.passed,true);assert.equal(result.search.settings.evaluationPolicy,'PROFIT_WITH_WARNINGS');
 assert.ok(result.search.warnings.some(w=>w.includes('poca evidencia')));assert.ok(result.search.warnings.some(w=>w.includes('retroceso elevado')));
 assert.equal(result.search.holdoutUsedForSelection,false);
});

test('profit warnings never qualify losses, zero gain or exhausted margin',()=>{
 const {qualifies}=require('./backtest-search');
 for(const metrics of [{net:-1,drawdown:0,exhaustions:0},{net:0,drawdown:0,exhaustions:0},{net:5,drawdown:1,exhaustions:1},{net:5,drawdown:100,exhaustions:0}])assert.equal(qualifies(metrics,{}),false);
 assert.equal(qualifies({net:5,trades:1,drawdown:80,exhaustions:0},{}),true);
});
test('directional search explores minute windows and ignores obsolete regime ranges',async()=>{
 const c=validateConfig({...base,signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30});
 const s=validateSearch(c,{autoLimit:true,ranges:{windowMinutes:{min:29,max:31,step:1},fastHours:{min:1,max:3,step:1}}});
 const configs=candidates(c,s).configs;assert.deepEqual(configs.map(x=>x.windowMinutes).sort((a,b)=>a-b),[29,30,31]);assert.ok(configs.every(x=>x.mode==='BOTH'));
 const result=await searchRobust(bars(c),[],c,{autoLimit:true,ranges:{windowMinutes:{min:29,max:31,step:1}}});
 assert.equal(result.runs.length,2);assert.equal(result.config.mode,'BOTH');assert.equal(result.search.passed,false);
});

test('search ignores obsolete duration ranges and does not approve concealed floating losses',()=>{
 const c=validateConfig(base),s=validateSearch(c,{...search,ranges:{orders:{min:2,max:3,step:1},maxHours:{min:1,max:9999,step:1}}});
 assert.equal(s.combinations,2);assert.equal(s.ranges.maxHours,undefined);
 assert.equal(qualifies({net:20,equityNet:-10,exhaustions:0,drawdown:5}),false);
 assert.equal(qualifies({net:0,equityNet:20,exhaustions:0,drawdown:5}),false);
 assert.equal(qualifies({net:20,equityNet:10,exhaustions:1,drawdown:5}),false);
 assert.equal(qualifies({net:20,equityNet:10,exhaustions:0,drawdown:5}),true);
});

test('expanded sampling is bounded, reproducible and never materializes theoretical product',()=>{
 const c=validateConfig(base),s=validateSearch(c,{maxCandidates:2048,ranges:{factor:{min:1,max:2,step:.01},moveMin:{min:.1,max:10.1,step:.1},tp:{min:1,max:11,step:.1}}});
 const a=candidates(c,s);assert.equal(s.combinations,1030301);assert.equal(a.sampled,2048);assert.deepEqual(a,candidates(c,s));assert.ok(a.configs.length<=2048);
 assert.throws(()=>validateSearch(c,{...s,maxCandidates:2049}),/2048/);
});
test('empty maximum fixes minimum without requiring step but non-fixed range requires valid step',()=>{
 const c=validateConfig(base),r={orders:{min:2,max:3,step:1},tp:{min:2,max:''}};
 const s=validateSearch(c,{maxCandidates:10,ranges:r});assert.deepEqual(s.ranges.tp.values,[2]);assert.equal(s.combinations,2);
 for(const step of [undefined,'',0,-1])assert.throws(()=>validateSearch(c,{maxCandidates:10,ranges:{tp:{min:1,max:2,step}}}),/Rango/);
 assert.throws(()=>validateSearch(c,{maxCandidates:10,ranges:{tp:{min:'',max:''}}}),/Rango/);
});


test('missing search limit defaults to 1024 and explicit 2048 is never capped at 256',()=>{
 const ranges={factor:{min:1,max:2,step:.01},tp:{min:1,max:11,step:.1}};
 assert.equal(validateSearch(base,{ranges}).maxCandidates,1024);
 for(const autoLimit of [true,false])assert.equal(validateSearch(base,{ranges,autoLimit,maxCandidates:2048}).maxCandidates,2048);
});

test('continuation robust search preserves strategy through training, neighbors, stress and holdout',async()=>{
 const c={...base,signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,entryStrategy:'VOLATILITY_CONTINUATION',strategyVersion:1},seen=[];
 const result=await searchRobust(bars(validateConfig(c)),[],c,search,()=>{},{evaluate:(cfg,segment)=>{seen.push({strategy:cfg.entryStrategy,segment});return {net:10,returnPercent:1,drawdown:1,trades:30,exhaustions:0,paths:[]};},detail:cfg=>({config:cfg,runs:[],limitations:[]})});
 assert.ok(seen.length>3);assert.ok(seen.every(x=>x.strategy===c.entryStrategy));assert.equal(seen.filter(x=>x.segment==='test').length,1);assert.equal(seen.at(-1).segment,'test');assert.equal(result.config.entryStrategy,c.entryStrategy);assert.ok(result.search.ranking.every(x=>x.config.entryStrategy===c.entryStrategy));
});

test('search candidates preserve percentage sizing without changing sampling',()=>{
 const fixed=validateConfig(base),percent=validateConfig({...base,budgetMode:'PERCENT',budget:10});
 const a=candidates(fixed,validateSearch(fixed,search)),b=candidates(percent,validateSearch(percent,search));
 assert.equal(a.configs.length,b.configs.length);assert.deepEqual(a.configs.map(c=>c.orders),b.configs.map(c=>c.orders));assert.ok(b.configs.every(c=>c.budgetMode==='PERCENT'&&c.budget===10));
});
