const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createPriceFeed } = require('./futures-price-feed');
function fixture(environment = 'REAL') {
  const sockets = [], prices = []; let clock = 10000;
  class Socket extends EventEmitter {
    constructor(url, options) { super(); this.url = url; this.options = options; sockets.push(this); }
    terminate() { this.terminated = true; this.emit('close'); }
  }
  const feed = createPriceFeed({ environment, WebSocketImpl: Socket, now: () => clock, onPrice: tick => prices.push(tick) });
  const send = (data, socket = sockets.at(-1)) => socket.emit('message', JSON.stringify({ data: { e: 'markPriceUpdate', s: 'BTCUSDT', p: '100', E: clock, ...data } }));
  return { feed, sockets, prices, send, advance: ms => { clock += ms; } };
}
test('dedicated REAL and DEMO feeds use current market path without credentials or redirects', () => {
  for (const environment of ['REAL', 'DEMO']) {
    const f = fixture(environment); f.feed.setSymbols(['BTCUSDT']);
    assert.equal(f.sockets[0].url, `wss://${environment === 'REAL' ? 'fstream' : 'demo-fstream'}.binance.com/market/stream?streams=btcusdt@markPrice@1s`);
    assert.equal(f.sockets[0].options.followRedirects, false);
    assert.equal(f.sockets[0].options.headers, undefined);
    f.send({}); assert.equal(f.prices.length, 1); assert.equal(f.feed.status().state, 'LIVE');
  }
});
test('invalid, old, duplicate and foreign ticks cannot reach trailing', () => {
  const f = fixture(); f.feed.setSymbols(['BTCUSDT']);
  for (const data of [{ E: 1 }, { E: 20000 }, { p: 'NaN' }, { p: '0' }, { s: 'ETHUSDT' }, { st: 2 }]) f.send(data);
  assert.equal(f.prices.length, 0);
  f.send({}); f.send({ p: '99' }); assert.equal(f.prices.length, 1);
});
test('silent sockets reconnect and old sockets cannot inject a tick', () => {
  const f = fixture(); f.feed.setSymbols(['BTCUSDT']); const old = f.sockets[0];
  f.send({}); f.advance(16000); f.feed.setSymbols(['BTCUSDT']); assert.equal(old.terminated, true);
  f.advance(1000); f.feed.setSymbols(['BTCUSDT']); assert.equal(f.sockets.length, 2);
  f.send({ p: '999' }, old); assert.equal(f.prices.length, 1);
  f.send({}); assert.equal(f.prices.length, 2);
  f.feed.stop(); f.advance(50000); f.feed.setSymbols(['BTCUSDT']); assert.equal(f.sockets.length, 2);
});
test('rate-limited handshake waits before reconnecting', () => {
  const f = fixture(); f.feed.setSymbols(['BTCUSDT']);
  f.sockets[0].emit('unexpected-response', {}, { statusCode: 429, resume() {} });
  f.advance(30000); f.feed.setSymbols(['BTCUSDT']); assert.equal(f.sockets.length, 1);
  f.advance(90000); f.feed.setSymbols(['BTCUSDT']); assert.equal(f.sockets.length, 2);
});

test('single-letter contract receives prices while malformed symbols remain rejected',()=>{
 const f=fixture();f.feed.setSymbols(['QUSDT']);f.send({s:'QUSDT'});assert.equal(f.prices.length,1);
 for(const symbol of ['USDT','Q/USDT','QUSDT?'])assert.throws(()=>f.feed.setSymbols([symbol]),/inválido/);
 f.feed.stop();
});
