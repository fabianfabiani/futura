export const DEFAULT_LAYOUT = { top: 560, scanner: 540, chart: 540, ticket: 540, left: 210, right: 330, notice: 88 };
export function normalizeLayout(value = {}) {
  const limits = { top: [340,1000], scanner: [240,1000], chart: [340,1000], ticket: [280,1000], left: [180,320], right: [280,460], notice: [56,220] };
  return Object.fromEntries(Object.entries(DEFAULT_LAYOUT).map(([key, fallback]) => [key, Number.isFinite(value[key]) ? Math.max(limits[key][0], Math.min(limits[key][1], value[key])) : fallback]));
}
