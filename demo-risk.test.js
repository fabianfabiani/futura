const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assessEntry } = require('./demo-risk');
const contract = { symbol: 'BTCUSDT', filters: [{ filterType: 'MIN_NOTIONAL', notional: '5' }] };
function fixture({ available = '500', rate = '0.0004', max = '1000', multi = false, price = '100' } = {}) {
  return [ {
    signed: async path => {
      if (path.endsWith('/multiAssetsMargin')) return { multiAssetsMargin: multi };
      if (path.endsWith('/symbolConfig')) return [{ symbol: 'BTCUSDT', leverage: 10, marginType: 'CROSSED', maxNotionalValue: max }];
      return { symbol: 'BTCUSDT', takerCommissionRate: rate };
    }, markPrice: async () => ({ markPrice: price })
  }, { assets: [{ asset: 'USDT', availableBalance: available }] }, contract ];
}
test('exact minimum is accepted and margin includes actual taker rate', async () => {
  const result = await assessEntry(...fixture(), '0.05');
  assert.equal(result.notional, '5'); assert.equal(result.margin, '0.5');
  assert.equal(result.fee, '0.002'); assert.equal(result.required, '0.502');
});
test('one decimal unit below minimum or above maximum is rejected exactly', async () => {
  await assert.rejects(assessEntry(...fixture(), '0.049999999999999999'), /mínimo/);
  await assert.rejects(assessEntry(...fixture({ max: '5' }), '0.050000000000000001'), /límite/);
});
test('fee must fit available balance and equality is accepted', async () => {
  await assert.rejects(assessEntry(...fixture({ available: '0.5' }), '0.05'), /insuficiente/);
  assert.equal((await assessEntry(...fixture({ available: '0.502' }), '0.05')).required, '0.502');
});
test('missing or malformed risk inputs fail closed', async () => {
  for (const options of [{ multi: true }, { rate: undefined, available: 'NaN' }, { rate: '-1' }, { price: '0' }, { rate: '1' }]) {
    await assert.rejects(assessEntry(...fixture(options), '0.05'));
  }
});

const {sizeBudget,checkBudget}=require('./demo-risk');
test('100 percent budget includes both fees and floors to common market steps',async()=>{
 const [client,account,c]=fixture({max:'1000000'});
 const contract={...c,filters:[...c.filters,{filterType:'LOT_SIZE',stepSize:'0.003',maxQty:'1000'},{filterType:'MARKET_LOT_SIZE',stepSize:'0.002',maxQty:'1000'}]};
 const sized=await sizeBudget(client,account,contract,{unit:'PERCENT',amount:'100'});
 const review=await assessEntry(client,account,contract,sized.quantity);
 checkBudget(review,sized.budgetCap);
 assert(Number(review.margin)+2*Number(review.fee)<=500);
 assert.equal(Math.round(Number(sized.quantity)*1000)%6,0);
 const capped=await sizeBudget(client,account,contract,{unit:'PERCENT',amount:'100'},'0.012');assert.equal(capped.quantity,'0.012');
});
test('budget checks reject invalid units, more than100 percent and changed leverage',async()=>{
 const args=fixture();
 for(const b of [{unit:'PERCENT',amount:'101'},{unit:'USDT',amount:'-1'},{unit:'NO',amount:'5'}])await assert.rejects(sizeBudget(...args,b));
 assert.throws(()=>checkBudget({margin:'1',fee:'0.1',leverage:20,marginType:'CROSSED'},'2',{leverage:10,marginType:'CROSSED'}),/cambió/);
 assert.throws(()=>checkBudget({margin:'1',fee:'0.1'},'1.1'),/costos/);
});

test('sizing and risk share one price and commission sample during volatile moves',async()=>{
 const [client,account,c]=fixture({max:'1000000'});let calls=0;
 client.markPrice=async()=>({markPrice:String(++calls===1?100:120)});
 const contract={...c,filters:[...c.filters,{filterType:'LOT_SIZE',stepSize:'0.001',maxQty:'1000'}]};
 const sized=await sizeBudget(client,account,contract,{unit:'PERCENT',amount:'100'});
 const assessment=await assessEntry(client,account,contract,sized.quantity,'0',sized.context);
 checkBudget(assessment,sized.budgetCap);assert.equal(calls,1);
 assert(Number(assessment.margin)+2*Number(assessment.fee)<=500);
});


test('zero cap resolves authenticated leverage brackets and includes existing exposure',async()=>{
 const args=fixture({max:'0'}), original=args[0].signed;let calls=0;
 args[0].signed=async(path,params)=>path.endsWith('/leverageBracket')?(calls++,assert.equal(params.symbol,'BTCUSDT'),{symbol:'BTCUSDT',notionalCoef:1.5,brackets:[{initialLeverage:20,notionalFloor:0,notionalCap:100},{initialLeverage:10,notionalFloor:100,notionalCap:1000},{initialLeverage:5,notionalFloor:1000,notionalCap:5000}]}):original(path);
 assert.equal((await assessEntry(...args,'1')).maxNotionalValue,'1000');
 await assert.rejects(assessEntry(...args,'1','10'),/1000 USDT/);assert.equal(calls,2);
});
test('zero cap never becomes unlimited on missing, foreign or malformed brackets',async()=>{
 for(const row of [{symbol:'OTHER',brackets:[]},{symbol:'BTCUSDT',brackets:[]},{symbol:'BTCUSDT',brackets:[{initialLeverage:5,notionalFloor:0,notionalCap:1000}]},{symbol:'BTCUSDT',brackets:[{initialLeverage:20,notionalFloor:1,notionalCap:1000}]}]){
 const args=fixture({max:'0'}),original=args[0].signed;args[0].signed=async path=>path.endsWith('/leverageBracket')?row:original(path);
 await assert.rejects(assessEntry(...args,'1'));
 }
});
test('grid preflight reuses one read batch while next sizing obtains fresh account settings',async()=>{
 const [client,account,c]=fixture({max:'1000000'}),calls=[];const signed=client.signed;client.signed=async(p,...args)=>{calls.push(p);return signed(p,...args);};
 const contract={...c,filters:[...c.filters,{filterType:'LOT_SIZE',stepSize:'0.001',maxQty:'1000'}]};
 const total=await sizeBudget(client,account,contract,{unit:'USDT',amount:'100'}),after=calls.length;
 const first=await sizeBudget(client,account,contract,{unit:'USDT',amount:'20'},undefined,total.context);
 await assessEntry(client,account,contract,first.quantity,'0',first.context);
 await assessEntry(client,account,contract,first.quantity,first.quantity,first.context);
 assert.equal(calls.length,after);assert.equal(calls.filter(p=>p.endsWith('/symbolConfig')).length,1);
 await sizeBudget(client,account,contract,{unit:'USDT',amount:'20'});
 assert.equal(calls.filter(p=>p.endsWith('/symbolConfig')).length,2);
});


test('risk reads overlap and all must finish before assessment succeeds',async()=>{
  const [client,account,contract]=fixture(),original={...client}, releases=[],started=[];
  const hold=(name,value)=>{started.push(name);return new Promise(resolve=>releases.push(()=>resolve(value)));};
  client.signed=async(path,...args)=>hold(path,await original.signed(path,...args));
  client.markPrice=async()=>hold('mark',await original.markPrice());
  let completed=false;
  const task=assessEntry(client,account,contract,'1').then(value=>{completed=true;return value;});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started.length,4);assert.equal(completed,false);
  const last=releases.pop();for(const release of releases)release();
  await new Promise(resolve=>setImmediate(resolve));assert.equal(completed,false);
  last();assert.equal((await task).leverage,10);
});
