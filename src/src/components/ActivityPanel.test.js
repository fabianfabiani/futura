import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ActivityPanel from './ActivityPanel';
const mockSelect = jest.fn();
const mockClose = jest.fn();
jest.mock('../context/TradingContext', () => ({ useTrading: () => ({
  settings: { mode: 'SIMULATION' }, positions: [{ id: 'a', symbol: 'BTCUSDT', side: 'SHORT', leverage: 10, quantity: 1, averagePrice: 100, executedNotional: 100, usedInitialMargin: 10, pnl: -1, roe: -10, grid: [], fills: [], strategy: { trailingEnabled: true, trailingActivationPercent: 1 } }],
  closedPositions: [{ id: 'closed', symbol: 'ETHUSDT', side: 'LONG', leverage: 10, closedAt: 1000, exitPrice: 110, closeReason: 'TP', pnl: 10, fills: [{ id: 'fill', kind: 'ENTRY', quantity: 1, price: 100, notional: 100 }], grid: [] }], setSelectedSymbol: mockSelect, closeSimulation: mockClose
}) }));
test('each position occupies one row with its result bar and selection independent of closing', () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.appendChild(host);
  const root = createRoot(host);
  try {
    act(() => root.render(<ActivityPanel />));
    const rows = host.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelectorAll('td')).toHaveLength(10);
    expect(rows[0].textContent).toContain('-1,00 USDT');
    act(() => rows[0].click()); expect(mockSelect).toHaveBeenCalledWith('BTCUSDT');
    expect(host.querySelector('table[aria-label="Órdenes de BTCUSDT"]')).toBeNull();
    mockSelect.mockClear();
    act(() => rows[0].querySelector('[aria-label="Órdenes de BTCUSDT"]').click());
    expect(mockSelect).not.toHaveBeenCalled();
    expect(host.querySelector('table[aria-label="Órdenes de BTCUSDT"]')).not.toBeNull();
    mockSelect.mockClear();
    act(() => [...rows[0].querySelectorAll('button')].find(b => b.textContent === 'Cerrar').click());
    expect(mockClose).toHaveBeenCalledWith('a'); expect(mockSelect).not.toHaveBeenCalled();
    act(() => [...host.querySelectorAll('[role="tab"]')].find(el => el.textContent === 'Historial').click());
    act(() => host.querySelector('[aria-label="Órdenes de ETHUSDT"]').click());
    const detail = host.querySelector('table[aria-label="Órdenes de ETHUSDT"]');
    expect(detail.textContent).toContain('100%');
    expect(detail.textContent).toContain('Dist. salida');
    expect(detail.querySelector('button')).toBeNull();
  } finally { act(() => root.unmount()); host.remove(); }
});
