export const DEFAULT_TRADING_SETTINGS = {
  mode: 'SIMULATION',
  entryType: 'MARKET',
  firstPricePercent: 0,
  entryTimeoutSeconds: 30,
  simulatedBalance: 500,
  sizeUnit: 'NOTIONAL_USDT',
  entryNotional: 100,
  entryMargin: 5,
  walletPercent: 10,
  simulationFeePercent: 0.05,
  leverage: 10,
  marginType: 'CROSSED',
  gridEnabled: true,
  gridOrders: 6,
  gridFactor: 1.8,
  gridStepPercent: 2,
  gridDistanceMultiplier: '',
  gridInitialStepPercent: 1.8,
  tpEnabled: true,
  tpPercent: 0.65,
  trailingEnabled: true,
  trailingActivationPercent: 0.65,
  trailingCallbackPercent: 0.02,
  slEnabled: true,
  slPercent: 3,
  autoByAlerts: false,
  entrySoundEnabled: true,
  entrySoundVolume: 55,
  closeSoundEnabled: true,
  closeVoiceEnabled: false,
  closeSoundVolume: 35,
  closeSoundChoice: 1,
  maxOpenPositions: 3
};

export function positiveNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function clampInteger(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeTradingSettings(input = {}) {
  const merged = { ...DEFAULT_TRADING_SETTINGS, ...input };
  return {
    ...merged,
    entryType: merged.entryType === 'LIMIT' ? 'LIMIT' : 'MARKET',
    firstPricePercent: Number.isFinite(Number(merged.firstPricePercent)) ? Math.max(-99, Math.min(1000, Number(merged.firstPricePercent))) : 0,
    entryTimeoutSeconds: clampInteger(merged.entryTimeoutSeconds, 1, 86400, 30),
    simulatedBalance: positiveNumber(merged.simulatedBalance, 500),
    entryNotional: positiveNumber(merged.entryNotional, 100),
    entryMargin: positiveNumber(merged.entryMargin, 5),
    sizeUnit: ['BALANCE_MARGIN_PERCENT', 'WALLET_PERCENT', 'MARGIN_USDT', 'AVAILABLE_MARGIN_PERCENT'].includes(merged.sizeUnit) ? merged.sizeUnit : 'NOTIONAL_USDT',
    walletPercent: Math.min(100, positiveNumber(merged.walletPercent, 10)),
    simulationFeePercent: Number.isFinite(Number(merged.simulationFeePercent)) ? Math.min(5, Math.max(0, Number(merged.simulationFeePercent))) : 0.05,
    leverage: clampInteger(merged.leverage, 1, 125, 10),
    gridOrders: clampInteger(merged.gridOrders, 1, 30, 6),
    gridFactor: positiveNumber(merged.gridFactor, 1),
    gridStepPercent: positiveNumber(merged.gridStepPercent, 1),
    tpPercent: positiveNumber(merged.tpPercent, 0.65),
    trailingActivationPercent: positiveNumber(merged.trailingActivationPercent, 0.65),
    trailingCallbackPercent: positiveNumber(merged.trailingCallbackPercent, 0.02),
    slEnabled: merged.slEnabled!==false&&String(merged.slPercent??'').trim()!==''&&Number(merged.slPercent)!==0,
    slPercent: positiveNumber(merged.slPercent, 3),
    entrySoundVolume: Math.min(100, Math.max(0, Number(merged.entrySoundVolume) || 0)),
    closeSoundVolume: Math.min(100, Math.max(0, Number(merged.closeSoundVolume) || 0)),
    closeSoundChoice: clampInteger(merged.closeSoundChoice, 1, 5, 1),
    maxOpenPositions: clampInteger(merged.maxOpenPositions, 1, 50, 3)
  };
}

export function notionalToInitialMargin(notional, leverage) {
  const safeNotional = positiveNumber(notional, 0);
  const safeLeverage = positiveNumber(leverage, 1);
  return safeNotional / safeLeverage;
}

export function initialMarginToNotional(margin, leverage) {
  const safeMargin = positiveNumber(margin, 0);
  const safeLeverage = positiveNumber(leverage, 1);
  return safeMargin * safeLeverage;
}

export function buildGridPlan({
  side = 'LONG',
  entryPrice,
  entryNotional,
  leverage,
  gridOrders,
  factor,
  stepPercent, initialStepPercent, distanceMultiplier
}) {
  const price = positiveNumber(entryPrice, 0);
  const firstNotional = positiveNumber(entryNotional, 0);
  const lev = positiveNumber(leverage, 1);
  const count = clampInteger(gridOrders, 1, 30, 1);
  const mult = positiveNumber(factor, 1);
  const progressive=distanceMultiplier!==undefined&&distanceMultiplier!==null&&String(distanceMultiplier).trim()!=='';
  const ratio=progressive?Number(distanceMultiplier):1;
  const step=Number(progressive?initialStepPercent:stepPercent);
  if(count>1&&(!(step>0)||!Number.isFinite(step)||!Number.isFinite(ratio)||(progressive&&(ratio<.9||ratio>1.3))))return {orders:[],totalNotional:0,totalInitialMargin:0};
  let distance=0,gap=step;
  if (!(price > 0) || !(firstNotional > 0)) return { orders: [], totalNotional: 0, totalInitialMargin: 0 };

  const orders = [];
  let cumulativeNotional = 0;
  const weights = Array.from({ length: count }, (_, i) => Math.pow(mult, i));
  const weightTotal = weights.reduce((sum, w) => sum + w, 0);
  if (!Number.isFinite(weightTotal)) return { orders: [], totalNotional: 0, totalInitialMargin: 0 };
  for (let index = 0; index < count; index += 1) {
    const notional = index === count - 1 ? firstNotional - cumulativeNotional : firstNotional * weights[index] / weightTotal;
    const direction = side === 'SHORT' ? 1 : -1;
    if(index>0){distance+=gap;gap*=ratio;}
    if(distance>=100)return {orders:[],totalNotional:0,totalInitialMargin:0};
    const levelFactor = 1 + direction * distance / 100;
    const orderPrice = index === 0 ? price : price * levelFactor;
    if (!(orderPrice > 0) || !Number.isFinite(orderPrice)) return { orders: [], totalNotional: 0, totalInitialMargin: 0 };
    cumulativeNotional += notional;
    orders.push({
      index,
      kind: index === 0 ? 'ENTRY' : 'GRID',
      label: index === 0 ? 'Entrada' : `Grid ${index}`,
      price: orderPrice,
      notional,
      initialMargin: notionalToInitialMargin(notional, lev),
      cumulativeNotional,
      cumulativeInitialMargin: notionalToInitialMargin(cumulativeNotional, lev),
      distancePercent: index === 0 ? 0 : direction * distance
    });
  }
  return {
    orders,
    totalNotional: cumulativeNotional,
    totalInitialMargin: notionalToInitialMargin(cumulativeNotional, lev)
  };
}

export function weightedAveragePrice(fills) {
  let quantity = 0;
  let quote = 0;
  for (const fill of fills || []) {
    const qty = positiveNumber(fill.quantity, 0);
    const price = positiveNumber(fill.price, 0);
    quantity += qty;
    quote += qty * price;
  }
  return quantity > 0 ? quote / quantity : 0;
}

export function calculatePnl(side, quantity, averagePrice, currentPrice) {
  const qty = positiveNumber(quantity, 0);
  const avg = positiveNumber(averagePrice, 0);
  const current = positiveNumber(currentPrice, 0);
  if (!qty || !avg || !current) return 0;
  return side === 'SHORT' ? qty * (avg - current) : qty * (current - avg);
}

export function formatUsdt(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}


export function trailingActivationPrice(side, averagePrice, activationPercent) {
  const avg = positiveNumber(averagePrice, 0);
  const activation = positiveNumber(activationPercent, 0) / 100;
  if (!avg || !activation) return 0;
  return side === 'SHORT' ? avg * (1 - activation) : avg * (1 + activation);
}

export function trailingStopPrice(side, bestPrice, callbackPercent) {
  const best = positiveNumber(bestPrice, 0);
  const callback = positiveNumber(callbackPercent, 0) / 100;
  if (!best || !callback) return 0;
  return side === 'SHORT' ? best * (1 + callback) : best * (1 - callback);
}

export function updateTrailingState({ side, currentPrice, active = false, bestPrice = null, callbackPercent }) {
  const current = positiveNumber(currentPrice, 0);
  if (!current) return { active: Boolean(active), bestPrice, stopPrice: 0, retraced: false };
  if (!active) return { active: false, bestPrice, stopPrice: 0, retraced: false };
  const previousBest = positiveNumber(bestPrice, current);
  const nextBest = side === 'SHORT' ? Math.min(previousBest, current) : Math.max(previousBest, current);
  const stopPrice = trailingStopPrice(side, nextBest, callbackPercent);
  const retraced = stopPrice > 0 && (side === 'SHORT' ? current >= stopPrice : current <= stopPrice);
  return { active: true, bestPrice: nextBest, stopPrice, retraced };
}

export function evaluateTrailingTakeProfit({
  side,
  currentPrice,
  averagePrice,
  activationPercent,
  callbackPercent,
  active = false,
  bestPrice = null
}) {
  const current = positiveNumber(currentPrice, 0);
  const activationPrice = trailingActivationPrice(side, averagePrice, activationPercent);
  if (!current || !activationPrice) {
    return { active: Boolean(active), activatedNow: false, activationPrice, bestPrice, stopPrice: 0, retraced: false };
  }

  const reachedActivation = side === 'SHORT' ? current <= activationPrice : current >= activationPrice;
  const nextActive = Boolean(active) || reachedActivation;
  if (!nextActive) {
    return { active: false, activatedNow: false, activationPrice, bestPrice, stopPrice: 0, retraced: false };
  }

  const trailing = updateTrailingState({
    side,
    currentPrice: current,
    active: true,
    bestPrice: active ? bestPrice : current,
    callbackPercent
  });
  return {
    ...trailing,
    activatedNow: !active && reachedActivation,
    activationPrice
  };
}
