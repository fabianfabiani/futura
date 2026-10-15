import { migrateSizing } from './tradeSizing';
import { gridBudget } from './simulationAccounting';
test('legacy percentages and fixed exposure retain their margin after conversion', () => {
  for (const old of [
    { sizeUnit: 'NOTIONAL_USDT', entryNotional: 100, leverage: 20 },
    { sizeUnit: 'WALLET_PERCENT', walletPercent: 10, leverage: 20 }
  ]) {
    const next = migrateSizing(old);
    expect(gridBudget(next, 500, 200)).toBeCloseTo(gridBudget(old, 500, 200));
    expect(migrateSizing(next)).toEqual(next);
  }
});
test('new percentage applies to balance, not remaining margin', () => {
  expect(gridBudget({ sizeUnit: 'BALANCE_MARGIN_PERCENT', walletPercent: 10, leverage: 20 }, 500, 200)).toBe(1000);
});
