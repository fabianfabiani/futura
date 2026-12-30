const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
function setup(packaged = false, environment = 'DEMO', windowOptions = {}) {
  const handlers = new Map(), calls = [], persisted = new Map();
  let clientOptions, storeName, localStore;
  const engine = Object.fromEntries(['cancelChartOrder','executeManual','symbolSettings','saveDca', 'cancelDca', 'previewDca', 'moveProtection', 'stopTrailing', 'diagnose', 'preview', 'submit', 'reconcile', 'monitor', 'protect'].map(name => [name, async input => {
    calls.push({ name, input }); return { status: 'TEST' };
  }]));
  const electron = { app: { isPackaged: packaged, requestSingleInstanceLock: () => true, quit() {},getPath:()=>require('node:os').tmpdir(),
    whenReady: () => ({ then() {} }), on() {} }, BrowserWindow: {},
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) } };
  const mocks = { electron, ws: class {}, 'electron-store': class { constructor(options) { if(!storeName){storeName=options.name;this.data=persisted;}else this.data=new Map(); }
    get store(){return Object.fromEntries(this.data);}
    set store(value){this.data.clear();for(const [key,v] of Object.entries(value))this.data.set(key,v);}
    get(key, fallback) { return this.data.has(key) ? this.data.get(key) : fallback; }
    set(key, value) { this.data.set(key, value); } },
    './celebration-service':{createCelebrations:()=>({cleanup:async()=>{},state:()=>({})})},
    './operational-store':{createOperationalStore:options=>(localStore=require('./operational-store').createOperationalStore(options))},
    './binance-demo': { createFuturesClient: options => { clientOptions = options; return { snapshot: async () => ({}) }; } },
    './demo-orders': { createDemoOrders: () => engine },
    './demo-protection': { createDemoProtection: () => ({}) } };
  const processMock = { platform: 'win32', env: { FUTURASIGNALS_ENVIRONMENT: environment,
    FUTURASIGNALS_DEMO_API_KEY: 'dummy', FUTURASIGNALS_DEMO_API_SECRET: 'dummy-secret',
    FUTURASIGNALS_REAL_API_KEY: 'real-dummy', FUTURASIGNALS_REAL_API_SECRET: 'real-dummy-secret' } };
  Object.assign(electron, windowOptions);
  const context = {
    require: name => mocks[name] || require(name), __dirname, process: processMock, setTimeout, clearTimeout, setImmediate
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8'), context);
  const url = packaged || environment === 'REAL' ? pathToFileURL(path.join(__dirname, 'src', 'build', 'index.html')).href : 'http://localhost:3000/';
  const event = (address = url, subframe = false) => {
    const frame = { url: address };
    return { senderFrame: frame, sender: { mainFrame: subframe ? {} : frame } };
  };
  return { handlers, calls, event, url, clientOptions, processMock, persisted, localStore, storeName, createWindow: context.createWindow };
}

test('renderer failure reloads once, then asks instead of looping or submitting orders', async () => {
  const { EventEmitter } = require('node:events');
  let win, loads = 0, prompts = 0;
  class Window extends EventEmitter {
    constructor() { super(); win = this; this.webContents = new EventEmitter(); this.webContents.setWindowOpenHandler = () => {}; }
    isDestroyed() { return false; }
    async loadURL() { loads++; }
  }
  const f = setup(true, 'DEMO', { BrowserWindow: Window, dialog: { showMessageBox: async () => { prompts++; return { response: 0 }; } } });
  f.createWindow();
  assert.equal(loads, 1);
  win.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(loads, 2);
  assert.equal(prompts, 0);
  win.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(prompts, 1);
  assert.equal(loads, 3);
  assert.equal(f.calls.length, 0);
});
test('IPC rejects foreign origins and subframes for every trading operation', async () => {
  const f = setup();
  for (const [channel,handler] of f.handlers) {
    if(channel.startsWith('futura-icons:')||channel.startsWith('futura-news:')||channel.startsWith('futura-backtest:')||channel.startsWith('futura-information:')||channel.startsWith('futura-telegram:')||channel.startsWith('futura-email:')||channel.startsWith('futura-celebrations:')){await assert.rejects(handler(f.event('https://example.com/'),{}),/Origen/);await assert.rejects(handler(f.event(f.url,true),{}),/Origen/);continue;}
    assert.equal((await handler(f.event('https://example.com/'), {})).ok, false);
    assert.equal((await handler(f.event(f.url, true), {})).ok, false);
  }
  assert.equal(f.calls.length, 0);
});
test('development and packaged HashRouter URLs reach only advertised handlers', async () => {
  for (const packaged of [false, true]) {
    const f = setup(packaged);
    const result = await f.handlers.get('binance-demo:protect')(f.event(f.url + '#/binance-demo'), { symbol: 'BTCUSDT' });
    assert.equal(result.ok, true);
    assert.equal(f.calls[0].name, 'protect');
  }
});
test('account fingerprint binds only after authentication and refuses a changed key', () => {
  const f = setup();
  f.clientOptions.credentials();
  assert.equal(f.persisted.has('keyFingerprint'), false);
  f.clientOptions.onAuthenticated();
  assert.notEqual(f.persisted.get('keyFingerprint'), 'dummy');
  f.processMock.env.FUTURASIGNALS_DEMO_API_KEY = 'other-key';
  assert.throws(() => f.clientOptions.credentials(), /clave DEMO cambió/);
});
test('preload exposes no arbitrary channel, signing function or credentials', async () => {
  let bridge; const calls = [];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8'), {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, value) => { if(name==='binanceDemo')bridge = value; } },
      ipcRenderer: { invoke: async (...args) => { calls.push(args); } } })
  });
  assert.deepEqual(Object.keys(bridge).sort(), ['activateGrid', 'automaticArm', 'automaticPulse', 'automaticSignal', 'automaticState', 'automaticStop', 'automaticUpdate', 'cancelChartOrder', 'cancelDca', 'capitalPulse', 'capitalSave', 'capitalState', 'closedHistory', 'config', 'configureDefense', 'controlGrid', 'credentialStatus', 'defenseState', 'diagnose', 'executeManual', 'executions', 'gridState', 'monitor', 'moveProtection', 'onAccountChanged', 'onGridChanged', 'onMarkPrice', 'onOrderPlan', 'openOrders', 'preview', 'previewDca', 'previewGrid', 'previewStrategy', 'protect', 'reconcile', 'releasePair', 'reviewClosures', 'saveCredentials', 'saveDca', 'simulationRisk', 'snapshot', 'spotSave', 'spotSearch', 'spotState', 'stopTrailing', 'strategyState', 'submit', 'submitStrategy', 'symbolSettings', 'userStreamState']);
  await bridge.submit({ symbol: 'BTCUSDT' });
  assert.equal(calls[0][0], 'binance-demo:submit');
});
test('desktop package includes all runtime modules', () => {
  const files = require('./package.json').build.files;
  for (const name of ['main.js', 'preload.js', 'binance-demo.js', 'futures-environment.js', 'futures-trailing.js', 'futures-price-feed.js', 'demo-orders.js', 'demo-risk.js', 'demo-diagnostics.js', 'demo-protection.js']) {
    assert.ok(files.includes(name));
    assert.ok(fs.existsSync(path.join(__dirname, name)));
  }
});

test('preload delivers normalized WebSocket account and order updates and unsubscribes', () => {
  let bridge, listener; const removed=[];
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'preload.js'),'utf8'), {
    require:()=>({contextBridge:{exposeInMainWorld:(name,value)=>{if(name==='binanceDemo')bridge=value;}},ipcRenderer:{
      on:(channel,fn)=>{assert.equal(channel,'binance-demo:accountChanged');listener=fn;},
      removeListener:(...args)=>removed.push(args)
    }})
  });
  const events=[],unsubscribe=bridge.onAccountChanged(event=>events.push(event));
  const delta=require('./futures-account-events').normalizeAccountEvent({e:'ORDER_TRADE_UPDATE',E:1000,T:999,o:{s:'BTCUSDT',i:1,c:'grid-1',S:'BUY',ps:'BOTH',X:'FILLED',q:'1',p:'100',z:'1',ap:'100',o:'LIMIT'}});
  listener({}, {environment:'REAL',state:'LIVE',symbol:'BTCUSDT',eventType:'ORDER_TRADE_UPDATE',sequence:2,delta,secret:'must not reach renderer'});
  assert.equal(events[0].symbol,'BTCUSDT');assert.equal(events[0].eventType,'ORDER_TRADE_UPDATE');
  assert.deepEqual(events[0].delta,delta);assert.equal(events[0].secret,undefined);
  unsubscribe();assert.deepEqual(removed,[['binance-demo:accountChanged',listener]]);
});
test('REAL uses its own journal and credentials and never accepts dev-server IPC', async () => {
  const f = setup(false, 'REAL');
  assert.equal(f.storeName, 'real-order-journal');
  assert.equal(f.clientOptions.environment, 'REAL');
  assert.equal(f.clientOptions.credentials().apiKey, 'real-dummy');
  const config = await f.handlers.get('binance-demo:config')(f.event());
  assert.equal(config.data.environment, 'REAL');
  assert.equal(Object.keys(config.data).length, 1);
  for (const [channel,handler] of f.handlers) {
    if(channel.startsWith('futura-icons:')||channel.startsWith('futura-news:')||channel.startsWith('futura-backtest:')||channel.startsWith('futura-information:')||channel.startsWith('futura-telegram:')||channel.startsWith('futura-email:')||channel.startsWith('futura-celebrations:')){await assert.rejects(handler(f.event('https://example.com/'),{}),/Origen/);await assert.rejects(handler(f.event(f.url,true),{}),/Origen/);continue;}
    assert.equal((await handler(f.event('http://localhost:3000/'), {})).ok, false);
  }
  delete f.processMock.env.FUTURASIGNALS_REAL_API_KEY;
  assert.equal(f.clientOptions.credentials().apiKey, undefined, 'does not fall back to DEMO key');
});
test('DEMO remains isolated when real keys are present', () => {
  const f = setup();
  assert.equal(f.storeName, 'demo-order-journal');
  assert.equal(f.clientOptions.environment, 'DEMO');
  assert.equal(f.clientOptions.credentials().apiKey, 'dummy');
});

test('review from previous credential revision cannot submit', async () => {
 const f=setup(true,'REAL'); f.localStore.set('credentialRevision',2);
 const result=await f.handlers.get('binance-demo:submit')(f.event(),{expectedCredentialRevision:1});
 assert.equal(result.ok,false); assert.match(result.error,/claves cambiaron/); assert.equal(f.calls.length,0);
});
