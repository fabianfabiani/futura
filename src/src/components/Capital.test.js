import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Capital, { selectable } from './Capital';
jest.mock('../context/MarketContext', () => ({ useMarket: () => ({ profiles: [] }) }));
jest.mock('../context/TradingContext', () => ({ useTrading: () => ({ settings: { mode: 'REAL' } }) }));
test('only available-percent strategies participate, with distinct exclusive and Momentum keys', () => {
  const settings = {
    sizeUnit: 'BALANCE_MARGIN_PERCENT',
    walletPercent: 7,
    strategyOverrides: {
      m: { kind: 'MOMENTUM', sizeUnit: 'BALANCE_MARGIN_PERCENT', walletPercent: 2 },
      u: { kind: 'REVERSAL', sizeUnit: 'MARGIN_USDT', entryMargin: 10 },
    },
  };
  const profiles = [
    { id: 'm', entryLogic: 'MOMENTUM' },
    { id: 'u' },
    { id: 'e', exclusiveSymbol: 'BTCUSDT', strategy: { budget: { unit: 'PERCENT', amount: '1' } } },
  ];
  expect(selectable(settings, profiles).map((r) => [r.key, r.base])).toEqual([
    ['general', 7],
    ['m', 2],
    ['e', 1],
  ]);
});
test('no placeholder earnings or live activation without a separate confirmation', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const data = {
    account: 'test',
    version: 1,
    config: { enabled: false, strategies: ['general'], goal: 5, share: 30, step: 0.1, floor: 3 },
    history: [],
    samples: [],
    total: '0',
    strategies: [{ key: 'general', name: 'General', base: 7, current: 7, next: 6.9 }],
  };
  const save = jest.fn(async () => ({ ok: true, data }));
  window.binanceDemo = { capitalState: async () => ({ ok: true, data }), capitalSave: save };
  const click = async (label) =>
    act(async () => {
      [...document.querySelectorAll('button')].find((b) => b.textContent === label).click();
    });
  try {
    await act(async () => {
      root.render(
        <MemoryRouter>
          <Capital />
        </MemoryRouter>,
      );
    });
    expect(host.textContent).toContain('Sin base registrada');
    await click('Historial');
    expect(host.textContent).toContain('Todavía no hay transferencias');
    await click('Configuración');
    act(() => host.querySelector('input[type=checkbox]').click());
    await click('Guardar cambios');
    expect(save).not.toHaveBeenCalled();
    expect(document.querySelector('[role=dialog]').textContent).toContain('USDT de Futuros a Spot');
    await click('Confirmar y guardar');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ confirm: true, config: expect.objectContaining({ enabled: true, share: 30 }) }),
    );
  } finally {
    act(() => root.unmount());
    host.remove();
    delete window.binanceDemo;
  }
});
