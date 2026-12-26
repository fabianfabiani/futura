import { validateConfiguration } from './configurationValidation';
import { pairs } from './pairRules';
import { exclusiveBudget } from './candidateAlert';

export const momentumDefaults = {
  rvol: 2,
  buyShare: 55,
  breakout: true,
  slippage: 0.5,
  expiry: 8,
  watchSymbols: '',
  unrestricted: false,
};
// Stored in USDT. Only apply the preset when choosing Momentum, never when loading a profile.
export const momentumPreset = {
  ...momentumDefaults,
  threshold: 10,
  windowMinutes: 5,
  direction: 'UP',
  minPrice: 0.001,
  maxPrice: '',
  minVolume: 10000000,
  maxVolume: 15000000,
};
export const momentumRanges = {
  windowMinutes: [1, 60, true],
  rvol: [0, 10000],
  buyShare: [0, 100],
  slippage: [0.01, 5],
  expiry: [1, 15, true],
};
export function numericLimits(key) {
  const [min, max, integer = false] = momentumRanges[key] || [0, undefined, false];
  return { inputProps: { min, max, step: integer ? 1 : key === 'slippage' ? 0.01 : 'any' }, integer };
}
export function alertIssues(value) {
  const issues = {},
    m = value.entryLogic === 'MOMENTUM';
  if (value.exclusiveSymbol) {
    try {
      exclusiveBudget(value.strategy?.budget);
    } catch {
      issues.budget =
        value.strategy?.budget?.unit === 'PERCENT'
          ? 'Ingresá más de 0 y hasta 100 %, con hasta 18 decimales.'
          : 'Ingresá un importe positivo con hasta 18 decimales.';
    }
  } else {
    for (const key of ['threshold', 'windowMinutes', 'minPrice', 'minVolume']) {
      if (value[key] === undefined) continue;
      const n = Number(value[key]),
        positive = key === 'threshold' || key === 'windowMinutes';
      if (!Number.isFinite(n) || (positive ? n <= 0 : n < 0))
        issues[key] = positive ? 'Ingresá un valor mayor que 0.' : 'Ingresá 0 o un valor positivo.';
    }
    for (const [key, minimum, unit, scale] of [
      ['maxVolume', 'minVolume', 'M USDT', 1000000],
      ['maxPrice', 'minPrice', 'USDT', 1],
    ]) {
      const high = Number(value[key] || 0),
        low = Number(value[minimum] || 0);
      if (!Number.isFinite(high) || high < 0) issues[key] = 'Ingresá 0 o un valor positivo.';
      else if (high && high < low)
        issues[key] =
          'Ingresá al menos ' + String(low / scale).replace('.', ',') + ' ' + unit + ' o dejá el campo vacío.';
    }
    if (m) {
      for (const [key, [min, max, integer]] of Object.entries(momentumRanges)) {
        const raw = String(value[key] ?? momentumDefaults[key] ?? '')
          .trim()
          .replace(',', '.');
        const n = Number(raw);
        if (!raw || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n)))
          issues[key] =
            (integer ? 'Ingresá un entero de ' : 'Ingresá un valor de ') +
            String(min).replace('.', ',') +
            ' a ' +
            max +
            '.';
      }
      if (
        !pairs(value.watchSymbols).length &&
        !Number(value.maxVolume) &&
        !Number(value.maxPrice) &&
        !value.unrestricted
      )
        issues.watchSymbols = 'Indicá pares, un máximo de volumen o precio, o activá la reserva sin máximos.';
    }
  }
  const fields = ['onlyLong', 'onlyShort', 'noAutomatic'];
  if (!value.exclusiveSymbol) fields.push('whitelist');
  if (m && !value.exclusiveSymbol) fields.push('watchSymbols');
  for (const key of fields) {
    const list = pairs(value[key]);
    if (list.length > 1000 && key !== 'noAutomatic') issues[key] = 'Se permiten hasta 1000 pares.';
    else if (list.some((s) => !/^[\p{L}\p{N}]{1,40}USDT$/u.test(s)))
      issues[key] = 'Usá pares completos, por ejemplo BTCUSDT, ETHUSDT.';
  }
  const short = new Set(pairs(value.onlyShort)),
    conflict = pairs(value.onlyLong).find((s) => short.has(s));
  if (conflict) issues.onlyLong = issues.onlyShort = conflict + ' solo puede figurar en una de las dos listas.';
  return issues;
}
export function alertFilters(value) {
  const issues = alertIssues(value);
  if (Object.keys(issues).length) throw Error(Object.values(issues)[0]);
  const momentum = value.entryLogic === 'MOMENTUM';
  const filters = { entryLogic: momentum ? 'MOMENTUM' : 'REVERSAL' };
  filters.maxPrice = Number(value.maxPrice || 0);
  filters.maxVolume = Number(value.maxVolume || 0);
  if (momentum) {
    filters.direction = 'UP';
    for (const key of Object.keys(momentumRanges))
      filters[key] = Number(String(value[key] ?? momentumDefaults[key]).replace(',', '.'));
    filters.breakout = value.breakout !== false;
    filters.watchSymbols = pairs(value.watchSymbols).join(', ');
    filters.unrestricted = !!value.unrestricted;
  }
  return filters;
}
const keys = [
  'sizeUnit',
  'walletPercent',
  'entryMargin',
  'leverage',
  'marginType',
  'gridEnabled',
  'gridOrders',
  'gridStepPercent',
  'gridFactor',
  'gridDistanceMultiplier',
  'gridInitialStepPercent',
  'tpEnabled',
  'tpPercent',
  'slEnabled',
  'slPercent',
  'trailingEnabled',
  'trailingActivationPercent',
  'trailingCallbackPercent',
  'maxOpenPositions',
  'blockAfterClose',
  'riskUSDT',
  'defensePolicy',
];
export function strategyFields(s) {
  return Object.fromEntries(keys.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
}
export function initialStrategy(profile, base) {
  const common = { ...strategyFields(base), blockAfterClose: false, defensePolicy: 'inherit' };
  return profile?.entryLogic === 'MOMENTUM'
    ? {
        ...common,
        gridEnabled: false,
        slEnabled: true,
        blockAfterClose: true,
        defensePolicy: 'off',
        leverage: 1,
        marginType: 'ISOLATED',
        maxOpenPositions: 1,
        sizeUnit: 'BALANCE_MARGIN_PERCENT',
        walletPercent: '',
        riskUSDT: '',
      }
    : common;
}
export function validatedStrategies(settings, profiles) {
  const overrides = { ...settings.strategyOverrides };
  for (const p of profiles || []) {
    const own = overrides[p.id];
    if (!own || p.exclusiveSymbol) continue;
    const risk = own.sizeUnit === 'RISK_USDT',
      m = p.entryLogic === 'MOMENTUM';
    if (m && own.kind !== 'MOMENTUM') continue;
    if (
      risk &&
      (own.gridEnabled || !own.slEnabled || !(Number(own.riskUSDT) > 0) || !Number.isFinite(Number(own.riskUSDT)))
    )
      throw Error(p.name + ' · Riesgo por operación requiere importe positivo, SL y grid apagado.');
    if (m && !own.slEnabled) throw Error(p.name + ' · Activá SL para Momentum.');
    if (own.trailingEnabled && Number(own.trailingCallbackPercent) >= Number(own.trailingActivationPercent))
      throw Error(p.name + ' · El retroceso debe ser menor a la activación.');
    const checked = validateConfiguration({
      ...settings,
      ...own,
      mode: 'REAL',
      entryType: 'MARKET',
      firstPricePercent: 0,
      ...(risk ? { entryMargin: settings.entryMargin || 1 } : {}),
    });
    overrides[p.id] = { ...strategyFields(checked), kind: own.kind };
  }
  return overrides;
}
export function matchesBounds(p, tick) {
  return (
    (!p.maxPrice || tick.price <= p.maxPrice) &&
    (!p.maxVolume || tick.volume24h <= p.maxVolume) &&
    (p.entryLogic !== 'MOMENTUM' || !p.watchSymbols || pairs(p.watchSymbols).includes(tick.symbol))
  );
}
export function ownStrategy(settings, p) {
  const own = settings.strategyOverrides?.[p.id];
  return own?.kind === (p.entryLogic === 'MOMENTUM' ? 'MOMENTUM' : 'REVERSAL') ? own : null;
}
