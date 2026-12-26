import alertSound from '../services/alertSound';
import useMarkPrices from './useMarkPrices';
import { migrateSizing } from '../services/tradeSizing';
import useContractRules from './useContractRules';
import { reviewContractGrid, contractPrice, contractReduction } from '../services/contractRules';
import { feeRate, entryFees, valueSimulation, gridBudget, percentageTradeBudget } from '../services/simulationAccounting';
import {forbidden} from '../services/pairRules';
import React, { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMarket } from './MarketContext';
import tradeSound from '../services/tradeSound';
import {
  DEFAULT_TRADING_SETTINGS,
  buildGridPlan,
  evaluateTrailingTakeProfit,
  normalizeTradingSettings,
  notionalToInitialMargin,
  trailingActivationPrice,
  weightedAveragePrice
} from '../services/gridMath';

const TradingContext = createContext(null);
const STORAGE_KEY = 'fs-trading-settings';
const HISTORY_KEY = 'fs-sim-trading-history';
const ACCOUNT_KEY = 'fs-sim-account-v1';
const SESSION_ID = `${Date.now()}-${Math.random()}`;
export function accountForSession(account, sessionId) {
  return { ...account, positions: account.sessionId === sessionId ? account.positions : [], sessionId };
}

function reservedMargin(positions) {
  return positions.reduce((sum, p) => sum + (p.grid || []).reduce((total, order) =>
    total + (order.status === 'PENDING' ? Number(order.initialMargin || 0) + Number(order.notional || 0) * feeRate(p) * 2 : 0), 0), 0);
}

function loadJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || '') || fallback; }
  catch { return fallback; }
}

function recalcPosition(position) {
  // Preserve executed fills; only their remaining exposure contributes to the position.
  const fills = (position.fills || []).map(f => ({ ...f, quantity: f.remainingQuantity ?? f.quantity }));
  let quantity = fills.reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
  if (position.contractRules) {
    const step = position.contractRules.filters.find(f => f.filterType === 'LOT_SIZE')?.stepSize;
    const digits = String(step || '').replace(/0+$/, '').split('.')[1]?.length || 0;
    quantity = Number(quantity.toFixed(Math.min(digits, 20)));
  }
  const averagePrice = weightedAveragePrice(fills);
  const executedNotional = fills.reduce((sum, fill) => sum + Number(fill.quantity) * Number(fill.price), 0);
  const usedInitialMargin = notionalToInitialMargin(executedNotional, position.leverage);
  return { ...position, quantity, averagePrice, executedNotional, usedInitialMargin };
}

function targetPrices(position, settings) {
  const avg = Number(position.averagePrice || 0);
  if (!avg) return { tpPrice: 0, slPrice: 0 };
  const isLong = position.side === 'LONG';
  const prices = {
    tpPrice: position.manualTpPrice !== undefined ? position.manualTpPrice : settings.tpEnabled ? trailingActivationPrice(position.side, avg, Number(settings.tpPercent || 0)) : 0,
    slPrice: position.manualSlPrice !== undefined ? position.manualSlPrice : settings.slEnabled ? avg * (1 + (isLong ? -1 : 1) * Number(settings.slPercent || 0) / 100) : 0,
    protectionIssue: ''
  };
  if (position.contractRules) {
    for (const field of ['tpPrice', 'slPrice']) {
      if (!(prices[field] > 0)) continue;
      if (position[field === 'tpPrice' ? 'manualTpPrice' : 'manualSlPrice'] !== undefined) continue;
      try { prices[field] = contractPrice(position.contractRules, prices[field], isLong ? 'SHORT' : 'LONG'); }
      catch (error) {
        prices[field] = position[field] || 0;
        prices.protectionIssue = 'No se pudo recalcular TP/SL dentro del rango del contrato; se conserva el nivel anterior.';
      }
    }
  }
  return prices;
}

export function TradingProvider({ children }) {
  const { settings:alertSettings, market, alerts, profiles, isAlertEnabled, status = 'connected' } = useMarket();
  const [clock, setClock] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 500); return () => clearInterval(timer); }, []);
  const [settings, setSettingsState] = useState(() => { const saved = loadJson(STORAGE_KEY, null); const normalized = normalizeTradingSettings({ ...(saved || DEFAULT_TRADING_SETTINGS), autoByAlerts: false }); return saved ? migrateSizing(normalized) : normalized; });
  const settingsRef = useRef(settings);
  const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
  const contractState = useContractRules(selectedSymbol);
  const freshContract = symbol => {
    const age = Date.now() - contractState.at;
    if (!Number.isFinite(age) || age < 0 || age > 90000 || !contractState.contracts?.[symbol]) {
      setLastMessage('Esperá las reglas actualizadas de Binance antes de crear o modificar órdenes.', true); return null;
    }
    const contract = contractState.contracts[symbol];
    if (contract.status !== 'TRADING') { setLastMessage('El contrato no está habilitado para nuevas órdenes.'); return null; }
    return contract;
  };
  const checkedOrder = (contract, side, price, notional, entryType) => {
    const review = reviewContractGrid(contract, { orders: [{ index: 0, label: 'Orden', price, notional }] }, side, entryType);
    if (!review.valid) { setLastMessage(review.error || review.rows[0].issues.join('; '), true); return null; }
    const row = review.rows[0];
    return { price: Number(row.price), quantity: Number(row.quantity), notional: Number(row.notional) };
  };
  const [initialAccount] = useState(() => {
    const history = loadJson(HISTORY_KEY, []);
    const account = accountForSession(loadJson(ACCOUNT_KEY, { positions: [], history,
      realizedPnl: history.reduce((sum, p) => sum + Number(p.pnl || 0), 0) }), SESSION_ID);
    // Preserve legacy open-position trailing semantics during the migration.
    account.positions = account.positions.map(p => p.strategy ? p : { ...p, strategy: {
      ...settings, simulationFeePercent: 0, tpEnabled: settings.tpEnabled && !settings.trailingEnabled,
      trailingEnabled: settings.tpEnabled && settings.trailingEnabled,
      trailingActivationPercent: settings.tpPercent
    } });
    return account;
  });
  const [positions, setPositions] = useState(initialAccount.positions);
  const positionsRef = useRef(initialAccount.positions);
  const markPrices = useMarkPrices([...new Set([selectedSymbol, ...positions.map(p => p.symbol)])].sort().join(','));
  const [closedPositions, setClosedPositions] = useState(initialAccount.history);
  const [realizedPnl, setRealizedPnl] = useState(initialAccount.realizedPnl);
  const realizedPnlRef = useRef(initialAccount.realizedPnl);
  const playCloseSound = useCallback(async (test = false, symbol = 'BTCUSDT', preview) => {
    const s = test && preview ? preview : settingsRef.current;
    if (!test && (!s.closeSoundEnabled || !(s.closeSoundVolume > 0))) return false;
    try { if(s.closeVoiceEnabled)await alertSound.announce('CLOSED',symbol,s.closeSoundVolume,s.closeVoiceStyle||'dalia');else await tradeSound.playClose(s.closeSoundVolume, s.closeSoundChoice); return true; }
    catch { return false; }
  }, []);
  const recordClosed = useCallback(closed => {
    for(const p of closed.filter(p => p.quantity > 0 && p.closeReason !== 'PARCIAL'))playCloseSound(false,p.symbol);
    realizedPnlRef.current += closed.reduce((sum, p) => sum + Number(p.pnl || 0), 0);
    setRealizedPnl(realizedPnlRef.current);
    setClosedPositions(old => [...closed, ...old].slice(0, 200));
  }, [playCloseSound]);

  useEffect(() => {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ sessionId: SESSION_ID, positions, history: closedPositions, realizedPnl }));
  }, [positions, closedPositions, realizedPnl]);
  const [lastMessage, setLastMessageState] = useState('');
  const [persistentMessage, setPersistentMessage] = useState(false);
  const setLastMessage = (message, persistent = false) => { setLastMessageState(message); setPersistentMessage(persistent); };
  useEffect(() => {
    if (!lastMessage || persistentMessage) return undefined;
    const timeout = setTimeout(() => setLastMessage(''), 5000);
    return () => clearTimeout(timeout);
  }, [lastMessage, persistentMessage]);
  const [entryAudioStatus, setEntryAudioStatus] = useState('pending');
  const lastAutoAlert = useRef('');
  const openSimulationRef = useRef(null);

  const setSettings = value => {
    const normalized = normalizeTradingSettings(value);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    settingsRef.current = normalized;
    setSettingsState(normalized);
  };

  const playEntrySound = async () => {
    const s = settingsRef.current;
    if (!s.entrySoundEnabled || !(s.entrySoundVolume > 0)) return;
    try {
      await tradeSound.play(s.entrySoundVolume);
      setEntryAudioStatus('ready');
    } catch (error) {
      setEntryAudioStatus('error');
    }
  };

  const testEntrySound = async (preview) => {
    try {
      await tradeSound.unlock();
      await tradeSound.play((preview || settingsRef.current).entrySoundVolume);
      setEntryAudioStatus('ready');
      return true;
    } catch {
      setEntryAudioStatus('error');
      return false;
    }
  };

  const publishPositions = next => {
    positionsRef.current = next;
    setPositions(next);
  };

  const resetSimulation = () => {
    if (settingsRef.current.mode !== 'SIMULATION') return false;
    setSettings({ ...settingsRef.current, autoByAlerts: false });
    lastAutoAlert.current = alerts?.[0]?.id;
    publishPositions([]);
    realizedPnlRef.current = 0;
    setRealizedPnl(0);
    setClosedPositions([]);
    localStorage.removeItem(HISTORY_KEY);
    setLastMessage('Simulación reiniciada. Saldo restablecido y automático apagado.');
    return true;
  };

  const openSimulation = (side, symbol = selectedSymbol, origin = 'MANUAL', options = {}) => {
    const base = settingsRef.current;
    const manual = {};
    if (origin === 'MANUAL' && options.manualSettings) {
      for (const key of ['entryType', 'firstPricePercent', 'entryTimeoutSeconds', 'leverage', 'marginType', 'gridEnabled', 'gridOrders', 'gridFactor', 'gridStepPercent', 'gridInitialStepPercent', 'gridDistanceMultiplier', 'tpEnabled', 'tpPercent', 'trailingEnabled', 'trailingActivationPercent', 'trailingCallbackPercent', 'slEnabled', 'slPercent']) {
        if (options.manualSettings[key] !== undefined) manual[key] = options.manualSettings[key];
      }
    }
    const own=origin==='ALERT'?profiles?.find(p=>p.id===options.profileId&&p.exclusiveSymbol===symbol&&p.enabled)?.strategy:null;
    const exclusive=own?{entryType:'MARKET',firstPricePercent:0,leverage:own.leverage,marginType:own.marginType,sizeUnit:'MARGIN_USDT',entryMargin:Number(own.budget.amount),gridEnabled:!!own.grid,gridOrders:(own.grid?.count||0)+1,gridStepPercent:Number(own.grid?.stepPercent||1),gridFactor:Number(own.grid?.factor||1),gridDistanceMultiplier:'',tpEnabled:own.protection.tpEnabled,slEnabled:own.protection.slEnabled,tpPercent:Number(own.protection.tpPercent),slPercent:Number(own.protection.slPercent),trailingEnabled:own.protection.trailing===true,trailingActivationPercent:Number(own.protection.activationPercent||.65),trailingCallbackPercent:Number(own.protection.callbackPercent||.02),maxHours:own.protection.maxHours}:{};
    const s = normalizeTradingSettings({ ...base, ...manual, ...exclusive });
    if (s.mode !== 'SIMULATION') {
      setLastMessage('El motor REAL todavía está bloqueado en esta versión. Usá SIMULACIÓN para validar la estrategia.');
      return false;
    }
    const tick = market[symbol];
    if (!(tick?.price > 0)) {
      setLastMessage('Todavía no hay precio en vivo para ' + symbol + '.');
      return false;
    }
    if (positionsRef.current.some(p => p.symbol === symbol)) {
      setLastMessage('Ya existe una posición abierta en ' + symbol + '. No se revierte ni se duplica automáticamente.');
      return false;
    }
    if (origin === 'ALERT' && positionsRef.current.length >= s.maxOpenPositions) {
      setLastMessage('Se alcanzó el máximo de posiciones abiertas (' + s.maxOpenPositions + ').');
      return false;
    }
    if(origin==='ALERT'&&forbidden(profiles?.find(p=>p.id===options.profileId),symbol,side)){setLastMessage(symbol+' · Dirección bloqueada en esta alerta.');return false;}
    if(origin==='ALERT'&&String(alertSettings?.noAutomatic||'').toUpperCase().split(/[\s,;]+/).includes(symbol)){setLastMessage(symbol+' · No automático; disponible para operación manual.');return false;}
    const entryType = options.entryType || s.entryType;
    const entryPrice = entryType === 'LIMIT' ? Number(options.limitPrice ?? tick.price * (1 + s.firstPricePercent / 100)) : tick.price;
    if (!(entryPrice > 0) || !Number.isFinite(entryPrice)) { setLastMessage('Precio de entrada inválido.'); return false; }
    if (status !== 'connected') { setLastMessage('Esperá la conexión de precios antes de abrir una operación.'); return false; }
    const contract = freshContract(symbol);
    if (!contract) return false;
    const freeMargin = Math.max(0, base.simulatedBalance + realizedPnlRef.current + positionsRef.current.reduce((sum, p) =>
      sum + valueSimulation(p, market[p.symbol]?.price || p.currentPrice).pnl - p.usedInitialMargin, 0) - reservedMargin(positionsRef.current));
    let budget = gridBudget(s, s.simulatedBalance + realizedPnlRef.current - positionsRef.current.reduce((sum,p) => sum + entryFees(p), 0), freeMargin);
    if(own){const cap=own.budget.unit==='PERCENT'?freeMargin*Number(own.budget.amount)/100:Number(own.budget.amount);s.entryMargin=cap;budget=percentageTradeBudget(cap,100,s.leverage,s.simulationFeePercent);}
    const wallet = s.simulatedBalance + realizedPnlRef.current - positionsRef.current.reduce((sum,p) => sum + entryFees(p), 0);
    if (origin === 'ALERT' && ['MARGIN_USDT', 'BALANCE_MARGIN_PERCENT'].includes(s.sizeUnit) && budget / s.leverage > wallet) {
      setLastMessage('El importe por operación supera el saldo.', true); return false;
    }
    if (origin === 'MANUAL' && options.manualSettings) {
      const amount = Number(options.amount);
      if (!(amount > 0) || !Number.isFinite(amount) || !['MARGIN', 'NOMINAL', 'PERCENT'].includes(options.amountUnit) || (options.amountUnit === 'PERCENT' && amount > 100)) {
        setLastMessage('Importe manual inválido.'); return false;
      }
      budget = options.amountUnit === 'PERCENT' ? percentageTradeBudget(freeMargin, amount, s.leverage, s.simulationFeePercent) : options.amountUnit === 'NOMINAL' ? amount : amount * s.leverage;
    }
    let plan = buildGridPlan({
      side,
      entryPrice,
      entryNotional: budget,
      leverage: s.leverage,
      gridOrders: s.gridEnabled ? s.gridOrders : 0,
      factor: s.gridFactor,
      stepPercent: s.gridStepPercent, initialStepPercent:s.gridInitialStepPercent, distanceMultiplier:s.gridDistanceMultiplier
    });
    if(origin==='MANUAL'&&options.visualOrders?.length){
      const orders=options.visualOrders.map((o,i)=>({...o,price:i?o.price:entryPrice}));
      if(orders.some((o,i)=>i&&(side==='LONG'?o.price>=orders[i-1].price:o.price<=orders[i-1].price))){
        setLastMessage('El precio cruzó una reentrada. Revisá la simulación.');return false;
      }
      plan={orders};
    }
    if (!plan.orders.length) { setLastMessage('Grid inválido: revisá precios y distribución.'); return false; }
    const review = reviewContractGrid(contract, plan, side, entryType);
    if (!review.valid) {
      const bad = review.rows.find(row => row.issues.length);
      setLastMessage(review.error || `${bad.label}: ${bad.issues.join('; ')}. Ajustá el presupuesto o la distribución del grid.`, true); return false;
    }
    const orders = plan.orders.map((order, i) => ({ ...order, price: Number(review.rows[i].price),
      quantity: Number(review.rows[i].quantity), notional: Number(review.rows[i].notional), initialMargin: Number(review.rows[i].notional) / s.leverage }));
    plan = { orders, totalNotional: orders.reduce((sum, o) => sum + o.notional, 0), totalInitialMargin: orders.reduce((sum, o) => sum + o.initialMargin, 0) };
    const waiting = entryType === 'LIMIT' && (side === 'LONG' ? orders[0].price < tick.price : orders[0].price > tick.price);
    const available = freeMargin;
    const executionDelta = waiting ? 0 : Math.max(0, orders[0].quantity * tick.price - orders[0].notional);
    const required = plan.totalInitialMargin + executionDelta / s.leverage + (plan.totalNotional + executionDelta) * s.simulationFeePercent / 100 * 2;
    if (required > available) {
      setLastMessage('El Grid completo necesita aprox. ' + required.toFixed(2) +
        ' USDT de margen y comisiones estimadas y quedan ' + available.toFixed(2) + ' USDT disponibles en SIM.', true);
      return false;
    }
    const entry = plan.orders[0];
    const now = Date.now();
    let position = recalcPosition({
      id: `${symbol}-${now}`,
      symbol,
      side,
      origin,
      contractRules: contract,
      createdAt: now,
      expiresAt: now + s.entryTimeoutSeconds * 1000,
      openedAt: waiting ? null : now,
      initialPrice: entry.price,
      entryType,
      currentPrice: tick.price,
      leverage: s.leverage,
      marginType: s.marginType,
      strategy: { ...s, ...(origin === 'MANUAL' && options.manualSettings ? { entryNotional: budget, sizeUnit: 'NOTIONAL_USDT' } : {}) },
      fills: waiting ? [] : [{
        id: `${symbol}-entry-${now}`,
        kind: 'ENTRY',
        price: tick.price,
        notional: entry.quantity * tick.price,
        quantity: entry.quantity,
        timestamp: now
      }],
      grid: plan.orders.slice(waiting ? 0 : 1).map(order => ({ ...order, id: `${symbol}-grid-${order.index}-${now}`, status: 'PENDING' })),
      trailingActive: false,
      bestPrice: null,
      trailingStopPrice: null
    });
    position = { ...position, ...targetPrices(position, s), ...valueSimulation(position, tick.price) };
    if (position.protectionIssue) { setLastMessage(position.protectionIssue); return false; }
    const next = [...positionsRef.current, position];
    publishPositions(next);
    if (!waiting) playEntrySound();
    setSelectedSymbol(symbol);
    setLastMessage(waiting ? `${symbol}: grid pendiente; vence en ${s.entryTimeoutSeconds} segundos si no hay entrada.` : `${side} SIM abierta en ${symbol}: ${entry.notional.toFixed(2)} USDT nominales · ` +
      `${entry.initialMargin.toFixed(2)} USDT de margen aprox. a ${s.leverage}x.`);
    return true;
  };
  openSimulationRef.current = openSimulation;

  const closeSimulation = (id, reason = 'MANUAL') => {
    const position = positionsRef.current.find(p => p.id === id);
    if (!position) return false;
    const currentPrice = Number(market[position.symbol]?.price || position.currentPrice || position.averagePrice);
    const accounting = valueSimulation(position, currentPrice, true);
    const { pnl } = accounting;
    const closed = { ...position, currentPrice, closedAt: Date.now(), exitPrice: currentPrice, ...accounting, closeReason: reason,
      grid: (position.grid || []).map(order => order.status === 'PENDING' ? { ...order, status: 'CANCELED' } : order) };
    publishPositions(positionsRef.current.filter(p => p.id !== id));
    recordClosed([closed]);
    setLastMessage(`${position.symbol} cerrada (${reason}). PnL SIM: ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} USDT.`);
    return true;
  };

  const adjustSimulation = (id, action, amount) => {
    const original = positionsRef.current.find(p => p.id === id);
    const current = Number(market[original?.symbol]?.price);
    const value = Number(amount);
    if (!original || !(original.quantity > 0) || !Number.isFinite(value) || value <= 0 ||
        !Number.isFinite(current) || current <= 0 || status !== 'connected') {
      setLastMessage('Revisá el importe y la conexión antes de modificar la posición.'); return false;
    }
    const now = Date.now();
    let position;
    if (action === 'REDUCE') {
      if (value > 100) { setLastMessage('La reducción debe ser entre 0 y 100%.'); return false; }
      if (value === 100) return closeSimulation(id, 'MANUAL');
      let fraction = value / 100;
      if (original.contractRules) {
        const contract = freshContract(original.symbol);
        if (!contract) return false;
        try { fraction = contractReduction(contract, original.quantity, value) / original.quantity; }
        catch (error) { setLastMessage(error.message); return false; }
      }
      const slice = recalcPosition({ ...original, fills: original.fills.map(f => ({ ...f,
        remainingQuantity: Number(f.remainingQuantity ?? f.quantity) * fraction })) });
      recordClosed([{ ...slice, id: `${id}-partial-${now}-${(original.reductions || []).length}`, parentPositionId: id,
        ...valueSimulation(slice, current, true), closedAt: now, exitPrice: current, closeReason: 'PARCIAL', grid: [] }]);
      position = recalcPosition({ ...original, fills: original.fills.map(f => ({ ...f,
        remainingQuantity: Number(f.remainingQuantity ?? f.quantity) * (1 - fraction) })),
        reductions: [...(original.reductions || []), { timestamp: now, price: current, quantity: slice.quantity }] });
    } else if (action === 'ADD') {
      let addition = { quantity: value / current, notional: value };
      if (original.contractRules) {
        const contract = freshContract(original.symbol);
        if (!contract) return false;
        addition = checkedOrder(contract, original.side, current, value, 'MARKET');
        if (!addition) return false;
      }
      const available = settingsRef.current.simulatedBalance + realizedPnlRef.current +
        positionsRef.current.reduce((sum, p) => sum + valueSimulation(p, market[p.symbol]?.price || p.currentPrice).pnl - p.usedInitialMargin, 0) - reservedMargin(positionsRef.current);
      if (addition.notional / original.leverage + addition.notional * feeRate(original) * 2 > available) {
        setLastMessage('El aporte excede el margen SIM disponible, incluidas comisiones y reservas.'); return false;
      }
      position = recalcPosition({ ...original, fills: [...original.fills, {
        id: `${id}-manual-${now}-${original.fills.length}`, kind: 'MANUAL', price: current,
        notional: addition.notional, quantity: addition.quantity, timestamp: now
      }] });
      playEntrySound();
    } else return false;
    position = { ...position, currentPrice: current, ...targetPrices(position, position.strategy), ...valueSimulation(position, current) };
    publishPositions(positionsRef.current.map(p => p.id === id ? position : p));
    setLastMessage(action === 'ADD' ? `Aporte SIM de ${position.fills[position.fills.length - 1].notional.toFixed(4)} USDT nominales en ${position.symbol}.` : `${position.symbol}: reducción SIM ejecutada de ${position.reductions[position.reductions.length - 1].quantity} unidades. Las reentradas pendientes continúan.`);
    return true;
  };

  const cancelGridOrder = (positionId, orderId) => {
    const next = positionsRef.current.map(position => position.id !== positionId ? position : {
      ...position,
      grid: (position.grid || []).map(order => order.id === orderId && order.status === 'PENDING'
        ? { ...order, status: 'CANCELED' } : order)
    });
    publishPositions(next.filter(p => p.quantity > 0 || p.grid.some(o => o.status === 'PENDING')));
  };

  const editChartOrder = (positionId, kind, orderId, value) => {
    const original = positionsRef.current.find(p => p.id === positionId);
    if (!original) return false;
    let level = Number(value);
    if (value !== null && (!Number.isFinite(level) || level <= 0)) return false;
    const current = Number(market[original.symbol]?.price);
    if (value !== null && !(current > 0 && Number.isFinite(current))) return false;
    let contract;
    if (value !== null && original.contractRules) {
      if (status !== 'connected') { setLastMessage('Esperá la conexión antes de mover órdenes.'); return false; }
      contract = freshContract(original.symbol);
      if (!contract) return false;
      try { level = contractPrice(contract, level, kind === 'GRID' ? original.side : original.side === 'LONG' ? 'SHORT' : 'LONG'); }
      catch (error) { setLastMessage(error.message); return false; }
    }
    let position = { ...original };
    if (kind === 'GRID') {
      const order = original.grid.find(o => o.id === orderId && o.status === 'PENDING');
      if (!order) return false;
      if (value === null) { cancelGridOrder(positionId, orderId); return true; }
      let quantity = order.notional / level;
      let nominal = order.notional;
      if (contract) {
        const normalized = checkedOrder(contract, original.side, level, order.notional, 'LIMIT');
        if (!normalized) return false;
        quantity = normalized.quantity; nominal = normalized.notional;
        if (original.grid.some(o => o.id !== orderId && o.status === 'PENDING' && o.price === level)) { setLastMessage('Ese precio coincide con otra orden pendiente.'); return false; }
      }
      const hit = original.side === 'LONG' ? level >= current : level <= current;
      if (hit && quantity * current > order.notional) {
        const extra = quantity * current - order.notional;
        const free = settingsRef.current.simulatedBalance + realizedPnlRef.current + positionsRef.current.reduce((sum, p) => sum + p.pnl - p.usedInitialMargin, 0) - reservedMargin(positionsRef.current);
        if (extra / original.leverage + extra * feeRate(original) * 2 > free) { setLastMessage('El precio de ejecución supera el margen SIM disponible.'); return false; }
      }
      position.grid = original.grid.map(o => o.id !== orderId ? o : {
        ...o, price: level, quantity, notional: nominal, initialMargin: nominal / original.leverage, status: hit ? 'FILLED' : 'PENDING',
        ...(hit ? { filledAt: Date.now(), executionPrice: current } : {})
      });
      if (hit) {
        position = recalcPosition({ ...position, fills: [...position.fills, {
          id: order.id + '-fill', kind: order.kind || 'GRID', gridIndex: order.index, price: current,
          quantity, notional: quantity * current, timestamp: Date.now()
        }] });
        position.openedAt = position.openedAt || Date.now();
        playEntrySound();
      }
    } else if (kind === 'TP' || kind === 'SL') {
      position[kind === 'TP' ? 'manualTpPrice' : 'manualSlPrice'] = value === null ? 0 : level;
    } else return false;
    position = { ...position, ...targetPrices(position, position.strategy || settingsRef.current) };
    position = { ...position, ...valueSimulation(position, current || position.currentPrice) };
    publishPositions(positionsRef.current.map(p => p.id === positionId ? position : p));
    setLastMessage(value === null ? `${kind} cancelada.` : `${kind} actualizada a ${level}.`);
    if (value !== null) {
      const long = position.side === 'LONG';
      if (position.slPrice > 0 && (long ? current <= position.slPrice : current >= position.slPrice)) closeSimulation(positionId, 'SL');
      else if (position.tpPrice > 0 && (long ? current >= position.tpPrice : current <= position.tpPrice)) closeSimulation(positionId, 'TP');
    }
    return true;
  };

  const configureSimulation = (expected, changes) => {
    if (settingsRef.current.mode !== 'SIMULATION') throw Error('La simulación ya no está activa.');
    const original = positionsRef.current.find(p => p.id === expected.id);
    if (!original || original.quantity !== expected.quantity || original.averagePrice !== expected.averagePrice ||
        original.tpPrice !== expected.tpPrice || original.slPrice !== expected.slPrice) throw Error('La posición cambió; abrí nuevamente Configurar.');
    const current = Number(market[original.symbol]?.price);
    if (!(current > 0) || status !== 'connected') throw Error('Esperá los precios actualizados.');
    const contract = original.contractRules ? freshContract(original.symbol) : null;
    if (original.contractRules && !contract) throw Error('Esperá las reglas actualizadas del contrato.');
    let position = {...original, strategy: {...original.strategy}};
    for (const change of changes) {
      if (change.kind === 'TRAILING') {
        const activation = Number(change.activationPercent), callback = Number(change.callbackPercent);
        if (change.enabled && (!(activation > 0) || activation >= 100 || !(callback > 0) || callback >= activation)) throw Error('Configuración de trailing inválida.');
        position.strategy = {...position.strategy, trailingEnabled: change.enabled,
          ...(change.enabled ? {trailingActivationPercent: activation, trailingCallbackPercent: callback} : {})};
        if (!change.enabled) position = {...position, trailingActive: false, bestPrice: null, trailingStopPrice: null, trailingActivatedAt: null};
      } else if (['TP', 'SL'].includes(change.kind)) {
        let price = change.enabled ? Number(change.price) : 0;
        if (change.enabled && (!(price > 0) || !Number.isFinite(price))) throw Error('Precio inválido.');
        if (change.enabled && contract) price = contractPrice(contract, price, original.side === 'LONG' ? 'SHORT' : 'LONG');
        const above = (change.kind === 'TP') === (original.side === 'LONG');
        if (change.enabled && (above ? price <= current : price >= current)) throw Error('El nivel ya está alcanzado por el precio actual.');
        position[change.kind === 'TP' ? 'manualTpPrice' : 'manualSlPrice'] = price;
      } else throw Error('Configuración inválida.');
    }
    position = {...position, ...targetPrices(position, position.strategy), ...valueSimulation(position, current)};
    publishPositions(positionsRef.current.map(p => p.id === original.id ? position : p));
    return true;
  };

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(closedPositions.slice(0, 200)));
  }, [closedPositions]);

  useEffect(() => {
    if (!positionsRef.current.length) return;
    const closed = [];
    let filledCount = 0;
    const nextOpen = [];

    for (const original of positionsRef.current) {
      const s = original.strategy || settingsRef.current;
      if (!original.fills.length && original.expiresAt && clock >= original.expiresAt && status === 'connected') {
        closed.push({ ...original, closedAt: clock, closeReason: 'SIN_ENTRADA', pnl: 0, entryFees: 0, closingFee: 0,
          grid: original.grid.map(o => o.status === 'PENDING' ? { ...o, status: 'CANCELED' } : o) });
        continue;
      }
      if (status !== 'connected') { nextOpen.push(original); continue; }
      const current = Number(market[original.symbol]?.price);
      if (!Number.isFinite(current) || !(current > 0)) { nextOpen.push(original); continue; }
      const mark = markPrices[original.symbol];
      const markFresh = mark && Date.now() - mark.at <= 5000;
      const markPrice = markFresh ? mark.price : null;
      let position = recalcPosition({ ...original, markPrice, currentPrice: current, grid: (original.grid || []).map(order => ({ ...order })) });
      let reason = s.maxHours&&position.openedAt&&clock>=position.openedAt+s.maxHours*3600000?'TIME':'';

      // Protective exits have priority over pending DCA orders. On a fast move or gap,
      // a live trailing/SL must close the position instead of adding more exposure first.
      let targets = targetPrices(position, s);
      position.tpPrice = targets.tpPrice;
      position.slPrice = targets.slPrice;
      position.protectionIssue = targets.protectionIssue || '';
      if (markFresh && s.trailingEnabled && position.trailingActive) {
        const protectedTrail = evaluateTrailingTakeProfit({
          side: position.side,
          currentPrice: markPrice,
          averagePrice: position.averagePrice,
          activationPercent: s.trailingActivationPercent,
          callbackPercent: s.trailingCallbackPercent,
          active: true,
          bestPrice: position.bestPrice
        });
        position.bestPrice = protectedTrail.bestPrice;
        position.trailingStopPrice = protectedTrail.stopPrice;
        position.trailingCallbackPercent = Number(s.trailingCallbackPercent || 0);
        if (protectedTrail.retraced) reason = 'TRAILING';
      }
      if (!reason && targets.slPrice > 0) {
        if (position.side === 'LONG' && current <= targets.slPrice) reason = 'SL';
        if (position.side === 'SHORT' && current >= targets.slPrice) reason = 'SL';
      }
      if (!reason && targets.tpPrice > 0 && (position.side === 'LONG' ? current >= targets.tpPrice : current <= targets.tpPrice)) reason = 'TP';
      if (reason) {
        position = { ...position, ...valueSimulation(position, current, true) };
        closed.push({ ...position, closedAt: Date.now(), exitPrice: current, feesEstimated: false, closeReason: reason,
          grid: position.grid.map(order => order.status === 'PENDING' ? { ...order, status: 'CANCELED' } : order) });
        continue;
      }

      let fills = [...(position.fills || [])];
      let gridChanged = false;
      for (const order of position.grid) {
        if (order.status !== 'PENDING') continue;
        const hit = position.side === 'LONG' ? current <= order.price : current >= order.price;
        if (!hit) continue;
        order.status = 'FILLED';
        order.filledAt = Date.now();
        fills.push({ id: order.id + '-fill', kind: order.kind || 'GRID', gridIndex: order.index, price: order.price,
          notional: order.notional, quantity: order.quantity ?? order.notional / order.price, timestamp: order.filledAt });
        position.openedAt = position.openedAt || order.filledAt;
        gridChanged = true;
        filledCount += 1;
      }
      if (gridChanged) {
        position = recalcPosition({ ...position, fills, trailingActive: false, bestPrice: null,
          trailingStopPrice: null, trailingActivatedAt: null, trailingCallbackPercent: null });
      } else {
        position = recalcPosition(position);
      }

      targets = targetPrices(position, s);
      const { tpPrice, slPrice } = targets;
      position.tpPrice = tpPrice;
      position.slPrice = slPrice;
      position.protectionIssue = targets.protectionIssue || '';
      position = { ...position, ...valueSimulation(position, current) };

      if (slPrice > 0) {
        if (position.side === 'LONG' && current <= slPrice) reason = 'SL';
        if (position.side === 'SHORT' && current >= slPrice) reason = 'SL';
      }

      if (!reason && tpPrice > 0 && (position.side === 'LONG' ? current >= tpPrice : current <= tpPrice)) reason = 'TP';
      if (!reason && markFresh && s.trailingEnabled && position.quantity > 0) {
        const trailing = evaluateTrailingTakeProfit({ side: position.side, currentPrice: markPrice,
          averagePrice: position.averagePrice, activationPercent: s.trailingActivationPercent,
          callbackPercent: s.trailingCallbackPercent, active: position.trailingActive, bestPrice: position.bestPrice });
        if (trailing.activatedNow) {
          position.trailingActivatedAt = Date.now();
          position.grid = position.grid.map(order => order.status === 'PENDING' ? { ...order, status: 'CANCELED' } : order);
        }
        position.trailingActive = trailing.active;
        if (trailing.active) {
          position.bestPrice = trailing.bestPrice;
          position.trailingStopPrice = trailing.stopPrice;
          position.trailingCallbackPercent = Number(s.trailingCallbackPercent || 0);
          if (trailing.retraced) reason = 'TRAILING';
        }
      }

      if (reason) {
        closed.push({ ...position, closedAt: Date.now(), exitPrice: current, feesEstimated: false, closeReason: reason,
          grid: position.grid.map(order => order.status === 'PENDING' ? { ...order, status: 'CANCELED' } : order) });
      } else nextOpen.push(position);
    }

    if (filledCount) {
      let delay = 0;
      for (let i = 0; i < filledCount; i += 1) {
        setTimeout(() => playEntrySound(), delay);
        delay += 140;
      }
    }
    if (closed.length) {
      recordClosed(closed.reverse());
      const last = closed[0];
      setLastMessage(last.closeReason === 'SIN_ENTRADA' ? `${last.symbol}: grid cancelado por vencimiento sin ejecución.` : `${last.symbol} cerrada por ${last.closeReason}. PnL SIM: ${last.pnl >= 0 ? '+' : ''}${last.pnl.toFixed(2)} USDT.`);
    }
    publishPositions(nextOpen);
  }, [market, markPrices, clock, status, recordClosed]);

  useEffect(() => {
    const s = settingsRef.current;
    const previous = lastAutoAlert.current;
    lastAutoAlert.current = alerts?.[0]?.id;
    if (!s.autoByAlerts || s.mode !== 'SIMULATION') return;
    const fresh = [];
    for (const alert of alerts || []) {
      if (alert.id === previous) break;
      if(alert.momentum)continue;
      if (Date.now() - alert.timestamp <= 15000 && (!isAlertEnabled || isAlertEnabled(alert))) fresh.push(alert);
    }
    const symbols = new Set();
    for (const alert of fresh.reverse()) {
      if (symbols.has(alert.symbol)) continue;
      symbols.add(alert.symbol);
      openSimulationRef.current?.(alert.type, alert.symbol, 'ALERT',{profileId:alert.profileId});
    }
  }, [alerts, isAlertEnabled]);

  const usedInitialMargin = useMemo(() => positions.reduce((sum, p) => sum + Number(p.usedInitialMargin || 0), 0), [positions]);
  const unrealizedPnl = useMemo(() => positions.reduce((sum, p) => sum + Number(p.pnl || 0), 0), [positions]);
  const reservedSimulationMargin = reservedMargin(positions);
  const simulationBalance = settings.simulatedBalance + realizedPnl - positions.reduce((sum,p) => sum + entryFees(p), 0);
  // Conservative equity includes an estimated exit fee, without charging entry twice.
  const simulationEquity = settings.simulatedBalance + realizedPnl + unrealizedPnl;
  const availableSimulationMargin = Math.max(0, simulationEquity - usedInitialMargin - reservedSimulationMargin);

  const value = {
    getMode: () => settingsRef.current.mode, settings, setSettings, selectedSymbol, setSelectedSymbol, positions, closedPositions, lastMessage, persistentMessage,
    openSimulation, closeSimulation, adjustSimulation, cancelGridOrder, editChartOrder, configureSimulation, testEntrySound, playEntrySound, playCloseSound, entryAudioStatus, resetSimulation,
    simulationContract:contractState.contracts?.[selectedSymbol],usedInitialMargin, unrealizedPnl, availableSimulationMargin,
    markPrices, realizedPnl, simulationBalance, simulationEquity, reservedSimulationMargin, dismissMessage: () => setLastMessage('')
  };
  return <TradingContext.Provider value={value}>{children}</TradingContext.Provider>;
}

export const useTrading = () => useContext(TradingContext);

