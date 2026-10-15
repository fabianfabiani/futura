import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import BinanceDemo from './BinanceDemo';

let root, host;
const response = { ok: true, data: { pending: null, history: [], warning: '',
  account: { environment: 'DEMO', receivedAt: 1000, positions: [], assets: [{ asset: 'USDT', walletBalance: '500', availableBalance: '500', unrealizedProfit: '0' }] } } };
beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  window.binanceDemo = { config: jest.fn().mockResolvedValue({ ok: true, data: { environment: 'DEMO' } }), monitor: jest.fn().mockResolvedValue(response) };
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<BinanceDemo />); });
});
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); delete window.binanceDemo; jest.useRealTimers(); });
async function click(text) {
  const button = [...host.querySelectorAll('button')].find(b => b.textContent.includes(text));
  await act(async () => { button.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
}
test('polling starts on request and stops when paused', async () => {
  expect(window.binanceDemo.monitor).not.toHaveBeenCalled();
  await click('Actualizar automáticamente');
  expect(window.binanceDemo.monitor).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(10000); });
  expect(window.binanceDemo.monitor).toHaveBeenCalledTimes(2);
  await click('Pausar actualización');
  await act(async () => { jest.advanceTimersByTime(30000); });
  expect(window.binanceDemo.monitor).toHaveBeenCalledTimes(2);
});
test('connection failure retains last account with stale warning', async () => {
  await click('Consultar cuenta');
  window.binanceDemo.monitor.mockRejectedValueOnce(Error('Sin red'));
  await click('Consultar cuenta');
  expect(host.textContent).toContain('500');
  expect(host.textContent).toContain('Sin red');
  expect(host.textContent).toContain('desactualizados');
});
test('slow response does not overlap polls', async () => {
  let resolve;
  window.binanceDemo.monitor.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  await click('Actualizar automáticamente');
  await act(async () => { jest.advanceTimersByTime(30000); });
  expect(window.binanceDemo.monitor).toHaveBeenCalledTimes(1);
  await act(async () => { resolve(response); });
});

test('opening LONG carries TP/SL settings and then refreshes account', async () => {
  window.binanceDemo.submit = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'BTCUSDT', status: 'FILLED', executedQty: '0.01' } });
  await click('Consultar cuenta');
  const input = host.querySelectorAll('input')[1];
  await act(async () => { Simulate.change(input, { target: { value: '0.01' } }); });
  await click('Abrir LONG');
  expect(window.binanceDemo.submit).toHaveBeenCalledWith({ symbol: 'BTCUSDT', action: 'OPEN', side: 'BUY', quantity: '0.01',
    protection: { tpPercent: '0.65', slPercent: '3' } });
  expect(window.binanceDemo.monitor).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain('FILLED');
});

test('filled entry with failed protection remains visibly distinct', async () => {
  window.binanceDemo.submit = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'BTCUSDT', status: 'FILLED', executedQty: '0.01',
    protectionError: 'Entrada ejecutada; TP/SL incompletos' } });
  await click('Consultar cuenta');
  await act(async () => { Simulate.change(host.querySelectorAll('input')[1], { target: { value: '0.01' } }); });
  await click('Abrir LONG');
  expect(host.textContent).toContain('FILLED');
  expect(host.textContent).toContain('TP/SL incompletos');
});

test('position row closes its own symbol rather than the typed order symbol', async () => {
  window.binanceDemo.monitor.mockResolvedValue({ ok: true, data: { ...response.data, account: {
    ...response.data.account, positions: [{ symbol: 'ETHUSDT', quantity: '1', entryPrice: '100', positionSide: 'BOTH' }] } } });
  window.binanceDemo.submit = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'ETHUSDT', status: 'FILLED', executedQty: '1' } });
  await click('Consultar cuenta');
  await click('Cerrar ETHUSDT');
  expect(window.binanceDemo.submit).toHaveBeenCalledWith({ symbol: 'ETHUSDT', action: 'CLOSE' });
});
test('preview is read only and editing clears the displayed estimate', async () => {
  window.binanceDemo.preview = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'BTCUSDT', side: 'BUY', leverage: 10,
    marginType: 'CROSSED', notional: '100', margin: '10', fee: '0.04', required: '10.04', available: '500', levels: [], receivedAt: 1000 } });
  window.binanceDemo.submit = jest.fn();
  await act(async () => { Simulate.change(host.querySelectorAll('input')[1], { target: { value: '0.01' } }); });
  await click('Vista previa LONG');
  expect(host.textContent).toContain('Requerido estimado: 10.04');
  expect(window.binanceDemo.submit).not.toHaveBeenCalled();
  await act(async () => { Simulate.change(host.querySelectorAll('input')[1], { target: { value: '0.02' } }); });
  expect(host.textContent).not.toContain('Requerido estimado:');
});
test('connection check displays partial failure without triggering orders or monitor', async () => {
  window.binanceDemo.diagnose = jest.fn().mockResolvedValue({ ok: true, data: {
    symbol: 'BTCUSDT', receivedAt: 1000, connectionVerified: true, checksPassed: false,
    checks: [{ id: 'positionMode', label: 'Modo de posición', status: 'warning', detail: 'Se requiere One-way.' }]
  } });
  window.binanceDemo.submit = jest.fn();
  await act(async () => { root.render(<BinanceDemo />); });
  await click('Comprobar conexión y configuración');
  expect(window.binanceDemo.diagnose).toHaveBeenCalledWith({ symbol: 'BTCUSDT' });
  expect(window.binanceDemo.monitor).not.toHaveBeenCalled();
  expect(window.binanceDemo.submit).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Lectura autenticada confirmada.');
  expect(host.textContent).toContain('Se requiere One-way.');
  expect(host.textContent).not.toContain('Comprobaciones de consulta correctas');
  await act(async () => { Simulate.change(host.querySelectorAll('input')[0], { target: { value: 'ETHUSDT' } }); });
  expect(host.textContent).not.toContain('Lectura autenticada confirmada.');
});
test('changing symbol during a slow check discards the old result', async () => {
  let finish;
  window.binanceDemo.diagnose = jest.fn().mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await act(async () => { root.render(<BinanceDemo />); });
  await click('Comprobar conexión y configuración');
  await act(async () => { Simulate.change(host.querySelectorAll('input')[0], { target: { value: 'ETHUSDT' } }); });
  await act(async () => { finish({ ok: true, data: { symbol: 'BTCUSDT', connectionVerified: true, checksPassed: true, receivedAt: 1000, checks: [] } }); });
  expect(host.textContent).not.toContain('Lectura autenticada confirmada.');
});
test('REAL is labelled as real money and an order uses the authenticated real account', async () => {
  window.binanceDemo.config.mockResolvedValue({ ok: true, data: { environment: 'REAL' } });
  window.binanceDemo.monitor.mockResolvedValue({ ok: true, data: { ...response.data, account: { ...response.data.account, environment: 'REAL' } } });
  window.binanceDemo.submit = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'BTCUSDT', status: 'FILLED', executedQty: '0.01' } });
  await act(async () => { root.render(<BinanceDemo key="real" />); });
  expect(host.textContent).toContain('REAL: las órdenes operan con dinero');
  expect(host.textContent).not.toContain('DEMO: órdenes con fondos');
  await click('Consultar cuenta REAL');
  await act(async () => { Simulate.change(host.querySelectorAll('input')[1], { target: { value: '0.01' } }); });
  await click('Abrir LONG REAL');
  expect(window.binanceDemo.submit).toHaveBeenCalledWith(expect.objectContaining({ side: 'BUY', action: 'OPEN' }));
});
test('unverified environment exposes no trading controls', async () => {
  window.binanceDemo.config.mockResolvedValue({ ok: true, data: { environment: 'UNKNOWN' } });
  await act(async () => { root.render(<BinanceDemo key="unknown" />); });
  expect(host.textContent).toContain('No se pudo confirmar el entorno');
  expect(host.querySelectorAll('button').length).toBe(0);
});
test('DEMO account response is rejected in a REAL screen', async () => {
  window.binanceDemo.config.mockResolvedValue({ ok: true, data: { environment: 'REAL' } });
  await act(async () => { root.render(<BinanceDemo key="mismatch" />); });
  await click('Consultar cuenta REAL');
  expect(host.textContent).toContain('no corresponde al entorno');
  expect(host.textContent).not.toContain('saldo 500');
});
test('real trailing request keeps exact callback and uses the chosen activation', async () => {
  window.binanceDemo.config.mockResolvedValue({ ok: true, data: { environment: 'REAL' } });
  window.binanceDemo.monitor.mockResolvedValue({ ok: true, data: { ...response.data, account: { ...response.data.account, environment: 'REAL' } } });
  window.binanceDemo.submit = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'BTCUSDT', status: 'FILLED' } });
  await act(async () => { root.render(<BinanceDemo key="trailing-real" />); });
  await click('Consultar cuenta REAL');
  await act(async () => {
    Simulate.change(host.querySelectorAll('input')[1], { target: { value: '0.01' } });
    host.querySelectorAll('input[type="checkbox"]')[1].click();
  });
  expect(host.textContent).toContain('Activación trailing (%)');
  expect(host.textContent).toContain('TP fijo REAL (%)');
  await click('Abrir LONG REAL');
  expect(window.binanceDemo.submit).toHaveBeenCalledWith(expect.objectContaining({
    protection: { tpPercent: '0.65', slPercent: '3', trailing: true, callbackPercent: '0.02', activationPercent: '0.65' }
  }));
});
test('trailing state and stop action remain separate from closing a position', async () => {
  window.binanceDemo.monitor.mockResolvedValue({ ok: true, data: { ...response.data,
    trailing: [{ id: 'cycle', symbol: 'BTCUSDT', status: 'ACTIVE', direction: 'LONG', tpPercent: '0.65', callbackPercent: '0.02', bestPrice: '101', stopPrice: '100.9798' }],
    priceFeed: { state: 'STALE', message: 'Flujo desconectado' } } });
  window.binanceDemo.stopTrailing = jest.fn().mockResolvedValue({ ok: true, data: { message: 'Trailing detenido. El SL permanece en Binance.' } });
  window.binanceDemo.submit = jest.fn();
  await click('Consultar cuenta');
  expect(host.textContent).toContain('nivel de cierre: 100.9798');
  expect(host.textContent).toContain('sin datos recientes');
  await click('Detener trailing de BTCUSDT');
  expect(window.binanceDemo.stopTrailing).toHaveBeenCalledWith({ id: 'cycle' });
  expect(window.binanceDemo.submit).not.toHaveBeenCalled();
});
test('fixed price TP is sent without trailing or a TP percentage', async () => {
  window.binanceDemo.submit = jest.fn().mockResolvedValue({ ok: true, data: { symbol: 'BTCUSDT', status: 'FILLED' } });
  await click('Consultar cuenta');
  await act(async () => {
    Simulate.change(host.querySelector('select'), { target: { value: 'PRICE' } });
    Simulate.change(host.querySelectorAll('input')[1], { target: { value: '0.01' } });
  });
  await act(async () => Simulate.change(host.querySelectorAll('input')[2], { target: { value: '110' } }));
  await click('Abrir LONG');
  expect(window.binanceDemo.submit).toHaveBeenCalledWith(expect.objectContaining({ protection: { tpMode: 'PRICE', tpPrice: '110', slPercent: '3' } }));
});
