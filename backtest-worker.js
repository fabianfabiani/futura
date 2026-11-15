const {parentPort,workerData}=require('node:worker_threads');
const {validateConfig,runBacktest}=require('./backtest-engine');
const {loadData}=require('./backtest-data');
const {validateComparison,compareStrategies}=require('./backtest-comparator');
const {warmupMs}=require('./backtest-indicators');
const {searchRobust}=require('./backtest-search');
(async()=>{
 const config=validateConfig(workerData.config),report=message=>parentPort.postMessage({type:'progress',message});
 const {rows,funding,sources}=await loadData(workerData.comparison?validateComparison(workerData.comparison).variants.map(v=>v.config).sort((a,b)=>warmupMs(b)-warmupMs(a))[0]:config,workerData.cacheDir,report);
 report('Simulando escenarios OHLC y OLHC…');
 const result=workerData.comparison?await compareStrategies(rows,funding,workerData.comparison,report,{checkpoint:result=>parentPort.postMessage({type:'checkpoint',result})}):workerData.search?await searchRobust(rows,funding,config,workerData.search,report):runBacktest(rows,funding,config);result.sources=sources;
 parentPort.postMessage({type:'result',result});
})().catch(error=>parentPort.postMessage({type:'error',message:error.message}));
