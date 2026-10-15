export function subscribeMarkPrices(symbols, onPrices, makeSocket = url => new WebSocket(url)) {
  let stopped = false, socket, retry, watchdog, attempt = 0;
  const prices = {};
  function connect() {
    if (stopped || !symbols.length) return;
    let last = Date.now(), closed = false;
    const ws = makeSocket('wss://fstream.binance.com/market/stream?streams=' + symbols.map(s => s.toLowerCase() + '@markPrice@1s').join('/'));
    socket = ws;
    const reconnect = () => {
      if (stopped || closed) return;
      closed = true; ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); clearInterval(watchdog);
      Object.keys(prices).forEach(key => delete prices[key]); onPrices({});
      retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempt++, 5)));
    };
    ws.onmessage = event => {
      try {
        const d = JSON.parse(event.data).data, now = Date.now();
        if (stopped || closed || d?.e !== 'markPriceUpdate' || !symbols.includes(d.s) ||
            (d.st !== undefined && d.st !== 1) || !(Number(d.p) > 0) || !Number.isFinite(Number(d.p)) ||
            !Number.isSafeInteger(d.E) || Math.abs(now - d.E) > 5000 || d.E <= (prices[d.s]?.eventTime || 0)) return;
        prices[d.s] = { price: Number(d.p), at: now, eventTime: d.E };
        last = now; attempt = 0; onPrices({ ...prices });
      } catch { /* Ignore malformed or stale quotes. */ }
    };
    ws.onerror = reconnect; ws.onclose = reconnect;
    watchdog = setInterval(() => { if (Date.now() - last > 15000) reconnect(); }, 3000);
  }
  connect();
  return () => {
    stopped = true; clearTimeout(retry); clearInterval(watchdog);
    if (socket) { socket.onclose = null; socket.onerror = null; socket.onmessage = null; socket.close(); }
  };
}
