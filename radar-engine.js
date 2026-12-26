'use strict';
const MIN = 60000,
  DAY = 1440 * MIN;
const horizons = [1, 5, 15, 30, 60, 240, 720, 1440, 2880, 4320, 10080];
const validSymbol = (s) => typeof s === 'string' && /^[\p{L}\p{N}]{1,40}(USDT|USDC)$/u.test(s);
const category = (t) => {
  if (/tradfi|equity|stock perpetual|commodit(y|ies)|forex/i.test(t)) return 'TradFi';
  if (/delist|removal|suspend|settlement of/i.test(t)) return 'Retiro';
  if (/postpon|delay|reschedul|cancel|adjust.*launch time/i.test(t)) return 'Cambio';
  if (/tick size|step size|precision/i.test(t)) return 'Precisión';
  if (/funding/i.test(t)) return 'Funding';
  if (/leverage|margin tier/i.test(t) && !/(?:launch|will list)/i.test(t)) return 'Margen';
  if (/monitoring tag/i.test(t)) return 'Monitoreo';
  if (/transition|convert.*standard perpetual/i.test(t)) return 'Transición';
  if (/pre.market/i.test(t)) return 'Pre-Market';
  if (/futures.*launch|launch.*perpetual/i.test(t)) return 'Futuros';
  if (/will list\b|will add .*to spot/i.test(t)) return 'Spot';
  if (/airdrop|launchpool/i.test(t)) return 'Airdrop';
  if (/competition|promotion/i.test(t)) return 'Promoción';
  return 'Otros';
};
function dates(text) {
  const items = [];
  for (const m of text.matchAll(/\b(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)(?::(\d\d))?\s*(?:\(UTC\)|UTC|Z)/gi)) {
    const iso = m[1] + 'T' + m[2] + ':' + (m[3] || '00') + 'Z',
      at = Date.parse(iso);
    if (Number.isFinite(at) && new Date(at).toISOString().slice(0, 19) === iso.slice(0, 19))
      items.push({ at, index: m.index, end: m.index + m[0].length });
  }
  return items;
}
function classify(item) {
  const title = item.title,
    body = item.body.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ');
  const kind = category(title),
    spot = kind === 'Spot' || (!/futures|perpetual/i.test(title) && /spot|will delist/i.test(title));
  const market = spot ? 'Spot' : 'Futuros',
    launch = ['Spot', 'Futuros', 'Pre-Market'].includes(kind);
  const risk = ['Retiro', 'Precisión', 'Funding', 'Margen', 'Monitoreo'].includes(kind);
  const pattern = /(?<![\p{L}\p{N}])([\p{Lu}\p{Lo}\d]{1,40})\/?(USDT|USDC)(?![\p{L}\p{N}])/gu;
  const symbols = (text) => Array.from(text.matchAll(pattern), (m) => m[1] + m[2]);
  let syms = symbols(title);
  if (!syms.length || launch) syms.push(...symbols(body));
  if (!syms.length && spot && kind === 'Retiro')
    syms.push(...Array.from(title.matchAll(/\(([A-Z0-9]{2,15})\)/g), (m) => m[1] + 'USDT'));
  if (spot && launch) syms = syms.filter((s) => !s.endsWith('USDC') || !syms.includes(s.slice(0, -4) + 'USDT'));
  const all = dates(body),
    restriction = all.find((d) =>
      /not allowed to open|restrict.*new (?:orders|positions)/i.test(
        body.slice(Math.max(0, d.index - 190), d.index),
      ),
    );
  const primary = all.filter(
    (d) =>
      !/(withdrawal|deposit|transfer|not allowed to open|restrict.*new orders)/i.test(
        body
          .slice(Math.max(0, d.index - 100), d.index)
          .split(/[.\n]/)
          .pop(),
      ),
  );
  const candidates = primary.filter((d) => d.index < (restriction?.index ?? Infinity));
  const times = [...new Set(candidates.map((d) => d.at))];
  const result = [];
  for (const symbol of [...new Set(syms)].slice(0, 120)) {
    const base = symbol.slice(0, -4);
    if (!validSymbol(symbol) || ['USD', 'USDT', 'USDC'].includes(base)) continue;
    let at = times.length === 1 ? times[0] : null;
    if (!at) {
      const hits = candidates.filter((d, i) => {
        const after = body
          .slice(d.end, candidates[i + 1]?.index)
          .split(/[\n;]/)[0]
          .slice(0, 170);
        return /^\s*[:–-]/.test(after) && symbols(after).includes(symbol);
      });
      const open =
        spot &&
        launch &&
        primary.find((d) =>
          /open (?:spot )?trading|trading (?:pairs|will)/i.test(body.slice(Math.max(0, d.index - 135), d.index)),
        );
      if (open) at = open.at;
      else if (new Set(hits.map((d) => d.at)).size === 1) at = hits[0].at;
    }
    const change =
      kind === 'Cambio' ? (/cancel/i.test(title) ? 'Cancelado' : at ? 'Reprogramado' : 'Aplazado') : null;
    result.push({
      symbol,
      market,
      kind,
      launch,
      risk,
      at,
      change,
      restricted: restriction?.at || null,
      leverage: Number(body.match(/up to (\d+)x/i)?.[1]) || null,
    });
  }
  return { kind, events: result };
}
function marketKey(e) {
  return e.market + '-' + e.symbol;
}
function mergeAnnouncement(data, item, now) {
  const previous = data.news[item.id];
  if (previous?.revision === item.revision) {
    if (item.code && previous.url !== item.url)
      Object.assign(previous, { code: item.code, url: item.url, directLink: true });
    return [];
  }
  // A title alone cannot confirm dates or changes to an existing launch.
  const { kind, events } = item.summary ? { kind: category(item.title), events: [] } : classify(item);
  data.news[item.id] = { ...item, kind, receivedAt: item.receivedAt || now };
  const changed = [];
  for (const info of events) {
    const { symbol, market, launch, change } = info;
    const old = Object.values(data.events).find(
      (e) =>
        e.market === market &&
        e.symbol === symbol &&
        e.launch &&
        (e.article === item.id ||
          (!e.opened && !e.cancelled && (e.at > now - DAY || e.change === 'Aplazado')) ||
          (info.at && Math.abs(e.at - info.at) < MIN)),
    );
    if (change && old && !old.opened) {
      if ((old.updated || old.published) > item.publishDate) continue;
      old.revisions = [...(old.revisions || []), { at: old.at, article: old.article }].slice(-12);
      Object.assign(old, {
        at: change === 'Reprogramado' ? info.at : null,
        cancelled: change === 'Cancelado',
        change,
        article: item.id,
        updated: item.publishDate,
      });
      changed.push(old);
      continue;
    }
    if (change && !old) info.risk = true;
    const id =
      launch && old ? old.id : marketKey(info) + '-' + (launch ? info.at || item.id : kind + '-' + item.id);
    const existing = data.events[id];
    if (existing?.updated > item.publishDate) continue;
    const event = {
      ...existing,
      ...info,
      id,
      article: item.id,
      updated: item.publishDate,
      published: existing?.published || item.publishDate,
      received: existing?.received || item.receivedAt || now,
    };
    if (existing?.at && !info.at && !change) event.at = existing.at;
    if (launch && existing?.opened) event.at = existing.at;
    if (launch && !existing?.opened && existing?.at && info.at && existing.at !== info.at)
      event.change = 'Reprogramado';
    data.events[id] = event;
    changed.push(event);
  }
  return changed;
}
function discover(data, contracts, now) {
  for (const s of contracts) {
    if (
      !validSymbol(s.symbol) ||
      s.underlyingType !== 'COIN' ||
      !['PERPETUAL', 'PERPETUAL_DELIVERING', 'PERPETUAL_PRE_MARKET'].includes(s.contractType) ||
      !Number.isSafeInteger(s.onboardDate)
    )
      continue;
    const at = s.onboardDate;
    if (at < now - 180 * DAY || at > now + 30 * DAY) continue;
    const prior = Object.values(data.events).find(
      (e) =>
        e.launch &&
        e.symbol === s.symbol &&
        e.market === 'Futuros' &&
        (Math.abs(e.at - at) < DAY || (!e.at && !e.change && Math.abs(e.published - at) < 7 * DAY)),
    );
    if (prior) {
      if (!prior.at && !prior.change) prior.at = at;
      prior.status = s.status;
      continue;
    }
    const id = 'Futuros-' + s.symbol + '-' + at;
    if (data.events[id] || !['TRADING', 'PENDING_TRADING', 'PRE_TRADING'].includes(s.status)) continue;
    data.events[id] = {
      id,
      at,
      launch: true,
      market: 'Futuros',
      kind: /PRE_MARKET/.test(s.contractType) ? 'Pre-Market' : 'Contrato',
      symbol: s.symbol,
      status: s.status,
      discovered: now,
    };
  }
}
const pct = (p, b) => (p / b - 1) * 100;
function measures(candles, at) {
  const out = {};
  let end = at,
    high = 0,
    low = Infinity,
    peak,
    volume = 0,
    base = 0,
    after,
    first;
  // A low in the same candle as a new high may have happened before it.
  for (const [t, o, h, l, c, v, until, trades] of candles) {
    if (
      t !== end ||
      ![o, h, l, c, v, until].every(Number.isFinite) ||
      until < t ||
      v < 0 ||
      !(l > 0 && l <= Math.min(o, c) && h >= Math.max(o, c))
    )
      break;
    end = until + 1;
    if (!base && trades === 0) continue;
    if (!base) {
      base = o;
      first = t;
    }
    if (h > high) {
      high = h;
      peak = t;
      after = c;
    } else after = Math.min(after, l);
    low = Math.min(low, l);
    volume += v;
    const minutes = (end - at) / MIN;
    if (horizons.includes(minutes))
      out[minutes] = {
        base,
        first,
        price: c,
        high,
        low,
        peak,
        volume,
        up: pct(high, base),
        down: pct(low, base),
        change: pct(c, base),
        pull: pct(after, high),
        fromHigh: pct(c, high),
        resolution: end - t,
      };
  }
  return out;
}
function due(event, now, settings) {
  if (event.cancelled || !event.at || !event.launch || event.opened || event.change === 'Aplazado') return [];
  const left = event.at - now;
  return [settings.hours * 60, settings.minutes, 1]
    .filter(
      (m, i) =>
        m > 0 &&
        left > 0 &&
        left <= m * MIN &&
        left > m * MIN - 20000 &&
        (!event.received || event.received < event.at - m * MIN - 10000),
    )
    .map((m) => 'before' + m);
}
function recordTrade(e, d, now) {
  const t = Number(d.T),
    p = Number(d.p),
    q = Number(d.q);
  if (
    !Number.isSafeInteger(t) ||
    !(p > 0 && q > 0) ||
    !Number.isFinite(q * p) ||
    t < e.at ||
    t > now + 30000 ||
    !Number.isSafeInteger(d.a) ||
    d.a <= (e.lastId ?? -1)
  )
    return false;
  if (e.lastId != null && d.a !== e.lastId + 1) e.gap = true;
  e.lastId = d.a;
  if (!e.observed) {
    e.observed = t;
    e.observedPrice = p;
    e.receipt = now;
  }
  e.opened = true;
  e.last = t;
  e.price = p;
  const sec = Math.floor(t / 1000) * 1000;
  const rows = e.seconds || (e.seconds = []);
  let b = rows.at(-1);
  if (b && b[0] > sec) {
    e.gap = true;
    return false;
  }
  if (!b || b[0] !== sec) {
    b = [sec, p, p, p, p, 0, 0];
    rows.push(b);
    if (rows.length > 3600) rows.splice(0, 300);
  }
  b[2] = Math.max(b[2], p);
  b[3] = Math.min(b[3], p);
  b[4] = p;
  b[5] += p * q;
  if (!d.m) b[6] += p * q;
  if (p > (e.top || 0)) {
    e.top = p;
    e.topAt = t;
  }
  e.bottom = Math.min(e.bottom || p, p);
  if (t - e.at < MIN && !e.gap && e.observed - e.at < 2000) {
    e.early = e.early || {};
    for (const s of [10, 30]) if (t - e.at < s * 1000) e.early[s] = { price: p, t };
  }
  return true;
}
module.exports = {
  MIN,
  DAY,
  category,
  classify,
  discover,
  measures,
  mergeAnnouncement,
  due,
  recordTrade,
  pct,
  marketKey,
  validSymbol,
};
