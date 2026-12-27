// Keep exchange timestamps untouched. The OS selects the time zone, including historical DST.
export function chartTime(seconds = false) {
  const format = (options) => new Intl.DateTimeFormat('es-AR', options);
  const clock = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  const day = { day: '2-digit', month: 'short' };
  const full = format({ ...day, year: 'numeric', ...clock, ...(seconds ? { second: '2-digit' } : {}) });
  const ticks = [
    format({ ...day, year: '2-digit' }),
    format(day),
    format(day),
    format(clock),
    format({ ...clock, second: '2-digit' }),
  ];
  return {
    localization: { locale: 'es-AR', timeFormatter: (time) => full.format(time * 1000) },
    tickMarkFormatter: (time, type) => (ticks[type] || full).format(time * 1000),
  };
}

export function localDay(ms, offset = 0) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}
