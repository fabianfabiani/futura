export function pairs(value) {
  return [
    ...new Set(
      String(value || '')
        .toUpperCase()
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ];
}
export function directions(value) {
  const onlyLong = pairs(value.onlyLong),
    onlyShort = pairs(value.onlyShort);
  if (
    [onlyLong, onlyShort].some(
      (list) => list.length > 1000 || list.some((s) => !/^[\p{L}\p{N}]{1,40}USDT$/u.test(s)),
    )
  )
    throw Error('Usá pares completos en Solo LONG y Solo SHORT, por ejemplo BTCUSDT.');
  const conflict = onlyLong.find((s) => onlyShort.includes(s));
  if (conflict) throw Error(conflict + ' figura en ambas direcciones de la misma alerta.');
  return { onlyLong: onlyLong.join(', '), onlyShort: onlyShort.join(', ') };
}
export function sideFor(profile, symbol) {
  if (pairs(profile?.onlyLong).includes(symbol)) return 'LONG';
  if (pairs(profile?.onlyShort).includes(symbol)) return 'SHORT';
  return '';
}
export function forbidden(profile, symbol, side) {
  const allowed = sideFor(profile, symbol);
  return Boolean(allowed && allowed !== side);
}
export function setMembership(list, symbol, enabled) {
  const result = new Set(pairs(list));
  if (enabled) result.add(symbol);
  else result.delete(symbol);
  return [...result].join(', ');
}
export function changePair(profiles, settings, symbol, id, mode) {
  const next = profiles.map((p) => {
    if ((id && id !== p.id) || mode === 'MANUAL' || mode === 'AUTO') return p;
    if (mode === 'RESERVE' || mode === 'UNRESERVE') {
      if (p.entryLogic !== 'MOMENTUM' || !id) return p;
      const watchSymbols = setMembership(p.watchSymbols, symbol, mode === 'RESERVE');
      if (!watchSymbols && !p.maxPrice && !p.maxVolume && !p.unrestricted)
        throw Error('Definí primero los límites del perfil en Config. alertas.');
      return { ...p, watchSymbols };
    }
    if (mode === 'ADD' || mode === 'REMOVE')
      return { ...p, whitelist: setMembership(p.whitelist, symbol, mode === 'ADD') };

    return {
      ...p,
      ...directions({
        onlyLong: setMembership(p.onlyLong, symbol, mode === 'LONG'),
        onlyShort: setMembership(p.onlyShort, symbol, mode === 'SHORT'),
      }),
    };
  });
  return {
    profiles: next,
    settings: ['MANUAL', 'AUTO'].includes(mode)
      ? { ...settings, noAutomatic: setMembership(settings.noAutomatic, symbol, mode === 'MANUAL') }
      : settings,
  };
}
