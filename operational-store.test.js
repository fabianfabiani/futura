const {test}=require('node:test');const assert=require('node:assert/strict');
const {createOperationalStore}=require('./operational-store');
test('paged history isolates accounts, returns requested page and invalidates only after durable save',()=>{
 const data={'a:BTCUSDT':{savedAt:1,data:{cycles:Array.from({length:40},(_,i)=>({id:i,closedAt:i})),executions:[{large:'not returned'}]}}},history=disk({data}),journal=disk({gridExecutions:[{status:'ACTIVE',id:1},{status:'FINISHED',id:2}]});
 const store=createOperationalStore({journal,history});
 const page=store.closedHistoryPage('a:',{limit:15,offset:15});assert.equal(page.total,40);assert.equal(page.offset,15);assert.deepEqual(page.cycles.map(c=>c.id),Array.from({length:15},(_,i)=>24-i));
 page.cycles[0].id=999;assert.equal(store.closedHistoryPage('a:',{limit:15,offset:15}).cycles[0].id,24);assert.equal(store.closedHistoryPage('b:',{limit:15}).total,0);
 const active=store.select('gridExecutions',r=>r.status==='ACTIVE');active[0].id=88;assert.equal(store.get('gridExecutions')[0].id,1);
 history.fail=true;assert.throws(()=>store.setClosedHistoryEntry('a:BTCUSDT',{data:{cycles:[]}}));assert.equal(store.closedHistoryPage('a:',{limit:15}).total,40);
 history.fail=false;store.setClosedHistoryEntry('a:BTCUSDT',{savedAt:2,data:{cycles:[]}});assert.equal(store.closedHistoryPage('a:',{limit:15}).total,0);assert.equal(store.getClosedHistoryMeta('a:BTCUSDT').savedAt,2);
});
function disk(initial={}){let data=structuredClone(initial);return {reads:0,writes:0,fail:false,get store(){this.reads++;return structuredClone(data);},set store(next){if(this.fail)throw Error('disk');this.writes++;data=structuredClone(next);},get(k,f){return this.store[k]??f;}};}
test('migrates history without losing journal, and repeated reads do not touch disk',()=>{
 const journal=disk({pending:{id:'x'},encryptedCredentials:'encrypted',closedHistoryCache:{a:{cycles:[1]}}}),history=disk();
 const store=createOperationalStore({journal,history});const reads=journal.reads;
 for(let i=0;i<100;i++)assert.equal(store.get('pending').id,'x');assert.equal(journal.reads,reads);
 store.get('pending').id='mutated';assert.equal(store.get('pending').id,'x');
 store.set('pending',{id:'y'});assert.equal(journal.store.closedHistoryCache,undefined);assert.equal(journal.store.encryptedCredentials,'encrypted');
 const again=createOperationalStore({journal,history});assert.equal(again.get('pending').id,'y');assert.deepEqual(again.get('closedHistoryCache'),{a:{cycles:[1]}});
 const writes=journal.writes;again.set('closedHistoryCache',{b:2});assert.equal(journal.writes,writes);
});
test('failed persistence never publishes an intent, credential replacement is atomic',()=>{
 const journal=disk({pending:null,keyFingerprint:'old',history:[1]}),history=disk();const store=createOperationalStore({journal,history});
 journal.fail=true;assert.throws(()=>store.set({pending:{id:'new'},keyFingerprint:'new',history:[]}),/disk/);
 assert.equal(store.get('pending'),null);assert.equal(store.get('keyFingerprint'),'old');
 journal.fail=false;store.set({keyFingerprint:'new',history:[],credentialRevision:2});assert.deepEqual(journal.store,{pending:null,keyFingerprint:'new',history:[],credentialRevision:2});
});
test('interrupted history migration retries from the authoritative legacy copy',()=>{
 const journal=disk({closedHistoryCache:{newest:1},pending:{id:'keep'}}),history=disk({data:{old:1}});journal.fail=true;
 assert.throws(()=>createOperationalStore({journal,history}),/disk/);journal.fail=false;
 const store=createOperationalStore({journal,history});assert.deepEqual(store.get('closedHistoryCache'),{newest:1});assert.equal(store.get('pending').id,'keep');
});

test('selective history reads isolate returned values and do not read or copy other symbols',()=>{
 const journal=disk({pending:null}),history=disk({data:{'scope:BTCUSDT':{data:{cycles:[{id:1}]}},'other:ETHUSDT':{data:{cycles:[{id:2}]}}}});
 const store=createOperationalStore({journal,history}),reads=history.reads;
 assert.deepEqual(store.closedHistoryKeys(),['scope:BTCUSDT','other:ETHUSDT']);
 const row=store.getClosedHistoryEntry('scope:BTCUSDT');row.data.cycles[0].id=99;
 assert.equal(store.getClosedHistoryEntry('scope:BTCUSDT').data.cycles[0].id,1);assert.equal(store.getClosedHistoryEntry('missing'),undefined);assert.equal(history.reads,reads);
 store.set('closedHistoryCache',{'scope:BTCUSDT':{data:{cycles:[]}}});assert.equal(store.getClosedHistoryEntry('scope:BTCUSDT').data.cycles.length,0);
});
