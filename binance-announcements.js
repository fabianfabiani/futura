const crypto = require('node:crypto');
// Categories verified against Binance's public announcement directory, 2026-11-19.
const CATEGORIES = [
  ['48', 'Nuevos listados'],
  ['49', 'Noticias de Binance'],
  ['93', 'Actividades y promociones'],
  ['51', 'Actualizaciones API'],
  ['157', 'Mantenimiento'],
  ['128', 'Airdrops'],
  ['161', 'Retiro de pares'],
].map(([id, name]) => ({ id, name }));
const OFFICIAL = 'https://www.binance.com/en/support/announcement';
function parseAnnouncement(message) {
  if (Buffer.byteLength(String(message)) > 1024 * 1024) throw Error('Anuncio demasiado grande.');
  const outer = JSON.parse(String(message));
  if (outer.type !== 'DATA' || outer.topic !== 'com_announcement_en') return null;
  const p = typeof outer.data === 'string' ? JSON.parse(outer.data) : outer.data;
  if (
    !p ||
    typeof p.title !== 'string' ||
    typeof p.body !== 'string' ||
    !Number.isSafeInteger(p.publishDate) ||
    p.publishDate <= 0
  )
    return null;
  if (!Number.isSafeInteger(p.catalogId) || p.catalogId < 0 || typeof p.catalogName !== 'string') return null;
  const body = p.body.slice(0, 30000),
    title = p.title.slice(0, 500),
    identity = [p.catalogId, p.publishDate, title].join('|');
  const id = crypto.createHash('sha256').update(identity).digest('hex'),
    revision = crypto.createHash('sha256').update(body).digest('hex');
  const match = body.match(/https:\/\/www\.binance\.com\/[a-z-]+\/support\/announcement\/detail\/[a-f0-9]+/i);
  return {
    id,
    revision,
    title,
    body,
    catalogId: p.catalogId,
    source: 'Binance Futures',
    language: 'en',
    date: p.publishDate,
    publishDate: p.publishDate,
    effectiveDate: null,
    type: String(p.catalogName || 'Futures').slice(0, 100),
    symbols: [...new Set((title + ' ' + body).match(/\b[A-Z0-9]{2,30}USDT\b/g) || [])].slice(0, 100),
    url: match?.[0] || OFFICIAL,
    directLink: !!match,
  };
}
const { directory, detail, eventArticle } = require('./announcement-directory');
function createAnnouncements({ credentials, Socket, store, now = Date.now, fetchImpl }) {
  let socket = null,
    timer,
    ping,
    renew,
    enabled = false,
    generation = 0,
    status = 'Desactivado',
    reference = 0;
  let pollTimer,
    controller,
    polling,
    directoryAt = 0,
    directoryFailed = false;
  let preferences = {},
    items = store.get('announcements', []);
  const listeners = new Set(),
    diagnostics = { received: 0, duplicates: 0, invalid: 0, lastReceived: 0, recovered: 0 };
  const state = () => ({
    status:
      status +
      (!enabled || !fetchImpl
        ? ''
        : directoryFailed
          ? ' · Directorio pendiente de reconexión'
          : directoryAt
            ? ' · Directorio actualizado'
            : ' · Consultando directorio'),
    directoryAt,
    lastUpdate: Math.max(diagnostics.lastReceived, directoryAt),
    items,
    diagnostics: {
      ...diagnostics,
      hidden: items.filter((r) => preferences.categories?.[r.catalogId]?.show === false).length,
    },
    categories: [
      ...new Map([
        ...items.map((r) => [String(r.catalogId), { id: String(r.catalogId), name: r.type }]),
        ...CATEGORIES.map((c) => [c.id, c]),
      ]).values(),
    ].filter((r) => r.id !== 'undefined'),
    limitation:
      'El directorio recupera hasta 10 anuncios recientes por categoría. La fecha efectiva se consulta en el original.',
  });
  const normalize = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const find = (item) =>
    items.find(
      (r) =>
        r.id === item.id ||
        (item.code && r.code === item.code) ||
        (r.publishDate === item.publishDate && normalize(r.title) === normalize(item.title)),
    );
  function publish(batch) {
    const updates = [];
    for (const item of batch) {
      const prev = find(item);
      if (prev && prev.revision === item.revision && (!item.code || prev.code === item.code)) {
        diagnostics.duplicates++;
        continue;
      }
      const next = {
        ...item,
        id: prev?.id || item.id,
        receivedAt: prev?.receivedAt || now(),
        seen: !!prev?.seen,
        updated: !!prev && !prev.summary && item.revision !== prev.revision,
      };
      if (prev?.code && !item.code) Object.assign(next, { code: prev.code, url: prev.url, directLink: true });
      const fresh = !prev && item.publishDate > reference && Math.abs(now() - item.publishDate) <= 300000;
      updates.push({ item: next, fresh });
      items = [next, ...items.filter((r) => r.id !== next.id)];
    }
    if (!updates.length) return;
    items.sort((a, b) => b.publishDate - a.publishDate);
    items = items.slice(0, 200);
    store.set('announcements', items);
    for (const event of updates) for (const fn of listeners) fn(event);
  }
  // Public, read-only path. Keep its lifetime separate from socket renewals.
  function refresh() {
    if (!enabled || !fetchImpl) return;
    if (polling) return polling;
    clearTimeout(pollTimer);
    const signal = controller.signal;
    polling = (async () => {
      let delay = 60000;
      try {
        const list = await directory(fetchImpl, signal, now());
        if (signal.aborted) return;
        const entries = list.map((article) => {
          const data = { ...article, body: '' };
          const item = parseAnnouncement(JSON.stringify({ type: 'DATA', topic: 'com_announcement_en', data }));
          return {
            ...item,
            code: article.code,
            url: OFFICIAL + '/detail/' + article.code,
            directLink: true,
            summary: true,
          };
        });
        const updates = [];
        for (const item of entries) {
          const prev = find(item);
          if (prev && !prev.code) updates.push({ ...prev, code: item.code, url: item.url, directLink: true });
          if (!prev) {
            updates.push(item);
            diagnostics.recovered++;
          }
        }
        publish(updates.reverse());
        directoryAt = now();
        directoryFailed = false;
        let remaining = 8;
        for (const item of entries) {
          if (!eventArticle(item) || !find(item)?.summary) continue;
          if (remaining-- <= 0) break;
          try {
            const body = await detail(fetchImpl, signal, item);
            if (signal.aborted) return;
            if (!body || !find(item)?.summary) continue;
            const full = parseAnnouncement(
              JSON.stringify({
                type: 'DATA',
                topic: 'com_announcement_en',
                data: { ...item, catalogName: item.type, body },
              }),
            );
            publish([{ ...full, summary: false, code: item.code, url: item.url, directLink: true }]);
          } catch (e) {
            if (signal.aborted) return;
            if (e.limited) {
              delay = 300000;
              break;
            }
          }
        }
      } catch (e) {
        if (!signal.aborted) {
          directoryFailed = true;
          delay = e.limited ? 300000 : 90000;
        }
      } finally {
        if (!signal.aborted) {
          polling = null;
          pollTimer = setTimeout(refresh, delay);
        }
      }
    })();
    return polling;
  }
  function stopSocket() {
    generation++;
    clearTimeout(timer);
    clearTimeout(renew);
    clearInterval(ping);
    const old = socket;
    socket = null;
    try {
      old?.close();
    } catch {
      old?.terminate?.();
    }
  }
  function retry(message, delay = 30000) {
    stopSocket();
    status = message;
    if (enabled) timer = setTimeout(connect, delay);
  }
  function connect() {
    if (!enabled) return;
    stopSocket();
    const epoch = generation;
    try {
      const { apiKey, secret } = credentials();
      if (!apiKey || !secret) return retry('Canal en vivo sin credenciales', 60000);
      const params = {
        random: crypto.randomBytes(12).toString('hex'),
        topic: 'com_announcement_en',
        recvWindow: 30000,
        timestamp: now(),
      };
      const query = Object.keys(params)
        .sort()
        .map((k) => k + '=' + encodeURIComponent(params[k]))
        .join('&');
      const signature = crypto.createHmac('sha256', secret).update(query).digest('hex');
      status = 'Conectando a anuncios oficiales';
      socket = new Socket('wss://api.binance.com/sapi/wss?' + query + '&signature=' + signature, {
        headers: { 'X-MBX-APIKEY': apiKey },
        maxPayload: 1024 * 1024,
        handshakeTimeout: 15000,
      });
      const current = socket;
      let liveAt = now();
      current.on('pong', () => {
        liveAt = now();
      });
      current.on('open', () => {
        if (epoch !== generation) return;
        status = 'Conectado · anuncios oficiales';
        liveAt = now();
        ping = setInterval(() => {
          if (epoch !== generation) return;
          if (now() - liveAt > 65000 || current.readyState !== 1) return retry('Reconectando anuncios', 1000);
          try {
            current.ping();
          } catch {
            retry('Reconectando anuncios');
          }
        }, 30000);
        renew = setTimeout(connect, 23 * 3600000);
      });
      current.on('message', (raw) => {
        if (epoch !== generation) return;
        liveAt = now();
        try {
          const packet = JSON.parse(String(raw));
          if (packet.type !== 'DATA') {
            if (packet.type === 'ERROR' || (packet.code && packet.code !== '00000000'))
              retry('Suscripción rechazada. Reintentando anuncios', 60000);
            return;
          }
          const item = parseAnnouncement(raw);
          if (!item) {
            diagnostics.invalid++;
            return;
          }
          diagnostics.received++;
          diagnostics.lastReceived = now();
          publish([item]);
        } catch {
          diagnostics.invalid++;
        }
      });
      current.on('error', () => {
        if (epoch === generation) retry('Anuncios en vivo sin conexión');
      });
      current.on('close', () => {
        if (epoch === generation) retry('Reconectando anuncios');
      });
    } catch {
      retry('Canal de anuncios no disponible', 60000);
    }
  }
  function dispose() {
    enabled = false;
    stopSocket();
    clearTimeout(pollTimer);
    controller?.abort();
    polling = null;
    status = 'Desactivado';
  }
  return {
    state,
    refresh,
    configure(input) {
      preferences = input || {};
      const next = !!(input?.visible || input?.voice || input?.radar?.enabled);
      if (next !== enabled) {
        if (next) {
          enabled = true;
          reference = now();
          controller = new AbortController();
          connect();
          void refresh();
        } else dispose();
      }
      return state();
    },
    seen(id) {
      items = items.map((r) => (r.id === id ? { ...r, seen: true } : r));
      store.set('announcements', items);
      return state();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose,
  };
}
module.exports = { OFFICIAL, parseAnnouncement, createAnnouncements };
