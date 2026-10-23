const {test}=require('node:test'),assert=require('node:assert/strict');
const {createChartExecutions}=require('./chart-executions');
test('WS and REST fills deduplicate by trade, persist cache and isolate accounts',async()=>{
 let owner='one',reads=0;const store={get:()=>({}),set:()=>{}};
 const fill={id:'1',symbol:'BTCUSDT',side:'BUY',price:'100',quantity:'1',time:1000};
 const cache=createChartExecutions({store,scope:()=>owner,environment:'REAL',read:async()=>{reads++;return {executions:[fill]};}});
 cache.observe({fill});cache.observe({fill});assert.equal((await cache.read({symbol:'BTCUSDT'})).executions.length,1);
 await cache.read({symbol:'BTCUSDT'});assert.equal(reads,1);
 owner='two';const busy=createChartExecutions({store,scope:()=>owner,environment:'REAL',canRead:()=>false,read:()=>{throw Error('must yield');}});
 assert.deepEqual((await busy.read({symbol:'BTCUSDT'})).executions,[]);
});
test('outstanding read from old account cannot be published into a new one',async()=>{
 let owner='one',finish;const cache=createChartExecutions({store:{get:()=>({}),set(){}},scope:()=>owner,environment:'REAL',read:()=>new Promise(r=>finish=r)});
 const job=cache.read({symbol:'BTCUSDT'});owner='two';finish({executions:[]});await assert.rejects(job,/cuenta cambió/);
});
test('closing and restarting retains entry and exit arrows even when REST is unavailable',async()=>{
 let saved={};const store={get:()=>structuredClone(saved),set:(_,value)=>{saved=structuredClone(value);}};
 const opts={store,scope:()=> 'account',environment:'REAL',read:async()=>{throw Error('offline');}};
 const cache=createChartExecutions(opts);
 cache.observe({fill:{id:'entry',symbol:'BTCUSDT',side:'SELL',price:'100',quantity:'1',time:1000}});
 cache.observe({fill:{id:'close',symbol:'BTCUSDT',side:'BUY',price:'99',quantity:'1',time:2000}});
 cache.flush();
 const afterRestart=createChartExecutions(opts),result=await afterRestart.read({symbol:'BTCUSDT'});
 assert.equal(result.cached,true);assert.deepEqual(result.executions.map(r=>r.id),['close','entry']);
});

test('cached-only chart read never waits for the exchange',async()=>{
 const fill={id:'1',symbol:'BTCUSDT',side:'BUY',price:'100',time:1000};
 const cache=createChartExecutions({store:{get:()=>({'owner:BTCUSDT':[fill]}),set(){}},scope:()=> 'owner',environment:'REAL',read:()=>{throw Error('REST must not run');}});
 assert.deepEqual((await cache.read({symbol:'BTCUSDT',cachedOnly:true})).executions,[fill]);
});
