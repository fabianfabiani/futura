const test = require('node:test');
const assert = require('node:assert/strict');
const { createDcaState } = require('./dca-state');
const plan = { symbol: 'BTCUSDT', direction: 'LONG', positionVersion: 10, entryPrice: '100', initialQuantity: '1', levels: [{ index: 1, price: '99', quantity: '0.1' }, { index: 2, price: '98', quantity: '0.2' }] };
const position = { symbol: 'BTCUSDT', updateTime: 10, entryPrice: '100', quantity: '1', markPrice: '100' };
function fixture() {
 let data = [], time = 100;
 const store = { get: () => structuredClone(data), set: rows => { data = structuredClone(rows); } };
 return { store, state: createDcaState({ store, now: () => time++ }) };
}
test('plan survives restart, duplicates blocked, cancel is idempotent and permits a replacement', () => {
 const f = fixture(); const row = f.state.register(plan);
 const restart = createDcaState({ store: f.store });
 assert.equal(restart.list()[0].id, row.id);
 assert.equal(row.executionEnabled, false);
 assert.throws(() => restart.register(plan), /Ya hay/);
 restart.cancel(row.id); restart.cancel(row.id);
 assert.equal(restart.register(plan).status, 'WATCHING');
});
test('LONG levels use exact boundaries and retain first detection after bounce', () => {
 const { state } = fixture(); state.register(plan);
 state.observe([{ ...position, markPrice: '98.999999999999999999' }]);
 let row = state.list()[0]; const first = row.levels[0].firstReachedAt;
 assert.deepEqual(row.levels.map(l => l.status), ['REACHED', 'WAITING']);
 state.observe([{ ...position, markPrice: '100' }]);
 row = state.list()[0]; assert.equal(row.levels[0].status, 'WAITING'); assert.equal(row.levels[0].firstReachedAt, first);
});
test('SHORT checks upward prices and can observe multiple reached levels without executing', () => {
 const { state } = fixture(); state.register({ ...plan, direction: 'SHORT', levels: [{ index: 1, price: '101' }, { index: 2, price: '102' }] });
 state.observe([{ ...position, quantity: '-1', markPrice: '103' }]);
 assert.deepEqual(state.list()[0].levels.map(l => l.status), ['REACHED', 'REACHED']);
 assert.equal(state.list()[0].executionEnabled, false);
});
test('position changes, missing position or reopened cycle latch REVIEW across restart', () => {
 for (const change of [{ quantity: '1.000000000000000001' }, { entryPrice: '100.000000000000000001' }, { updateTime: 11 }, { quantity: '-1' }, null]) {
  const f = fixture(); f.state.register(plan);
  f.state.observe(change ? [{ ...position, ...change }] : []);
  assert.equal(f.state.list()[0].status, 'REVIEW');
  const restart = createDcaState({ store: f.store }); restart.observe([position]);
  assert.equal(restart.list()[0].status, 'REVIEW');
 }
});
test('invalid prices do not mark levels reached; cancel prevents further observation', () => {
 const { state } = fixture(); const row = state.register(plan);
 for (const markPrice of ['NaN', '0', '-1', undefined]) state.observe([{ ...position, markPrice }]);
 assert.equal(state.list()[0].checkedAt, null);
 state.cancel(row.id); state.observe([{ ...position, markPrice: '1' }]);
 assert.equal(state.list()[0].status, 'CANCELED');
 assert.equal(state.list()[0].checkedAt, null);
});
test('missing position version rejected; returned data cannot mutate persisted state', () => {
 const { state } = fixture(); assert.throws(() => state.register({ ...plan, positionVersion: undefined }), /posición válida/);
 const row = state.register(plan); row.levels[0].price = '999';
 assert.equal(state.list()[0].levels[0].price, '99');
});
