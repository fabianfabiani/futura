import { reviewContractGrid } from './contractRules';
const contract = {
  status: 'TRADING', quoteAsset: 'USDT', contractType: 'PERPETUAL', pricePrecision: 8, quantityPrecision: 8,
  filters: [
    { filterType: 'PRICE_FILTER', tickSize: '0.05', minPrice: '0.05', maxPrice: '100000' },
    { filterType: 'LOT_SIZE', stepSize: '0.002', minQty: '0.002', maxQty: '100' },
    { filterType: 'MARKET_LOT_SIZE', stepSize: '0', minQty: '0.002', maxQty: '10' },
    { filterType: 'MIN_NOTIONAL', notional: '5' }
  ]
};
const plan = (price, notional) => ({ orders: [{ index: 0, label: 'Entrada', price, notional }] });
test.each([['LONG', '100'], ['SHORT', '100.05']])('ajusta %s sin usar precision ni exceder presupuesto', (side, expected) => {
  const result = reviewContractGrid(contract, plan(100.03, 10), side, 'LIMIT');
  expect(result.valid).toBe(true);
  expect(result.rows[0].price).toBe(expected);
  expect(Number(result.rows[0].notional)).toBeLessThanOrEqual(10);
  expect(result.rows[0].quantity).toBe(side === 'LONG' ? '0.1' : '0.098');
});
test('acepta exactamente el mínimo, rechaza al quedar debajo tras redondeo', () => {
  expect(reviewContractGrid(contract, plan(100, 5), 'LONG', 'LIMIT').valid).toBe(true);
  expect(reviewContractGrid(contract, plan(100, 4.999), 'LONG', 'LIMIT').rows[0].issues).toContain('nominal menor a 5 USDT');
});
test('mercado no ajusta precio y respeta el máximo de mercado', () => {
  const result = reviewContractGrid(contract, plan(100.03, 2000), 'LONG');
  expect(result.rows[0].price).toBe('100.03');
  expect(result.rows[0].issues).toContain('cantidad fuera del rango');
});
test('pasos diminutos y notación exponencial mantienen precisión', () => {
  const small = { ...contract, filters: contract.filters.map(f => f.filterType === 'PRICE_FILTER' ?
    { ...f, minPrice: '0.00000001', tickSize: '0.00000001' } : f) };
  const result = reviewContractGrid(small, plan(3e-8, 3e-8), 'LONG', 'LIMIT');
  expect(result.available).toBe(true);
  expect(result.rows[0].price).toBe('0.00000003');
  expect(result.rows[0].quantity).toBe('1');
});
test('detecta niveles coincidentes y metadatos ausentes o inválidos', () => {
  const duplicate = { orders: [...plan(100.01, 10).orders, { ...plan(100.02, 10).orders[0], index: 1 }] };
  expect(reviewContractGrid(contract, duplicate, 'LONG', 'LIMIT').rows[1].issues).toContain('precio coincide con otra orden del grid');
  expect(reviewContractGrid(null, duplicate, 'LONG').available).toBe(false);
  expect(reviewContractGrid({ ...contract, filters: [] }, duplicate, 'LONG').available).toBe(false);
  expect(reviewContractGrid(contract, plan(NaN, 10), 'LONG').available).toBe(false);
  expect(reviewContractGrid({ ...contract, status: 'SETTLING' }, duplicate, 'LONG').available).toBe(false);
});
