import { DEFAULT_LAYOUT, normalizeLayout } from './workspaceLayout';
test('stored sizes are bounded and invalid values fall back to usable defaults', () => {
  expect(normalizeLayout({ top: 10, left: 900, right: NaN, chart: 0 })).toEqual({ ...DEFAULT_LAYOUT, top: 340, left: 320, chart: 340 });
  expect(normalizeLayout({ top: 450, ticket: 310 }).top).toBe(450);
});

test('news height persists within usable bounds',()=>{expect(normalizeLayout({notice:120}).notice).toBe(120);expect(normalizeLayout({notice:999}).notice).toBe(220);});
