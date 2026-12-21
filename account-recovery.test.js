const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createRecovery,recoveryStatus,identify}=require('./account-recovery');
const {createCredentialVault,createCredentialGate}=require('./credential-vault');
const {createFuturesClient}=require('./binance-demo');
const old={apiKey:'a'.repeat(52),secret:'x'.repeat(52)};
const next={apiKey:'b'.repeat(52),secret:'y'.repeat(52),replace:true};
const flat={positions:[],orders:[]};
function setup(){
 const s={now:100000,calls:[],positions:[],normal:[],conditional:[],history:[]};
 const row={id:'orphan',closeId:'close',status:'CLOSING',symbol:'TESTUSDT',direction:'SHORT',quantity:'-3',closePreparedAt:30000};
 const data={keyFingerprint:'fp1',credentialRevision:1,trailing:[row]};
 const store={get:(k,d)=>structuredClone(data[k]??d),set:changes=>Object.assign(data,structuredClone(changes))};
 const client={snapshot:async()=>({positions:s.positions}),signed:async(path,input,method='GET')=>{
  assert.equal(method,'GET');s.calls.push(path);
  if(path.endsWith('/order')){
   if(s.order)return s.order;
   throw Object.assign(Error('query'),{code:s.error||-2013});
  }
  if(path.endsWith('/allOrders'))return s.history;
  if(path.endsWith('/openOrders'))return s.normal;
  if(path.endsWith('/openAlgoOrders'))return s.conditional;
  throw Error('unexpected request');
 }};
 const recovery=createRecovery({store,client,now:()=>s.now});
 const vault=createCredentialVault({store,environment:'REAL',safeStorage:{isEncryptionAvailable:()=>true,
  encryptString:s=>Buffer.from(s).map(b=>b^83),decryptString:b=>Buffer.from(b).map(v=>v^83).toString()}});
 const run=async()=>{s.now+=10000;await recovery.run();};
 return {s,data,store,run,vault};
}
const filled={symbol:'TESTUSDT',clientOrderId:'close',type:'MARKET',reduceOnly:true,origQty:'3',executedQty:'3',side:'BUY',status:'FILLED'};
test('lost close with trimmed local history requires independent checks and never claims a fill',async()=>{
 const {s,data,store,run}=setup();
 await run();assert.equal(data.trailing[0].status,'CLOSING');
 s.now-=9000;await run();assert.equal(data.trailing[0].status,'CLOSING');
 await run();assert.equal(data.trailing[0].status,'FINISHED');
 assert.equal(data.trailing[0].historicalOutcome,'UNKNOWN');
 assert.equal(recoveryStatus(store).issues.length,0);
 assert.equal(recoveryStatus(store).recent.length,1);
 const n=s.calls.length;await run();assert.equal(s.calls.length,n);
});
test('archived and direct exact close receipts are recognized',async()=>{
 for(const historical of [true,false]){
  const {s,data,run}=setup();if(historical)s.history=[filled];else s.order=filled;
  await run();await run();assert.equal(data.trailing[0].historicalOutcome,'FILLED');
 }
});
test('no automatic release on ambiguity, unbound records, live orders, local work or network errors',async()=>{
 for(const change of [
  ({s})=>s.positions=[{symbol:'TESTUSDT'}],({s})=>s.normal=[{}],({s})=>s.conditional=[{}],
  ({s})=>s.order={...filled,side:'SELL'},({s})=>s.order={...filled,status:'NEW'},({s})=>s.order={...filled,executedQty:'2'},
  ({s})=>s.history=Array(1000).fill(filled),({s})=>s.error=-2015,
  ({data})=>data.pending={id:'open'},({data})=>data.protections=[{symbol:'TESTUSDT',closed:false}],
  ({data})=>data.legacyBindingUncertain=true,({data})=>data.trailing[0].closeId=null,
  ({data})=>data.trailing[0].closePreparedAt=95000,({data})=>data.trailing[0].status='WAITING']){
  const f=setup();change(f);await f.run().catch(()=>{});await f.run().catch(()=>{});
  assert.notEqual(f.data.trailing[0].status,'FINISHED',String(change));
 }
});
test('credential or evidence change invalidates first observation',async()=>{
 const f=setup();await f.run();f.data.credentialRevision++;await f.run();
 assert.equal(f.data.trailing[0].status,'CLOSING');f.s.order=filled;await f.run();assert.equal(f.data.trailing[0].status,'CLOSING');
});
test('same verified UID and Futures permission retain cycles, pending binding and local history',async()=>{
 const {data,vault}=setup();delete data.keyFingerprint;data.history=[{id:'entry'}];
 await vault.verifyAndSave(old,async()=>({...flat,identity:'owner'}));
 const rev=data.credentialRevision,fp=data.keyFingerprint;
 data.pending={id:'x',credentialFingerprint:fp};
 for(const identity of ['unexpected',undefined])await assert.rejects(vault.verifyAndSave(next,async()=>({...flat,identity})));
 await assert.rejects(vault.verifyAndSave(next,async()=>({...flat,identity:'owner',futuresAllowed:false})),/Futuros/);
 const result=await vault.verifyAndSave(next,async()=>({orders:[{}],positions:[{}],identity:'owner',futuresAllowed:true}));
 assert.equal(result.sameAccount,true);assert.equal(data.credentialRevision,rev);
 assert.equal(data.accountBinding,fp);assert.notEqual(data.keyFingerprint,fp);assert.equal(data.pending.credentialFingerprint,fp);
 assert.equal(data.history[0].id,'entry');assert.equal(data.trailing[0].status,'CLOSING');assert.equal(data.credentialArchives,undefined);
 assert.equal(JSON.stringify(data).includes(next.secret),false);
});
test('unavailable old key requires explicit isolation of stale closures and flat candidate',async()=>{
 const {vault,data}=setup();const verify=async()=>({...flat,previousUnavailable:true});
 await assert.rejects(vault.verifyAndSave(next,verify));
 const isolate={...next,isolate:true};
 await assert.rejects(vault.verifyAndSave(isolate,async()=>({...flat,oldExposure:true})));
 await assert.rejects(vault.verifyAndSave(isolate,async()=>({...flat,previousUnavailable:true,orders:[{}]})));
 data.externalOrderEdits=[{phase:'UNKNOWN',symbol:'TESTUSDT'}];
 await assert.rejects(vault.verifyAndSave(isolate,verify));data.externalOrderEdits=[];
 const r=await vault.verifyAndSave(isolate,verify);assert.equal(r.isolated,true);
 assert.deepEqual(data.trailing,[]);assert.equal(data.credentialArchives[0].trailing[0].status,'CLOSING');
});
test('a switch does not archive newly started work while waiting for a quiet boundary',async()=>{
 const {data,vault}=setup();data.trailing=[];
 const gate=createCredentialGate();let release;const task=gate.run(()=>new Promise(r=>{release=r;}));
 const save=vault.verifyAndSave(next,async()=>flat,gate.commit);
 await gate.run(async()=>{data.pending={id:'just-started'};});release();await task;
 await assert.rejects(save);assert.equal(data.keyFingerprint,'fp1');
});
test('saving waits through ordinary reads without stopping or repeating them',async()=>{
 const gate=createCredentialGate();const seen=[];let release;
 const task=gate.run(async()=>{await new Promise(r=>{release=r;});seen.push('read');});
 const saved=gate.commit(()=>{seen.push('commit');return true;});
 await gate.run(async()=>seen.push('live'));release();await task;
 assert.equal(await saved,true);assert.deepEqual(seen,['live','read','commit']);
});
test('REAL identity reads are signed GETs to Binance only and do not return balances or raw UID to UI',async()=>{
 const calls=[];
 const client=createFuturesClient({environment:'REAL',credentials:()=>old,fetchImpl:async(url,options)=>{
  const u=new URL(url);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  calls.push(u.origin+u.pathname);
  if(!u.pathname.endsWith('/time'))assert.ok(u.searchParams.has('signature'));
  return {ok:true,json:async()=>({serverTime:Date.now(),uid:123456,balances:[{}],enableFutures:true,enableReading:true})};
 }});
 assert.match(await identify(client),/^[a-f0-9]{64}$/);assert.equal(await client.futuresAllowed(),true);
 assert.deepEqual(calls.slice(-2),['https://api.binance.com/api/v3/account','https://api.binance.com/sapi/v1/account/apiRestrictions']);
 await assert.rejects(identify({accountIdentity:async()=>({uid:0})}));
});

test('a live order, an empty response or a local conflict between observations resets the proof',async()=>{
 for(const kind of ['order','badData','pending']){
  const {data,s,run}=setup();await run();
  if(kind==='order')s.conditional=[{}];
  if(kind==='badData')s.order={};
  if(kind==='pending')data.pending={id:'other'};
  await run();s.conditional=[];delete s.order;delete data.pending;
  await run();assert.equal(data.trailing[0].status,'CLOSING');
  await run();assert.equal(data.trailing[0].status,'FINISHED');
 }
});

test('a completed trade during validation invalidates an earlier flat account check',async()=>{
 const {data,vault}=setup();data.trailing=[];
 await assert.rejects(vault.verifyAndSave(next,async()=>({...flat,oldChanged:()=>true})),/durante la comprobación/);
 assert.equal(data.keyFingerprint,'fp1');
});
