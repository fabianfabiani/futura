// Convert legacy exposure units without increasing the configured initial margin.
export function migrateSizing(settings) {
  if (settings.sizeUnit === 'NOTIONAL_USDT') return { ...settings, sizeUnit: 'MARGIN_USDT', entryMargin: settings.entryNotional / settings.leverage,
    sizingNotice: 'Importe anterior convertido a USDT destinados a la operación, conservando el margen configurado.' };
  if (settings.sizeUnit === 'WALLET_PERCENT') return { ...settings, sizeUnit: 'BALANCE_MARGIN_PERCENT', walletPercent: settings.walletPercent / settings.leverage,
    sizingNotice: `Porcentaje anterior convertido de ${settings.walletPercent}% a ${settings.walletPercent / settings.leverage}% del saldo para conservar el margen. Podés modificarlo.` };
  if (settings.sizeUnit === 'AVAILABLE_MARGIN_PERCENT') return { ...settings, sizeUnit: 'BALANCE_MARGIN_PERCENT',
    sizingNotice: 'El porcentaje ahora se calcula sobre el saldo. Antes de cada entrada se comprueba el disponible.' };
  return settings;
}
