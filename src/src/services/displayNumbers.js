// Display only: never use these strings to size or submit an order.
export function displayMoney(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function displayPrice(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value), abs = Math.abs(n);
  const digits = abs > 0 && abs < 1 ? Math.min(12, Math.max(2, 2 - Math.floor(Math.log10(abs)))) : 2;
  return n.toLocaleString('es-AR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
