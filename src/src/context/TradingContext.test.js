import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import tradeSound from '../services/tradeSound';
import { TradingProvider, useTrading, accountForSession } from './TradingContext';

test('new application session discards SIM positions but retains closed history', () => {
  const account = { sessionId: 'previous', positions: [{ id: 'sim', grid: [{ status: 'PENDING' }] }], history: [{ id: 'closed' }], realizedPnl: 12 };
  expect(accountForSession(account, 'new')).toEqual({ ...account, sessionId: 'new', positions: [] });
  expect(accountForSession(account, 'previous').positions).toHaveLength(1);
});

let mockMarketState;
let mockContracts;
const mockLooseContract = { symbol: 'BTCUSDT', status: 'TRADING', quoteAsset: 'USDT', contractType: 'PERPETUAL', filters: [
  { filterType: 'PRICE_FILTER', tickSize: '0.00000001', minPrice: '0.00000001', maxPrice: '100000000' },
  { filterType: 'LOT_SIZE', stepSize: '0.000000000001', minQty: '0.000000000001', maxQty: '100000000' },
  { filterType: 'MARKET_LOT_SIZE', stepSize: '0', minQty: '0.000000000001', maxQty: '100000000' },
  { filterType: 'MIN_NOTIONAL', notional: '0.00000001' }
] };
const strictContract = { ...mockLooseContract, filters: [
  { filterType: 'PRICE_FILTER', tickSize: '0.1', minPrice: '1', maxPrice: '10000' },
  { filterType: 'LOT_SIZE', stepSize: '0.1', minQty: '0.1', maxQty: '1000' },
  { filterType: 'MARKET_LOT_SIZE', stepSize: '0.1', minQty: '0.1', maxQty: '1000' },
  { filterType: 'MIN_NOTIONAL', notional: '5' }
] };
jest.mock('./useContractRules', () => ({ __esModule: true, default: () => mockContracts }));
const mockEmptyMarks = {};
jest.mock('./useMarkPrices', () => ({ __esModule: true, default: () => mockMarketState.markPrices || mockEmptyMarks }));
jest.mock('./MarketContext', () => ({ useMarket: () => mockMarketState }));
jest.mock('../services/tradeSound', () => ({
  __esModule: true,
  default: { playClose: jest.fn().mockResolvedValue(undefined), play: jest.fn().mockResolvedValue(undefined), unlock: jest.fn().mockResolvedValue(undefined) }
}));

let root;
let host;
let trading;

function Probe() {
  trading = useTrading();
  return null;
}

function marketAt(price) {
  return { market: { BTCUSDT: { symbol: 'BTCUSDT', price } }, markPrices: { BTCUSDT: { price, at: Date.now() } }, alerts: [] };
}

async function renderAt(price) {
  mockMarketState = marketAt(price);
  await act(async () => {
    root.render(<TradingProvider><Probe /></TradingProvider>);
  });
}

async function open(side) {
  await act(async () => { trading.setSettings({ ...trading.settings, tpEnabled: false, simulationFeePercent: 0 }); });
  await act(async () => { trading.openSimulation(side, 'BTCUSDT'); });
}

test('simulation configures only protection levels and preserves quantity and grid',async()=>{
 await renderAt(100);await open('SHORT');
 const p=trading.positions[0],quantity=p.quantity,grid=JSON.stringify(p.grid);
 await act(async()=>trading.configureSimulation(p,[{kind:'SL',enabled:true,price:'110'},{kind:'TP',enabled:true,price:'98'},{kind:'TRAILING',enabled:true,activationPercent:'0.65',callbackPercent:'0.02'}]));
 expect(trading.positions[0]).toMatchObject({quantity,slPrice:110,tpPrice:98,strategy:{trailingEnabled:true}});
 expect(JSON.stringify(trading.positions[0].grid)).toBe(grid);
 expect(()=>trading.configureSimulation(p,[{kind:'SL',enabled:false}])).toThrow('cambió');
 await act(async()=>trading.configureSimulation(trading.positions[0],[{kind:'SL',enabled:false},{kind:'TP',enabled:false}]));
 expect(trading.positions[0]).toMatchObject({quantity,slPrice:0,tpPrice:0});
});

beforeEach(async () => {
  mockContracts = { at: Date.now(), contracts: { BTCUSDT: mockLooseContract, ETHUSDT: { ...mockLooseContract, symbol: 'ETHUSDT' } } };
  global.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await renderAt(100);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});

test('abre SHORT con la activación calculada desde el promedio', async () => {
  await open('SHORT');
  expect(trading.positions).toHaveLength(1);
  expect(trading.positions[0].averagePrice).toBe(100);
  expect(trading.positions[0].tpPrice).toBe(0);
  expect(trading.positions[0].strategy.trailingActivationPercent).toBe(0.65);
  expect(trading.positions[0].trailingActive).toBe(false);
});

test('el cierre actualiza saldo y libera margen y reserva DCA', async () => {
  await open('LONG');
  expect(trading.reservedSimulationMargin).toBeGreaterThan(0);
  const expected = trading.positions[0].quantity * 0.5;
  await renderAt(100.5);
  await act(async () => { trading.closeSimulation(trading.positions[0].id); });
  expect(trading.realizedPnl).toBeCloseTo(expected);
  expect(trading.simulationBalance).toBeCloseTo(500 + expected);
  expect(trading.availableSimulationMargin).toBeCloseTo(500 + expected);
  expect(trading.reservedSimulationMargin).toBe(0);
});

test('cancelar una DCA libera únicamente su reserva', async () => {
  await open('LONG');
  const p = trading.positions[0];
  const before = trading.availableSimulationMargin;
  await act(async () => { trading.cancelGridOrder(p.id, p.grid[0].id); });
  expect(trading.availableSimulationMargin).toBeCloseTo(before + p.grid[0].initialMargin);
  expect(trading.usedInitialMargin).toBeCloseTo(p.usedInitialMargin);
});

test('un cierre por SL descuenta la pérdida del saldo', async () => {
  await open('LONG');
  const loss = trading.positions[0].quantity * -4;
  await renderAt(96);
  expect(trading.simulationBalance).toBeCloseTo(500 + loss);
  expect(trading.realizedPnl).toBeCloseTo(loss);
});

test('restaura posición y trailing al remontar sin duplicar resultados', async () => {
  await open('SHORT');
  await renderAt(99);
  await act(async () => { root.unmount(); });
  root = createRoot(host);
  await renderAt(99);
  expect(trading.positions[0].bestPrice).toBe(99);
  await renderAt(99.02);
  const balance = trading.simulationBalance;
  await act(async () => { root.unmount(); });
  root = createRoot(host);
  await renderAt(99.02);
  expect(trading.positions).toHaveLength(0);
  expect(trading.closedPositions).toHaveLength(1);
  expect(trading.simulationBalance).toBe(balance);
});

test('los cambios globales solo afectan nuevas operaciones', async () => {
  await open('SHORT');
  await renderAt(99);
  const p = trading.positions[0];
  await act(async () => { trading.setSettings({ ...trading.settings, trailingEnabled: false, slPercent: 20 }); });
  expect(trading.positions[0].strategy.trailingEnabled).toBe(true);
  expect(trading.positions[0].slPrice).toBe(p.slPrice);
  await renderAt(99.02);
  expect(trading.closedPositions[0].closeReason).toBe('TRAILING');
});

test('TP fijo puede cerrar antes de activar trailing independiente', async () => {
  await act(async () => { trading.setSettings({ ...trading.settings, tpPercent: 1, trailingActivationPercent: 2 }); });
  await act(async () => { trading.openSimulation('LONG', 'BTCUSDT'); });
  await renderAt(101);
  expect(trading.closedPositions[0].closeReason).toBe('TP');
  expect(trading.closedPositions[0].trailingActive).toBe(false);
});

test.each(['LONG', 'SHORT'])('%s cierra exactamente en su nivel trailing y solo una vez', async side => {
  await open(side);
  await renderAt(side === 'LONG' ? 101 : 99);
  const stop = trading.positions[0].trailingStopPrice;
  await renderAt(stop);
  await renderAt(stop);
  expect(trading.positions).toHaveLength(0);
  expect(trading.closedPositions).toHaveLength(1);
  expect(trading.closedPositions[0].closeReason).toBe('TRAILING');
});

test('DCA recalcula la activación desde el nuevo promedio', async () => {
  await open('LONG');
  await renderAt(98);
  const position = trading.positions[0];
  expect(position.fills).toHaveLength(2);
  expect(position.tpPrice).toBe(0);
  expect(position.trailingActive).toBe(false);
  await renderAt(position.averagePrice * 1.0065);
  expect(trading.positions[0].trailingActive).toBe(true);
});

test.each([0, NaN, Infinity])('precio inválido %s no dispara DCA ni cierre', async price => {
  await open('SHORT');
  await renderAt(99);
  await renderAt(price);
  expect(trading.positions[0].currentPrice).toBe(99);
  expect(trading.closedPositions).toHaveLength(0);
});

test('SHORT activa, persigue el mínimo, tolera ruido menor y cierra por callback', async () => {
  await open('SHORT');
  await renderAt(99.35);
  expect(trading.positions[0]).toEqual(expect.objectContaining({ trailingActive: true, bestPrice: 99.35 }));
  await renderAt(98);
  expect(trading.positions[0].trailingStopPrice).toBeCloseTo(98.0196, 8);
  await renderAt(98.01);
  expect(trading.positions).toHaveLength(1);
  await renderAt(98.02);
  expect(trading.positions).toHaveLength(0);
  expect(trading.closedPositions[0]).toEqual(expect.objectContaining({ closeReason: 'TRAILING', exitPrice: 98.02 }));
});

test('LONG activa, persigue el máximo y cierra al retroceder el callback', async () => {
  await open('LONG');
  await renderAt(100.65);
  expect(trading.positions[0].trailingActive).toBe(true);
  await renderAt(102);
  expect(trading.positions[0].bestPrice).toBe(102);
  expect(trading.positions[0].trailingStopPrice).toBeCloseTo(101.9796, 8);
  await renderAt(101.979);
  expect(trading.positions).toHaveLength(0);
  expect(trading.closedPositions[0].closeReason).toBe('TRAILING');
});

test('un retroceso SHORT menor a 0.02% no cierra la posición', async () => {
  await open('SHORT');
  await renderAt(99);
  await renderAt(99.019);
  expect(trading.positions).toHaveLength(1);
  expect(trading.positions[0].trailingActive).toBe(true);
});

test('un trailing activo cierra antes de ejecutar DCA atravesadas por un salto', async () => {
  await open('SHORT');
  await renderAt(99);
  await renderAt(103);
  const closed = trading.closedPositions[0];
  expect(closed.closeReason).toBe('TRAILING');
  expect(closed.fills.filter(fill => fill.kind === 'GRID')).toHaveLength(0);
  expect(closed.grid.every(order => order.status === 'CANCELED')).toBe(true);
});

test('el stop loss cierra antes de ejecutar DCA atravesadas por un salto', async () => {
  await open('LONG');
  await renderAt(96.5);
  const closed = trading.closedPositions[0];
  expect(closed.closeReason).toBe('SL');
  expect(closed.fills.filter(fill => fill.kind === 'GRID')).toHaveLength(0);
  expect(closed.grid.every(order => order.status === 'CANCELED')).toBe(true);
});

test('el cierre manual cancela todas las órdenes DCA pendientes', async () => {
  await open('LONG');
  const id = trading.positions[0].id;
  await act(async () => { trading.closeSimulation(id, 'MANUAL'); });
  expect(trading.positions).toHaveLength(0);
  expect(trading.closedPositions[0].closeReason).toBe('MANUAL');
  expect(trading.closedPositions[0].grid.every(order => order.status === 'CANCELED')).toBe(true);
});


test('mover DCA no aumenta nominal y conserva otras órdenes; cruzar mercado ejecuta al precio actual', async () => {
  await open('LONG');
  const p = trading.positions[0], first = p.grid[0], other = p.grid[1];
  await act(async () => { trading.editChartOrder(p.id, 'GRID', first.id, 97); });
  expect(trading.positions[0].grid[0].price).toBe(97);
  expect(trading.positions[0].grid[0].notional).toBeLessThanOrEqual(first.notional);
  expect(trading.positions[0].grid[0].quantity).toBeCloseTo(first.notional / 97, 10);
  expect(trading.positions[0].grid[1]).toEqual(other);
  await act(async () => { trading.editChartOrder(p.id, 'GRID', first.id, 101); });
  expect(trading.positions[0].grid[0].status).toBe('FILLED');
  expect(trading.positions[0].fills[1].price).toBe(100);
  expect(trading.positions[0].fills[1].quantity).toBeCloseTo(first.notional / 101, 10);
  await renderAt(100);
  expect(trading.positions[0].fills).toHaveLength(2);
});

test('TP y SL arrastrados quedan fijos tras una reentrada', async () => {
  await open('LONG');
  const id = trading.positions[0].id;
  await act(async () => { trading.editChartOrder(id, 'TP', 'TP', 110); trading.editChartOrder(id, 'SL', 'SL', 90); });
  await renderAt(98);
  expect(trading.positions[0].fills).toHaveLength(2);
  expect(trading.positions[0]).toEqual(expect.objectContaining({tpPrice: 110, slPrice: 90}));
});

test('SL cancelado no reaparece por una reentrada ni al reiniciar', async () => {
  await open('LONG');
  const id = trading.positions[0].id;
  await act(async () => { trading.editChartOrder(id, 'SL', 'SL', null); });
  await renderAt(96);
  expect(trading.positions[0].slPrice).toBe(0);
  await act(async () => { root.unmount(); }); root = createRoot(host);
  await renderAt(96);
  expect(trading.positions[0].slPrice).toBe(0);
});

test.each(['LONG', 'SHORT'])('mover TP ejecutable cierra %s inmediatamente sin duplicar', async side => {
  await open(side);
  const id = trading.positions[0].id;
  await act(async () => { trading.editChartOrder(id, 'TP', 'TP', side === 'LONG' ? 99 : 101); });
  expect(trading.positions).toHaveLength(0);
  expect(trading.closedPositions[0].closeReason).toBe('TP');
  await act(async () => { trading.editChartOrder(id, 'TP', 'TP', 100); });
  expect(trading.closedPositions).toHaveLength(1);
});

test('la activación del trailing cancela las reentradas', async () => {
  await open('LONG'); await renderAt(101);
  expect(trading.positions[0].grid.every(o => o.status === 'CANCELED')).toBe(true);
});

test('permite nueva entrada automática sin SL y arranca pausado', async () => {
  await act(async () => { trading.setSettings({ ...trading.settings, slEnabled: false, autoByAlerts: true }); });
  await act(async () => { expect(trading.openSimulation('LONG','BTCUSDT','ALERT')).toBe(true); });
  await act(async () => { root.unmount(); }); root = createRoot(host);
  await renderAt(100);
  expect(trading.settings.autoByAlerts).toBe(false);
});


test('neto de comisiones en apertura y cierre sin duplicar al restaurar', async () => {
  await act(async () => { trading.setSettings({ ...trading.settings, gridEnabled: false, tpEnabled: false, trailingEnabled: false, simulationFeePercent: 0.05 }); });
  await act(async () => { trading.openSimulation('LONG', 'BTCUSDT'); });
  expect(trading.simulationBalance).toBeCloseTo(499.95);
  expect(trading.positions[0].pnl).toBeCloseTo(-0.1);
  await renderAt(101);
  await act(async () => { trading.closeSimulation(trading.positions[0].id); });
  expect(trading.simulationBalance).toBeCloseTo(500.8995);
  await act(async () => { root.unmount(); }); root = createRoot(host); await renderAt(101);
  expect(trading.simulationBalance).toBeCloseTo(500.8995);
  expect(trading.closedPositions[0].entryFees).toBeCloseTo(0.05);
});

test('el porcentaje se aplica al saldo realizado, sin sumar ganancias flotantes', async () => {
  await act(async () => { trading.setSettings({ ...trading.settings, sizeUnit: 'WALLET_PERCENT', walletPercent: 10, simulatedBalance: 1000, gridEnabled: false, tpEnabled: false, trailingEnabled: false, simulationFeePercent: 0 }); });
  await act(async () => { trading.openSimulation('LONG', 'BTCUSDT'); });
  expect(trading.positions[0].executedNotional).toBe(100);
  mockMarketState = { market: { BTCUSDT: {price:110}, ETHUSDT:{price:10} }, alerts:[] };
  await act(async () => { root.render(<TradingProvider><Probe /></TradingProvider>); });
  await act(async () => { trading.openSimulation('LONG','ETHUSDT'); });
  expect(trading.positions[1].executedNotional).toBe(100);
});

test('no permite consumir todo el margen olvidando las comisiones', async () => {
  await act(async () => { trading.setSettings({ ...trading.settings, simulatedBalance: 5, entryNotional: 100,
    gridEnabled: false, leverage: 20, simulationFeePercent: 0.05 }); });
  await act(async () => { expect(trading.openSimulation('LONG', 'BTCUSDT')).toBe(false); });
  expect(trading.positions).toHaveLength(0);
});

test('cada reentrada cobra solo su comisión y conserva la tarifa de su operación', async () => {
  await act(async () => { trading.setSettings({ ...trading.settings, simulationFeePercent: 0.05,
    slEnabled: false, tpEnabled: false, trailingEnabled: false }); });
  await act(async () => { trading.openSimulation('LONG', 'BTCUSDT'); });
  await renderAt(98);
  const p = trading.positions[0];
  const charged = p.fills.reduce((total, f) => total + f.notional * 0.0005, 0);
  expect(p.entryFees).toBeCloseTo(charged);
  await act(async () => { trading.setSettings({ ...trading.settings, simulationFeePercent: 1 }); });
  await renderAt(98);
  expect(trading.positions[0].entryFees).toBeCloseTo(charged);
});

test('reset SIM clears trades, history and accounting persistently while preserving settings', async () => {
  await open('LONG');
  await renderAt(101);
  await act(async () => { trading.closeSimulation(trading.positions[0].id); });
  expect(trading.closedPositions.length).toBeGreaterThan(0);
  await open('SHORT');
  await act(async () => { trading.setSettings({ ...trading.settings, autoByAlerts: true }); });
  localStorage.setItem('fs-sim-trading-history', '[{"pnl":99}]');
  localStorage.setItem('fs-alert-profiles-v1', '[{"id":"keep"}]');
  await act(async () => { expect(trading.resetSimulation()).toBe(true); });
  expect(trading.positions).toEqual([]);
  expect(trading.closedPositions).toEqual([]);
  expect(trading.realizedPnl).toBe(0);
  expect(trading.availableSimulationMargin).toBe(trading.settings.simulatedBalance);
  expect(trading.settings.autoByAlerts).toBe(false);
  expect(JSON.parse(localStorage.getItem('fs-sim-trading-history'))).toEqual([]);
  expect(JSON.parse(localStorage.getItem('fs-alert-profiles-v1'))).toEqual([{ id: 'keep' }]);
  expect(JSON.parse(localStorage.getItem('fs-sim-account-v1'))).toMatchObject({ positions: [], history: [], realizedPnl: 0 });
  await act(async () => { root.unmount(); });
  root = createRoot(host);
  await renderAt(102);
  expect(trading.closedPositions).toEqual([]);
  expect(trading.simulationBalance).toBe(trading.settings.simulatedBalance);
});

test('reset is rejected in REAL mode without altering SIM history', async () => {
  await open('LONG');
  await act(async () => { trading.closeSimulation(trading.positions[0].id); });
  const history = trading.closedPositions;
  await act(async () => { trading.setSettings({ ...trading.settings, mode: 'REAL' }); });
  await act(async () => { expect(trading.resetSimulation()).toBe(false); });
  expect(trading.closedPositions).toEqual(history);
});

test('formulario manual usa margen y no cambia estrategia automática ni saldo', async () => {
  await strictSetup({ entryNotional: 100, tpPercent: 2 });
  const automatic = { ...trading.settings };
  await act(async () => expect(trading.openSimulation('LONG', 'BTCUSDT', 'MANUAL', {
    manualSettings: { gridEnabled: false, leverage: 10, tpEnabled: true, tpPercent: 1, simulatedBalance: 999999, mode: 'REAL' },
    amount: 20, amountUnit: 'MARGIN'
  })).toBe(true));
  expect(trading.positions[0].executedNotional).toBe(200);
  expect(trading.positions[0].usedInitialMargin).toBe(20);
  expect(trading.positions[0].strategy.tpPercent).toBe(1);
  expect(trading.settings).toEqual(automatic);
  expect(trading.positions[0].strategy.simulatedBalance).toBe(500);
  expect(trading.positions[0].strategy.mode).toBe('SIMULATION');
});

test('manual rechaza margen mayor al disponible y porcentaje se calcula sobre disponible', async () => {
  await strictSetup();
  const options = { manualSettings: { gridEnabled: false, leverage: 10 }, amount: 501, amountUnit: 'MARGIN' };
  await act(async () => expect(trading.openSimulation('LONG', 'BTCUSDT', 'MANUAL', options)).toBe(false));
  expect(trading.positions).toHaveLength(0);
  await act(async () => expect(trading.openSimulation('LONG', 'BTCUSDT', 'MANUAL', { ...options, amount: 10, amountUnit: 'PERCENT' })).toBe(true));
  expect(trading.positions[0].usedInitialMargin).toBe(50);
});

async function strictSetup(settings = {}) {
  mockContracts = { at: Date.now(), contracts: { BTCUSDT: strictContract } };
  await renderAt(100);
  await act(async () => trading.setSettings({ ...trading.settings, gridEnabled: false, tpEnabled: false,
    slEnabled: false, trailingEnabled: false, simulationFeePercent: 0, ...settings }));
}

test.each([99, 100])('manual %s percent reserves commissions inside the budget for a complete grid', async percent => {
  await strictSetup({ simulationFeePercent: 0.05 });
  await act(async () => expect(trading.openSimulation('LONG', 'BTCUSDT', 'MANUAL', {
    amount: percent, amountUnit: 'PERCENT', manualSettings: { leverage: 20, gridEnabled: true, gridOrders: 4, gridFactor: 1.8, gridStepPercent: 2, tpEnabled: false, slEnabled: false, trailingEnabled: false }
  })).toBe(true));
  const position = trading.positions[0];
  expect(position.grid).toHaveLength(3);
  const spentAndReserved = trading.usedInitialMargin + trading.reservedSimulationMargin + position.entryFees + position.closingFee;
  expect(spentAndReserved).toBeLessThanOrEqual(500 * percent / 100);
  expect(spentAndReserved).toBeGreaterThan(500 * percent / 100 - 3);
  expect(trading.availableSimulationMargin).toBeGreaterThanOrEqual(0);
});

test('rechaza todo el grid inválido y reglas ausentes o vencidas sin reservar saldo', async () => {
  await strictSetup({ entryNotional: 10, gridEnabled: true, gridOrders: 2 });
  await act(async () => expect(trading.openSimulation('LONG')).toBe(false));
  expect(trading.positions).toHaveLength(0);
  expect(trading.reservedSimulationMargin).toBe(0);
  await strictSetup();
  mockContracts.at = Date.now() - 91000;
  await act(async () => expect(trading.openSimulation('LONG')).toBe(false));
  mockContracts = {};
  await renderAt(100);
  await act(async () => expect(trading.openSimulation('LONG')).toBe(false));
});

test.each([['LONG', 99.9], ['SHORT', 100]])('normaliza entrada límite %s y conserva ejecución por cantidad', async (side, expected) => {
  await strictSetup({ entryNotional: 50 });
  await act(async () => expect(trading.openSimulation(side, 'BTCUSDT', 'MANUAL', { entryType: 'LIMIT', limitPrice: 99.94 })).toBe(true));
  const p = trading.positions[0];
  expect(p.initialPrice).toBe(expected);
  expect(p.contractRules).toEqual(strictContract);
  if (side === 'LONG') {
    expect(p.quantity).toBe(0);
    await renderAt(99.9);
    expect(trading.positions[0].quantity).toBe(0.5);
  } else expect(p.quantity).toBe(0.5);
});

test('aportes y reducciones redondean, no duplican comisiones y persisten', async () => {
  await strictSetup();
  await act(async () => trading.openSimulation('LONG'));
  const id = trading.positions[0].id;
  await act(async () => trading.adjustSimulation(id, 'REDUCE', 33));
  expect(trading.positions[0].quantity).toBe(0.7);
  expect(trading.closedPositions[0].quantity).toBe(0.3);
  await act(async () => expect(trading.adjustSimulation(id, 'REDUCE', 1)).toBe(false));
  await act(async () => trading.adjustSimulation(id, 'ADD', 12.34));
  expect(trading.positions[0].quantity).toBe(0.8);
  expect(trading.positions[0].fills[1].notional).toBe(10);
  await act(async () => root.unmount()); root = createRoot(host); await renderAt(100);
  expect(trading.positions[0].quantity).toBe(0.8);
  mockContracts = {}; await renderAt(100);
  await act(async () => expect(trading.adjustSimulation(id, 'ADD', 10)).toBe(false));
  await act(async () => expect(trading.adjustSimulation(id, 'REDUCE', 100)).toBe(true));
  expect(trading.simulationBalance).toBe(500);
});

test('arrastre ajusta precio/cantidad, rechaza duplicados y cancelación sigue sin reglas', async () => {
  await strictSetup({ gridEnabled: true, gridOrders: 3, gridFactor: 1, entryNotional: 300 });
  await act(async () => trading.openSimulation('LONG'));
  const p = trading.positions[0];
  await act(async () => expect(trading.editChartOrder(p.id, 'GRID', p.grid[0].id, 96.09)).toBe(false));
  expect(trading.positions[0].grid).toEqual(p.grid);
  await act(async () => trading.editChartOrder(p.id, 'GRID', p.grid[0].id, 97.39));
  expect(trading.positions[0].grid[0]).toEqual(expect.objectContaining({ price: 97.3, quantity: 1, notional: 97.3 }));
  await act(async () => trading.editChartOrder(p.id, 'SL', 'SL', 90.01));
  expect(trading.positions[0].slPrice).toBe(90.1);
  mockContracts = {}; await renderAt(100);
  await act(async () => trading.editChartOrder(p.id, 'SL', 'SL', null));
  expect(trading.positions[0].slPrice).toBe(0);
  await act(async () => trading.cancelGridOrder(p.id, p.grid[0].id));
  expect(trading.positions[0].grid[0].status).toBe('CANCELED');
});

test('posición anterior conserva cantidades teóricas al recuperar sin reglas', async () => {
  await open('LONG');
  const account = JSON.parse(localStorage.getItem('fs-sim-account-v1'));
  delete account.positions[0].contractRules;
  const quantity = account.positions[0].quantity;
  await act(async () => root.unmount());
  localStorage.setItem('fs-sim-account-v1', JSON.stringify(account));
  mockContracts = {}; root = createRoot(host); await renderAt(100);
  expect(trading.positions[0].quantity).toBeCloseTo(quantity, 10);
  expect(trading.positions[0].contractRules).toBeUndefined();
  await act(async () => expect(trading.adjustSimulation(account.positions[0].id, 'ADD', 0.01)).toBe(true));
});

test.each(['LONG', 'SHORT'])('reducción, aporte y reinicio conservan contabilidad %s', async side => {
  await act(async () => trading.setSettings({ ...trading.settings, gridEnabled: false, tpEnabled: false, slEnabled: false, trailingEnabled: false, simulationFeePercent: 0.1, entryNotional: 100 }));
  await act(async () => trading.openSimulation(side, 'BTCUSDT'));
  const exit = side === 'LONG' ? 110 : 90;
  await renderAt(exit);
  const id = trading.positions[0].id;
  await act(async () => trading.adjustSimulation(id, 'REDUCE', 50));
  expect(trading.positions[0].quantity).toBeCloseTo(0.5);
  expect(trading.positions[0].averagePrice).toBe(100);
  expect(trading.realizedPnl).toBeCloseTo(5 - 0.05 - exit * 0.0005);
  await act(async () => trading.adjustSimulation(id, 'ADD', exit * 0.5));
  expect(trading.positions[0].quantity).toBeCloseTo(1);
  expect(trading.positions[0].averagePrice).toBeCloseTo((100 + exit) / 2);
  await act(async () => root.unmount());
  root = createRoot(host);
  await renderAt(exit);
  expect(trading.positions[0].quantity).toBeCloseTo(1);
  await act(async () => trading.closeSimulation(id));
  // Original entry + additional half unit + all exits, each charged once.
  expect(trading.realizedPnl).toBeCloseTo(10 - 0.1 - exit * 0.002);
  expect(trading.simulationBalance).toBeCloseTo(500 + trading.realizedPnl);
});

test('reducción conserva DCA y SL cancelado, impide exceso y cierre total libera todo', async () => {
  await open('LONG');
  const original = trading.positions[0];
  await act(async () => trading.editChartOrder(original.id, 'SL', null, null));
  await act(async () => trading.adjustSimulation(original.id, 'REDUCE', 25));
  expect(trading.positions[0].grid).toEqual(original.grid);
  expect(trading.positions[0].slPrice).toBe(0);
  await act(async () => expect(trading.adjustSimulation(original.id, 'REDUCE', 101)).toBe(false));
  await act(async () => expect(trading.adjustSimulation(original.id, 'ADD', 1000000)).toBe(false));
  const left = trading.positions[0].quantity;
  await renderAt(98);
  expect(trading.positions[0].quantity).toBeCloseTo(left + original.grid[0].notional / 98);
  expect(trading.positions[0].slPrice).toBe(0);
  await act(async () => trading.adjustSimulation(original.id, 'REDUCE', 100));
  expect(trading.positions).toHaveLength(0);
  expect(trading.reservedSimulationMargin).toBe(0);
});

test('trailing usa marca, no último precio, y no avanza con marca atrasada', async () => {
  await open('LONG');
  mockMarketState = { ...marketAt(102), markPrices: { BTCUSDT: {price:100,at:Date.now()} } };
  await act(async () => { root.render(<TradingProvider><Probe /></TradingProvider>); });
  expect(trading.positions[0].trailingActive).toBe(false);
  mockMarketState = { ...marketAt(102), markPrices: { BTCUSDT: {price:102,at:Date.now()-6000} } };
  await act(async () => { root.render(<TradingProvider><Probe /></TradingProvider>); });
  expect(trading.positions[0].trailingActive).toBe(false);
  mockMarketState = { ...marketAt(100), markPrices: { BTCUSDT: {price:101,at:Date.now()} } };
  await act(async () => { root.render(<TradingProvider><Probe /></TradingProvider>); });
  expect(trading.positions[0].bestPrice).toBe(101);
});

test('entrada límite permanece pendiente, ocupa el par y reserva el grid', async () => {
  await act(async () => { trading.openSimulation('LONG','BTCUSDT','MANUAL',{entryType:'LIMIT',limitPrice:99}); });
  expect(trading.positions[0].quantity).toBe(0);
  expect(trading.positions[0].grid).toHaveLength(6);
  expect(trading.reservedSimulationMargin).toBeGreaterThan(5);
  await act(async () => { expect(trading.openSimulation('SHORT','BTCUSDT')).toBe(false); });
  await renderAt(99);
  expect(trading.positions[0].fills).toHaveLength(1);
  expect(trading.positions[0].quantity).toBeGreaterThan(0);
});

test('vencimiento original sobrevive al arrastre y cancela todo sin ejecución', async () => {
  const now = Date.now();
  await act(async () => { trading.openSimulation('LONG','BTCUSDT','MANUAL',{entryType:'LIMIT',limitPrice:90}); });
  const p = trading.positions[0];
  await act(async () => { trading.editChartOrder(p.id,'GRID',p.grid[0].id,89); });
  expect(trading.positions[0].expiresAt).toBe(p.expiresAt);
  const spy = jest.spyOn(Date,'now').mockReturnValue(now+31000);
  try {
    // Remount verifies the persisted deadline rather than replacing it with a fresh timer.
    await act(async () => { root.unmount(); }); root = createRoot(host); await renderAt(100);
    expect(trading.positions).toHaveLength(0);
    expect(trading.reservedSimulationMargin).toBe(0);
    expect(trading.closedPositions[0].closeReason).toBe('SIN_ENTRADA');
    expect(trading.closedPositions[0].pnl).toBe(0);
  } finally { spy.mockRestore(); }
});

test('una ejecución impide cancelar el resto del grid por vencimiento', async () => {
  await act(async () => { trading.openSimulation('LONG','BTCUSDT','MANUAL',{entryType:'LIMIT',limitPrice:99}); });
  await renderAt(99);
  const spy = jest.spyOn(Date,'now').mockReturnValue(Date.now()+31000);
  try {
    await act(async () => { root.unmount(); }); root = createRoot(host); await renderAt(99);
    expect(trading.positions).toHaveLength(1);
    expect(trading.positions[0].grid.some(o=>o.status==='PENDING')).toBe(true);
  } finally { spy.mockRestore(); }
});

test('limite ejecutable se toma inmediatamente y First price conserva el signo', async () => {
  await act(async () => { trading.setSettings({...trading.settings,entryType:'LIMIT',firstPricePercent:1}); });
  await act(async () => { trading.openSimulation('SHORT','BTCUSDT'); });
  expect(trading.positions[0].grid[0].price).toBe(101);
  expect(trading.positions[0].quantity).toBe(0);
  await act(async () => { trading.closeSimulation(trading.positions[0].id); });
  await act(async () => { trading.openSimulation('LONG','BTCUSDT'); });
  expect(trading.positions[0].fills[0].price).toBe(100);
  expect(trading.positions[0].quantity).toBeGreaterThan(0);
});


test('close sound is once per completed SIM position, never partial, reset or disabled', async () => {
 tradeSound.playClose.mockClear();
 await open('LONG');
 const id=trading.positions[0].id;
 await act(async()=>trading.adjustSimulation(id,'REDUCE',25));
 expect(tradeSound.playClose).not.toHaveBeenCalled();
 await act(async()=>trading.closeSimulation(id));
 expect(tradeSound.playClose).toHaveBeenCalledTimes(1);
 expect(tradeSound.playClose).toHaveBeenLastCalledWith(35,1);
 await act(async()=>trading.closeSimulation(id));
 await act(async()=>trading.resetSimulation());
 expect(tradeSound.playClose).toHaveBeenCalledTimes(1);
 await act(async()=>trading.setSettings({...trading.settings,closeSoundEnabled:false}));
 await open('LONG');
 await act(async()=>trading.closeSimulation(trading.positions[0].id));
 expect(tradeSound.playClose).toHaveBeenCalledTimes(1);
});

test('exclusive SIM percentage allocates 80 total from 800 once across entry and every grid level',async()=>{
 await act(async()=>trading.setSettings({...trading.settings,mode:'SIMULATION',simulatedBalance:800,simulationFeePercent:0,slEnabled:true}));
 const own={entryType:'MARKET',leverage:2,marginType:'CROSSED',budget:{unit:'PERCENT',amount:'10'},grid:{count:2,stepPercent:'1',factor:'2'},protection:{tpEnabled:false,slEnabled:true,tpPercent:'0',slPercent:'20'}};
 mockMarketState={...marketAt(100),status:'connected',profiles:[{id:'exclusive',enabled:true,exclusiveSymbol:'BTCUSDT',strategy:own}]};
 await act(async()=>root.render(<TradingProvider><Probe/></TradingProvider>));
 await act(async()=>trading.openSimulation('LONG','BTCUSDT','ALERT',{profileId:'exclusive'}));expect(trading.positions).toHaveLength(1);
 const p=trading.positions[0],plan=JSON.stringify(p.grid);expect(p.totalInitialMargin??p.grid.reduce((n,o)=>n+o.initialMargin,0)).toBeLessThanOrEqual(80.000001);
 expect(p.usedInitialMargin+p.grid.reduce((n,o)=>n+o.initialMargin,0)).toBeCloseTo(80,5);
 mockMarketState.profiles=[{...mockMarketState.profiles[0],strategy:{...own,budget:{unit:'USDT',amount:'200'}}}];await act(async()=>root.render(<TradingProvider><Probe/></TradingProvider>));expect(JSON.stringify(trading.positions[0].grid)).toBe(plan);
});

test('No automatico keeps excluded SIM symbols manual',async()=>{mockMarketState={...marketAt(100),settings:{noAutomatic:'BTCUSDT'}};await act(async()=>root.render(<TradingProvider><Probe/></TradingProvider>));await act(async()=>{expect(trading.openSimulation('LONG','BTCUSDT','ALERT')).toBe(false);});await act(async()=>{expect(trading.openSimulation('LONG','BTCUSDT','MANUAL')).toBe(true);});});
