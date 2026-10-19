// Synthetic data only. Never opens the user's account journal or the network.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {performance}=require('node:perf_hooks');const Conf=require('conf');
const {createOperationalStore}=require('../operational-store');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'futura-runtime-bench-'));
const make=name=>new Conf({cwd:directory,configName:name,projectName:'futura-benchmark'});
const baseline=make('baseline'),journal=make('operational'),history=make('closed');
const sample={pending:null,credentialRevision:1,protections:Array.from({length:101},(_,i)=>({id:'p'+i,closed:i!==100,settings:{trailing:true},legs:[],note:'x'.repeat(1500)})),gridExecutions:Array.from({length:182},(_,i)=>({id:'g'+i,levels:Array.from({length:5},(_,j)=>({clientOrderId:'order-'+i+'-'+j,status:'FILLED',quantity:'1',executedQty:'1',price:'100',audit:'x'.repeat(500)}))})),closedHistoryCache:{synthetic:{cycles:Array.from({length:3000},(_,i)=>({id:'trade'+i,note:'x'.repeat(700)}))}}};
try{
 baseline.store=sample;journal.store=sample;const store=createOperationalStore({journal,history});
 const time=fn=>{const start=performance.now();fn();return Number((performance.now()-start).toFixed(2));};
 const count=200,oldReads=time(()=>{for(let i=0;i<count;i++){baseline.get('credentialRevision');baseline.get('protections');}}),newReads=time(()=>{for(let i=0;i<count;i++){store.get('credentialRevision');store.get('protections');}});
 const oldWrites=time(()=>{for(let i=0;i<10;i++)baseline.set('pending',{id:'synthetic-'+i});}),newWrites=time(()=>{for(let i=0;i<10;i++)store.set('pending',{id:'synthetic-'+i});});
 console.log(JSON.stringify({synthetic:true,readPairs:count,writes:10,baselineBytes:fs.statSync(baseline.path).size,operationalBytes:fs.statSync(journal.path).size,baselineReadsMs:oldReads,cachedReadsMs:newReads,baselineWritesMs:oldWrites,operationalWritesMs:newWrites},null,2));
}finally{
 for(const name of ['baseline.json','operational.json','closed.json']){const file=path.join(directory,name);if(fs.existsSync(file))fs.unlinkSync(file);}
 fs.rmdirSync(directory);
}
