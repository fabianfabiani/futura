const test=require('node:test'),assert=require('node:assert/strict');
const {zipSync,strToU8}=require('fflate');
const {extractCsv,parseCandles,parseFunding,fetchBytes}=require('./backtest-data');
test('ZIP only accepts expected CSV and rejects other files',()=>{
 const zip=zipSync({'BTC.csv':strToU8('a,b\n1,2')});assert.equal(extractCsv(zip,'BTC.csv'),'a,b\n1,2');assert.throws(()=>extractCsv(zip,'OTHER.csv'));assert.throws(()=>extractCsv(zipSync({'BTC.csv':strToU8('a'),'../bad':strToU8('x')}),'BTC.csv'));
});
test('CSV parsers use quote volume and funding rate fields',()=>{
 assert.deepEqual(parseCandles('open_time,open,high,low,close,volume,close_time,quote_volume\n60000,10,12,9,11,2,119999,22')[0],{t:60000,o:10,h:12,l:9,c:11,v:22});
 assert.deepEqual(parseFunding('calc_time,funding_interval_hours,last_funding_rate\n60000,8,-0.0001'),[{time:60000,interval:8,rate:-.0001}]);assert.throws(()=>parseFunding('60000,8,invalid'));
});
test('download rejects unavailable and oversized payloads without endless retry',async()=>{
 await assert.rejects(fetchBytes('url',async()=>({ok:false,status:404})),/no disponible/);
 await assert.rejects(fetchBytes('url',async()=>({ok:true,headers:{get:()=> '100'},body:[]}),5),/grande/);
 await assert.rejects(fetchBytes('url',async()=>({ok:true,headers:{get:()=> null},body:[Buffer.alloc(6)]}),5),/grande/);
});

test('monthly data accepts funding millisecond drift, verifies SHA and reuses cache',async()=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');const {loadData}=require('./backtest-data');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'futura-backtest-test-'));const start=Date.UTC(2025,8,2),end=start+86400000;let calls=0;
 const fake=async url=>{calls++;const stem=decodeURI(url.split('/').pop().replace(/\.zip(?:\.CHECKSUM)?$/,''));const funding=stem.includes('fundingRate');const csv=funding?`calc_time,funding_interval_hours,last_funding_rate\n${start},8,0.0001\n${start+28800005},8,0.0001\n${start+57600007},8,0.0001`:`open_time,open,high,low,close,volume,close_time,quote_volume\n${start},1,1,1,1,2,${start+59999},2`;const zip=Buffer.from(zipSync({[stem+'.csv']:strToU8(csv)}));const body=url.endsWith('CHECKSUM')?Buffer.from(crypto.createHash('sha256').update(zip).digest('hex')+'  '+stem+'.zip'):zip;return {ok:true,headers:{get:()=>String(body.length)},body:[body]};};
 try{const a=await loadData({symbol:'BTCUSDT',startTime:start,endTime:end},dir,()=>{},fake);assert.equal(a.funding.length,3);assert.equal(calls,4);const b=await loadData({symbol:'BTCUSDT',startTime:start,endTime:end},dir,()=>{},fake);assert.equal(calls,4);assert.deepEqual(a,b);}finally{await fs.rm(dir,{recursive:true,force:true});}
});
