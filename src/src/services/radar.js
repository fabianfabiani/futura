export function radarSettings(news = {}) {
  const r = news.radar || {};
  return {
    enabled: true,
    voice: news.binanceVoice !== false,
    mail: false,
    track: true,
    badge: true,
    hours: 2,
    minutes: 15,
    rise: 100,
    pull: 0,
    retention: 365,
    ...r,
  };
}
export function control(type, value = '') {
  return window.futuraRadar?.control(type, value)?.catch(() => {});
}
export const num = (n, digits = 2) =>
  Number.isFinite(n) ? n.toLocaleString('es-AR', { maximumFractionDigits: digits }) : '—';
export const price = (n) => num(n, 10);
export const percent = (n) => (Number.isFinite(n) ? (n > 0 ? '+' : '') + num(n) + '%' : '—');
export const pct = (p, b) => (p > 0 && b > 0 ? 100 * (p / b - 1) : null);
const tz = 'America/Argentina/Buenos_Aires';
const dateFormat = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: tz,
});
export const date = (t) => (t ? dateFormat.format(t) : 'Sin confirmar');
export const period = (n) => (n >= 1440 ? n / 1440 + ' d' : n >= 60 ? n / 60 + ' h' : n + ' min');
export const left = (ms) => {
  if (!(ms > 0)) return '—';
  const seconds = Math.ceil(ms / 1000),
    days = Math.floor(seconds / 86400);
  return (
    (days ? days + ' d ' : '') +
    [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
  );
};
export function status(e, now) {
  if (e.cancelled || e.change === 'Aplazado') return e.change;
  if (!e.at) return 'Sin confirmar';
  if (!e.launch) return e.at > now ? 'Programado' : 'Fecha cumplida';
  if (e.opened)
    return e.until >= e.at + 604800000
      ? 'Seguimiento completo'
      : e.status === 'TRADING' || e.last > now - 60000
        ? 'Cotizando'
        : 'Apertura registrada';
  if (e.at <= now) return now - e.at < 3600000 ? 'Esperando apertura' : 'Sin verificar';
  return e.at - now <= 900000 ? 'Inminente' : e.change || 'Programado';
}
export const median = (values) => {
  const a = values.filter(Number.isFinite).sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length ? (a[mid] + a[Math.floor((a.length - 1) / 2)]) / 2 : null;
};
export function summarize(events, horizon, threshold) {
  const rows = events
    .filter((e) => e.launch && !e.cancelled && e.samples?.[horizon])
    .map((e) => ({ e, ...e.samples[horizon] }));
  const winners = rows.filter((r) => r.up + 1e-8 >= threshold);
  const split = [0, 5, 15, 60, 240, 720, 1440, 4320].filter((n) => n < horizon);
  const bins = split.map((a, i) => ({
    label: period(a) + ' – ' + period(split[i + 1] || horizon),
    rows: rows.filter((r) => r.peak - r.e.at >= a * 60000 && r.peak - r.e.at < (split[i + 1] || horizon) * 60000),
  }));
  return {
    rows,
    winners,
    bins,
    gains: [25, 50, 100, 150, 200, 300].map((n) => ({
      label: '+' + n + '%',
      rows: rows.filter((r) => r.up + 1e-8 >= n),
    })),
    pulls: [5, 10, 20, 30, 40, 50, 70].map((n) => ({
      label: '−' + n + '%',
      rows: winners.filter((r) => r.pull <= -n + 1e-8),
    })),
    outcomes: [
      ['Al alza', '#25cda0', 1],
      ['A la baja', '#ff6a82', -1],
      ['Sin cambio', '#8497b6', 0],
    ].map(([label, color, sign]) => ({ label, color, rows: rows.filter((r) => Math.sign(r.change) === sign) })),
  };
}
export function groupBars(rows, step) {
  const bars = [];
  for (const [time, o, h, l, c, v] of rows) {
    const t = Math.floor(time / step) * step;
    const last = bars.at(-1);
    if (last?.time === t) {
      last.high = Math.max(last.high, h);
      last.low = Math.min(last.low, l);
      last.close = c;
      last.value += v;
    } else bars.push({ time: t, open: o, high: h, low: l, close: c, value: v });
  }
  return bars;
}
