import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import DcaPlanner from './DcaPlanner';
let root, host;
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const result = { direction: 'LONG', leverage: 10, estimatedMargin: '6', estimatedFees: '0.1', estimatedRequired: '6.1', available: '100', warnings: [], levels: [], receivedAt: 1 };
test('calculates only on click and clears the estimate when parameters change', async () => {
  const preview = jest.fn().mockResolvedValue(result);
  await act(async () => root.render(<DcaPlanner symbol="BTCUSDT" onPreview={preview} />));
  expect(preview).not.toHaveBeenCalled();
  await act(async () => Simulate.click(host.querySelector('button')));
  expect(preview).toHaveBeenCalledWith({ symbol: 'BTCUSDT', count: 3, stepPercent: '1', factor: '1', firstNotional: '20' });
  expect(host.textContent).toContain('6.1 USDT');
  expect(host.textContent).toContain('aún no está habilitada');
  await act(async () => Simulate.change(host.querySelector('input'), { target: { value: '4' } }));
  expect(host.textContent).not.toContain('6.1 USDT');
});
test('ignores a late response after the user edits the plan', async () => {
  let finish;
  const preview = () => new Promise(resolve => { finish = resolve; });
  await act(async () => root.render(<DcaPlanner symbol="BTCUSDT" onPreview={preview} />));
  await act(async () => Simulate.click(host.querySelector('button')));
  await act(async () => Simulate.change(host.querySelector('input'), { target: { value: '5' } }));
  await act(async () => finish(result));
  expect(host.textContent).not.toContain('6.1 USDT');
});
test('saving requires a calculated plan and sends only parameters, not projected levels', async () => {
  const save = jest.fn();
  await act(async () => root.render(<DcaPlanner symbol="BTCUSDT" onPreview={jest.fn().mockResolvedValue(result)} onSave={save} />));
  expect(host.textContent).not.toContain('Guardar plan');
  await act(async () => Simulate.click(host.querySelector('button')));
  const button = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Guardar plan'));
  await act(async () => Simulate.click(button));
  expect(save).toHaveBeenCalledWith({ symbol: 'BTCUSDT', count: 3, stepPercent: '1', factor: '1', firstNotional: '20' });
  expect(host.textContent).not.toContain('Guardar plan');
});
