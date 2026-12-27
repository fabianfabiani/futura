import { chartTime, localDay } from './chartTime';
test('axis, crosshair and local calendar use the computer clock at midnight', () => {
  const local = new Date(2026, 11, 26, 23, 14, 31),
    t = local.getTime() / 1000;
  const { tickMarkFormatter, localization } = chartTime(true);
  expect(tickMarkFormatter(t, 3)).toBe('23:14');
  expect(tickMarkFormatter(t, 4)).toBe('23:14:31');
  expect(tickMarkFormatter(t, 2)).toContain('26');
  expect(localization.timeFormatter(t)).toContain('23:14:31');
  expect(localDay(t * 1000, 1)).toBe(new Date(2026, 11, 27).getTime());
});
