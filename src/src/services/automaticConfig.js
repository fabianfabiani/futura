import { migrateSizing } from './tradeSizing';
import { ownStrategy } from './strategyProfiles';

function strategy(s) {
  const percent = s.sizeUnit === 'BALANCE_MARGIN_PERCENT',
    risk = s.sizeUnit === 'RISK_USDT';
  return {
    entryType: s.entryType,
    firstPricePercent: s.firstPricePercent,
    maxOpenPositions: s.maxOpenPositions,
    leverage: s.leverage,
    marginType: s.marginType,
    budget: {
      unit: percent ? 'PERCENT' : 'USDT',
      amount: String(percent ? s.walletPercent : risk ? s.riskUSDT : s.entryMargin),
    },
    ...(risk ? { riskUSDT: String(s.riskUSDT) } : {}),
    protection: {
      tpEnabled: s.tpEnabled,
      slEnabled: s.slEnabled !== false && String(s.slPercent ?? '').trim() !== '' && Number(s.slPercent) !== 0,
      tpPercent: String(s.tpPercent),
      slPercent: String(s.slPercent),
      ...(s.trailingEnabled
        ? {
            trailing: true,
            activationPercent: String(s.trailingActivationPercent),
            callbackPercent: String(s.trailingCallbackPercent),
          }
        : {}),
    },
    grid:
      s.gridEnabled && s.gridOrders > 1
        ? {
            count: s.gridOrders - 1,
            stepPercent: String(s.gridStepPercent),
            factor: String(s.gridFactor),
            ...(s.gridDistanceMultiplier !== undefined &&
            s.gridDistanceMultiplier !== null &&
            String(s.gridDistanceMultiplier).trim() !== ''
              ? {
                  distanceMultiplier: String(s.gridDistanceMultiplier),
                  initialStepPercent: String(s.gridInitialStepPercent),
                }
              : {}),
          }
        : null,
  };
}
export function automaticConfig(settings, profiles, noAutomatic = '') {
  const s = migrateSizing(settings);
  return {
    ...strategy(s),
    noAutomatic: String(noAutomatic)
      .toUpperCase()
      .split(/[\s,;]+/)
      .filter(Boolean),
    reservedSymbols: (profiles || []).filter((p) => p.exclusiveSymbol).map((p) => p.exclusiveSymbol),
    profiles: (profiles || [])
      .filter((p) => p.enabled)
      .map((p) => {
        const m = p.entryLogic === 'MOMENTUM',
          own = ownStrategy(s, p);
        if (m && !own)
          throw Error(p.name + ' · Guardá su estrategia Momentum LONG en Configuración antes de activar.');
        return {
          id: p.id,
          name: p.name,
          enabled: true,
          threshold: p.threshold,
          windowMinutes: p.windowMinutes,
          minPrice: p.minPrice,
          minVolume: p.minVolume,
          whitelist: p.whitelist,
          onlyLong: p.onlyLong || '',
          onlyShort: p.onlyShort || '',
          direction: p.direction || 'BOTH',
          maxPrice: p.maxPrice || 0,
          maxVolume: p.maxVolume || 0,
          ...(p.exclusiveSymbol
            ? { exclusiveSymbol: p.exclusiveSymbol, signalMode: 'CLOSED_WINDOW', strategy: p.strategy }
            : own
              ? {
                  strategy: strategy({ ...s, ...own, entryType: 'MARKET', firstPricePercent: 0 }),
                  limit: own.maxOpenPositions,
                  blockAfterClose: own.blockAfterClose === true,
                  skipDefense: own.defensePolicy === 'off',
                }
              : {}),
          ...(m
            ? {
                momentum: {
                  rvol: p.rvol,
                  buyShare: p.buyShare,
                  expiry: p.expiry,
                  slippage: p.slippage,
                  breakout: p.breakout,
                  watchSymbols: p.watchSymbols,
                  unrestricted: p.unrestricted,
                },
              }
            : {}),
        };
      }),
  };
}
