const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {validateConfig,signals,simulate,runBacktest,MINUTE}=require('./backtest-engine');
const {REVERSAL,CONTINUATION}=require('./backtest-strategies');
const base={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-01-03',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30,mode:'BOTH',capital:1000,budget:100,leverage:2,orders:3,step:.5,factor:1.8,tp:1,sl:5,trailing:.65,callback:.15,fee:.05,slippage:.03,maintenance:.5,minVolume:0,minPrice:0,moveMin:.3,moveMax:6,fastHours:2,slowHours:5,surge:80,cooldown:0};
const rows=Array.from({length:4320},(_,i)=>{const o=100+4*Math.sin((i-1)/70),c=100+4*Math.sin(i/70);return {t:Date.UTC(2025,0,1)+i*MINUTE,o,h:Math.max(o,c)+.1,l:Math.min(o,c)-.1,c,v:100000+i};});
const funding=[{t:Date.UTC(2025,0,2,8),rate:.0001},{t:Date.UTC(2025,0,2,16),rate:-.0002}];
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
test('reversal reproduces frozen pre-strategy signals and both execution paths exactly',()=>{
 const c=validateConfig(base),sig=signals(rows,c);
 assert.equal(digest(sig),'fbb816db552cd6bf7c1da47ea0f319845258f6ea07a070f690d5db58f04b6bc6');
 // Additive diagnostics must not change any pre-existing execution output.
 const originalRuns=runBacktest(rows,funding,base).runs.map(r=>{const {diagnostics,...metrics}=r.metrics;return {...r,metrics};});
 assert.equal(digest(originalRuns),'8e90989c283bdbc48228d8cf54ef62c601d8c7a6411189021e88ef7c4c677481');
 assert.deepEqual(signals(rows,validateConfig({...base,entryStrategy:REVERSAL,strategyVersion:1})),sig);
 assert.ok(runBacktest(rows,funding,base).runs.every(r=>r.metrics.trades>0));
});
test('continuation inverts sides before direction filtering; thresholds and times remain identical',()=>{
 const rev=signals(rows,validateConfig(base)),c=validateConfig({...base,entryStrategy:CONTINUATION}),cont=signals(rows,c);
 for(let i=0;i<rev.length;i++){if(!rev[i]){assert.equal(cont[i],null);continue;}assert.deepEqual(cont[i],{...rev[i],side:rev[i].side==='LONG'?'SHORT':'LONG'});}
 for(const mode of ['LONG','SHORT']){const sig=signals(rows,{...c,mode});for(let i=0;i<sig.length;i++)assert.deepEqual(sig[i],cont[i]?.side===mode?{...cont[i],regime:mode}:null);}
 const r=simulate(rows,[],c,'BOTH','OHLC'),first=cont.findIndex(Boolean);assert.equal(r.trades[0].openedAt,rows[first+1].t);
});
test('future bars never change already closed continuation signals',()=>{
 const c=validateConfig({...base,entryStrategy:CONTINUATION}),prefix=signals(rows.slice(0,2000),c);
 assert.deepEqual(signals(rows,c).slice(0,2000),prefix);
});
test('unknown strategy/version and continuation with legacy regimes are rejected',()=>{
 for(const patch of [{entryStrategy:'unknown'},{strategyVersion:2},{entryStrategy:CONTINUATION,signalMode:'WINDOW_CHANGE',mode:'FAST'}])assert.throws(()=>validateConfig({...base,...patch}),/Estrategia|Continuación/);
 assert.equal(validateConfig(base).entryStrategy,REVERSAL);
 assert.equal(runBacktest(rows,[],{...base,entryStrategy:CONTINUATION}).config.strategyVersion,1);
});

test('independent EMA uses closed technical candles, both cross directions and next-minute execution',()=>{
 const {EMA_CROSS}=require('./backtest-strategies');
 const config=validateConfig({...base,entryStrategy:EMA_CROSS,moveMin:99,windowMinutes:1440,technicalFilters:{version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'}}});
 const sig=signals(rows,config),active=sig.map((s,i)=>s?i:-1).filter(i=>i>=0);
 assert.ok(active.length>2);assert.ok(active.some(i=>sig[i].side==='LONG'));assert.ok(active.some(i=>sig[i].side==='SHORT'));
 assert.ok(active.every(i=>(rows[i].t/MINUTE+1)%5===0));
 assert.deepEqual(signals(rows,validateConfig({...config,moveMin:.01,windowMinutes:1})),sig);
 assert.deepEqual(signals(rows.slice(0,2000),config),sig.slice(0,2000));
 for(const mode of ['LONG','SHORT'])assert.ok(signals(rows,{...config,mode}).filter(Boolean).every(s=>s.side===mode));
 assert.equal(simulate(rows,[],config,'BOTH','OHLC').trades[0].openedAt,rows[active[0]+1].t);
 assert.equal(signals(rows,{...config,minVolume:1e12}).filter(Boolean).length,0);
 const blocked=validateConfig({...config,technicalFilters:{...config.technicalFilters,atr:{enabled:true,period:14,minPercent:90,maxPercent:100}}});assert.equal(signals(rows,blocked).filter(Boolean).length,0);
 for(const ema of [{enabled:false},{enabled:true,fast:3,slow:9,rule:'ALIGNMENT'},{enabled:true,fast:9,slow:3,rule:'CROSS'}])assert.throws(()=>validateConfig({...config,technicalFilters:{...config.technicalFilters,ema}}));
});
test('independent EMA search ignores variation ranges without changing existing strategies',()=>{
 const {EMA_CROSS}=require('./backtest-strategies'),{validateSearch,candidates}=require('./backtest-search');
 const c=validateConfig({...base,end:'2025-05-01',entryStrategy:EMA_CROSS,technicalFilters:{version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'}}});
 const s=validateSearch(c,{maxCandidates:2048,ranges:{moveMin:{min:1,max:4,step:.1},windowMinutes:{min:15,max:30,step:1},orders:{min:2,max:3,step:1}}});
 assert.equal(s.combinations,2);assert.deepEqual(Object.keys(s.ranges),['orders']);assert.equal(candidates(c,s).configs.length,2);
});
