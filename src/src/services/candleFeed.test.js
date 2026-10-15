import { parseCandle, mergeCandles, subscribeCandles, loadCandles } from './candleFeed';
import binance from './binanceService';

test('Unicode contracts load candles with an encoded symbol and reject URL delimiters', async () => {
  const request = jest.spyOn(binance, 'json').mockResolvedValue([[60000, '10', '12', '9', '11', '5']]);
  try {
    expect(await loadCandles('龙虾USDT', '5m')).toHaveLength(1);
    const query = new URLSearchParams(request.mock.calls[0][0].split('?')[1]);
    expect(query.get('symbol')).toBe('龙虾USDT');
    await expect(loadCandles('BTC/USDT', '5m')).rejects.toThrow();
  } finally { request.mockRestore(); }
});
const row = close => [60000, '10', '12', '9', String(close), '5'];
const message = close => ({ data: JSON.stringify({ s: 'BTCUSDT', k: { t: 60000, i: '5m', o: '10', h: '12', l: '9', c: String(close), v: '5' } }) });
test('normalization rejects invalid OHLC and merge sorts and replaces candles', () => {
  expect(parseCandle(row(13))).toBeNull();
  expect(parseCandle([60000, '10', '12', '9', 'NaN', '5'])).toBeNull();
  const first = parseCandle(row(10)), next = parseCandle(row(11));
  expect(mergeCandles([{ ...first, time: 120 }, first], [next])).toEqual([next, { ...first, time: 120 }]);
});
test('stream updates arriving during history loading win; cleanup blocks late results', async () => {
  jest.useFakeTimers();
  let socket, resolve;
  const data = jest.fn(), status = jest.fn();
  const stop = subscribeCandles('BTCUSDT', '5m', { onData: data, onStatus: status }, {
    makeSocket: () => (socket = { close: jest.fn() }), load: () => new Promise(done => { resolve = done; })
  });
  expect(resolve).toEqual(expect.any(Function)); // REST starts before the WebSocket opens.
  const opening = socket.onopen();
  socket.onmessage(message(11));
  resolve([parseCandle(row(10))]); await opening;
  expect(data.mock.calls[0][0][0].close).toBe(11);
  stop(); expect(socket.close).toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});
test('reconnect reloads history and cancelled subscriptions cannot publish', async () => {
  jest.useFakeTimers();
  const sockets = [], resolvers = [], data = jest.fn();
  const load = jest.fn(() => new Promise(resolve => resolvers.push(resolve)));
  const stop = subscribeCandles('BTCUSDT', '5m', { onData: data, onStatus: jest.fn() }, {
    load, makeSocket: () => { const s = { close: jest.fn() }; sockets.push(s); return s; }
  });
  const opening = sockets[0].onopen();
  sockets[0].onclose(); jest.advanceTimersByTime(1000);
  const second = sockets[1].onopen();
  resolvers[0]([parseCandle(row(10))]); await opening;
  expect(data).not.toHaveBeenCalled();
  stop(); resolvers[1]([parseCandle(row(11))]); await second;
  expect(data).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0); jest.useRealTimers();
});
