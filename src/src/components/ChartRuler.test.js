import { measurement } from './ChartRuler';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ChartRuler from './ChartRuler';
test('regla mide precios sin apalancamiento y conserva signo', () => {
  expect(measurement(100, 101.2).percent).toBeCloseTo(1.2);
  expect(measurement(100, 98).percent).toBeCloseTo(-2);
  expect(measurement(0, 10)).toBeNull();
});

test('regla termina con segundo clic y cancela con botón derecho sin dejar la herramienta activa', () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  const done = jest.fn();
  const api = { current: { candle: { coordinateToPrice: y => 200-y }, chart: { priceScale: () => ({ width: () => 80 }), panes: () => [{ getHeight: () => 300 }], timeScale: () => ({ coordinateToLogical: x => x }) } } };
  act(() => root.render(<ChartRuler api={api} enabled onDone={done} />));
  const overlay = host.querySelector('[aria-label]');
  overlay.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 300 });
  overlay.setPointerCapture = jest.fn();
  overlay.hasPointerCapture = () => true;
  overlay.releasePointerCapture = jest.fn();
  act(() => overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, clientX: 50, clientY: 100 })));
  act(() => overlay.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 100, clientY: 90 })));
  expect(host.querySelectorAll('line[stroke-dasharray]')).toHaveLength(2);
  expect(host.textContent).toContain('+10.00%');
  act(() => overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, clientX: 100, clientY: 90 })));
  expect(done).toHaveBeenCalledTimes(1);
  act(() => root.render(<ChartRuler api={api} enabled={false} onDone={done} />));
  expect(host.textContent).toContain('+10.00%');
  act(() => root.render(<ChartRuler api={api} enabled onDone={done} />));
  expect(host.querySelector('[role="status"]')).toBeNull();
  act(() => host.querySelector('[aria-label]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })));
  expect(done).toHaveBeenCalledTimes(2);
  act(() => root.unmount());
});


test.each(['click', 'contextmenu'])('completed ruler survives final click then clears on next global %s', eventType => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host);
  const api = { current: { candle: { coordinateToPrice: y => 200-y }, chart: { priceScale: () => ({ width: () => 80 }), panes: () => [{ getHeight: () => 300 }], timeScale: () => ({ coordinateToLogical: x => x }) } } };
  function Fixture() { const [enabled, setEnabled] = React.useState(true); return <ChartRuler api={api} enabled={enabled} onDone={() => setEnabled(false)} />; }
  act(() => root.render(<Fixture />));
  const overlay = host.querySelector('[aria-label]');
  overlay.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 300 });
  act(() => overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 100 })));
  act(() => overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 90 })));
  expect(host.textContent).toContain('+10.00%');
  act(() => document.body.dispatchEvent(new MouseEvent(eventType, { bubbles: true, button: eventType === 'contextmenu' ? 2 : 0 })));
  expect(host.querySelector('[role="status"]')).toBeNull();
  act(() => root.unmount()); host.remove();
});
