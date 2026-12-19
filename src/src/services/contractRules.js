/* global BigInt */
// Decimal arithmetic for public contract preflight. Never use pricePrecision as tickSize.
const SCALE = BigInt(10) ** BigInt(24);
function decimal(value) {
  const match = String(value).match(/^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match) throw Error('Valor decimal inválido.');
  const exponent = Number(match[3] || 0);
  const places = 24 + exponent - (match[2] || '').length;
  if (Math.abs(exponent) > 24 || places < 0) throw Error('Precisión fuera de rango.');
  return BigInt(match[1] + (match[2] || '')) * BigInt(10) ** BigInt(places);
}
function text(value) {
  const whole = value / SCALE;
  const fraction = String(value % SCALE).padStart(24, '0').replace(/0+$/, '');
  return String(whole) + (fraction ? '.' + fraction : '');
}
const up = (value, step) => (value + step - BigInt(1)) / step * step;
const down = (value, step) => value / step * step;

export function contractPrice(contract, value, side) {
  const filter = contract?.filters?.find(f => f.filterType === 'PRICE_FILTER');
  if (!filter || decimal(filter.tickSize) <= 0) throw Error('Paso de precio no disponible.');
  const result = (side === 'LONG' ? down : up)(decimal(value), decimal(filter.tickSize));
  if (result <= 0 || result < decimal(filter.minPrice) || result > decimal(filter.maxPrice)) throw Error('Precio fuera del rango del contrato.');
  return Number(text(result));
}

export function contractReduction(contract, quantity, percent) {
  const filters = (contract?.filters || []).filter(f => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(f.filterType));
  const lot = filters.find(f => f.filterType === 'LOT_SIZE');
  if (!lot || decimal(lot.stepSize) <= 0 || filters.length !== 2) throw Error('Reglas de cantidad no disponibles.');
  const total = decimal(quantity);
  const result = down(total * decimal(percent) / (SCALE * BigInt(100)), decimal(lot.stepSize));
  for (const f of filters) {
    const step = decimal(f.stepSize);
    if (result <= 0 || result < decimal(f.minQty) || result > decimal(f.maxQty) || (step > 0 && result % step !== BigInt(0))) throw Error('Reducción menor al paso mínimo o fuera de rango.');
  }
  const rest = total - result;
  if (rest < decimal(lot.minQty)) throw Error('Quedaría un remanente menor al mínimo. Usá 100% para cerrar todo.');
  // Reduce-only exits do not enforce the opening minimum notional.
  return Number(text(result));
}

export function reviewContractGrid(contract, plan, side, entryType = 'MARKET') {
  try {
    if (!contract || contract.status !== 'TRADING' || contract.quoteAsset !== 'USDT' || contract.contractType !== 'PERPETUAL')
      throw Error('Contrato no disponible para operar.');
    const filters = Object.fromEntries((contract.filters || []).map(f => [f.filterType, f]));
    const priceFilter = filters.PRICE_FILTER;
    const lot = filters.LOT_SIZE;
    if (!priceFilter || !lot || !filters.MIN_NOTIONAL || !filters.MARKET_LOT_SIZE) throw Error('Reglas del contrato incompletas.');
    const tick = decimal(priceFilter.tickSize);
    const step = decimal(lot.stepSize);
    if (tick <= 0 || step <= 0) throw Error('Pasos de precio o cantidad inválidos.');
    if (!plan.orders.length) throw Error('No hay un grid válido para revisar.');
    const seen = new Set();
    const rows = plan.orders.map(order => {
      const market = order.index === 0 && entryType === 'MARKET';
      const requestedPrice = decimal(order.price);
      const price = market ? requestedPrice : (side === 'LONG' ? down(requestedPrice, tick) : up(requestedPrice, tick));
      if (price <= 0) throw Error('El precio ajustado no es válido.');
      const quantity = down(decimal(order.notional) * SCALE / price, step);
      const nominal = price * quantity / SCALE;
      const issues = [];
      if (!market && (price < decimal(priceFilter.minPrice) || price > decimal(priceFilter.maxPrice))) issues.push('precio fuera del rango');
      for (const f of market ? [lot, filters.MARKET_LOT_SIZE] : [lot]) {
        const increment = decimal(f.stepSize);
        if (quantity < decimal(f.minQty) || quantity > decimal(f.maxQty) || quantity === BigInt(0)) issues.push('cantidad fuera del rango');
        if (increment > 0 && quantity % increment !== BigInt(0)) issues.push('cantidad incompatible con el paso de mercado');
      }
      if (nominal < decimal(filters.MIN_NOTIONAL.notional)) issues.push(`nominal menor a ${filters.MIN_NOTIONAL.notional} USDT`);
      if (!market && seen.has(text(price))) issues.push('precio coincide con otra orden del grid');
      if (!market) seen.add(text(price));
      return { index: order.index, label: order.label, price: text(price), quantity: text(quantity),
        notional: text(nominal), issues: [...new Set(issues)] };
    });
    return { available: true, valid: rows.every(row => !row.issues.length), rows,
      tickSize: priceFilter.tickSize, stepSize: lot.stepSize, minNotional: filters.MIN_NOTIONAL.notional };
  } catch (error) { return { available: false, valid: false, rows: [], error: error.message }; }
}

export function snapPriceToTick(price,tickSize,side){
 const tick=decimal(tickSize);if(tick<=BigInt(0))throw Error('Paso de precio no disponible.');
 const result=side==='LONG'?down(decimal(price),tick):up(decimal(price),tick);
 if(result<=BigInt(0))throw Error('Precio inválido.');return Number(text(result));
}


// Calculate in whole ticks. Dividing USDT by quantity as a float before
// rounding can turn an exact limit into the adjacent tick.
export function protectionPrice({entry,quantity,mode,value,kind,side,tickSize}){
 const tick=decimal(tickSize);
 if(tick<=BigInt(0))throw Error('Paso de precio no disponible.');
 const amount=decimal(value);
 if(mode==='PRICE'){
  if(amount%tick)throw Error(kind+': usá un múltiplo de '+text(tick)+'.');
  return text(amount);
 }
 const base=decimal(entry),long=side==='LONG';
 const divisor=mode==='USDT'?decimal(quantity):decimal(100);
 const distance=amount*(mode==='USDT'?SCALE:base);
 const total=base*divisor+((kind==='TP')===long?distance:-distance);
 if(divisor<=BigInt(0)||total<=BigInt(0))throw Error('Precio inválido.');
 const unit=divisor*tick;
 const ticks=long?(total+unit-BigInt(1))/unit:total/unit;
 if(ticks<=BigInt(0))throw Error('Precio inválido.');
 return text(ticks*tick);
}
