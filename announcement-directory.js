'use strict';
const { category } = require('./radar-engine');
const ROOT = 'https://www.binance.com/bapi/composite/v1/public/cms/article/';
const CODE = /^[0-9a-f]{32}$/i;
async function read(fetchImpl, path, signal) {
  const response = await fetchImpl(ROOT + path, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    headers: { 'Accept-Language': 'en', Accept: 'application/json' },
  });
  if (!response.ok || response.status !== 200)
    throw Object.assign(Error('Directorio HTTP ' + response.status), {
      limited: [418, 429].includes(response.status),
    });
  const text = await response.text();
  if (!text || Buffer.byteLength(text) > 2 * 1024 * 1024) throw Error('Directorio incompleto.');
  const parsed = JSON.parse(text);
  if (parsed.code !== '000000' || !parsed.data) throw Error('Respuesta del directorio inválida.');
  return parsed.data;
}
function plainBody(body) {
  if (typeof body !== 'string' || !body.trim()) return '';
  if (!body.trim().startsWith('{')) return body.replace(/<[^>]*>/g, ' ').slice(0, 30000);
  const parts = [];
  function visit(node, depth) {
    if (!node || depth > 40) return;
    if (node.node === 'text' && typeof node.text === 'string') parts.push(node.text);
    if (Array.isArray(node.child)) for (const c of node.child) visit(c, depth + 1);
    if (['p', 'br', 'li', 'td', 'tr', 'div'].includes(node.tag)) parts.push(' ');
  }
  visit(JSON.parse(body), 0);
  return parts
    .join('')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30000);
}
async function directory(fetchImpl, signal, now) {
  const data = await read(fetchImpl, 'list/query?type=1&pageNo=1&pageSize=10', signal);
  if (!Array.isArray(data.catalogs)) throw Error('Directorio sin categorías.');
  const result = new Map();
  for (const cat of data.catalogs) {
    if (!Number.isSafeInteger(cat?.catalogId) || !Array.isArray(cat.articles)) continue;
    for (const a of cat.articles.slice(0, 10)) {
      if (
        typeof a?.code !== 'string' ||
        !CODE.test(a.code) ||
        typeof a.title !== 'string' ||
        !a.title.trim() ||
        !Number.isSafeInteger(a.releaseDate) ||
        a.releaseDate <= 0 ||
        a.releaseDate > now + 60000
      )
        continue;
      result.set(a.code, {
        code: a.code,
        title: a.title.slice(0, 500),
        publishDate: a.releaseDate,
        catalogId: cat.catalogId,
        catalogName: String(cat.catalogName || 'Binance').slice(0, 100),
      });
    }
  }
  if (!result.size) throw Error('Sin publicaciones verificadas.');
  return [...result.values()].sort((a, b) => b.publishDate - a.publishDate);
}
async function detail(fetchImpl, signal, article) {
  if (!CODE.test(article.code)) throw Error('Código inválido.');
  const d = await read(fetchImpl, 'detail/query?articleCode=' + article.code, signal);
  if (d.code !== article.code || d.title?.slice(0, 500) !== article.title) throw Error('Publicación distinta.');
  return plainBody(d.body);
}
const eventArticle = (a) => !['Otros', 'Promoción', 'Airdrop', 'TradFi'].includes(category(a.title));
module.exports = { directory, detail, eventArticle, plainBody };
