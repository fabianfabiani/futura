import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Spot from './Spot';
const state = {
  account: 'account',
  revision: 0,
  config: {
    source: 'reserve',
    filters: { mode: 'rebound', minVolume: 10, move: 5, rise: 0.5, relative: 1.5 },
    pairs: ['BTCUSDT'],
    amount: '10',
    limit: '20',
    tolerance: 0.5,
    keep: '0',
    cooldown: 24,
  },
  spent: { reserve: '0', spot: '0' },
  limits: { reserve: '20', spot: '' },
  enabled: false,
  history: [],
  total: '0',
};
async function inspect(s, tab, check) {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const save = jest.fn(async (i) => ({ ok: true, data: { ...s, enabled: !!i.confirm } }));
  const scan = jest.fn(async () => ({
    ok: true,
    data: { rows: [], skipped: [], universe: 0, at: Date.now() },
  }));
  window.binanceDemo = { spotState: async () => ({ ok: true, data: s }), spotSave: save, spotSearch: scan };
  const click = (label) =>
    act(async () => {
      [...document.querySelectorAll('button')].find((b) => b.textContent === label).click();
    });
  try {
    await act(async () => {
      root.render(<Spot account="account" tab={tab} go={() => {}} />);
    });
    await check({ host, click, save, scan });
  } finally {
    act(() => root.unmount());
    host.remove();
    delete window.binanceDemo;
  }
}
test('Spot search is separate from the spending authorization and reports no matches', async () => {
  await inspect(state, 'Oportunidades Spot', async ({ host, click, scan, save }) => {
    await click('Buscar ahora');
    expect(scan).toHaveBeenCalledWith({ pairs: state.config.pairs, filters: state.config.filters });
    expect(save).not.toHaveBeenCalled();
    expect(host.textContent).toContain('No hay pares');
  });
});
test.each(['spot', 'reserve'])(
  'source %s and cap require explicit recurring authorization',
  async (source) => {
    await inspect(
      { ...state, config: { ...state.config, source } },
      'Compras Spot',
      async ({ click, save }) => {
        await click('Revisar y activar');
        const text = document.querySelector('[role=dialog]').textContent;
        expect(text).toContain(source === 'spot' ? 'Saldo libre Spot' : 'Reservas de Capital');
        expect(text).toContain('20 USDT');
        expect(save).not.toHaveBeenCalled();
        await click('Activar compras reales');
        expect(save).toHaveBeenCalledWith(
          expect.objectContaining({ confirm: true, config: { ...state.config, source } }),
        );
        await click('Pausar compras');
        expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ pause: true }));
      },
    );
  },
);
