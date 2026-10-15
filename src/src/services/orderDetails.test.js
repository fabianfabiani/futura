import { orderDetails, distancePercent, closePercent } from './orderDetails';
test('close percent uses actual exit instead of configured TP and respects the side', () => {
  expect(closePercent({ side: 'LONG', averagePrice: 100, exitPrice: 101.2, strategy: { tpPercent: 1 } })).toBeCloseTo(1.2);
  expect(closePercent({ side: 'SHORT', averagePrice: 100, exitPrice: 98.8 })).toBeCloseTo(1.2);
  expect(closePercent({ side: 'SHORT', averagePrice: 100, exitPrice: 101.2 })).toBeCloseTo(-1.2);
  expect(closePercent({ closeReason: 'SIN_ENTRADA', averagePrice: 0, exitPrice: 0 })).toBeNull();
});
test('grid includes initial market entry and every pending, filled and canceled order without duplicate fills', () => {
  const position = { leverage: 10, fills: [{ id: 'entry', kind: 'ENTRY', price: 100, quantity: 2, notional: 200 }, { id: 'g1-fill', kind: 'GRID', gridIndex: 1, price: 99, quantity: 3, remainingQuantity: 1 }], grid: [
    { id: 'g1', index: 1, price: 99, quantity: 3, status: 'FILLED' },
    { id: 'g2', index: 2, price: 98, quantity: 4, status: 'PENDING' },
    { id: 'g3', index: 3, price: 97, quantity: 5, status: 'CANCELED' }
  ] };
  const rows = orderDetails(position);
  expect(rows).toHaveLength(4);
  expect(rows.map(r => r.percent)).toEqual([100,100,0,0]);
  expect(rows[1].filled).toBe(3); // Reducing a position does not undo its original fill.
});
test('unfilled first entry is listed once and price distance has an explicit direction', () => {
  expect(orderDetails({ fills: [], grid: [{ id: 'first', kind: 'ENTRY', quantity: 1, price: 99, status: 'PENDING' }] })[0].percent).toBe(0);
  expect(distancePercent(99,100)).toBeCloseTo(-1);
  expect(distancePercent(101,100)).toBeCloseTo(1);
  expect(distancePercent(100,0)).toBeNull();
});


test('target PnL follows edited target and current size, with known costs only',()=>{
 const {targetPnl}=require('./orderDetails');
 expect(targetPnl({side:'SHORT',quantity:2,averagePrice:100},90)).toBe(20);
 expect(targetPnl({side:'LONG',quantity:3,averagePrice:100},105)).toBe(15);
 expect(targetPnl({side:'SHORT',quantity:2,averagePrice:100,takerCommissionRate:.001,openCommissionUsdt:.2},90)).toBeCloseTo(19.62);
});
