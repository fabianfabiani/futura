import { changePair, directions, sideFor, forbidden } from './pairRules';

test('Scanner edits, exceptions and global blocking preserve unrelated profile rules', () => {
  let profiles = [
    { id: '1', onlyShort: 'ETHUSDT' },
    { id: '2', onlyLong: 'BTCUSDT' },
  ];
  const set = (mode, id = '') => {
    profiles = changePair(profiles, {}, 'BTCUSDT', id, mode).profiles;
  };
  set('SHORT', '1');
  expect(forbidden(profiles[0], 'BTCUSDT', 'LONG')).toBe(true);
  expect(sideFor(profiles[1], 'BTCUSDT')).toBe('LONG');
  set('ADD');
  const edit = changePair(profiles, {}, 'BTCUSDT', '', 'MANUAL');
  expect(edit.settings.noAutomatic).toBe('BTCUSDT');
  expect(edit.profiles).toEqual(profiles);
  set('LONG');
  expect(profiles[0]).toMatchObject({ onlyLong: 'BTCUSDT', onlyShort: 'ETHUSDT', whitelist: 'BTCUSDT' });
  set('');
  expect(sideFor(profiles[0], 'BTCUSDT')).toBe('');
  expect(() => directions({ onlyLong: 'btcUsdt', onlyShort: 'BTCUSDT' })).toThrow();
});
