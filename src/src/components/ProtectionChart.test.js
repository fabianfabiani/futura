import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ProtectionChart from './ProtectionChart';
let root, host;
const position = { symbol: 'BTCUSDT', entryPrice: '100', markPrice: '100', quantity: '1' };
const group = { id: 'group', tickSize: '0.01', legs: [
  { kind: 'SL', status: 'NEW', params: { clientAlgoId: 'sl-id', triggerPrice: '97' } },
  { kind: 'TP', status: 'NEW', params: { clientAlgoId: 'tp-id', triggerPrice: '100.65' } }
] };
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
async function render(props = {}) {
  await act(async () => root.render(<ProtectionChart position={position} group={group} receivedAt={1000} onMove={jest.fn()} {...props} />));
  host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]').getBoundingClientRect = () => ({ top: 0, left: 0, width: 900, height: 340 });
}
async function start() { await act(async () => Simulate.pointerDown(host.querySelector('[aria-label="Mover SL"]'), { pointerId: 1, button: 0, clientY: 260 })); }
test('drag previews the target, sends once on release and keeps the prior confirmed line', async () => {
  let finish; const onMove = jest.fn().mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await render({ onMove }); await start();
  await act(async () => Simulate.pointerMove(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]'), { pointerId: 1, clientY: 200 }));
  expect(onMove).not.toHaveBeenCalled(); expect(host.textContent).toContain('Propuesto');
  await act(async () => Simulate.pointerUp(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]'), { pointerId: 1, clientY: 200 }));
  expect(onMove).toHaveBeenCalledTimes(1);
  expect(onMove.mock.calls[0][0]).toEqual(expect.objectContaining({ kind: 'SL', clientAlgoId: 'sl-id' }));
  expect(Number(onMove.mock.calls[0][0].price)).toBeGreaterThan(97);
  expect(onMove.mock.calls[0][0].price).toMatch(/^\d+\.\d{2}$/);
  expect(host.textContent).toContain('SL 97'); expect(host.textContent).toContain('pendiente');
  await act(async () => finish()); expect(host.textContent).not.toContain('Propuesto');
});
test('clicking without dragging or canceling a gesture does not send', async () => {
  const onMove = jest.fn(); await render({ onMove }); await start();
  await act(async () => Simulate.pointerUp(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]'), { pointerId: 1, clientY: 260 }));
  await start();
  await act(async () => { Simulate.pointerMove(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]'), { pointerId: 1, clientY: 200 }); Simulate.pointerCancel(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]')); });
  await act(async () => Simulate.pointerUp(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]'), { pointerId: 1, clientY: 200 }));
  expect(onMove).not.toHaveBeenCalled();
});
test('a canceled level is displayed as canceled after replacement failure', async () => {
  const failed = { ...group, legs: [{ ...group.legs[0], status: 'CANCELED' }, group.legs[1]],
    change: { kind: 'SL', oldPrice: '97', params: { triggerPrice: '98' }, phase: 'FAILED', error: 'El nuevo no está confirmado.' } };
  await render({ group: failed });
  expect(host.textContent).toContain('CANCELED'); expect(host.textContent).toContain('FAILED');
  expect(host.textContent).toContain('El nuevo no está confirmado');
});
test('an externally refreshed order cancels a drag based on the old id', async () => {
  const onMove = jest.fn(); await render({ onMove }); await start();
  await render({ onMove, group: { ...group, legs: [{ ...group.legs[0], params: { clientAlgoId: 'new-sl', triggerPrice: '98' } }, group.legs[1]] } });
  await act(async () => Simulate.pointerUp(host.querySelector('svg[aria-label="Gráfico editable de SL y TP"]'), { pointerId: 1, clientY: 200 }));
  expect(onMove).not.toHaveBeenCalled();
});
