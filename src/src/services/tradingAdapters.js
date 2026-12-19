// UI port: account, positions, selection and actions. No adapter falls back to another mode.
const unavailable = () => { throw new Error('Esta acción todavía no está conectada al motor REAL.'); };
export function simulationAdapter(source) {
  const guard = action => (...args) => {
    if ((source.getMode?.() ?? source.settings?.mode) !== 'SIMULATION') return false;
    return action(...args);
  };
  return { mode: 'SIMULATION', source,
    account: { balance: source.simulationBalance, equity: source.simulationEquity, available: source.availableSimulationMargin, pnl: source.unrealizedPnl, realized: source.realizedPnl, reserved: source.reservedSimulationMargin, margin: source.usedInitialMargin },
    positions: source.positions || [], selectedSymbol: source.selectedSymbol, selectSymbol: source.setSelectedSymbol,
    capabilities: { create: true, edit: true, reset: true },
    actions: { configurePosition: guard(source.configureSimulation), createOrder: guard(source.openSimulation), closePosition: guard(source.closeSimulation), adjustPosition: guard(source.adjustSimulation), cancelOrder: guard(source.cancelGridOrder), editOrder: guard(source.editChartOrder), reset: guard(source.resetSimulation) }
  };
}
export function realAdapter({ account, symbol, selectSymbol, positionId, selectPosition, error = '', blocked = !!error, connection, refresh, busy, readExecutions = unavailable, commands }) {
  if (account && account.environment !== 'REAL') throw new Error('La respuesta no corresponde a una cuenta REAL válida.');
  const usdt = account?.assets.find(a => a.asset === 'USDT');
  const number = x => x === undefined || x === null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x);
  const grids=account?.grids || [];
  const reserved=grids.filter(g=>g.executionMode!=='EXCHANGE'&&!['CANCELED','FINISHED'].includes(g.status)).reduce((a,g)=>a+Number(g.remainingBudget || 0),0);
  const gridFor=p=>grids.find(g=>g.symbol===p.symbol&&(!['CANCELED','FINISHED'].includes(g.status)||(String(g.expected?.quantity)===String(p.quantity)&&String(g.expected?.entryPrice)===String(p.entryPrice))));
  const startFor=p=>gridFor(p)?.createdAt??(account?.entryRecords||[]).filter(r=>r.symbol===p.symbol&&r.action==='OPEN').sort((a,b)=>b.createdAt-a.createdAt)[0]?.createdAt??Infinity;
  const ownedIds=new Set(grids.flatMap(g=>g.levels.map(l=>l.clientOrderId)));
  const visibleOrders=(account?.openOrders||[]).filter(o=>!ownedIds.has(o.clientOrderId));
  const balance = number(usdt?.walletBalance), pnl = number(usdt?.unrealizedProfit);
  return { mode: 'REAL', grids, queries: { closedHistory: commands?.closedHistory || unavailable, symbolSettings: commands?.symbolSettings, previewStrategy: commands?.previewStrategy || unavailable, previewAddition: commands?.previewAddition || unavailable, previewReduction: commands?.previewReduction || unavailable, previewGrid: commands?.previewGrid || unavailable, executions: readExecutions, previewOrder: commands?.previewOrder || unavailable }, orders: visibleOrders, account: { balance, reserved, available: number(usdt?.availableBalance) === null ? null : Math.max(0,number(usdt?.availableBalance)-reserved), pnl, equity: balance !== null && pnl !== null ? balance + pnl : null, receivedAt: account?.receivedAt, margin: (account?.positions || []).length && (account.positions||[]).every(p=>number(p.positionInitialMargin)!==null) ? account.positions.reduce((sum,p)=>sum+Number(p.positionInitialMargin),0) : account ? (account.positions.length ? null : 0) : null },
    positions: (account?.positions || []).map(p => ({ id: `${p.symbol}:${p.positionSide}`, priceTick:account.priceTicks?.[p.symbol], exchangeIdentity: { quantity: p.quantity, entryPrice: p.entryPrice, updateTime: p.updateTime }, symbol: p.symbol, side: Number(p.quantity) < 0 ? 'SHORT' : 'LONG', quantity: Math.abs(Number(p.quantity)), averagePrice: Number(p.entryPrice), currentPrice: Number(p.markPrice), markReceivedAt:p.markReceivedAt, pnl: Number(p.unrealizedProfit),
      breakEvenPrice: number(p.breakEvenPrice), liquidationPrice: number(p.liquidationPrice), riskPending:!!p.riskPending, notional: number(p.notional),
      trailingState: (account?.trailing||[]).find(t=>t.symbol===p.symbol&&!['FINISHED','STOPPED'].includes(t.status)),
      trailingActive: (account?.trailing||[]).some(t=>t.symbol===p.symbol&&['ACTIVE','TRIGGERED','CLOSING'].includes(t.status)),
      trailingStopPrice: number((account?.trailing||[]).find(t=>t.symbol===p.symbol&&['ACTIVE','TRIGGERED','CLOSING'].includes(t.status))?.stopPrice),
      leverage: number(p.leverage), marginType: p.marginType, initialMargin: number(p.positionInitialMargin),
      roe: number(p.positionInitialMargin) > 0 ? Number(p.unrealizedProfit) / Number(p.positionInitialMargin) * 100 : null,
      marginRatio: p.marginType === 'ISOLATED'
        ? (number(p.isolatedWallet) !== null && number(p.isolatedWallet) + Number(p.unrealizedProfit) > 0 && number(p.maintMargin) !== null ? Number(p.maintMargin) / (number(p.isolatedWallet) + Number(p.unrealizedProfit)) * 100 : null)
        : (number(account?.totalMarginBalance) > 0 && number(account?.totalMaintMargin) !== null ? Number(account.totalMaintMargin) / Number(account.totalMarginBalance) * 100 : null),
      takerCommissionRate: p.takerCommissionRate,
      openCommissionUsdt: p.openCommissionUsdt,
      entryDetails: gridFor(p)?.entryOrder ? {...gridFor(p).entryOrder,label:'G1',side:Number(p.quantity)>0?'BUY':'SELL',type:(account?.entryRecords||[]).find(r=>r.id===gridFor(p).sourceEntryId)?.entryType} : null,
      manualDetails:(account?.entryRecords||[]).filter(r=>r.symbol===p.symbol&&r.action==='ADD'&&r.createdAt>=startFor(p)),
      gridDetails: (gridFor(p)?.levels || []).map(l=>({...l,index:l.index+1,local:gridFor(p)?.executionMode!=='EXCHANGE'})),
      grid: (gridFor(p)?.levels || []).filter(l=>['WAITING','PENDING'].includes(l.status)).map(l=>({...l,id:l.clientOrderId,index:l.index+1,status:'PENDING',local:gridFor(p)?.executionMode!=='EXCHANGE',priceTick:gridFor(p)?.priceTick,price:Number(l.price),quantity:Number(l.quantity),notional:Number(l.notional)})),
      orders: visibleOrders.filter(o => o.symbol === p.symbol && (o.positionSide === 'BOTH' || o.positionSide === p.positionSide)) })),
    selectedSymbol: symbol, selectedPositionId: positionId, selectSymbol, selectPosition,
    capabilities: { create: !!commands && !!account && !blocked, edit: !!commands && !!account && !blocked && true, reset: false },
    actions: { configurePosition: commands?.configurePosition || unavailable, protectPosition: commands?.protectPosition || unavailable, executeManual: commands?.executeManual || unavailable, activateGrid: commands?.activateGrid || unavailable, controlGrid: commands?.controlGrid || unavailable, moveProtection: commands?.moveProtection || unavailable, createOrder: commands?.createOrder || unavailable, closePosition: commands?.closePosition || unavailable, reconcile: commands?.reconcile || unavailable, adjustPosition: commands?.adjustPosition || unavailable, reducePosition: commands?.reducePosition || unavailable, cancelChartOrder: commands?.cancelChartOrder || unavailable, cancelOrder: unavailable, editOrder: unavailable, reset: unavailable },
    error, blocked, connection, refresh, busy
  };
}
