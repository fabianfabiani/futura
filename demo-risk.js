const SCALE = 10n ** 36n;
function decimal(value) {
  if (!/^\d+(\.\d{1,36})?$/.test(String(value))) throw Error('Datos de riesgo inválidos o incompletos.');
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(36, '0'));
}
function format(value) {
  return `${value / SCALE}.${String(value % SCALE).padStart(36, '0')}`.replace(/\.?0+$/, '');
}
const ceil = (n, d) => (n + d - 1n) / d;
async function notionalLimit(client, config) {
  if (config.maxNotionalValue !== undefined && decimal(config.maxNotionalValue) > 0n) return String(config.maxNotionalValue);
  // A zero/missing symbolConfig cap is not a usable trading limit. Read the
  // authenticated account brackets; never turn missing limits into infinity.
  const result = await client.signed('/fapi/v1/leverageBracket', { symbol: config.symbol });
  const rows = Array.isArray(result) ? result : [result];
  const matches = rows.filter(row => row?.symbol === config.symbol);
  if (matches.length !== 1 || !Array.isArray(matches[0].brackets) || !matches[0].brackets.length) throw Error('No se pudo verificar el límite de apalancamiento de Binance.');
  let cap = 0n, floor = 0n, previousLeverage = Infinity;
  for (const bracket of matches[0].brackets) {
    const upper = decimal(bracket.notionalCap), lower = decimal(bracket.notionalFloor);
    if (lower !== floor || upper <= lower || !Number.isInteger(bracket.initialLeverage) || bracket.initialLeverage < 1 || bracket.initialLeverage > previousLeverage) throw Error('Tramos de apalancamiento de Binance inválidos.');
    // The authenticated response supplies account-specific caps. Do not apply
    // notionalCoef a second time to the returned thresholds.
    if (config.leverage <= bracket.initialLeverage) cap = upper;
    floor = upper; previousLeverage = bracket.initialLeverage;
  }
  if (!cap) throw Error('El apalancamiento elegido no está permitido para este par.');
  return format(cap);
}
async function assessEntry(client, account, contract, quantity, existingQuantity = '0', context = null) {
  const symbol = contract.symbol;
  const [multi, configs, commission, mark] = await Promise.all([
    context?.multi || client.signed('/fapi/v1/multiAssetsMargin'),
    context ? [context.config] : client.signed('/fapi/v1/symbolConfig', { symbol }),
    context?.commission || client.signed('/fapi/v1/commissionRate', { symbol }),
    context?.mark || client.markPrice(symbol)
  ]);
  if (multi.multiAssetsMargin !== false) throw Error('Las entradas requieren margen de un solo activo.');
  const config = Array.isArray(configs) && configs.find(row => row.symbol === symbol);
  if (!config || !Number.isInteger(config.leverage) || config.leverage < 1 ||
      !['CROSSED', 'ISOLATED'].includes(config.marginType)) throw Error('No se pudo verificar el apalancamiento.');
  if (commission.symbol !== symbol) throw Error('Comisión de otro contrato.');
  const feeRate = decimal(commission.takerCommissionRate);
  if (feeRate >= SCALE) throw Error('Comisión inválida.');
  const price = decimal(mark.markPrice);
  if (!price) throw Error('Precio de marca inválido.');
  const product = price * decimal(quantity);
  const minimum = contract.filters.find(f => f.filterType === 'MIN_NOTIONAL');
  if (minimum && product < decimal(minimum.notional) * SCALE) throw Error('El importe no alcanza el mínimo de Binance.');
  const maxNotionalValue = context?.limit || await notionalLimit(client, config);
  if (product + price * decimal(existingQuantity) > decimal(maxNotionalValue) * SCALE) throw Error(`El importe operado supera el límite máximo de ${maxNotionalValue} USDT permitido por Binance a ${config.leverage}x. Reducí el importe o el apalancamiento.`);
  const available = decimal(account.assets?.find(a => a.asset === 'USDT')?.availableBalance);
  const notional = ceil(product, SCALE);
  const margin = ceil(product, SCALE * BigInt(config.leverage));
  const fee = ceil(product * feeRate, SCALE * SCALE);
  if (margin + fee > available) throw Error('Margen USDT insuficiente para la entrada y su comisión estimada.');
  return { symbol, quantity, markPrice: mark.markPrice, leverage: config.leverage, marginType: config.marginType,
    notional: format(notional), margin: format(margin), fee: format(fee), required: format(margin + fee),
    maxNotionalValue, available: format(available), takerCommissionRate: commission.takerCommissionRate, receivedAt: Date.now() };
}
// Size a MARKET entry inside a total budget, including entry + estimated exit fees.
async function sizeBudget(client, account, contract, budget, quantityCap, context = null) {
  if (!budget || !['USDT', 'PERCENT', 'NOTIONAL'].includes(budget.unit)) throw Error('Unidad de presupuesto inválida.');
  const amount = decimal(budget.amount);
  if (!amount || budget.unit === 'PERCENT' && amount > 100n * SCALE) throw Error('Presupuesto fuera de rango.');
  const available = decimal(account.assets?.find(a => a.asset === 'USDT')?.availableBalance);
  let cap = budget.unit === 'PERCENT' ? available * amount / (100n * SCALE) : amount;
  if (!cap || (budget.unit!=='NOTIONAL' && cap > available)) throw Error('El presupuesto supera el disponible.');
  const [configs,rate,mark,multi]=context?[[context.config],context.commission,context.mark,context.multi]:await Promise.all([client.signed('/fapi/v1/symbolConfig',{symbol:contract.symbol}),client.signed('/fapi/v1/commissionRate',{symbol:contract.symbol}),client.markPrice(contract.symbol),client.signed('/fapi/v1/multiAssetsMargin')]);
  if(multi?.multiAssetsMargin!==false)throw Error('Las entradas requieren margen de un solo activo.');
  const config = Array.isArray(configs) && configs.find(row => row.symbol === contract.symbol);
  if (!config || !Number.isInteger(config.leverage) || config.leverage < 1 || config.leverage > 125) throw Error('Apalancamiento inválido.');
  if (rate.symbol !== contract.symbol) throw Error('Comisión de otro contrato.');
  const fee = decimal(rate.takerCommissionRate);
  if (fee >= SCALE) throw Error('Comisión inválida.');
  const price = decimal(mark.markPrice);
  if (!price) throw Error('Precio de marca inválido.');
  const lev = BigInt(config.leverage);
  // A fixed manual size is already leveraged. Reserve fees in addition
  // to margin, never multiply the user's requested exposure by leverage.
  if(budget.unit==='NOTIONAL'){
    // For split budgets both legs round fees and margin upwards independently.
    cap=ceil(amount,lev)+2n*ceil(amount*fee,SCALE);
    if(cap+3n<=available)cap+=3n;
    if(cap>available)throw Error('Saldo insuficiente para el tamaño y las comisiones.');
  }
  let quantity = budget.unit==='NOTIONAL'?amount*SCALE/price:cap * lev * SCALE * SCALE / (price * (SCALE + 2n * fee * lev));
  if (quantityCap !== undefined) {
    const maximum = decimal(quantityCap); if (!maximum) throw Error('Cantidad máxima inválida.');
    if (quantity > maximum) quantity = maximum;
  }
  // A common step respects both LOT_SIZE and MARKET_LOT_SIZE, including nondecimal steps.
  const gcd = (a,b) => b ? gcd(b,a%b) : a;
  const filters = contract.filters.filter(f => ['LOT_SIZE','MARKET_LOT_SIZE'].includes(f.filterType));
  if (!filters.some(f => f.filterType === 'LOT_SIZE')) throw Error('Faltan reglas de cantidad.');
  let step = 1n;
  for (const filter of filters) {
    const tick = decimal(filter.stepSize);
    if (tick > 0n) step = step / gcd(step,tick) * tick;
    const max = decimal(filter.maxQty); if (max > 0n && quantity > max) quantity = max;
  }
  quantity = quantity / step * step;
  // Ceiling in risk checks can add a decimal unit at the budget boundary.
  const cost = q => ceil(price*q,SCALE*lev) + 2n*ceil(price*q*fee,SCALE*SCALE);
  if (quantity > 0n && cost(quantity) > cap) quantity -= step;
  if (quantity <= 0n) throw Error('El presupuesto no alcanza una cantidad válida.');
  return { quantity: format(quantity), budgetCap: format(cap), context: { config, commission: rate, mark, multi, limit:context?.limit||await notionalLimit(client,config) } };
}
function checkBudget(estimate, cap, expected) {
  if (decimal(estimate.margin) + 2n * decimal(estimate.fee) > decimal(cap)) throw Error('El precio o los costos cambiaron; revisá el presupuesto nuevamente.');
  if (expected && (expected.leverage !== estimate.leverage || expected.marginType !== estimate.marginType)) throw Error('El apalancamiento o margen de Binance cambió; revisá la orden nuevamente.');
}
module.exports = { assessEntry, sizeBudget, checkBudget };
