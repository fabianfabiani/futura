export function distancePercent(price, reference) {
  return Number(price) > 0 && Number(reference) > 0 ? (Number(price) / Number(reference) - 1) * 100 : null;
}
export function closePercent(position) {
  const value = distancePercent(position.exitPrice, position.averagePrice);
  return value === null || position.closeReason === 'SIN_ENTRADA' ? null : value * (position.side === 'SHORT' ? -1 : 1);
}
export function orderDetails(position) {
  const fills = position.fills || [];
  const linked = new Set();
  const rows = (position.grid || []).map(order => {
    const executed = fills.filter(f => f.id === order.id + '-fill' || (f.gridIndex !== undefined && f.gridIndex === order.index));
    executed.forEach(f => linked.add(f.id));
    const quantity = Number(order.quantity ?? order.notional / order.price);
    const filled = executed.reduce((sum, f) => sum + Number(f.quantity || 0), 0) || (order.status === 'FILLED' ? quantity : 0);
    return { ...order, quantity, filled, percent: quantity > 0 ? Math.min(100, filled / quantity * 100) : 0,
      executedAmount: executed.reduce((sum, f) => sum + Number(f.notional ?? f.quantity * f.price), 0),
      executionPrice: executed.length ? executed.reduce((sum, f) => sum + f.price * f.quantity, 0) / filled : order.executionPrice };
  });
  const standalone = fills.filter(f => !linked.has(f.id)).map(f => ({
    ...f, label: f.kind === 'ENTRY' ? 'Entrada' : f.kind === 'MANUAL' ? 'Aporte' : `Grid ${f.gridIndex ?? ''}`,
    status: 'FILLED', filled: Number(f.quantity), percent: 100, executionPrice: f.price,
    notional: f.notional ?? f.quantity * f.price, executedAmount: f.notional ?? f.quantity * f.price,
    initialMargin: (f.notional ?? f.quantity * f.price) / position.leverage
  }));
  return [...standalone, ...rows].sort((a,b) => (a.kind === 'ENTRY' ? -1 : a.kind === 'MANUAL' ? 999 : a.index ?? a.gridIndex ?? 0) - (b.kind === 'ENTRY' ? -1 : b.kind === 'MANUAL' ? 999 : b.index ?? b.gridIndex ?? 0));
}

// Target estimate for the current open quantity only. Fees are used only when known.
export function targetPnl(position,price){
 const quantity=Number(position?.quantity),average=Number(position?.averagePrice),target=Number(price);
 if(!(quantity>0&&average>0&&target>0))return null;
 const gross=(target-average)*quantity*(position.side==='SHORT'?-1:1);
 const rate=position.takerCommissionRate;
 if(rate==null)return gross;
 return gross-Number(position.openCommissionUsdt||0)-quantity*target*Number(rate);
}
