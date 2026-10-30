const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDcaPlan, addDcaCosts } = require('./dca-plan');
const { validateQuantity } = require('./demo-orders');
const contract = { filters: [
  { filterType: 'PRICE_FILTER', tickSize: '0.1', minPrice: '0.1', maxPrice: '100000' },
  { filterType: 'LOT_SIZE', stepSize: '0.01', minQty: '0.01', maxQty: '1000' },
  { filterType: 'MARKET_LOT_SIZE', stepSize: '0.01', minQty: '0.01', maxQty: '1000' },
  { filterType: 'MIN_NOTIONAL', notional: '5' }
] };
const defaults = { position: { symbol: 'BTCUSDT', quantity: '1', entryPrice: '100', updateTime: 1 }, contract, count: 2, stepPercent: '10', factor: '2', firstNotional: '90', validateQuantity, slPrice: '85' };
test('LONG: quantity rounding, weighted average and SL conflict', () => {
  const p = buildDcaPlan(defaults);
  assert.deepEqual(p.levels.map(l => l.price), ['90', '80']);
  assert.deepEqual(p.levels.map(l => l.quantity), ['1', '2.25']);
  assert.equal(p.levels[0].averagePrice, '95');
  assert.equal(p.levels[1].cumulativeQuantity, '4.25');
  assert.equal(p.addedNotional, '270');
  assert.deepEqual(p.levels.map(l => l.beforeSL), [true, false]);
});
test('SHORT increases trigger prices and compares upper SL', () => {
  const p = buildDcaPlan({ ...defaults, position: { ...defaults.position, quantity: '-1' }, slPrice: '115' });
  assert.deepEqual(p.levels.map(l => l.price), ['110', '120']);
  assert.deepEqual(p.levels.map(l => l.beforeSL), [true, false]);
});
test('reject invalid count, huge spacing, below minimum and coincident levels', () => {
  for (const patch of [{ count: 0 }, { count: 1.5 }, { stepPercent: '50' }, { factor: '0.5' }, { firstNotional: '1' }, { stepPercent: '0.001' }]) {
    assert.throws(() => buildDcaPlan({ ...defaults, ...patch }));
  }
});
test('costs include fees, reject insufficient balance and future exposure limit', () => {
  const p = buildDcaPlan(defaults);
  const risk = { leverage: 10, takerCommissionRate: '0.001', available: '100', maxNotionalValue: '1000', receivedAt: 1 };
  const result = addDcaCosts(p, risk);
  assert.equal(result.estimatedRequired, '27.27');
  assert.equal(result.executionEnabled, false);
  assert.throws(() => addDcaCosts(p, { ...risk, available: '27' }), /saldo/);
  assert.throws(() => addDcaCosts(p, { ...risk, maxNotionalValue: '300' }), /límite nominal/);
});


test('spreadsheet progressive gaps accumulate from G1 independently of amount factor',()=>{
 const {gridDistancePercents}=require('./dca-plan');
 assert.deepEqual(gridDistancePercents({count:4,stepPercent:'ignored',initialStepPercent:'1.8',distanceMultiplier:'1.1'}),['1.8','3.78','5.958','8.3538']);
 assert.deepEqual(gridDistancePercents({count:3,initialStepPercent:'2',distanceMultiplier:'0.9'}),['2','3.8','5.42']);
 assert.deepEqual(gridDistancePercents({count:3,initialStepPercent:'2',distanceMultiplier:'1'}),['2','4','6']);
 for(const short of [false,true]){
  const p=buildDcaPlan({...defaults,count:3,stepPercent:'ignored',initialStepPercent:'2',distanceMultiplier:'1.1',position:{...defaults.position,quantity:short?'-1':'1'}});
  assert.deepEqual(p.levels.map(l=>l.price),short?['102','104.2','106.7']:['98','95.8','93.3']);
  assert.deepEqual(p.levels.map(l=>l.distancePercent),['2','4.2','6.62']);
 }
 for(const patch of [{distanceMultiplier:'0'},{distanceMultiplier:'.8'},{distanceMultiplier:'1.31'},{initialStepPercent:'0'},{initialStepPercent:''},{initialStepPercent:'30',count:4}])assert.throws(()=>gridDistancePercents({count:3,initialStepPercent:'2',distanceMultiplier:'1.1',...patch}));
});

test('empty distance multiplier ignores inactive initial distance and gives fixed spacing',()=>{
 const {gridDistancePercents}=require('./dca-plan');
 for(const distanceMultiplier of ['',undefined,null,'   '])assert.deepEqual(gridDistancePercents({count:5,stepPercent:'2',distanceMultiplier,initialStepPercent:'999'}),['2','4','6','8','10']);
 assert.throws(()=>gridDistancePercents({count:5,stepPercent:'20',distanceMultiplier:''}),/5 reentradas.*20%.*100%.*G6/);
});
