const {parentPort,workerData}=require('node:worker_threads');
const {validateConfig,runBacktest}=require('./backtest-engine');
const {loadData}=require('./backtest-data');
(async()=>{
 const config=validateConfig(workerData.config),report=message=>parentPort.postMessage({type:'progress',message});
 const {rows,funding,sources}=await loadData(config,workerData.cacheDir,report);
 report('Simulando escenarios OHLC y OLHC…');
 const result=runBacktest(rows,funding,config);result.sources=sources;
 parentPort.postMessage({type:'result',result});
})().catch(error=>parentPort.postMessage({type:'error',message:error.message}));
