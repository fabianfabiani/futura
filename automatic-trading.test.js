const {test}=require('node:test');const assert=require('node:assert/strict');
const {createAutomaticTrading,validateAutomaticConfig}=require('./automatic-trading');
const config=()=>({entryType:'MARKET',firstPricePercent:0,maxOpenPositions:3,leverage:10,marginType:'CROSSED',budget:{unit:'USDT',amount:'100'},protection:{tpPercent:'1',slPercent:'10'},grid:{count:2,stepPercent:'2',factor:'1'},profiles:[{id:'p',name:'Alerta 1',enabled:true,direction:'UP',threshold:3,windowMinutes:30,minPrice:0,minVolume:0,whitelist:''}]});
function fixture(onStop=()=>{}){let clock=100000,records=[],revision=1;const calls=[];const client={environment:'REAL',snapshot:async()=>({positions:[],assets:[{asset:'USDT'}]}),signed:async path=>path.endsWith('/dual')?{dualSidePosition:false}:{multiAssetsMargin:false}};const orders={executeAutomatic:async(c,s,check)=>{check();calls.push(s);return {entry:{id:'order1'},grid:{id:'grid1'}};}};const store={get:()=>records,set:r=>records=r};const create=()=>createAutomaticTrading({onStop,client,orders,store,now:()=>clock,credentialRevision:()=>revision});let engine=create();return {get engine(){return engine;},orders,client,calls,store,advance:ms=>clock+=ms,key:()=>revision++,restart:()=>engine=create(),alert:(id='a')=>({id,profileId:'p',symbol:'BTCUSDT',timestamp:clock,type:'SHORT',change:4,price:100,volume24h:1000})};}
test('arm is read only; valid fresh alert uses configured strategy once',async()=>{const f=fixture(),s=await f.engine.arm(config());assert.equal(f.calls.length,0);const a=f.alert();assert.equal((await f.engine.signal({token:s.token,alert:a})).status,'DONE');assert.equal((await f.engine.signal({token:s.token,alert:a})).status,'DUPLICATE');assert.equal(f.calls.length,1);assert.equal(f.calls[0].side,'SELL');});
test('disabled, unknown, old, wrong direction, threshold or whitelist signal never enters',async()=>{for(const change of [a=>a.profileId='off',a=>a.timestamp-=1,a=>a.type='LONG',a=>a.change=2,a=>a.change=-4]){const f=fixture(),c=config();c.profiles[0].whitelist='BTCUSDT';const s=await f.engine.arm(c),a=f.alert();change(a);await assert.rejects(f.engine.signal({token:s.token,alert:a}));assert.equal(f.calls.length,0);}});
test('stop or changed key prevents entries; restart is disabled',async()=>{for(const end of [f=>f.engine.stop(),f=>f.key(),f=>f.restart()]){const f=fixture(),s=await f.engine.arm(config());end(f);await assert.rejects(f.engine.signal({token:s.token,alert:f.alert()}));assert.equal(f.calls.length,0);}});
test('stop while request prepares invalidates dispatch guard',async()=>{const f=fixture();let release;f.orders.executeAutomatic=async(c,s,check)=>{await new Promise(r=>release=r);check();f.calls.push(s);};const s=await f.engine.arm(config());const pending=f.engine.signal({token:s.token,alert:f.alert()});f.engine.stop();release();assert.equal((await pending).status,'SKIPPED');assert.equal(f.calls.length,0);});
test('stop while arming cannot be undone by late response',async()=>{const f=fixture();let release;f.client.snapshot=()=>new Promise(r=>release=r);const pending=f.engine.arm(config());f.engine.stop();release({positions:[],assets:[{asset:'USDT'}]});await assert.rejects(pending,/cancelada/);assert.equal(f.engine.state().enabled,false);});
test('symbol execution failures and skips preserve the automatic session',async()=>{for(const skip of [true,false]){const f=fixture();f.orders.executeAutomatic=async()=>{throw Object.assign(Error('problem'),{automaticSkip:skip});};const s=await f.engine.arm(config());assert.equal((await f.engine.signal({token:s.token,alert:f.alert()})).status,skip?'SKIPPED':'REVIEW');assert.equal(f.engine.state().enabled,true);}});
test('simultaneous signals cannot send concurrent orders',async()=>{const f=fixture();let release;f.orders.executeAutomatic=async()=>{await new Promise(r=>release=r);return {entry:{id:'x'}};};const s=await f.engine.arm(config());const first=f.engine.signal({token:s.token,alert:f.alert()});assert.equal((await f.engine.signal({token:s.token,alert:f.alert('b')})).status,'SKIPPED');release();await first;});
test('unsafe unsupported config rejected before enabling',()=>{for(const mutate of [c=>c.entryType='LIMIT',c=>c.firstPricePercent=1,c=>c.grid.count=30,c=>c.grid.stepPercent=5,c=>c.maxOpenPositions=0,c=>c.protection.slPercent='100',c=>c.profiles=[],c=>c.budget.amount='101' ]){const c=config();c.budget.unit='PERCENT';mutate(c);assert.throws(()=>validateAutomaticConfig(c));}});
test('downward alert preserves contrarian LONG direction',async()=>{const f=fixture(),c=config();c.profiles[0].direction='DOWN';const s=await f.engine.arm(c),a=f.alert();a.change=-4;a.type='LONG';await f.engine.signal({token:s.token,alert:a});assert.equal(f.calls[0].side,'BUY');});
module.exports={config};
test('rearming refuses unresolved local execution/protection state',async()=>{const f=fixture();f.orders.checkAutomaticReady=()=>{throw Error('pending protection');};await assert.rejects(f.engine.arm(config()),/pending/);assert.equal(f.engine.state().enabled,false);});

test('queued expired alert is persisted as skipped without a trade or disarming',async()=>{
 const f=fixture(),s=await f.engine.arm(config()),a=f.alert();
 f.advance(8000);f.engine.pulse({token:s.token});f.advance(8000);f.engine.pulse({token:s.token});
 const r=await f.engine.signal({token:s.token,alert:a});assert.equal(r.status,'SKIPPED');assert.match(r.message,/15 segundos/);assert.equal(f.calls.length,0);assert.equal(f.engine.state().enabled,true);assert.equal(f.store.get()[0].id,a.id);
});


test('different pairs queue serially and revalidate after the previous entry',async()=>{
 const f=fixture();let release;let count=0;
 f.orders.executeAutomatic=async(c,s,check)=>{check();f.calls.push(s);if(++count===1)await new Promise(r=>release=r);return {entry:{id:s.id}};};
 const session=await f.engine.arm(config());
 const first=f.engine.signal({token:session.token,alert:f.alert()});
 const second=f.engine.signal({token:session.token,alert:{...f.alert('b'),symbol:'ETHUSDT'}});
 assert.equal(f.calls.length,1);release();assert.equal((await first).status,'DONE');assert.equal((await second).status,'DONE');assert.equal(f.calls.length,2);
});

test('queued signal expires or is stopped without dispatch and without duplicate replay',async()=>{
 for(const stop of [false,true]){
 const f=fixture();let release;f.orders.executeAutomatic=async(c,s,check)=>{check();f.calls.push(s);await new Promise(r=>release=r);return {entry:{id:'x'}};};
 const session=await f.engine.arm(config()),a={...f.alert('b'),symbol:'ETHUSDT'};
 const first=f.engine.signal({token:session.token,alert:f.alert()});const second=f.engine.signal({token:session.token,alert:a});
 if(stop)f.engine.stop();else{f.advance(120001);f.engine.pulse({token:session.token});}
 release();await first;assert.equal((await second).status,'SKIPPED');assert.equal(f.calls.length,1);
 if(!stop){assert.equal(f.engine.state().enabled,true);assert.equal((await f.engine.signal({token:session.token,alert:a})).status,'DUPLICATE');}
 }
});


test('valid configuration update keeps session and affects subsequent signals only',async()=>{
 const f=fixture(),session=await f.engine.arm(config());const before=f.engine.state();
 const next=config();next.leverage=5;const updated=f.engine.update({token:session.token,config:next});
 assert.equal(updated.enabled,true);assert.equal(updated.token,before.token);assert.equal(updated.armedAt,before.armedAt);
 f.orders.executeAutomatic=async(c,s,check)=>{check();assert.equal(c.leverage,5);return {entry:{id:'x'}};};
 assert.equal((await f.engine.signal({token:session.token,alert:f.alert()})).status,'DONE');
 assert.throws(()=>f.engine.update({token:session.token,config:{...next,leverage:0}}));assert.equal(f.engine.state().config.leverage,5);
});


test('diagnostic retention expires resolved records after ten days while retaining processing',()=>{
 const f=fixture();f.store.set([{id:'old',status:'SKIPPED',at:100000},{id:'pending',status:'PROCESSING',at:100000}]);f.advance(10*86400000+1);
 assert.deepEqual(f.engine.state().records.map(r=>r.id),['pending']);assert.deepEqual(f.store.get().map(r=>r.id),['pending']);
});

test('UI stall pauses dispatch and fresh heartbeat resumes without rearming',async()=>{
 const f=fixture(),s=await f.engine.arm(config());f.advance(14000);assert.equal(f.engine.state().enabled,true);
 f.engine.pulse({token:s.token});f.advance(29000);assert.equal(f.engine.state().enabled,true);
 f.advance(1001);assert.equal(f.engine.state().enabled,true);assert.equal(f.engine.state().paused,true);
 assert.equal((await f.engine.signal({token:s.token,alert:f.alert('paused')})).status,'SKIPPED');assert.equal(f.calls.length,0);
 f.engine.pulse({token:s.token});assert.equal(f.engine.state().paused,false);
 assert.equal((await f.engine.signal({token:s.token,alert:f.alert('fresh')})).status,'DONE');assert.equal(f.calls.length,1);
});

test('settings change skips queued old-profile alert without disabling automatic',async()=>{
 const f=fixture(),s=await f.engine.arm(config()),old=f.alert();f.advance(10);
 const next=config();next.profiles[0].id='new';f.engine.update({token:s.token,config:next});
 assert.equal((await f.engine.signal({token:s.token,alert:old})).status,'SKIPPED');assert.equal(f.engine.state().enabled,true);assert.equal(f.calls.length,0);
 const fresh={...f.alert('new'),profileId:'new'};assert.equal((await f.engine.signal({token:s.token,alert:fresh})).status,'DONE');
});

test('paused lease never resurrects stopped or replaced sessions',async()=>{
 const f=fixture(),s=await f.engine.arm(config());f.advance(31000);f.engine.stop();
 assert.equal(f.engine.pulse({token:s.token}).enabled,false);assert.equal(f.engine.state().enabled,false);
 const next=await f.engine.arm(config());assert.equal(f.engine.pulse({token:s.token}).enabled,false);assert.equal(f.engine.state().token,next.token);
 f.key();assert.equal(f.engine.pulse({token:next.token}).enabled,false);assert.equal(f.engine.state().enabled,false);
});

test('lost UI heartbeat after confirmed entry does not interrupt grid completion',async()=>{
 const f=fixture(),s=await f.engine.arm(config());
 f.orders.executeAutomatic=async(c,signal,check)=>{check();f.calls.push(signal);f.advance(31000);check('GRID');return {entry:{id:'entry'},grid:{id:'grid'}};};
 assert.equal((await f.engine.signal({token:s.token,alert:f.alert()})).status,'DONE');
 assert.equal(f.engine.state().paused,true);
 assert.equal((await f.engine.signal({token:s.token,alert:f.alert('later')})).status,'SKIPPED');assert.equal(f.calls.length,1);
});

test('diagnostic disk failure cannot prevent an explicit stop',async()=>{
 const f=fixture(()=>{throw Error('disk full');}),s=await f.engine.arm(config());
 f.engine.stop();assert.equal(f.engine.state().enabled,false);await assert.rejects(f.engine.signal({token:s.token,alert:f.alert()}));assert.equal(f.calls.length,0);
});

test('arming awaits serialized fresh readiness and never enables on failed verification',async()=>{
 const f=fixture();let finish;f.orders.verifyAutomaticReady=()=>new Promise((resolve,reject)=>finish=reject);
 const task=f.engine.arm(config());await new Promise(r=>setImmediate(r));assert.equal(f.engine.state().enabled,false);
 finish(Error('pending protection'));await assert.rejects(task,/pending/);assert.equal(f.engine.state().enabled,false);
});


test('automatic validates cumulative progressive coverage instead of ignored fixed spacing',()=>{
 const c=config();c.grid={count:3,stepPercent:'invalid but inactive',initialStepPercent:'2',distanceMultiplier:'1.1',factor:'1.8'};
 c.protection.slPercent='6.5';assert.throws(()=>validateAutomaticConfig(c),/antes del SL/);
 c.protection.slPercent='7';assert.equal(validateAutomaticConfig(c).grid.distanceMultiplier,'1.1');
 c.grid.distanceMultiplier='0';assert.throws(()=>validateAutomaticConfig(c),/Multiplicador/);
});

test('whitelist bypasses only price and volume; ordinary qualifying pairs remain eligible',async()=>{
 for(const listed of [true,false]){
 const f=fixture(),c=config();c.profiles[0].whitelist='BTCUSDT';c.profiles[0].minPrice=200;c.profiles[0].minVolume=2000;
 const s=await f.engine.arm(c),a=f.alert();if(!listed){a.symbol='ETHUSDT';a.price=300;a.volume24h=3000;}
 assert.equal((await f.engine.signal({token:s.token,alert:a})).status,'DONE');
 }
 const f=fixture(),c=config();c.profiles[0].whitelist='BTCUSDT';c.profiles[0].minVolume=2000;
 const s=await f.engine.arm(c);await assert.rejects(f.engine.signal({token:s.token,alert:{...f.alert(),symbol:'ETHUSDT'}}));assert.equal(f.calls.length,0);
});

test('exclusive profile applies its own validated strategy and rejects other pairs and general signals',async()=>{
 const f=fixture(),c=config(),own={...config(),profiles:undefined,budget:{unit:'USDT',amount:'25'},leverage:3};
 c.reservedSymbols=['BTCUSDT'];c.profiles.push({...c.profiles[0],id:'exclusive',exclusiveSymbol:'BTCUSDT',signalMode:'CLOSED_WINDOW',strategy:own});
 let used;f.orders.executeAutomatic=async(strategy,signal,check)=>{check();used=strategy;return {entry:{id:'x'}};};
 const session=await f.engine.arm(c);
 await assert.rejects(f.engine.signal({token:session.token,alert:f.alert()}),/reservado/);
 f.advance(20000);f.engine.pulse({token:session.token});
 const a={...f.alert('exclusive-candle'),profileId:'exclusive',signalMode:'CLOSED_WINDOW',closedAt:119999};
 await assert.rejects(f.engine.signal({token:session.token,alert:{...a,symbol:'ETHUSDT'}}),/reservado/);
 assert.equal((await f.engine.signal({token:session.token,alert:a})).status,'DONE');assert.equal(used.leverage,3);assert.equal(used.budget.amount,'25');
});
test('paused exclusive reservation cannot be bypassed by enabled general profile',async()=>{const f=fixture(),c=config();c.reservedSymbols=['BTCUSDT'];const session=await f.engine.arm(c);await assert.rejects(f.engine.signal({token:session.token,alert:f.alert()}),/reservado/);assert.equal(f.calls.length,0);});
test('invalid exclusive strategies are rejected on arm before any order',()=>{const c=config();c.reservedSymbols=['BTCUSDT'];c.profiles[0]={...c.profiles[0],exclusiveSymbol:'BTCUSDT',signalMode:'CLOSED_WINDOW',strategy:{...config(),leverage:999}};assert.throws(()=>validateAutomaticConfig(c),/Apalancamiento/);});

test('failure for one symbol does not prevent processing the next symbol',async()=>{
 const f=fixture(),session=await f.engine.arm(config());
 f.orders.executeAutomatic=async(c,s)=>{if(s.symbol==='BTCUSDT')throw Error('grid incomplete');return {entry:{id:'eth'}};};
 assert.equal((await f.engine.signal({token:session.token,alert:f.alert('btc')})).status,'REVIEW');
 assert.equal((await f.engine.signal({token:session.token,alert:{...f.alert('eth'),symbol:'ETHUSDT'}})).status,'DONE');assert.equal(f.engine.state().enabled,true);
});

test('accepted queued signals keep their original trigger without rechecking changed market variation',async()=>{
 for(const valid of [true,false]){
 const f=fixture();f.advance(3600000);let release;f.orders.executeAutomatic=async(c,s,check)=>{check();f.calls.push(s);if(f.calls.length===1)await new Promise(r=>release=r);return {entry:{id:s.id}};};
 const session=await f.engine.arm(config());const first=f.engine.signal({token:session.token,alert:f.alert()});const second=f.engine.signal({token:session.token,alert:{...f.alert('b'),symbol:'ETHUSDT'}});
 f.advance(20000);f.engine.pulse({token:session.token});const time=f.alert().timestamp;
 f.client.signed=async(path)=>path.includes('ticker')?{symbol:'ETHUSDT',lastPrice:valid?'104':'98',quoteVolume:'1000',closeTime:time}:[[time-1800000-60000,'0','0','0','100','0',time-1800000]];
 release();await first;const result=await second;assert.equal(result.status,'DONE');assert.equal(f.calls.length,2);assert.equal(f.calls[1].side,'SELL');assert.equal((await f.engine.signal({token:session.token,alert:{...f.alert('b'),symbol:'ETHUSDT'}})).status,'DUPLICATE');
 }
});

test('EVAA preparation exceeding five seconds retains accepted signal and sends only once',async()=>{
 const f=fixture(),session=await f.engine.arm(config());let reads=0;f.client.signed=async()=>{reads++;throw Error('Trigger must not be queried again');};
 f.orders.executeAutomatic=async(c,s,check)=>{check();f.advance(5219);await check.revalidate?.();check();f.calls.push(s);return {entry:{id:'evaa-entry'}};};
 const alert={...f.alert(),symbol:'EVAAUSDT'};const result=await f.engine.signal({token:session.token,alert});
 assert.equal(result.status,'DONE');assert.equal(reads,0);assert.equal(result.acceptedSignal.side,'SHORT');assert.equal(f.calls.length,1);
 assert.equal((await f.engine.signal({token:session.token,alert})).status,'DUPLICATE');assert.equal(f.calls.length,1);
});
test('accepted ordinary signal cannot be sent after its bounded queue lifetime',async()=>{
 const f=fixture(),session=await f.engine.arm(config());f.orders.executeAutomatic=async(c,s,check)=>{f.advance(120001);f.engine.pulse({token:session.token});check();f.calls.push(s);return {entry:{id:'never'}};};
 const result=await f.engine.signal({token:session.token,alert:f.alert()});assert.equal(result.status,'SKIPPED');assert.match(result.message,/dos minutos/);assert.equal(f.calls.length,0);
});


test('all well-identified rejected signals are durably listed before acceptance',async()=>{
 for(const patch of [{profileId:'disabled'},{change:1},{type:'LONG'},{signalMode:'CLOSED_WINDOW',closedAt:1}]){
  const f=fixture(),c=config();if(patch.closedAt)c.profiles[0]={...c.profiles[0],exclusiveSymbol:'BTCUSDT',signalMode:'CLOSED_WINDOW',strategy:config()},c.reservedSymbols=['BTCUSDT'];
  const session=await f.engine.arm(c),a={...f.alert(),...patch};await assert.rejects(f.engine.signal({token:session.token,alert:a}));assert.equal(f.calls.length,0);assert.equal(f.store.get()[0].id,a.id);assert.equal(f.store.get()[0].status,'SKIPPED');assert.ok(f.store.get()[0].message);
 }
});
test('fresh exclusive candles survive a burst queue longer than 15 seconds and dispatch once',async()=>{
 const f=fixture(),c=config();f.advance(20000);c.profiles.push({...c.profiles[0],id:'exclusive',exclusiveSymbol:'ETHUSDT',signalMode:'CLOSED_WINDOW',strategy:config()});c.reservedSymbols=['ETHUSDT'];
 const session=await f.engine.arm(c);let release;f.orders.executeAutomatic=async(c,s,check)=>{check();f.calls.push(s);if(f.calls.length===1)await new Promise(r=>release=r);return {entry:{id:s.id}};};
 const first=f.engine.signal({token:session.token,alert:f.alert()}),a={...f.alert('exclusive'),symbol:'ETHUSDT',profileId:'exclusive',signalMode:'CLOSED_WINDOW',closedAt:119999};
 const second=f.engine.signal({token:session.token,alert:a});assert.equal(f.store.get()[0].status,'PROCESSING');assert.match(f.store.get()[0].message,/cola/);
 f.advance(30000);f.engine.pulse({token:session.token});release();await first;const result=await second;assert.equal(result.status,'DONE');assert.equal(result.timings.queueMs,30000);assert.equal(f.calls.length,2);assert.equal(f.calls.filter(x=>x.id==='exclusive').length,1);
});

test('optional automatic SL accepts zero or empty, retaining TP',()=>{for(const value of ['0','']){const c=config();c.protection.slPercent=value;const result=validateAutomaticConfig(c);assert.equal(result.protection.slEnabled,false);assert.equal(result.protection.tpPercent,'1');}});
test('No automatico rejects and records only excluded symbol',async()=>{const f=fixture(),c=config();c.noAutomatic=['BTCUSDT'];const session=await f.engine.arm(c);await assert.rejects(f.engine.signal({token:session.token,alert:f.alert()}),/No automático/);assert.equal(f.calls.length,0);const a={...f.alert('eth'),symbol:'ETHUSDT'};assert.equal((await f.engine.signal({token:session.token,alert:a})).status,'DONE');});
test('Solo LONG and Solo SHORT constrain REAL per alert including whitelisted pairs',async()=>{
 const f=fixture(),c=config();
 Object.assign(c.profiles[0],{onlyLong:'btcusdt',whitelist:'BTCUSDT'});
 c.profiles.push({...c.profiles[0],id:'b',direction:'BOTH',onlyLong:'',onlyShort:'BTCUSDT'});
 const {token}=await f.engine.arm(c);
 await assert.rejects(f.engine.signal({token,alert:f.alert()}),/Solo LONG/);
 await assert.rejects(f.engine.signal({token,alert:{...f.alert('b'),profileId:'b',change:-4,type:'LONG'}}),/Solo SHORT/);
 assert.equal(f.calls.length,0);
 await f.engine.signal({token,alert:{...f.alert('ok'),profileId:'b'}});
 assert.equal(f.calls[0].side,'SELL');
 c.profiles[0].onlyShort='BTCUSDT';
 assert.throws(()=>validateAutomaticConfig(c),/Solo LONG/);
});
