'use strict';
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const { trustedFrame, sameInterface } = require('./trusted-interface');
const { validSymbol } = require('./radar-engine');
function registerRadar({ ipcMain, app, allowedURL, getWindow, email }) {
  let worker,
    config,
    issue = '',
    lastView = 0,
    account = { positions: [], orders: [] },
    stop = false;
  function post(type, value) {
    worker?.postMessage({ type, value });
  }
  const notice = async (value) => {
    if (!config?.enabled) return;
    if (value.voice && config.voice) push('voice', value.title);
    if (value.mail && config.mail) {
      const status = await email.radar(value).catch(() => 'Sin confirmación de Gmail');
      post('mail', { status, at: Date.now() });
    }
  };
  function push(type, value) {
    const w = getWindow();
    if (w && !w.isDestroyed() && sameInterface(w.webContents.getURL(), allowedURL))
      w.webContents.send('radar:event', { type, value });
  }
  function start() {
    if (stop || worker || !config?.enabled) return;
    try {
      worker = new Worker(path.join(__dirname, 'radar-worker.js'), {
        env: {},
        workerData: { directory: path.join(app.getPath('userData'), 'radar') },
        resourceLimits: { maxOldGenerationSizeMb: 144 },
      });
      issue = '';
      worker.on('message', ({ type, value }) => {
        if (type === 'notice') void notice(value).catch(() => {});
        else if (['brief', 'view', 'refresh'].includes(type)) push(type, value);
      });
      worker.on('error', () => {
        issue = 'RADAR no pudo leer su historial local o iniciar el seguimiento.';
      });
      worker.on('exit', () => {
        worker = null;
        if (!stop) {
          issue = issue || 'El seguimiento se interrumpió.';
          push('brief', { error: issue });
        }
      });
      post('account', account);
    } catch {
      issue = 'No se pudo iniciar RADAR.';
    }
  }
  ipcMain.handle('futura-information:radar', async (event, type, value) => {
    if (!trustedFrame(event, allowedURL)) throw Error('Origen no autorizado.');
    const id = (s) => typeof s === 'string' && s.length <= 180;
    if (
      type === 'account' &&
      [value?.positions, value?.orders].every((a) => Array.isArray(a) && a.length <= 1500 && a.every(validSymbol))
    )
      account = value;
    else if (type === 'view' && id(value)) {
      if (!worker) {
        push('view', { events: [], news: [], error: issue, active: false });
        return;
      }
      if (Date.now() - lastView < 150) return;
      lastView = Date.now();
    } else if (['focus', 'read'].includes(type) && id(value)) {
      /* internal ID */
    } else if (type === 'follow' && id(value?.id) && typeof value.follow === 'boolean') {
      /* preference */
    } else throw Error('Acción de RADAR inválida.');
    post(type, value);
  });
  app.on('before-quit', () => {
    stop = true;
    post('stop');
  });
  return {
    configure(input, items) {
      if (!input || typeof input.enabled !== 'boolean' || JSON.stringify(input).length > 8192) return;
      config = input;
      start();
      post('config', config);
      if (input.enabled) post('items', items);
    },
    receive(event) {
      if (config?.enabled) post('incoming', event);
    },
  };
}
module.exports = { registerRadar };
