const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTrailing, evaluateTrailing, validateTrailing } = require('./futures-trailing');
const base = { id: 'cycle', symbol: 'BTCUSDT', direction: 'LONG', entryPrice: '100', quantity: '1', positionVersion: 1000,
  tpPercent: '0.65', callbackPercent: '0.02', status: 'WAITING', bestPrice: null, lastEvent: 0 };

test('changing trailing settings preserves the active best price for LONG and SHORT',()=>{
 for(const short of [false,true]){
  const position={symbol:'BTCUSDT',quantity:short?'-1':'1',entryPrice:'100',updateTime:1000};
  const row={...base,quantity:position.quantity,direction:short?'SHORT':'LONG',status:'ACTIVE',bestPrice:short?'99':'101',stopPrice:short?'99.0198':'100.9798',lastEvent:10};
  let rows=[row];const engine=createTrailing({store:{get:()=>structuredClone(rows),set:value=>{rows=value;}}});
  engine.configure({id:'cycle'},position,true,{activationPercent:'0.8',callbackPercent:'0.03'});
  assert.equal(rows[0].bestPrice,row.bestPrice);assert.equal(rows[0].status,'ACTIVE');assert.equal(rows[0].lastEvent,10);
  assert.equal(evaluateTrailing(rows[0],short?'99.01':'100.99').stopPrice,short?'99.0297':'100.9697');
  engine.configure({id:'cycle'},position,false,{});assert.equal(rows[0].status,'STOPPED');
  engine.configure({id:'cycle'},position,true,{activationPercent:'0.65',callbackPercent:'0.02'});
  assert.equal(rows[0].status,'WAITING');assert.equal(rows[0].bestPrice,null);
 }
});

test('activation can differ from fixed TP without rewriting it', () => {
  const settings = validateTrailing({ ...base, tpPercent: '2', activationPercent: '1', callbackPercent: '0.3' });
  assert.equal(settings.tpPercent, '2'); assert.equal(settings.activationPercent, '1');
  assert.equal(evaluateTrailing({ ...base, ...settings }, '100.9').status, 'WAITING');
  assert.equal(evaluateTrailing({ ...base, ...settings }, '101').status, 'ACTIVE');
});
test('LONG activates at exact threshold, ratchets upward and closes on exact callback', () => {
  assert.equal(evaluateTrailing(base, '100.649999').status, 'WAITING');
  const active = evaluateTrailing(base, '100.65');
  assert.equal(active.status, 'ACTIVE'); assert.equal(active.stopPrice, '100.62987');
  const improved = evaluateTrailing(active, '101');
  assert.equal(improved.stopPrice, '100.9798');
  assert.equal(evaluateTrailing(improved, '100.99').bestPrice, '101');
  assert.equal(evaluateTrailing(improved, '100.9798').status, 'TRIGGERED');
});
test('SHORT follows lows and never moves the stop upward on a small bounce', () => {
  const active = evaluateTrailing({ ...base, direction: 'SHORT' }, '99.35');
  assert.equal(active.stopPrice, '99.36987');
  const improved = evaluateTrailing(active, '99');
  assert.equal(evaluateTrailing(improved, '99.01').stopPrice, '99.0198');
  assert.equal(evaluateTrailing(improved, '99.0198').status, 'TRIGGERED');
});
test('trigger is latched even if price later recovers', () => {
  const triggered = evaluateTrailing({ ...base, status: 'ACTIVE', bestPrice: '101' }, '100');
  assert.equal(evaluateTrailing(triggered, '102').status, 'TRIGGERED');
});
test('invalid callback and activation are rejected without minimum rounding', () => {
  assert.equal(validateTrailing(base).callbackPercent, '0.02');
  for (const callbackPercent of ['0', '-1', '0.65', '2', 'NaN']) assert.throws(() => validateTrailing({ ...base, callbackPercent }));
});
test('persisted best price survives restart; stale and out-of-order prices are ignored', () => {
  let rows = [base]; let clock = 10000;
  const store = { get: () => structuredClone(rows), set: value => { rows = structuredClone(value); } };
  let engine = createTrailing({ store, now: () => clock });
  engine.accept({ symbol: 'BTCUSDT', price: '101', eventTime: clock });
  engine = createTrailing({ store, now: () => clock });
  engine.accept({ symbol: 'BTCUSDT', price: '100', eventTime: 9999 });
  assert.equal(rows[0].status, 'ACTIVE');
  clock = 20000; engine.accept({ symbol: 'BTCUSDT', price: '100', eventTime: 11000 });
  assert.equal(rows[0].status, 'ACTIVE');
  engine.accept({ symbol: 'BTCUSDT', price: '100.97', eventTime: clock });
  assert.equal(rows[0].status, 'TRIGGERED'); assert.equal(rows[0].bestPrice, '101');
});
test('same price and size with a new position version is stopped for review', () => {
  let rows = [{ ...base, status: 'ACTIVE' }];
  const engine = createTrailing({ store: { get: () => structuredClone(rows), set: value => { rows = value; } } });
  const group = { ...base, settings: { trailing: true }, closed: false, legs: [{ status: 'NEW' }] };
  engine.sync([group], [{ symbol: 'BTCUSDT', quantity: '1', entryPrice: '100', updateTime: 2000 }]);
  assert.equal(rows[0].status, 'REVIEW'); assert.deepEqual(engine.symbols(), []);
});

test('orphan REVIEW trailing finishes after account confirms no position',()=>{
 let rows=[{...base,status:'REVIEW'}];const engine=createTrailing({store:{get:()=>structuredClone(rows),set:v=>rows=v}});
 engine.sync([],[]);assert.equal(rows[0].status,'FINISHED');
});


test('unchanged ticks do not write; activation, ratchet and trigger stay durable',()=>{
 let rows=[{...base,stopPrice:null}],writes=0,time=10000;
 const engine=createTrailing({now:()=>time,store:{get:()=>structuredClone(rows),set:v=>{rows=v;writes++;}}});
 for(let i=0;i<100;i++){time++;engine.accept({symbol:'BTCUSDT',price:'100',eventTime:time});}
 assert.equal(writes,0);assert.equal(engine.list()[0].lastEvent,time);
 engine.accept({symbol:'BTCUSDT',price:'101',eventTime:time-1});assert.equal(writes,0);
 engine.accept({symbol:'BTCUSDT',price:'101',eventTime:++time});assert.equal(writes,1);assert.equal(rows[0].status,'ACTIVE');
 engine.accept({symbol:'BTCUSDT',price:'101',eventTime:++time});assert.equal(writes,1);
 engine.accept({symbol:'BTCUSDT',price:'100',eventTime:++time});assert.equal(writes,2);assert.equal(rows[0].status,'TRIGGERED');
});

test('transient identity review recovers only the exact verified cycle and preserves best price',()=>{
 const position={symbol:'BTCUSDT',quantity:'1',entryPrice:'100',updateTime:1000};
 const group={...base,settings:{trailing:true},legs:[{status:'NEW'}]};
 for(const patch of [{},{closeId:'pending'},{triggeredAt:900},{entryPrice:'99'},{message:'Unknown failure'}]){
  let rows=[{...base,status:'REVIEW',bestPrice:'101',stopPrice:'100.9798',message:'La posición cambió; trailing detenido para revisión.',...patch}];
  const engine=createTrailing({store:{get:()=>structuredClone(rows),set:r=>rows=r}});
  engine.sync([group],[position]);assert.equal(rows[0].status,Object.keys(patch).length?'REVIEW':'ACTIVE');assert.equal(rows[0].bestPrice,'101');
 }
});

test('pre-dispatch trailing review waits before retry and never retries a sent close',()=>{
 let clock=10000,rows=[{...base,status:'REVIEW',triggeredAt:9000,retryAfter:20000}];
 const engine=createTrailing({now:()=>clock,store:{get:()=>structuredClone(rows),set:r=>rows=r}});
 assert.equal(engine.triggered().length,0);clock=20000;assert.equal(engine.triggered().length,1);
 engine.update('cycle',{closeId:'already-sent'});assert.equal(engine.triggered().length,0);
 engine.update('cycle',{closeId:undefined,retryAfter:undefined});assert.equal(engine.triggered().length,0);
});
