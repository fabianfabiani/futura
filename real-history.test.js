const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildClosedHistory,readClosedHistory}=require('./real-history');
const fill=(id,side,quantity,price,realizedPnl='0',commission='0.1',commissionAsset='USDT')=>({id:String(id),orderId:String(id),symbol:'BATUSDT',time:id*100,side,quantity,price,realizedPnl,commission,commissionAsset});
const anchors=[{id:'fs-entry',side:'BUY',orderId:'1'}];

test('external short closed in Binance is reconstructed from stable flat account and retains BUY/SELL metadata',async()=>{
 const data={symbol:'BATUSDT',environment:'REAL',startTime:0,endTime:1000,executions:[fill(1,'SELL','2','100'),fill(2,'SELL','1','110'),fill(3,'BUY','3','90','40')]};
 const client={snapshot:async()=>({positions:[]}),executions:async()=>data,signed:async()=>data.executions.map(t=>({orderId:t.orderId,type:'LIMIT',origQty:t.quantity,status:'FILLED'}))};
 const result=await readClosedHistory(client,[],{symbol:'BATUSDT'});assert.equal(result.cycles.length,1);assert.deepEqual(result.cycles[0].orders.map(o=>[o.label,o.side,o.type,o.percent]),[['Entrada','SELL','LIMIT',100],['Manual','SELL','LIMIT',100],['Cierre','BUY','LIMIT',100]]);
});
test('external history does not invent a cycle whose opening lies outside the observed window',()=>{
 const {externalAnchors}=require('./real-history');const rows=[fill(2,'SELL','1','100')];assert.equal(externalAnchors(rows,null).length,0);
});
test('grid history includes initial G1, numbered reentries and manual contributions',async()=>{
 const executions=[fill(1,'SELL','1','100'),fill(2,'SELL','1','110'),fill(3,'SELL','1','120'),fill(4,'BUY','3','90','60')];
 const client={executions:async()=>({symbol:'BATUSDT',startTime:0,endTime:1000,executions}),signed:async()=>[]};
 const records=[{id:'entry',orderId:1,action:'OPEN',symbol:'BATUSDT',side:'SELL',executedQty:'1',quantity:'1',entryType:'MARKET',createdAt:50},{id:'manual',orderId:3,action:'ADD',entryType:'LIMIT',quantity:'1'}];
 const result=await readClosedHistory(client,records,{symbol:'BATUSDT'},[{sourceEntryId:'entry',levels:[{index:1,orderId:2,quantity:'1'}]}]);
 assert.deepEqual(result.cycles[0].orders.map(o=>o.label),['G1','G2','Manual','Cierre']);assert.equal(result.cycles[0].orders[0].type,'MARKET');
});
test('known entry commissions are allocated to remaining open quantity for target estimate',()=>{
 const {openCosts}=require('./real-history');const records=[{symbol:'BATUSDT',action:'OPEN',createdAt:50,orderId:1,executedQty:'2',takerCommissionRate:'0.0004'}];
 const data={executions:[fill(1,'BUY','2','100'),fill(2,'SELL','1','100')]};
 assert.equal(openCosts({symbol:'BATUSDT',quantity:'1'},records,data).openCommissionUsdt,.05);assert.deepEqual(openCosts({symbol:'BATUSDT',quantity:'3'},records,data),{});
});
test('closed history uses weighted executions and fees, including reentries and partial exits',()=>{
 const rows=[fill(1,'BUY','1','100'),fill(2,'BUY','1','80'),fill(3,'SELL','0.5','100','5'),fill(4,'SELL','1.5','110','30')];
 const [c]=buildClosedHistory(rows,anchors);assert.equal(c.entryPrice,90);assert.equal(c.exitPrice,107.5);assert.equal(c.gross,35);assert.equal(c.net,34.6);assert.equal(c.exitQuantity,2);assert.equal(c.fills.length,4);assert(Math.abs(c.distancePercent-19.444444)<0.00001);
});
test('short closing gain has positive price distance and non-USDT fees are not converted by guessing',()=>{
 const [c]=buildClosedHistory([fill(1,'SELL','1','100'),fill(2,'BUY','1','90','10','0.01','BNB')],[{id:'s',orderId:'1',side:'SELL'}]);assert.equal(c.distancePercent,10);assert.equal(c.net,null);assert.equal(c.fees.BNB,0.01);
});
test('open, unknown and reversed cycles are never reported as a completed position',()=>{
 assert.equal(buildClosedHistory([fill(1,'BUY','1','100')],anchors).length,0);
 assert.equal(buildClosedHistory([fill(1,'BUY','1','100'),fill(2,'SELL','2','100')],anchors).length,0);
 assert.equal(buildClosedHistory([fill(2,'SELL','1','100')],anchors).length,0);
});
test('history verifies persisted client ID with Binance and refuses incomplete fills',async()=>{
 const data={environment:'REAL',symbol:'BATUSDT',startTime:0,endTime:1000,executions:[fill(1,'BUY','1','100'),fill(2,'SELL','1','101','1')]};
 const client={executions:async()=>data,signed:async()=>({symbol:'BATUSDT',clientOrderId:'fs-entry',orderId:1,side:'BUY',executedQty:'1'})};
 const records=[{id:'fs-entry',symbol:'BATUSDT',action:'OPEN',side:'BUY',executedQty:'1',createdAt:50}];
 assert.equal((await readClosedHistory(client,records,{symbol:'BATUSDT'})).cycles.length,1);
 client.signed=async()=>({symbol:'BATUSDT',clientOrderId:'fs-entry',orderId:1,side:'BUY',executedQty:'2'});
 assert.equal((await readClosedHistory(client,records,{symbol:'BATUSDT'})).cycles.length,0);
 data.limitReached=true;client.signed=()=>assert.fail();assert.equal((await readClosedHistory(client,records,{symbol:'BATUSDT'})).cycles.length,0);
});

test('history cache persists results, retains them offline and isolates account scopes',async()=>{
 const {createHistoryCache}=require('./real-history');let values={},scope='a',now=20000,calls=0,fail=false;
 const store={get:()=>values,set:v=>values=v};const read=async({symbol})=>{calls++;if(fail)throw Error('offline');return {symbol,environment:'REAL',cycles:[{id:scope,closedAt:now}]};};
 let cache=createHistoryCache({store,scope:()=>scope,now:()=>now,read});await cache.get({symbol:'BTCUSDT'});assert.equal(calls,1);
 cache=createHistoryCache({store,scope:()=>scope,now:()=>now,read});assert.equal((await cache.get({symbol:'BTCUSDT'})).cycles[0].id,'a');assert.equal(calls,1);
 fail=true;now+=400000;const old=await cache.get({symbol:'BTCUSDT'});assert.equal(old.cycles[0].id,'a');await new Promise(r=>setImmediate(r));assert.equal(values['a:BTCUSDT'].data.cycles.length,1);
 scope='b';fail=false;const fresh=await cache.get({symbol:'BTCUSDT'});assert.equal(fresh.cycles[0].id,'b');
});

test('history refresh runs without mounted UI after a symbol event and leaves unrelated caches alone',async()=>{
 const {createHistoryCache}=require('./real-history');let stored={},calls=[];
 const cache=createHistoryCache({scope:()=> 'account',store:{get:()=>stored,set:v=>stored=v},read:async({symbol})=>{calls.push(symbol);return {symbol,cycles:[]};}});
 await cache.get({symbol:'BTCUSDT'});await cache.get({symbol:'ETHUSDT'});calls=[];
 cache.invalidate(['BTCUSDT']);await cache.refresh();assert.deepEqual(calls,['BTCUSDT']);
});

test('all-pair history merges cached closes, refreshes and isolates accounts',async()=>{
 const {createHistoryCache}=require('./real-history');let owner='account1';
 let saved={'account1:BTCUSDT':{savedAt:1,data:{symbol:'BTCUSDT',cycles:[{id:'btc',closedAt:20}]}},'account1:ETHUSDT':{savedAt:1,data:{symbol:'ETHUSDT',cycles:[{id:'eth',closedAt:30}]}},'account2:SOLUSDT':{savedAt:1,data:{symbol:'SOLUSDT',cycles:[{id:'sol',closedAt:40}]}}};
 const cache=createHistoryCache({read:async({symbol})=>({symbol,cycles:[]}),scope:()=>owner,store:{get:()=>saved,set:v=>saved=v},now:()=>100});
 assert.deepEqual(cache.getAll().cycles.map(c=>c.id),['eth','btc']);
 owner='account2';assert.deepEqual(cache.getAll().cycles.map(c=>c.id),['sol']);
});

test('all-symbol history reads serially and yields to order priority between symbols',async()=>{
 const {createHistoryCache}=require('./real-history');let saved={},busy=false,release;const calls=[];
 const cache=createHistoryCache({scope:()=> 'a',store:{get:()=>saved,set:v=>saved=v},canRead:()=>!busy,read:({symbol})=>{calls.push(symbol);return new Promise(r=>release=()=>r({symbol,cycles:[]}));}});
 cache.getAll({symbols:['BTCUSDT','ETHUSDT']});await new Promise(r=>setImmediate(r));assert.deepEqual(calls,['BTCUSDT']);
 busy=true;release();await cache.refresh();assert.deepEqual(calls,['BTCUSDT']);
 busy=false;const task=cache.refresh(['ETHUSDT']);await new Promise(r=>setImmediate(r));assert.deepEqual(calls,['BTCUSDT','ETHUSDT']);release();await task;
});

test('history pagination returns fifteen cycles without truncating saved data or statistics',()=>{
 const {historyPage}=require('./real-history'),data={cycles:Array.from({length:40},(_,i)=>({id:i})),symbol:null};
 assert.equal(historyPage(data).cycles.length,40);
 const page=historyPage(data,{limit:15,offset:15});assert.equal(page.total,40);assert.deepEqual(page.cycles.map(r=>r.id),Array.from({length:15},(_,i)=>i+15));
 assert.equal(data.cycles.length,40);assert.equal(historyPage(data,{limit:15,offset:999}).offset,30);
});


test('idle archived pairs are not scanned every five minutes; events refresh them immediately',async()=>{
 const {createHistoryCache}=require('./real-history');let now=1000000,saved={},calls=[];
 const cache=createHistoryCache({scope:()=> 'a',now:()=>now,store:{get:()=>saved,set:v=>saved=v},read:async({symbol})=>{calls.push(symbol);return {symbol,cycles:[]};}});
 await cache.get({symbol:'BTCUSDT'});await cache.get({symbol:'ETHUSDT'});calls=[];now+=400000;
 cache.getAll({symbols:['BTCUSDT']});await cache.refresh();assert.deepEqual(calls,['BTCUSDT']);
 calls=[];cache.invalidate(['ETHUSDT']);await cache.refresh();assert.deepEqual(calls,['ETHUSDT']);
});

test('verified one-way reversals split close/open and allocate fees exactly once',()=>{
 const {reconstructObservedHistory}=require('./real-history');const rows=[fill(1,'SELL','2','100','0','2'),fill(2,'BUY','5','110','-20','5'),fill(3,'SELL','3','120','30','3')];
 const cycles=reconstructObservedHistory(rows,null);assert.equal(cycles.length,2);const long=cycles.find(c=>c.side==='LONG'),short=cycles.find(c=>c.side==='SHORT');assert.equal(short.exitQuantity,2);assert.equal(short.net,-24);assert.equal(long.entryQuantity,3);assert.equal(long.net,24);assert.equal(cycles.reduce((n,c)=>n+c.fees.USDT,0),10);assert.equal(long.openedAt,short.closedAt);
});
test('reversal of an unknown partial window only starts the newly observed position',()=>{
 const {reconstructObservedHistory}=require('./real-history');const cycles=reconstructObservedHistory([fill(2,'BUY','5','110','-20','5'),fill(3,'SELL','3','120','30','3')],null);assert.equal(cycles.length,1);assert.equal(cycles[0].side,'LONG');assert.equal(cycles[0].entryQuantity,3);assert.equal(cycles[0].net,24);
});
test('fractional reversal retains quantities and known app IDs without duplicate closes',()=>{
 const {reconstructObservedHistory}=require('./real-history');const rows=[fill(1,'BUY','0.1','100'),fill(2,'SELL','0.3','110','1'),fill(3,'BUY','0.2','100','2')];const cycles=reconstructObservedHistory(rows,null,anchors);assert.equal(cycles.length,2);assert.equal(cycles.find(c=>c.side==='LONG').id,'fs-entry');assert.equal(cycles.find(c=>c.side==='SHORT').entryQuantity,.2);assert(Math.abs(cycles.reduce((n,c)=>n+c.net,0)-2.7)<1e-10);
});
test('a late REST fill is retried after WebSocket notification instead of cached for five minutes',async()=>{
 const {createHistoryCache}=require('./real-history');let saved={},now=10000,ready=false,calls=0;const cache=createHistoryCache({scope:()=> 'a',now:()=>now,store:{get:()=>saved,set:v=>saved=v},read:async()=>{calls++;return {cycles:[],executions:ready?[{id:'99'}]:[],reconciled:true};}});cache.observe({symbol:'BTCUSDT',id:'99'});await cache.refresh();assert.equal(cache.needsRefresh(),true);ready=true;now+=1600;await cache.refresh();assert.equal(calls,2);assert.equal(cache.needsRefresh(),false);
});
test('a symbol received during a refresh is drained before the shared task finishes',async()=>{
 const {createHistoryCache}=require('./real-history');let saved={},release;const calls=[];const cache=createHistoryCache({scope:()=> 'a',store:{get:()=>saved,set:v=>saved=v},read:async({symbol})=>{calls.push(symbol);if(symbol==='BTCUSDT')await new Promise(r=>release=r);return {symbol,cycles:[]};}});const task=cache.refresh(['BTCUSDT']);await new Promise(r=>setImmediate(r));cache.invalidate(['ETHUSDT']);const queued=cache.refresh(['ETHUSDT']);release();await Promise.all([task,queued]);assert.deepEqual(calls,['BTCUSDT','ETHUSDT']);
});

test('recovered exchange cycle replaces the same app cycle without double-counting statistics',async()=>{
 const {createHistoryCache}=require('./real-history');const old={id:'app-entry',symbol:'BTCUSDT',side:'LONG',openedAt:1,closedAt:2,fills:[{id:'100'}],net:2};let saved={'a:BTCUSDT':{savedAt:0,data:{cycles:[old]}}};const cache=createHistoryCache({scope:()=> 'a',now:()=>1000000,store:{get:()=>saved,set:v=>saved=v},read:async()=>({cycles:[{...old,id:'binance-entry',net:3}]})});cache.invalidate(['BTCUSDT']);await cache.refresh();assert.equal(saved['a:BTCUSDT'].data.cycles.length,1);assert.equal(saved['a:BTCUSDT'].data.cycles[0].id,'app-entry');assert.equal(saved['a:BTCUSDT'].data.cycles[0].net,3);
});

test('history page and fresh metadata traversal avoid copying executions or other symbols',async()=>{
 const {createHistoryCache,historyPage}=require('./real-history');let reads=0,writes=0,meta={savedAt:1000,generation:0,revision:0};
 const cache=createHistoryCache({scope:()=> 'a',now:()=>1001,store:{get:()=>assert.fail('whole cache read'),keys:()=>['a:BTCUSDT'],getMeta:()=>meta,getEntry:()=>{reads++;return {data:{cycles:[]}};},setEntry:()=>{writes++;},page:(prefix,input)=>{assert.equal(prefix,'a:');assert.equal(input.offset,15);return {limit:15,offset:15,total:40,cycles:[{id:24}]};}},read:async()=>({cycles:[],executions:[],reconciled:true})});
 const result=cache.getAll({limit:15,offset:15});await cache.refresh();assert.equal(reads,0);assert.equal(historyPage(result,{limit:15,offset:15}),result);
 cache.invalidate(['BTCUSDT']);await cache.refresh();assert.equal(reads,1);assert.equal(writes,1);
});
test('fresh symbol reads and refresh traversal use selective cache APIs instead of cloning all histories',async()=>{
 const {createHistoryCache}=require('./real-history');const entry={savedAt:1000,generation:0,data:{symbol:'BTCUSDT',cycles:[]}};let reads=0;
 const cache=createHistoryCache({scope:()=> 'a',now:()=>1001,store:{get:()=>assert.fail('must not copy entire history'),keys:()=>['a:BTCUSDT'],getEntry:key=>{reads++;assert.equal(key,'a:BTCUSDT');return structuredClone(entry);}},read:()=>assert.fail('fresh cache')});
 assert.equal((await cache.get({symbol:'BTCUSDT'})).symbol,'BTCUSDT');await cache.refresh();assert.equal(reads,2);
});

test('confirmed stream closes are published without REST and duplicate fills are idempotent',async()=>{
 const {createHistoryCache}=require('./real-history');let saved={},reads=0;
 const cache=createHistoryCache({read:async()=>{reads++;throw Error('busy');},canRead:()=>false,scope:()=> 'account',store:{get:()=>saved,set:value=>saved=value},anchors:()=>[{...anchors[0],action:'OPEN',executedQty:'1'}]});
 cache.observe(fill(1,'BUY','1','100'));cache.observe(fill(2,'SELL','1','110','10'));cache.flush();
 const result=await cache.get({symbol:'BATUSDT'});assert.equal(reads,0);assert.equal(result.cycles.length,1);assert.equal(result.cycles[0].net,9.8);
 cache.observe(fill(2,'SELL','1','110','10'));cache.flush();assert.equal((await cache.get({symbol:'BATUSDT'})).cycles.length,1);
});
test('stream history does not invent a completed cycle from incomplete opening fills',async()=>{
 const {createHistoryCache}=require('./real-history');let saved={};const cache=createHistoryCache({read:async()=>{},canRead:()=>false,scope:()=> 'account',store:{get:()=>saved,set:value=>saved=value},anchors:()=>[{...anchors[0],action:'OPEN',executedQty:'2'}]});
 cache.observe(fill(1,'BUY','1','100'));cache.observe(fill(2,'SELL','1','110','10'));cache.flush();assert.equal((await cache.get({symbol:'BATUSDT'})).cycles.length,0);
});
