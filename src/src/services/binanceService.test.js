import { BinanceService } from './binanceService';

let sockets;
let service;
const originalWebSocket = global.WebSocket;
const payload = price => JSON.stringify([{ s: 'BTCUSDT', c: String(price), q: '1000000', P: '2', st: 1 }]);

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  sockets = [];
  global.WebSocket = class {
    constructor(url) { this.url = url; this.close = jest.fn(); sockets.push(this); }
  };
  service = new BinanceService();
});

test('REST limits stop further requests until the server cooldown expires', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({
    status: 429, ok: false, headers: { get: () => '120' },
    json: async () => ({ msg: 'Too many requests' })
  });
  try {
    const request = service.json('/test');
    const rejection = expect(request).rejects.toHaveProperty('retryAfterMs');
    jest.advanceTimersByTime(1);
    await rejection;
    await expect(service.json('/test')).rejects.toHaveProperty('retryAfterMs');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  } finally { global.fetch = originalFetch; }
});

test('cached symbols allow the live stream to initialize without repeated REST requests', async () => {
  localStorage.setItem('fs-active-symbols', JSON.stringify({ at: Date.now(), symbols: ['BTCUSDT'] }));
  localStorage.setItem('fs-binance-rest-cooldown', String(Date.now() + 120000));
  await expect(service.getActiveUsdtPerpetuals()).resolves.toEqual(['BTCUSDT']);
});

test('contract rules share requests and expired metadata cannot survive a failed refresh', async () => {
  service.json = jest.fn().mockResolvedValue({ symbols: [{ symbol: 'BTCUSDT', filters: [] }] });
  const [first, second] = await Promise.all([service.getContractRules(), service.getContractRules()]);
  expect(first).toBe(second);
  expect(service.json).toHaveBeenCalledTimes(1);
  await service.getContractRules();
  expect(service.json).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(60001);
  service.json.mockRejectedValueOnce(Error('offline'));
  await expect(service.getContractRules()).rejects.toThrow('offline');
  await service.getContractRules();
  expect(service.json).toHaveBeenCalledTimes(3);
});

test('historical references are cached and use the candle containing the target time', async () => {
  const target = Date.now() - 3600000;
  const start = Math.floor(target / 60000) * 60000;
  service.json = jest.fn().mockResolvedValue([
    [start - 60000, '99', 0, 0, 0, 0, start - 1],
    [start, '100', 0, 0, 0, 0, start + 59999]
  ]);
  await expect(service.getReferencePrice('BTCUSDT', 1)).resolves.toBe(100);
  await expect(service.getReferencePrice('BTCUSDT', 1)).resolves.toBe(100);
  expect(service.json).toHaveBeenCalledTimes(1);
});

test('a newly listed symbol cannot use a future candle as its past reference', async () => {
  service.json = jest.fn().mockResolvedValue([[Date.now(), '100', 0, 0, 0, 0, Date.now() + 60000]]);
  await expect(service.getReferencePrice('NEWUSDT', 12)).resolves.toBeNull();
});
afterEach(() => {
  service.disconnect();
  jest.useRealTimers();
  global.WebSocket = originalWebSocket;
});

test('opening a socket is not live data; accepted ticks mark the connection healthy', () => {
  const tick = jest.fn();
  const status = jest.fn();
  service.connect(tick, status);
  expect(sockets[0].url).toBe('wss://fstream.binance.com/market/ws/!ticker@arr');
  sockets[0].onopen();
  expect(status).toHaveBeenLastCalledWith('waiting');
  sockets[0].onmessage({ data: 'not json' });
  sockets[0].onmessage({ data: '{"result":null}' });
  expect(tick).not.toHaveBeenCalled();
  sockets[0].onmessage({ data: payload(100) });
  expect(tick).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'BTCUSDT', price: 100 }));
  expect(status).toHaveBeenLastCalledWith('connected');
});

test('a silent socket is closed and reconnected, including after real prices stop', () => {
  const status = jest.fn();
  service.connect(() => true, status);
  sockets[0].onmessage({ data: payload(100) });
  jest.advanceTimersByTime(15000);
  expect(status).toHaveBeenLastCalledWith('stale');
  expect(sockets[0].close).toHaveBeenCalled();
  jest.advanceTimersByTime(3000);
  expect(sockets).toHaveLength(2);
  sockets[1].onmessage({ data: payload(101) });
  expect(status).toHaveBeenLastCalledWith('connected');
});

test('replacing/disconnecting a socket cannot leave a reconnect loop behind', () => {
  service.connect(jest.fn(), jest.fn());
  const first = sockets[0];
  service.connect(jest.fn(), jest.fn());
  expect(first.onclose).toBeNull();
  expect(first.close).toHaveBeenCalled();
  service.disconnect();
  jest.advanceTimersByTime(60000);
  expect(sockets).toHaveLength(2);
});

test('wrong market types, invalid prices and rejected symbols cannot signal healthy data', () => {
  const status = jest.fn();
  const tick = jest.fn(() => false);
  service.connect(tick, status);
  sockets[0].onmessage({ data: JSON.stringify([{ s: 'BTCUSD', c: '100', q: '1', P: '1', st: 2 }]) });
  sockets[0].onmessage({ data: payload(0) });
  expect(tick).not.toHaveBeenCalled();
  sockets[0].onmessage({ data: payload(100) });
  expect(status).not.toHaveBeenCalledWith('connected');
});


test('alert warmup reads public 1m candles and never seeds unfinished or future extremes',async()=>{
 const now=Date.UTC(2026,10,1,12,30,30);jest.setSystemTime(now);const t=Date.UTC(2026,10,1,12,29);
 service.json=jest.fn().mockResolvedValue([[t,'100','104','99','102','10',t+59999],[t+60000,'102','200','1','103','20',t+119999]]);
 const points=await service.getAlertWindow('BTCUSDT',30);expect(service.json.mock.calls[0][0]).toContain('interval=1m&startTime='+Date.UTC(2026,10,1,12,1));
 expect(points.map(p=>p.price)).toEqual([100,99,104,102]);expect(points.every(p=>p.startedAt<now)).toBe(true);
});
test('malformed and missing internal candles fail warmup rather than imply full coverage',async()=>{
 const now=Date.UTC(2026,10,1,12,30);jest.setSystemTime(now);const t=now-600000;
 service.json=jest.fn().mockResolvedValue([[t,'100','104','99','102','10',t+59999],[t+120000,'102','103','101','102','20',t+179999]]);
 await expect(service.getAlertWindow('BTCUSDT',30)).rejects.toThrow('Faltan velas');
 service.json.mockResolvedValue([[t,'100','1','99','102','10',t+59999]]);await expect(service.getAlertWindow('BTCUSDT',30)).rejects.toThrow('Velas inválidas');
});
