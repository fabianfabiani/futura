import { calculatePnl } from './gridMath';

// A configurable SIM assumption, never a claim about the user's Binance tier.
export function feeRate(position) {
  const percent = Number(position.strategy?.simulationFeePercent ?? 0);
  return Number.isFinite(percent) && percent >= 0 ? percent / 100 : 0;
}

export function entryFees(position) {
  return (position.fills || []).reduce((sum, fill) => sum + Number(fill.price) * Number(fill.remainingQuantity ?? fill.quantity) * feeRate(position), 0);
}

export function valueSimulation(position, currentPrice, closed = false) {
  const grossPnl = calculatePnl(position.side, position.quantity, position.averagePrice, currentPrice);
  const openingFees = entryFees(position);
  const closingFee = Number(position.quantity) * Number(currentPrice) * feeRate(position);
  const pnl = grossPnl - openingFees - closingFee;
  return { grossPnl, entryFees: openingFees, closingFee, feesEstimated: !closed,
    pnl, roe: position.usedInitialMargin > 0 ? pnl / position.usedInitialMargin * 100 : 0 };
}

export function gridBudget(settings, walletBalance, availableMargin = walletBalance) {
  if (settings.sizeUnit === 'BALANCE_MARGIN_PERCENT') return Math.max(0, walletBalance) * settings.walletPercent / 100 * settings.leverage;
  if (settings.sizeUnit === 'MARGIN_USDT') return settings.entryMargin * settings.leverage;
  if (settings.sizeUnit === 'AVAILABLE_MARGIN_PERCENT') return Math.max(0, availableMargin) * settings.walletPercent / 100 * settings.leverage;
  if (settings.sizeUnit === 'WALLET_PERCENT') return Math.max(0, walletBalance) * settings.walletPercent / 100;
  return settings.entryNotional;
}

// Percentage budgets include margin and estimated entry + exit fees for the whole grid.
export function percentageTradeBudget(available, percent, leverage, feePercent) {
  const total = Math.max(0, Number(available)) * Number(percent) / 100;
  const rate = Math.max(0, Number(feePercent) || 0) / 100;
  return rate === 0 ? total * Number(leverage) : total / (1 / Number(leverage) + 2 * rate) * (1 - 1e-12);
}
