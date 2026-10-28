const {parentPort,workerData}=require('node:worker_threads');
const {validateConfig,runBacktest}=require('./backtest-engine');
const {loadData}=require('./backtest-data');
const {searchRobust}=require('./backtest-search');
(async()=>{
 const config=validateConfig(workerData.config),report=message=>parentPort.postMessage({type:'progress',message});
 const {rows,funding,sources}=await loadData(config,workerData.cacheDir,report);
 report('Simulando escenarios OHLC y OLHC…');
 const result=workerData.search?await searchRobust(rows,funding,config,workerData.search,report):runBacktest(rows,funding,config);result.sources=sources;
 parentPort.postMessage({type:'result',result});
})().catch(error=>parentPort.postMessage({type:'error',message:error.message}));
