import { displayMoney, displayPrice } from './displayNumbers';
test('currency uses two decimals and tiny prices retain their value', () => {
 expect(displayMoney(0.123456)).toBe('0,12');
 expect(displayPrice(84500.12345)).toBe('84.500,12');
 expect(displayPrice(.00452)).toBe('0,00452');
 expect(displayPrice(null)).toBe('—');
});
