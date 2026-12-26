import { validateConfiguration } from './configurationValidation';
import { pairs } from './pairRules';

export const momentumDefaults = {
  rvol: 2,
  buyShare: 55,
  breakout: true,
  slippage: 0.5,
  expiry: 8,
  watchSymbols: '',
  unrestricted: false,
};
export function alertFilters(value) {
  const momentum = value.entryLogic === 'MOMENTUM';
  const filters = { entryLogic: momentum ? 'MOMENTUM' : 'REVERSAL' };
  const num = (key, min, max = Infinity, integer = false) => {
    const n = Number(String(value[key] ?? momentumDefaults[key] ?? '').replace(',', '.'));
    if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n)))
      throw Error('Revisá los límites y filtros de la alerta.');
    filters[key] = n;
    return n;
  };
  for (const [key, low] of [
    ['maxPrice', 'minPrice'],
    ['maxVolume', 'minVolume'],
  ]) {
    if (num(key, 0) && filters[key] < Number(value[low] || 0))
      throw Error('El máximo debe ser igual o mayor al mínimo.');
  }
  if (momentum) {
    filters.direction = 'UP';
    num('windowMinutes', 1, 60, true);
    num('rvol', 0, 10000);
    num('buyShare', 0, 100);
    num('slippage', 0.01, 5);
    num('expiry', 1, 15, true);
    filters.breakout = value.breakout !== false;
    const symbols = pairs(value.watchSymbols);
    if (symbols.length > 1000 || symbols.some((s) => !/^[\p{L}\p{N}]{1,40}USDT$/u.test(s)))
      throw Error('Usá pares completos para Momentum.');
    filters.watchSymbols = symbols.join(', ');
    filters.unrestricted = !!value.unrestricted;
    if (!symbols.length && !filters.maxVolume && !filters.maxPrice && !filters.unrestricted)
      throw Error('Definí pares, un máximo de precio o volumen, o autorizá reservar todo el mercado.');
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
