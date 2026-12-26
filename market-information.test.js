const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {realizedRows,mergeRealized}=require('./realized-ledger');
const {analyzeActivity}=require('./market-activity');
const {markets,status,parts}=require('./src/src/services/marketSessions');
const {parseAnnouncement,createAnnouncements}=require('./binance-announcements');
const fill=(id,pnl,fee='0',asset='USDT')=>({id:String(id),orderId:String(id),symbol:'TESTUSDT',time:id*1000,realizedPnl:String(pnl),commission:fee,commissionAsset:asset,side:'SELL',price:'1',quantity:'400'});
test('partial and final realized results persist exactly once across retries and reversals',()=>{const partial=realizedRows([fill(1,-8,'.1')]);assert.equal(partial[0].net,-8.1);const all=mergeRealized(partial,realizedRows([fill(1,-8,'.1'),fill(2,3,'.2')]));assert.equal(all.length,2);assert.ok(Math.abs(all.reduce((n,r)=>n+r.net,0)+5.3)<1e-9);assert.equal(mergeRealized(all,realizedRows([fill(2,3,'.2')])).length,2);assert.equal(all[0].cycleId,null);});
test('incomplete cycles still expose verified loss; foreign commissions remain explicitly unresolved',()=>{const r=realizedRows([fill(1,-8,'0.1','BNB')])[0];assert.equal(r.gross,-8);assert.equal(r.net,-8);assert.equal(r.pendingCost,true);assert.equal(r.fees.BNB,.1);});
test('opening commission is counted once even before a cycle closes; zero pnl is not a claimed close',()=>{const r=realizedRows([fill(1,0,'.1'),fill(1,0,'.1')]);assert.equal(r.length,1);assert.equal(r[0].net,-.1);assert.equal(r[0].hasResult,false);});
test('exchange sessions handle DST, holidays, lunch, half days and Argentina date boundary',()=>{const [jp,uk,us]=markets;assert.equal(status(us,Date.parse('2026-07-06T13:30:00Z')).open,true);assert.equal(status(us,Date.parse('2026-11-18T13:30:00Z')).open,false);assert.equal(status(us,Date.parse('2026-11-26T16:00:00Z')).open,false);assert.equal(status(us,Date.parse('2026-11-27T18:00:00Z')).open,false);assert.equal(status(jp,Date.parse('2026-11-18T03:00:00Z')).open,false);assert.equal(status(jp,Date.parse('2026-11-18T00:00:00Z')).open,true);assert.equal(parts(Date.parse('2026-11-18T00:00:00Z')).date,'2026-11-17');assert.equal(status(uk,Date.parse('2027-12-24T13:00:00Z')).open,false);assert.equal(status(us,Date.parse('2029-01-03T16:00:00Z')).verified,false);});
test('historical activity excludes gaps and overlaps and normalizes by actual observed time',()=>{const t=Date.parse('2026-09-01T00:00:00Z'),input={symbol:'BTCUSDT',start:'2026-09-01',end:'2026-09-01',minutes:2,threshold:1};const rows=Array.from({length:12},(_,i)=>({t:t+i*60000,c:100+i*3,v:100}));const r=analyzeActivity(rows,input);assert.equal(r.bins.reduce((n,b)=>n+b.up+b.down,0),5);assert.equal(r.bins.reduce((n,b)=>n+b.observedMinutes,0),10);const gap=analyzeActivity(rows.filter((_,i)=>i!==6),input);assert.equal(gap.bins.reduce((n,b)=>n+b.observedMinutes,0),7);assert.ok(r.missing>0);assert.throws(()=>analyzeActivity([],input),/Sin datos/);});
const message=(title='Binance Futures Will Launch TESTUSDT Perpetual Contract',publishDate=1000,body='TESTUSDT')=>JSON.stringify({type:'DATA',topic:'com_announcement_en',data:JSON.stringify({catalogId:48,catalogName:'New listing',title,body,publishDate})});
test('announcement parser retains official categories, including promotions and spot, without fabricated dates',()=>{const r=parseAnnouncement(message());assert.equal(r.source,'Binance Futures');assert.equal(r.directLink,false);assert.equal(r.effectiveDate,null);assert.deepEqual(r.symbols,['TESTUSDT']);assert.equal(parseAnnouncement(message('Futures Trading Competition Rewards')).catalogId,48);assert.equal(parseAnnouncement(message('Spot new token')).type,'New listing');});
test('official announcement socket is opt-in, deduplicates and distinguishes revisions without trading calls',()=>{let client;class Socket extends EventEmitter{constructor(url,options){super();client=this;assert.ok(url.startsWith('wss://api.binance.com/sapi/wss?'));assert.equal(options.headers['X-MBX-APIKEY'],'fake');}close(){}}const saved={},store={get:(k,d)=>saved[k]??d,set:(k,v)=>{saved[k]=v;}},events=[];const service=createAnnouncements({credentials:()=>({apiKey:'fake',secret:'fake'}),Socket,store,now:()=>1000});assert.equal(client,undefined);service.subscribe(e=>events.push(e));service.configure({visible:true,voice:false});client.emit('message',message(undefined,900));client.emit('message',message(undefined,1100));client.emit('message',message(undefined,1100));client.emit('message',message(undefined,1100,'TESTUSDT updated margin'));assert.deepEqual(events.map(e=>e.fresh),[false,true,false]);assert.equal(service.state().items.length,2);service.dispose();});

test('old cached cycles recover fills once and keep symbol-specific cycle links',()=>{const a=fill(1,-8,'.1'),b={...fill(1,2,'.2'),symbol:'OTHERUSDT'};const cycles=[{id:'a',fills:[a]},{id:'b',fills:[b]}];const rows=realizedRows([],cycles);assert.equal(rows.length,2);assert.equal(rows.find(r=>r.symbol==='TESTUSDT').cycleId,'a');assert.equal(rows.find(r=>r.symbol==='OTHERUSDT').cycleId,'b');assert.equal(realizedRows([a],cycles).length,2);});

test('income discovery paginates in bounded batches, yields to trading, retries and isolates accounts',async()=>{const {createHistoryDiscovery}=require('./history-discovery');let busy=false,scope='a',fail=false;const pages=[];const discover=createHistoryDiscovery({scope:()=>scope,canRead:()=>!busy,now:()=>1000000000,read:async q=>{pages.push(q.page);if(fail)throw Error('offline');return Array.from({length:q.page<3?1000:1},()=>({symbol:'PAIR'+q.page}));}});assert.deepEqual(await discover(),['PAIR1','PAIR2']);busy=true;assert.deepEqual(await discover(),[]);busy=false;fail=true;await assert.rejects(discover(),/offline/);fail=false;assert.deepEqual(await discover(),['PAIR3']);assert.deepEqual(pages,[1,2,3,3]);assert.deepEqual(await discover(),[]);scope='b';assert.deepEqual(await discover(),['PAIR1','PAIR2']);assert.deepEqual(pages.slice(-2),[1,2]);});

test('session next boundaries keep exact minutes and reuse current-day bars',()=>{const {timeline}=require('./src/src/services/marketSessions');const t=Date.parse('2026-11-18T14:29:43Z'),a=timeline(t),b=timeline(t+60000);assert.equal(a.rows.find(r=>r.id==='newyork').next,Date.parse('2026-11-18T14:30:00Z'));assert.strictEqual(a.rows[0].spans,b.rows[0].spans);});

test('Radar reads the public directory without credentials and keeps old news silent across retries',async()=>{
 const code='a'.repeat(32), title='Binance Futures Will Launch TESTUSDT Perpetual Contract';
 let offline=false, current=1000;
 const fetchImpl=async(url,opts)=>{
  assert.equal(opts.headers['X-MBX-APIKEY'],undefined);
  if(offline)throw Error('offline');
  const data=url.includes('list/query')?
   {catalogs:[{catalogId:48,catalogName:'Listing',articles:[{code,title,releaseDate:900},{code:'../',title,releaseDate:999}]}]}:
   {code,title,body:JSON.stringify({child:[{node:'text',text:'TESTUSDT detail'}]})};
  return {ok:true,status:200,text:async()=>JSON.stringify({code:'000000',data})};
 };
 const events=[],service=createAnnouncements({credentials:()=>({}),fetchImpl,store:{get:()=>[],set(){}},now:()=>current});
 try{
  service.subscribe(e=>events.push(e));
  service.configure({radar:{enabled:true}});
  await service.refresh();
  const [item]=service.state().items;
  assert.equal(item.body,'TESTUSDT detail');
  assert.equal(item.url,'https://www.binance.com/en/support/announcement/detail/'+code);
  assert.equal(service.state().diagnostics.recovered,1);
  assert.equal(events.some(x=>x.fresh),false);
  service.seen(item.id);
  current+=60000;offline=true;
  await service.refresh();
  assert.match(service.state().status,/pendiente/);
  assert.equal(service.state().items[0].seen,true);
  offline=false;
  await service.refresh();
  assert.equal(service.state().items.length,1);
  assert.equal(service.state().directoryAt,current);
  assert.equal(service.state().diagnostics.recovered,1);
 }finally{service.dispose();}
});
test('a new announcement arriving through both Binance sources only alerts once',async()=>{
 let client,articles=[];
 class Socket extends EventEmitter{constructor(){super();client=this;}close(){}}
 const fetchImpl=async()=>({ok:true,status:200,text:async()=>JSON.stringify({code:'000000',data:{catalogs:[{catalogId:49,articles}]}})});
 const events=[],service=createAnnouncements({credentials:()=>({apiKey:'fake',secret:'fake'}),Socket,fetchImpl,store:{get:()=>[],set(){}},now:()=>1000});
 try{
  service.subscribe(e=>events.push(e));
  service.configure({visible:true});
  await service.refresh();
  const title='News from Binance';
  articles=[{title,code:'b'.repeat(32),releaseDate:1100}];
  await service.refresh();
  client.emit('message',message(title,1100,'Full message'));
  assert.equal(events.filter(x=>x.fresh).length,1);
  const {items}=service.state();
  assert.equal(items.length,1);
  assert.equal(items[0].directLink,true);
  assert.equal(items[0].body,'Full message');
 }finally{service.dispose();}
});
