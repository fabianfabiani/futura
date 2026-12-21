const S = 10n ** 36n;
function number(value) {
  if (!/^\d+(\.\d{1,36})?$/.test(String(value))) throw Error('Parámetro decimal DCA inválido.');
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * S + BigInt(fraction.padEnd(36, '0'));
}
function text(value) {
  return `${value / S}.${String(value % S).padStart(36, '0')}`.replace(/\.?0+$/, '');
}
function gcd(a, b) { while (b) { const remainder = a % b; a = b; b = remainder; } return a; }
// G1 is the entry. Each gap is a percentage of its price, as in the
// spreadsheet's SUM of gaps, not a percentage of the previous order price.
function gridDistancePercents({count,stepPercent,initialStepPercent,distanceMultiplier}) {
  if(!Number.isInteger(count)||count<1||count>30)throw Error('Cantidad de reentradas inválida.');
  const progressive=distanceMultiplier!==undefined&&distanceMultiplier!==null&&String(distanceMultiplier).trim()!=='';
  const ratio=progressive?number(distanceMultiplier):S;
  if(progressive&&(ratio<9n*S/10n||ratio>13n*S/10n))throw Error('Multiplicador de distancia: usá un valor entre 0,9 y 1,3.');
  let gap=number(progressive?initialStepPercent:stepPercent),total=0n;
  if(!gap)throw Error('La separación inicial debe ser mayor que cero.');
  const result=[];
  for(let i=0;i<count;i++){
    total+=gap;
    if(total>=100n*S)throw Error('Grid inválido: '+count+' reentradas, separación '+String(progressive?initialStepPercent:stepPercent)+'%'+(progressive?' y multiplicador '+distanceMultiplier:' fija')+' acumulan '+text(total)+'% en G'+(i+2)+'. Debe ser menor que 100%; revisá Órdenes totales y Separación en Config. operaciones.');
    result.push(text(total));gap=gap*ratio/S;
  }
  return result;
}
function buildDcaPlan({ position, contract, count, stepPercent, initialStepPercent, distanceMultiplier, factor, firstNotional, slPrice, validateQuantity, visual }) {
  if (!Number.isInteger(count) || count < 1 || count > 30) throw Error('Elegí entre 1 y 30 reentradas.');
  if(visual&&(!Array.isArray(visual.levels)||visual.levels.length!==count))throw Error('Distribución incompleta.');
  const distances=visual?null:gridDistancePercents({count,stepPercent,initialStepPercent,distanceMultiplier});
  const multiplier = number(factor), first = number(firstNotional);
  if (multiplier < S || multiplier > 10n * S || !first) throw Error('Paso, factor o importe DCA fuera de rango.');
  const entry = number(position.entryPrice), initialQty = number(String(position.quantity).replace(/^-/, ''));
  if (!entry || !initialQty) throw Error('Se requiere una posición abierta válida.');
  const long = Number(position.quantity) > 0;
  const filter = contract.filters.find(f => f.filterType === 'PRICE_FILTER');
  if (!filter) throw Error('Falta el paso de precio.');
  const tick = number(filter.tickSize);
  if (!tick) throw Error('Paso de precio inválido.');
  let qtyStep = 0n;
  for (const f of contract.filters.filter(f => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(f.filterType))) {
    const n = number(f.stepSize);
    if (n) qtyStep = qtyStep ? qtyStep / gcd(qtyStep, n) * n : n;
  }
  if (!qtyStep) throw Error('Falta el paso de cantidad.');
  const minNotional = contract.filters.find(f => f.filterType === 'MIN_NOTIONAL');
  const sl = slPrice ? number(slPrice) : null;
  let requested = first, cumulativeQty = initialQty, cost = entry * initialQty, addedQty = 0n, addedCost = 0n;
  const levels = [];
  for (let index = 1; index <= count; index++) {
    const pinned=visual?.levels[index-1];
    const rawPrice = pinned?number(pinned.price):entry * (100n * S + (long ? -1n : 1n) * number(distances[index-1])) / (100n * S);
    const price = (rawPrice / tick + (!long && rawPrice % tick ? 1n : 0n)) * tick;
    if (!price || price < number(filter.minPrice) || (number(filter.maxPrice) && price > number(filter.maxPrice))) throw Error('Nivel DCA fuera del rango de precio.');
    if (levels.length && text(price) === levels.at(-1).price) throw Error('Dos niveles coinciden después de ajustar el paso de precio.');
    const previous=levels.length?number(levels.at(-1).price):entry;
    if(pinned&&(price!==rawPrice||(long?price>=previous:price<=previous)))throw Error('Reentrada fuera de orden o incompatible con la entrada actual.');
    const qty = pinned?number(pinned.quantity):requested * S / price / qtyStep * qtyStep;
    validateQuantity(text(qty), contract.filters);
    if (minNotional && price * qty < number(minNotional.notional) * S) throw Error(`La reentrada ${index} no alcanza el mínimo nominal.`);
    cumulativeQty += qty; addedQty += qty; cost += price * qty; addedCost += price * qty;
    levels.push({ index, distancePercent:pinned?text((long?entry-price:price-entry)*100n*S/entry):distances[index-1], price: text(price), quantity: text(qty), notional: text(price * qty / S),
      averagePrice: text(cost / cumulativeQty), cumulativeQuantity: text(cumulativeQty),
      beforeSL: sl === null ? null : long ? price > sl : price < sl });
    requested = requested * multiplier / S;
  }
  return { symbol: position.symbol, direction: long ? 'LONG' : 'SHORT', entryPrice: position.entryPrice,
    positionVersion: position.updateTime, initialQuantity: text(initialQty), addedQuantity: text(addedQty),
    addedNotional: text((addedCost + S - 1n) / S), levels, warnings: [
      ...(sl !== null ? ['Comparación con el último SL registrado; su estado puede haber cambiado en Binance.'] : []),
      ...(sl === null ? ['No se identificó un SL registrado para contrastar los niveles.'] : []),
      ...(levels.some(l => l.beforeSL === false) ? ['Hay reentradas al nivel del SL o más allá: el SL podría cerrar antes de ejecutarlas.'] : [])
    ] };
}
function addDcaCosts(plan, assessment) {
  const nominal = number(plan.addedNotional), leverage = BigInt(assessment.leverage), rate = number(assessment.takerCommissionRate);
  const ceil = (n, d) => (n + d - 1n) / d;
  if (plan.levels.some(level => number(level.price) * number(level.cumulativeQuantity) > number(assessment.maxNotionalValue) * S)) throw Error('Un nivel DCA supera el límite nominal del apalancamiento.');
  const margin = ceil(nominal, leverage), fees = ceil(nominal * rate, S);
  if (margin + fees > number(assessment.available)) throw Error('El saldo no alcanza para el margen y comisiones del plan DCA.');
  return { ...plan, leverage: assessment.leverage, estimatedMargin: text(margin), estimatedFees: text(fees),
    estimatedRequired: text(margin + fees), available: assessment.available, receivedAt: assessment.receivedAt,
    executionEnabled: false };
}
module.exports = { buildDcaPlan, addDcaCosts, gridDistancePercents };
