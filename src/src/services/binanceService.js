import contractSnapshot from './contractSnapshot.json';
import { cacheReference, readSymbolHistory, HISTORY_FRESH_MS } from './historyCache';

const REST = 'https://fapi.binance.com';
const WS = 'wss://fstream.binance.com/market/ws/!ticker@arr';
const STALE_MS = 15000;
const COOLDOWN_KEY = 'fs-binance-rest-cooldown';
const SLOT_KEY = 'fs-binance-rest-next-request';

function readNumber(key) {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
}

function save(key, value) {
  try { localStorage.setItem(key, String(value)); } catch { /* Storage may be unavailable. */ }
}

function limitError(until) {
  const error = new Error('Binance limita las consultas hasta ' + new Date(until).toLocaleTimeString());
  error.retryAfterMs = Math.max(1000, until - Date.now());
  return error;
}

async function waitForSlot(signal) {
  const cooldown = readNumber(COOLDOWN_KEY);
  if (cooldown > Date.now()) throw limitError(cooldown);
  // Coordinate public REST traffic across local tabs, not just one worker.
  const slot = Math.max(Date.now(), readNumber(SLOT_KEY));
  save(SLOT_KEY, slot + 250);
  await new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, slot - Date.now());
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
  const latestCooldown = readNumber(COOLDOWN_KEY);
  if (latestCooldown > Date.now()) throw limitError(latestCooldown);
}

export class BinanceService {
  constructor() {
    this.ws = null;
    this.stopConnection = null;
  }

  async json(path, signal) {
    await waitForSlot(signal);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', abort);
    const timeout = setTimeout(abort, 15000);
    try {
      const response = await fetch(REST + path, { signal: controller.signal });
      if (response.status === 429 || response.status === 418) {
        const body = await response.json().catch(() => ({}));
        const retry = response.headers.get('Retry-After');
        const retryAt = retry && Number.isFinite(Number(retry))
          ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
        const bannedUntil = Number(String(body.msg || '').match(/until\s+(\d{13})/)?.[1]) || 0;
        const until = Math.max(Date.now() + 60000, retryAt || 0, bannedUntil, readNumber(COOLDOWN_KEY));
        save(COOLDOWN_KEY, until);
        throw limitError(until);
      }
      if (!response.ok) throw new Error('Binance HTTP ' + response.status);
      return await response.json();
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  async getActiveUsdtPerpetuals(signal) {
    let cached;
    try { cached = JSON.parse(localStorage.getItem('fs-active-symbols')); } catch { /* No cache. */ }
    // Seed a first launch with recently verified public metadata. Never use this
    // bundled snapshot after one hour; prices always come from the live stream.
    if (!cached?.symbols?.length && Date.now() >= contractSnapshot.at &&
        Date.now() - contractSnapshot.at < 3600000) {
      cached = contractSnapshot;
      save('fs-active-symbols', JSON.stringify(cached));
    }
    if (cached?.symbols?.length && Date.now() - cached.at < 3600000) return cached.symbols;
    const info = await this.json('/fapi/v1/exchangeInfo', signal);
    const symbols = info.symbols.filter(s => s.quoteAsset === 'USDT' &&
      s.contractType === 'PERPETUAL' && s.status === 'TRADING').map(s => s.symbol);
    save('fs-active-symbols', JSON.stringify({ symbols, at: Date.now() }));
    return symbols;
  }

  async getContractRules(force=false) {
    const age = Date.now() - (this.contractRules?.at || 0);
    if (!force && this.contractRules && age >= 0 && age < 60000) return this.contractRules;
    if (!this.contractRulesRequest) {
      this.contractRulesRequest = this.json('/fapi/v1/exchangeInfo').then(info => {
        if (!Array.isArray(info.symbols) || !info.symbols.length) throw Error('Respuesta de contratos inválida.');
        this.contractRules = { symbols: info.symbols, at: Date.now() };
        return this.contractRules;
      }).finally(() => { this.contractRulesRequest = null; });
    }
    return this.contractRulesRequest;
  }

  async getReferencePrice(symbol, hoursAgo, signal) {
    const cached = readSymbolHistory(symbol);
    const field = 'h' + hoursAgo;
    if (cached[field] > 0 && Date.now() - cached.times?.[field] < HISTORY_FRESH_MS) return cached[field];
    const target = Date.now() - hoursAgo * 3600000;
    const data = await this.json('/fapi/v1/klines?symbol=' + encodeURIComponent(symbol) +
      '&interval=1m&startTime=' + (target - 60000) + '&limit=2', signal);
    if (!data.length) return null;
    // Newly listed contracts may have no candle covering the requested time.
    const best = data.find(candle => candle[0] <= target && candle[6] >= target);
    const price = best ? Number(best[1]) : null;
    if (price > 0) cacheReference(symbol, hoursAgo, price);
    return price;
  }

  async getClosedWindow(symbol,signal) {
    const end=Math.floor(Date.now()/60000)*60000,points=[];let cursor=end-1441*60000;
    while(cursor<end){
      const rows=await this.json('/fapi/v1/klines?symbol='+encodeURIComponent(symbol)+'&interval=1m&startTime='+cursor+'&endTime='+(end-1)+'&limit=499',signal);
      if(!Array.isArray(rows)||!rows.length)throw Error('No se pudo completar la ventana de velas.');
      for(const r of rows){const t=Number(r[0]),c=Number(r[4]),v=Number(r[7]);if(t!==cursor||Number(r[6])!==t+59999||!Number.isFinite(c)||c<=0||!Number.isFinite(v)||v<0)throw Error('Histórico incompleto para la alerta exclusiva.');points.push({t,c,v});cursor+=60000;}
    }
    return points;
  }

  async getAlertWindow(symbol, minutes, signal) {
    if(!(minutes>0)||minutes>1440)throw Error('Precarga disponible hasta 24 horas; seguimiento en vivo activo.');
    const end=Date.now(),start=Math.ceil((end-minutes*60000)/60000)*60000,points=[];
    let cursor=start;
    while(cursor<end){
      const rows=await this.json('/fapi/v1/klines?symbol='+encodeURIComponent(symbol)+'&interval=1m&startTime='+cursor+'&endTime='+end+'&limit='+Math.min(499,Math.ceil((end-cursor)/60000)),signal);
      if(!Array.isArray(rows))throw Error('Histórico de alertas inválido.');
      if(!rows.length)break;
      let last=cursor-1;
      for(const r of rows){
        const t=Number(r[0]),close=Number(r[6]),o=Number(r[1]),h=Number(r[2]),l=Number(r[3]),c=Number(r[4]);
        if(!Number.isSafeInteger(t)||t<cursor||t<=last||close!==t+59999||![o,h,l,c].every(n=>Number.isFinite(n)&&n>0)||h<Math.max(o,c)||l>Math.min(o,c)||h<l)throw Error('Velas inválidas en la precarga de alertas.');
        if(last>=cursor&&t!==last+60000)throw Error('Faltan velas en la precarga de alertas.');
        last=t;
        if(close>=end)continue;
        points.push({price:o,startedAt:t},{price:l,startedAt:close},{price:h,startedAt:close},{price:c,startedAt:close});
      }
      cursor=last+60000;if(rows.length<499)break;
    }
    return points;
  }

  connect(onTick, onStatus) {
    this.disconnect();
    let stopped = false;
    let socket;
    let reconnectTimer;
    let watchdog;
    const closeSocket = () => {
      clearTimeout(watchdog);
      if (socket) {
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
        socket.close();
        socket = null;
        this.ws = null;
      }
    };
    const retry = status => {
      if (stopped) return;
      closeSocket();
      clearTimeout(reconnectTimer);
      onStatus?.(status);
      reconnectTimer = setTimeout(open, 3000);
    };
    const armWatchdog = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => retry('stale'), STALE_MS);
    };
    const open = () => {
      if (stopped) return;
      onStatus?.('connecting');
      try {
        socket = new WebSocket(WS);
        this.ws = socket;
        armWatchdog();
        // An open socket alone does not prove that market data is arriving.
        socket.onopen = () => onStatus?.('waiting');
        socket.onmessage = event => {
          let rows;
          try { rows = JSON.parse(event.data); } catch { return; }
          if (!Array.isArray(rows)) return;
          let received = false;
          for (const d of rows) {
            if (d.st !== undefined && Number(d.st) !== 1) continue;
            const tick = {
              symbol: d.s, exchangeTime:Number(d.E), price: Number(d.c), volume24h: Number(d.q),
              change24h: Number(d.P), high24h: Number(d.h), low24h: Number(d.l),
              timestamp: Date.now()
            };
            if (!tick.symbol || !(tick.price > 0) || !Number.isFinite(tick.price) ||
                !Number.isFinite(tick.volume24h) || !Number.isFinite(tick.change24h)) continue;
            if (onTick(tick) !== false) received = true;
          }
          if (received) {
            armWatchdog();
            onStatus?.('connected');
          }
        };
        socket.onerror = () => retry('error');
        socket.onclose = () => retry('disconnected');
      } catch {
        retry('error');
      }
    };
    this.stopConnection = () => {
      stopped = true;
      clearTimeout(reconnectTimer);
      closeSocket();
    };
    open();
  }

  disconnect() {
    this.stopConnection?.();
    this.stopConnection = null;
  }
}

const binance = new BinanceService();
export default binance;
