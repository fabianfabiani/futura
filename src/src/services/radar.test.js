import { groupBars, summarize, status, median } from './radar';
test('Radar statistics use full windows and conditional denominators', () => {
  const rows = [
    { up: 100, change: -2, pull: -40, peak: 60000 },
    { up: 70, change: 10, pull: -35, peak: 600000 },
    { up: 110, change: 0, pull: -10, peak: 60000 },
  ].map((r) => ({ launch: true, at: 0, samples: { 60: r } }));
  const s = summarize([...rows, { launch: true }, { ...rows[0], cancelled: true }], 60, 100);
  expect(s.rows).toHaveLength(3);
  expect(s.winners).toHaveLength(2);
  expect(s.pulls[3].rows).toHaveLength(1);
  expect(s.bins.map((b) => b.rows.length)).toEqual([2, 1, 0]);
  expect(s.outcomes.map((b) => b.rows.length)).toEqual([1, 1, 1]);
  expect(median([5, 1, 7, 3])).toBe(4);
});
test('a scheduled open needs live activity or historical verification', () => {
  expect(status({ at: 10, launch: true }, 15)).toBe('Esperando apertura');
  expect(
    groupBars(
      [
        [1000, 1, 3, 1, 2, 6],
        [2000, 2, 5, 2, 4, 8],
        [13000, 1, 2, 1, 2, 5],
      ],
      5000,
    ),
  ).toEqual([
    { time: 0, open: 1, high: 5, low: 1, close: 4, value: 14 },
    { time: 10000, open: 1, high: 2, low: 1, close: 2, value: 5 },
  ]);
});
