'use strict';
// Only public market data is handled here. No trading client or account credentials.
const { parentPort: port, workerData } = require('node:worker_threads');
const fs = require('node:fs'),
  path = require('node:path'),
  WS = require('ws');
const {
  MIN,
  DAY,
  mergeAnnouncement,
  discover,
  measures,
  due,
  recordTrade,
  pct,
  marketKey,
} = require('./radar-engine');
const root = workerData.directory,
  file = path.join(root, 'events.json');
fs.mkdirSync(root, { recursive: true });
function read(f, def) {
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : def;
}
function write(f, obj) {
  fs.writeFileSync(f + '.part', JSON.stringify(obj));
  fs.renameSync(f + '.part', f);
}
const data = read(file, { events: {}, news: {}, sent: {}, unread: [] });
let cfg = {},
  active = false,
  selected = '',
  dirty = false,
  error = '',
  limited = 0,
  working = false,
  nextCatalog = 0,
  clock = 0;
let positions = [],
  orders = [],
  contracts,
  requested = 0,
  lastSave = 0;
const now = () => Date.now() + clock,
  send = (type, value) => port.postMessage({ type, value });
const values = () => Object.values(data.events);
const barsFile = (e) => path.join(root, marketKey(e) + '-' + e.at + '.json');
const bars = (e) => (e?.at && e.launch ? read(barsFile(e), []) : []);
const impact = (e) =>
  e.risk && e.market === 'Futuros' && (positions.includes(e.symbol) || orders.includes(e.symbol));
const running = (e) => e.launch && e.at && !e.cancelled && e.change !== 'Aplazado' && e.follow !== false;
const tracked = (e) => running(e) && (cfg.track || e.follow || e.id === selected);
function save() {
  if (!dirty) return;
  try {
    write(file, data);
    dirty = false;
    lastSave = now();
  } catch {
    error = 'No se pudo guardar el historial local.';
  }
}
function prune() {
  const cutoff = now() - cfg.retention * DAY;
  for (const [id, e] of Object.entries(data.events)) {
    if ((e.at || e.updated || e.published) < cutoff && !e.follow) {
      if (e.launch && e.at) fs.rmSync(barsFile(e), { force: true });
      delete data.events[id];
    }
  }
  const articles = new Set(values().map((e) => e.article));
  for (const [id, a] of Object.entries(data.news))
    if (a.publishDate < cutoff && !articles.has(id)) delete data.news[id];
  for (const [id, t] of Object.entries(data.sent)) if (t < cutoff) delete data.sent[id];
  data.unread = data.unread.filter((id) => data.news[id]);
  dirty = true;
}
const displayTime = (t) =>
  new Date(t).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'full',
    timeStyle: 'medium',
  });
function notify(e, key) {
  const id = [e.id, e.at, key, key === 'update' ? e.updated : ''].join('|');
  if (data.sent[id]) return;
  const before = key.startsWith('before'),
    m = Number(key.slice(6)),
    stage = before ? (m === 1 ? 'minute' : m === cfg.hours * 60 ? 'hours' : 'minutes') : key;
  const category = impact(e) ? 'Riesgo' : e.kind === 'Contrato' ? 'Futuros' : e.kind;
  const permits = (channel) =>
    cfg[channel] &&
    cfg.categories?.[category]?.[channel] !== false &&
    (cfg.reminders?.[stage]?.[channel] ??
      (channel === 'voice' ? stage !== 'hours' : ['announcement', 'hours', 'update', 'risk'].includes(stage)));
  const voice = permits('voice'),
    mail = permits('mail');
  const name = e.symbol + ' en ' + (e.kind === 'Pre-Market' ? 'Futuros Pre-Market' : e.market);
  const label =
    key === 'risk'
      ? 'Atención. ' +
        e.kind +
        ' en ' +
        name +
        '. Revisá ' +
        (positions.includes(e.symbol) ? 'la posición abierta' : 'las órdenes pendientes')
      : key === 'opening'
        ? name + ' ya está cotizando'
        : before
          ? 'Faltan ' + (m >= 60 ? m / 60 + ' horas' : m === 1 ? 'un minuto' : m + ' minutos') + ' para ' + name
          : key === 'pull'
            ? name + ' retrocedió un ' + cfg.pull + ' por ciento desde el máximo observado'
            : (e.change || e.kind) + ' · ' + name;
  const title =
    label +
    ((key === 'announcement' || key === 'update' || key === 'risk') && e.at ? '. ' + displayTime(e.at) : '');
  data.sent[id] = now();
  dirty = true;
  if (!voice && !mail) return;
  save();
  send('notice', {
    voice,
    mail,
    id,
    title,
    symbol: e.symbol,
    time: now(),
    at: e.at,
    market: e.market,
    leverage: e.leverage,
    restricted: e.restricted,
    url: data.news[e.article]?.url,
  });
}
const pendingDetails = new Map();
function receive(item, fresh) {
  if (fresh && item.summary) {
    for (const [id, at] of pendingDetails) if (now() - at > 5 * MIN) pendingDetails.delete(id);
    pendingDetails.set(item.id, item.publishDate);
  }
  if (!item.summary && pendingDetails.delete(item.id)) fresh = true;
  const events = mergeAnnouncement(data, item, now());
  dirty = true;
  if (!fresh || Math.abs(now() - item.publishDate) > 5 * MIN) return;
  if (events.some((e) => e.launch || e.risk || e.change)) data.unread = [...new Set([...data.unread, item.id])];
  for (const e of events) {
    if (e.launch) e.newNotice = true;
    if (impact(e)) notify(e, 'risk');
    else if (e.change || e.launch || e.kind === 'Retiro') notify(e, e.change ? 'update' : 'announcement');
  }
  save();
  manage();
}
function brief() {
  const list = values().filter((e) => e.at >= now() - DAY || (!e.at && e.updated > now() - DAY));
  send('brief', {
    unread: data.unread.length,
    critical: list.some(impact),
    soon: list.some((e) => running(e) && e.at > now() && e.at - now() < 15 * MIN),
    recent: values()
      .filter((e) => e.article && e.published >= now() - 72 * 3600000)
      .map((e) => [e.symbol, e.kind, e.published])
      .slice(-100),
  });
}
function snapshot(id) {
  const e = data.events[id];
  send('view', {
    events: values().map(({ seconds, ...ev }) => ({
      ...ev,
      position: ev.market === 'Futuros' && positions.includes(ev.symbol),
      orders: ev.market === 'Futuros' && orders.includes(ev.symbol),
    })),
    news: Object.values(data.news).map(({ body, ...a }) => a),
    unread: data.unread,
    selected: id,
    seconds: e?.seconds || [],
    bars: bars(e),
    error,
    synced: data.synced,
    clock,
    active,
    loading: working,
    stream: !!contracts && contracts.readyState === 1,
    mail: data.mail,
  });
}
const socketMap = new Map();
function contractStream() {
  if (contracts || !active) return;
  const socket = (contracts = new WS('wss://fstream.binance.com/market/ws/!contractInfo'));
  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    if (contracts === socket) {
      contracts = null;
      setTimeout(contractStream, 10000);
    }
  });
  socket.on('message', (message) => {
    try {
      const d = JSON.parse(message);
      if (d.e !== 'contractInfo' || (d.st !== undefined && Number(d.st) !== 1)) return;
      nextCatalog = Math.min(nextCatalog, now() + 1000);
      if (d.cs === 'TRADING') send('refresh', d.s);
    } catch {}
  });
}
function subscribe(market, list) {
  const spot = market === 'Spot',
    symbols = list.map((e) => e.symbol.toLowerCase()).sort();
  const key = symbols.join(','),
    old = socketMap.get(market);
  if (old && old.key === key) return;
  if (old) {
    socketMap.delete(market);
    old.socket.terminate();
  }
  if (!symbols.length) return;
  const url = spot
    ? 'wss://stream.binance.com:9443/stream?streams='
    : 'wss://fstream.binance.com/market/stream?streams=';
  const stream = symbols
    .flatMap((s) => [
      encodeURIComponent(s) + '@aggTrade',
      ...(!spot ? [encodeURIComponent(s) + '@markPrice@1s'] : []),
    ])
    .join('/');
  const socket = new WS(url + stream, { handshakeTimeout: 12000 });
  socketMap.set(market, { key, socket });
  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    if (socketMap.get(market)?.socket === socket) {
      for (const e of list) if (e.observed) e.gap = true;
      setTimeout(() => {
        if (socketMap.get(market)?.socket === socket) socketMap.delete(market);
      }, 5000);
    }
  });
  socket.on('message', (raw) => {
    try {
      const d = JSON.parse(raw).data,
        e = data.events[list.find((x) => x.symbol === d.s)?.id];
      if (!active || !e || data.events[e.id] !== e || !tracked(e)) return;
      if (d.e === 'markPriceUpdate') {
        e.mark = +d.p;
        e.index = +d.i;
        e.funding = d.r !== '' ? +d.r : null;
        e.nextFunding = d.T;
        return;
      }
      const opening = !e.opened;
      if (d.e !== 'aggTrade' || !recordTrade(e, d, now())) return;
      dirty = true;
      if (opening && now() - e.at < 10 * MIN) notify(e, 'opening');
      if (
        cfg.pull > 0 &&
        !e.gap &&
        e.observed - e.at < 2000 &&
        pct(e.top, e.observedPrice) >= cfg.rise &&
        pct(e.price, e.top) <= -cfg.pull
      )
        notify(e, 'pull');
    } catch {}
  });
}
function manage() {
  const t = now();
  const hot = values()
    .filter(
      (e) =>
        active &&
        tracked(e) &&
        e.at - t < 2 * MIN &&
        (t - e.at < 3600000 || ((e.id === selected || e.follow) && t - e.at < 7 * DAY)),
    )
    .sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || b.at - a.at);
  for (const market of ['Spot', 'Futuros']) subscribe(market, hot.filter((e) => e.market === market).slice(0, 10));
}
async function query(spot, method, params = {}) {
  if (now() < limited) throw Error('Pausa por límite de consultas públicas.');
  const url =
    (spot ? 'https://api.binance.com/api/v3/' : 'https://fapi.binance.com/fapi/v1/') +
    method +
    '?' +
    new URLSearchParams(params);
  const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  if ([429, 418].includes(r.status))
    limited = now() + Math.max(60000, (Number(r.headers.get('retry-after')) || 120) * 1000);
  if (!r.ok) throw Error('Binance · HTTP ' + r.status);
  return r.json();
}
async function recover(e) {
  const start = e.at,
    spot = e.market === 'Spot',
    rows = bars(e),
    from = rows.length ? rows.at(-1)[6] + 1 : start;
  if (from >= start + 7 * DAY) return;
  const firstDay = from < start + DAY,
    unit = firstDay ? MIN : 15 * MIN;
  const end = Math.min(start + (firstDay ? DAY : 7 * DAY), Math.floor(now() / unit) * unit);
  if (end <= from) return;
  const raw = await query(spot, 'klines', {
    symbol: e.symbol,
    startTime: from,
    endTime: end - 1,
    interval: firstDay ? '1m' : '15m',
    limit: spot ? 1000 : 1500,
  });
  if (!active || data.events[e.id] !== e || e.at !== start || !tracked(e)) return;
  let cursor = from;
  for (const b of raw) {
    if (+b[0] !== cursor || +b[6] >= end || +b[6] + 1 !== cursor + unit) break;
    rows.push([+b[0], +b[1], +b[2], +b[3], +b[4], +b[7], +b[6], +b[8]]);
    cursor = +b[6] + 1;
  }
  if (cursor === from) {
    e.partial = true;
    e.retry = now() + 6 * 3600000;
    dirty = true;
    return;
  }
  write(barsFile(e), rows);
  e.samples = measures(rows, start);
  e.until = cursor;
  e.partial = cursor < end && raw.length < (spot ? 1000 : 1500);
  if (e.partial) e.retry = now() + 6 * 3600000;
  const traded = rows.find((r) => r[7] > 0);
  if (traded) {
    if (!e.opened && now() - start < 5 * MIN) notify(e, 'opening');
    e.opened = true;
    e.base = traded[1];
    e.firstBar = traded[0];
    e.close = rows.at(-1)[4];
  }
  if ((cursor < end && !e.partial) || (cursor === start + DAY && now() > cursor + 15 * MIN)) e.retry = 0;
  dirty = true;
}
async function recordOtherMarket(e) {
  // Compare only within the other market. A launch has no price before its first trade.
  const spot = e.market === 'Futuros',
    at = Math.floor(e.published / MIN) * MIN;
  const raw = await query(spot, 'klines', {
    symbol: e.symbol,
    interval: '1m',
    startTime: at - MIN,
    endTime: at - 1,
    limit: 1,
  });
  if (raw[0]?.[0] === at - MIN && +raw[0][4] > 0) {
    e.otherBase = +raw[0][4];
    e.otherAt = at - 1;
    dirty = true;
  }
}
let lastDetail = 0;
async function details(e) {
  const symbol = e.symbol,
    spot = e.market === 'Spot';
  const quotes = async (isSpot) => {
    const q = await query(isSpot, 'ticker/bookTicker', { symbol });
    if (!(Number(q.askPrice) >= Number(q.bidPrice) && Number(q.bidPrice) > 0)) return null;
    return { bid: +q.bidPrice, ask: +q.askPrice, mid: (+q.askPrice + +q.bidPrice) / 2, asOf: Date.now() };
  };
  const [a, b, oi] = await Promise.all([
    quotes(spot).catch(() => null),
    quotes(!spot).catch(() => null),
    !spot ? query(false, 'openInterest', { symbol }).catch(() => null) : null,
  ]);
  if (!active || selected !== e.id) return;
  if (b && e.otherBase) {
    e.otherMove = pct(b.mid, e.otherBase);
    e.otherTime = now();
  }
  if (!a) return;
  e.spread = pct(a.ask, a.bid);
  e.basis = b && Math.abs(a.asOf - b.asOf) < 1500 ? pct(spot ? b.mid : a.mid, spot ? a.mid : b.mid) : null;
  e.oi = oi ? Number(oi.openInterest) : null;
  e.quoteAt = now();
}
async function cycle() {
  if (working || !active || limited > now()) return;
  working = true;
  try {
    if (now() >= nextCatalog) {
      nextCatalog = now() + 5 * MIN;
      const info = await query(false, 'exchangeInfo');
      if (!active || !Array.isArray(info.symbols)) return;
      discover(data, info.symbols, now());
      data.synced = now();
      prune();
      manage();
      brief();
      error = '';
      return;
    }
    const notice = values().find((e) => e.newNotice && !e.cancelled);
    if (notice) {
      delete notice.newNotice;
      try {
        await recordOtherMarket(notice);
      } catch {
        /* Other market may not exist yet. */
      }
      return;
    }
    const focus = data.events[selected];
    if (focus && running(focus) && now() - focus.at < 7 * DAY && now() - lastDetail > 15000) {
      lastDetail = now();
      await details(focus);
      return;
    }
    const t = now(),
      pool = values().filter(
        (e) =>
          tracked(e) && e.at + MIN <= t && (!e.retry || e.retry < t) && (!e.until || e.until < e.at + 7 * DAY),
      );
    const e = pool.sort(
      (a, b) =>
        Number(b.id === selected) - Number(a.id === selected) ||
        Number(!b.until) - Number(!a.until) ||
        b.at - a.at,
    )[0];
    if (e) {
      e.retry = t + ((e.until || e.at) < e.at + DAY ? MIN : 15 * MIN);
      await recover(e);
      error = '';
      return;
    }
    if (requested < t) {
      requested = t + 15 * MIN;
      const before = Date.now(),
        res = await query(false, 'time'),
        lag = Date.now() - before;
      if (lag < 2000 && Math.abs(res.serverTime - before) < 5 * MIN)
        clock = Math.round(res.serverTime - before - lag / 2);
    }
  } catch (err) {
    error = err.message || 'No se completó la consulta pública.';
  } finally {
    working = false;
  }
}
port.on('message', ({ type, value }) => {
  try {
    if (type === 'config') {
      cfg = value;
      active = cfg.enabled;
      if (active) {
        contractStream();
        manage();
        void cycle();
        brief();
      } else {
        pendingDetails.clear();
        const socket = contracts;
        contracts = null;
        socket?.terminate();
        manage();
        send('brief', {});
      }
    }
    if (type === 'items' && active) {
      for (const item of [...value].reverse()) receive(item, false);
      save();
    }
    if (type === 'incoming' && active) {
      receive(value.item, value.fresh);
      brief();
    }
    if (type === 'account') {
      positions = value.positions;
      orders = value.orders;
      if (active) brief();
    }
    if (type === 'view') snapshot(value);
    if (type === 'focus') {
      selected = value;
      manage();
    }
    if (type === 'mail') {
      data.mail = value;
      dirty = true;
    }
    if (type === 'read') {
      data.unread = data.unread.filter((id) => value && value !== id);
      dirty = true;
      brief();
    }
    if (type === 'follow' && data.events[value.id]) {
      data.events[value.id].follow = value.follow;
      dirty = true;
      manage();
    }
    if (type === 'stop') {
      save();
      process.exit(0);
    }
  } catch {
    error = 'No se pudo procesar un evento de RADAR.';
  }
});
let tick = 0;
setInterval(() => {
  if (!active) return;
  try {
    const t = now();
    for (const e of values()) {
      for (const key of due(e, t, cfg)) notify(e, key);
      if (impact(e) && e.updated > t - 5 * MIN) notify(e, 'risk');
    }
    if (++tick % 3 === 0) {
      manage();
      void cycle();
    }
    if (t - lastSave >= 15000) save();
    if (tick % 15 === 0) brief();
  } catch {
    error = 'Seguimiento parcial. Se reintentará automáticamente.';
  }
}, 1000);
