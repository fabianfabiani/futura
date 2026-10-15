import { valueSimulation, gridBudget } from './simulationAccounting';

const position = { side: 'LONG', quantity: 2, averagePrice: 100, usedInitialMargin: 10,
  fills: [{ price: 100, quantity: 2 }], strategy: { simulationFeePercent: 0.05 } };

test('entrada y salida descuentan comisión por sus propios nominales', () => {
  expect(valueSimulation(position, 101)).toEqual(expect.objectContaining({ grossPnl: 2,
    entryFees: 0.1, closingFee: 0.101, pnl: 1.799, feesEstimated: true }));
  expect(valueSimulation(position, 101, true).feesEstimated).toBe(false);
});
test('sin movimiento el neto es negativo y SHORT usa la misma contabilidad', () => {
  expect(valueSimulation(position, 100).pnl).toBeCloseTo(-0.2);
  expect(valueSimulation({ ...position, side: 'SHORT' }, 99).pnl).toBeCloseTo(1.801);
});
test('presupuesto porcentual no multiplica por apalancamiento', () => {
  expect(gridBudget({sizeUnit:'WALLET_PERCENT',walletPercent:10,leverage:20},1000)).toBe(100);
  expect(gridBudget({sizeUnit:'NOTIONAL_USDT',entryNotional:80},1000)).toBe(80);
});
test('posiciones históricas sin tarifa no reciben comisiones inventadas', () => {
  expect(valueSimulation({...position,strategy:{}},101).pnl).toBe(2);
});
