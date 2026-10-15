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
