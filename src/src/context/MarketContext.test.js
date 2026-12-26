import React, { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MarketProvider, useMarket } from './MarketContext';
import binance from '../services/binanceService';
import alertSound from '../services/alertSound';

jest.mock('../services/alertSound', () => ({ __esModule: true, SOUND_OPTIONS: jest.requireActual('../services/alertSound').SOUND_OPTIONS, default: { unlock: jest.fn(), play: jest.fn(), announce:jest.fn() } }));

jest.mock('../services/binanceService', () => ({
  getActiveUsdtPerpetuals: jest.fn(),
  getReferencePrice: jest.fn(),
  getAlertWindow: jest.fn(),
  connect: jest.fn(),
  disconnect: jest.fn()
}));

let root;
let host;
let state;
let receive;
let connectionStatus;
const tick = (price, symbol = 'BTCUSDT', volume24h = 1000000) =>
  ({ symbol, price, volume24h, change24h: 2, timestamp: Date.now() });
function Probe() { state = useMarket(); return null; }
async function mount() {
  await act(async () => { root.render(<StrictMode><MarketProvider><Probe /></MarketProvider></StrictMode>); });
}
async function send(price, symbol, volume) {
  await act(async () => {
    receive(tick(price, symbol, volume));
    connectionStatus('connected');
    jest.advanceTimersByTime(1000);
  });
}

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers('modern');
  jest.setSystemTime(new Date('2026-09-18T12:00:00Z'));
  localStorage.clear();
  localStorage.setItem('fs-settings',JSON.stringify({voiceEnabled:false}));
  jest.clearAllMocks();
  binance.getActiveUsdtPerpetuals.mockResolvedValue(['BTCUSDT', 'ETHUSDT']);
  binance.getReferencePrice.mockResolvedValue(100);
  binance.getAlertWindow.mockResolvedValue([]);
  binance.connect.mockImplementation((onTick, onStatus) => { receive = onTick; connectionStatus = onStatus; });
  alertSound.unlock.mockResolvedValue(undefined);
  alertSound.play.mockResolvedValue(undefined);
  alertSound.announce.mockResolvedValue(undefined);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  jest.useRealTimers();
});

test('late canceled initialization cannot replace the active feed in StrictMode', async () => {
  let resolveOld;
  const oldRequest = new Promise(resolve => { resolveOld = resolve; });
  binance.getActiveUsdtPerpetuals.mockReturnValueOnce(oldRequest)
    .mockResolvedValueOnce(['BTCUSDT', 'ETHUSDT']);
  await mount();
  expect(binance.connect).toHaveBeenCalledTimes(1);
  await act(async () => { resolveOld(['OLDUSDT']); });
  expect(binance.connect).toHaveBeenCalledTimes(1);
  await send(100);
  expect(state.market.BTCUSDT.price).toBe(100);
  expect(state.history.BTCUSDT).toEqual(expect.objectContaining({ h1: 100, h4: 100, h12: 100 }));
});

test('alerts cross the configured threshold, stay in memory, and stop when scanning stops', async () => {
  await mount();
  await send(100);
  await act(async () => { state.start(); });
  await send(104);
  expect(state.alerts).toHaveLength(0);
  await send(106);
  expect(state.alerts).toHaveLength(1);
  expect(state.alerts[0]).toEqual(expect.objectContaining({ type: 'SHORT', change: 6, symbol: 'BTCUSDT' }));
  await send(99);
  expect(state.alerts).toHaveLength(2);
  expect(state.alerts[0].type).toBe('LONG');
  expect(localStorage.getItem('fs-alerts')).toBeNull();
  expect(alertSound.play).toHaveBeenNthCalledWith(1, 'descenso', 70);
  expect(alertSound.play).toHaveBeenNthCalledWith(2, 'ascenso', 70);
  await act(async () => { state.stop(); });
  await send(120);
  expect(state.alerts).toHaveLength(2);
});

test('opening a new session starts empty and stopped even with stored alerts', async () => {
  localStorage.setItem('fs-alerts', JSON.stringify([{ id: 'old', symbol: 'BTCUSDT' }]));
  await mount();
  expect(state.alerts).toEqual([]);
  expect(state.scanning).toBe(false);
  await send(100);
  await send(110);
  expect(state.alerts).toEqual([]);
  await act(async () => { state.start(); });
  await send(120);
  expect(state.alerts).toHaveLength(1);
  await act(async () => { root.render(null); });
  await mount();
  expect(state.alerts).toEqual([]);
  expect(state.scanning).toBe(false);
});

test('changing sounds preserves the scan baseline and routes each alert to its selected sound', async () => {
  await mount();
  await send(100);
  await act(async () => { state.start(); state.setSettings({ ...state.settings, shortSound: 'radar', longSound: 'grave', soundVolume: 40 }); });
  await send(106);
  expect(state.alerts).toHaveLength(1);
  expect(alertSound.play).toHaveBeenLastCalledWith('radar', 40);
  await send(99);
  expect(alertSound.play).toHaveBeenLastCalledWith('grave', 40);
});

test('muting audio keeps visual alerts working', async () => {
  await mount();
  await send(100);
  await act(async () => { state.start(); state.setSettings({ ...state.settings, soundEnabled: false }); });
  await send(106);
  expect(state.alerts).toHaveLength(1);
  expect(alertSound.play).not.toHaveBeenCalled();
});

test('each saved alert uses its own sound and volume, editing audio keeps reference', async () => {
  await mount(); await send(100);
  await act(async () => {
    state.saveProfile({ ...state.settings, shortSound: 'radar', soundVolume: 25 }, 'legacy');
    state.saveProfile({ ...state.settings, shortSound: 'grave', soundVolume: 80 });
    state.start();
  });
  await send(106);
  expect(alertSound.play).toHaveBeenCalledWith('radar', 25);
  expect(alertSound.play).toHaveBeenCalledWith('grave', 80);
  const second = state.profiles.find(p => p.id !== 'legacy');
  await act(async () => state.saveProfile({ ...second, soundEnabled: false }, second.id));
  alertSound.play.mockClear();
  await send(112);
  expect(state.alerts).toHaveLength(4);
  expect(alertSound.play).toHaveBeenCalledTimes(1);
  expect(alertSound.play).toHaveBeenCalledWith('radar', 25);
  await act(async () => { root.render(null); }); await mount();
  expect(state.profiles.find(p => p.id === second.id).soundEnabled).toBe(false);
  expect(state.profiles[0].shortSound).toBe('radar');
});

test('saved profiles have independent baselines, OFF suppresses signals, delete survives restart', async () => {
  await mount();
  await act(async () => {
    state.saveProfile({ ...state.settings, threshold: 3, direction: 'UP' }, 'legacy');
    state.saveProfile({ ...state.settings, threshold: 5, direction: 'DOWN' });
  });
  const down = state.profiles.find(p => p.id !== 'legacy');
  await send(100); await act(async () => state.start());
  await send(104); expect(state.alerts[0].profileId).toBe('legacy');
  await send(94); expect(state.alerts[0].profileId).toBe(down.id);
  await act(async () => state.toggleProfile(down.id));
  const count = state.alerts.length;
  await send(80); expect(state.alerts).toHaveLength(count);
  expect(state.isAlertEnabled(state.alerts[0])).toBe(false);
  await act(async () => { state.deleteProfile(down.id); root.render(null); });
  await mount(); expect(state.profiles).toHaveLength(1); expect(state.scanning).toBe(false);
});

test('robot voice is the default and says only actual side and pair; muting remains effective',async()=>{
 localStorage.clear();await mount();await send(100);await act(async()=>state.start());await send(106);
 expect(alertSound.announce).toHaveBeenLastCalledWith('SHORT','BTCUSDT',70,'male');expect(alertSound.play).not.toHaveBeenCalled();
 await send(99);expect(alertSound.announce).toHaveBeenLastCalledWith('LONG','BTCUSDT',70,'male');
 await act(async()=>state.setSettings({...state.settings,soundEnabled:false}));alertSound.announce.mockClear();await send(110);expect(alertSound.announce).not.toHaveBeenCalled();
});

test('playback failures are visible and never discard the alert', async () => {
  await mount();
  await send(100);
  await act(async () => { state.start(); });
  alertSound.play.mockRejectedValueOnce(new Error('Audio bloqueado'));
  await send(106);
  expect(state.alerts).toHaveLength(1);
  expect(state.audioStatus).toBe('error');
  expect(state.audioError).toBe('Audio bloqueado');
});

test('changed settings apply to the existing stream without reconnecting', async () => {
  await mount();
  await send(100);
  await act(async () => { state.start(); state.setSettings({ ...state.settings, threshold: 1, whitelist: ' ethusdt ', minVolume: 500 }); });
  await send(100, 'ETHUSDT');
  await send(100, 'BTCUSDT', 100);
  await send(102, 'ETHUSDT', 100);
  expect(state.alerts).toHaveLength(1);
  await send(102, 'ETHUSDT', 1000);
  expect(state.alerts).toHaveLength(1);
  expect(state.alerts[0].symbol).toBe('ETHUSDT');
  expect(binance.connect).toHaveBeenCalledTimes(1);
});

test('expired windows and reconnections reset the reference instead of generating stale alerts', async () => {
  await mount();
  await send(100);
  await act(async () => { state.start(); jest.advanceTimersByTime(31 * 60000); });
  await send(120);
  expect(state.alerts).toHaveLength(0);
  await act(async () => { connectionStatus('stale'); });
  await send(150);
  expect(state.alerts).toHaveLength(0);
  await send(160);
  expect(state.alerts).toHaveLength(1);
});

test('scanning cannot start before data; symbols outside the active universe are ignored', async () => {
  await mount();
  await act(async () => { state.start(); receive(tick(100, 'OTHERUSDT')); jest.advanceTimersByTime(1000); });
  expect(state.scanning).toBe(false);
  expect(state.market).toEqual({});
});

test('a historical rate limit pauses history requests without stopping live alerts', async () => {
  const error = Object.assign(new Error('Rate limited'), { retryAfterMs: 120000 });
  binance.getReferencePrice.mockRejectedValue(error);
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await mount();
    await send(100);
    await act(async () => { state.start(); });
    await send(106);
    expect(state.status).toBe('connected');
    expect(state.alerts).toHaveLength(1);
    expect(state.historyStatus).toBe('limited');
    const requests = binance.getReferencePrice.mock.calls.length;
    await act(async () => { jest.advanceTimersByTime(60000); });
    expect(binance.getReferencePrice).toHaveBeenCalledTimes(requests);
  } finally { warning.mockRestore(); }
});

test('generated candidate is persisted OFF, reserves pair and cannot be duplicated or silently edited',async()=>{
 await mount();let id;
 const c={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,moveMin:1,minVolume:1000,orders:3,step:1,factor:1.2,budget:50,leverage:2,tp:0,sl:5,trailing:.65,callback:.1,maxHours:12};
 await act(async()=>{id=state.createCandidateAlert(c,'research');});
 const saved=JSON.parse(localStorage.getItem('fs-alert-profiles-v1')).find(p=>p.id===id);
 expect(saved.enabled).toBe(false);expect(saved.strategy.budget.amount).toBe('50');expect(state.isAlertEnabled({profileId:'legacy',symbol:'BTCUSDT'})).toBe(false);
 expect(()=>state.createCandidateAlert(c,'research')).toThrow(/Ya existe/);
 await act(async()=>state.saveProfile({...saved,threshold:99},id));expect(state.profiles.find(p=>p.id===id).threshold).toBe(1);
 await act(async()=>state.deleteProfile(id));expect(state.isAlertEnabled({profileId:'legacy',symbol:'BTCUSDT'})).toBe(true);
});

test('exclusive budget edits persist while signal, original research and old fixed budgets stay unchanged',async()=>{
 await mount();const c={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,moveMin:1,minVolume:1000,orders:3,step:1,factor:1.2,budget:50,capital:1000,leverage:2,tp:0,sl:5,trailing:.65,callback:.1};let id;
 await act(async()=>{id=state.createCandidateAlert(c,'r');});const before=state.profiles.find(p=>p.id===id);expect(before.strategy.budget).toEqual({unit:'USDT',amount:'50'});
 await act(async()=>state.saveProfile({...before,threshold:99,research:{config:{budget:999}},strategy:{...before.strategy,leverage:125,budget:{unit:'PERCENT',amount:'10'}}},id));
 const saved=JSON.parse(localStorage.getItem('fs-alert-profiles-v1')).find(p=>p.id===id);expect(saved.strategy.budget).toEqual({unit:'PERCENT',amount:'10'});expect(saved.strategy.leverage).toBe(2);expect(saved.research.config.budget).toBe(50);expect(saved.threshold).toBe(1);
 await act(async()=>root.render(null));await mount();expect(state.profiles.find(p=>p.id===id).strategy.budget).toEqual({unit:'PERCENT',amount:'10'});
});
test('REAL Momentum starts off and reserves before reversal, then reports a LONG on an upswing',async()=>{
 await mount();
 let id;
 await act(async()=>{id=state.saveProfile({...state.profiles[0],entryLogic:'MOMENTUM',threshold:10,windowMinutes:5,maxVolume:15000000});});
 expect(state.profiles.find(p=>p.id===id)).toMatchObject({enabled:false,direction:'UP',rvol:2});
 await send(100);
 await act(async()=>{state.toggleProfile(id);state.start();});
 await send(100);await send(106);await send(111);
 expect(state.alerts.find(a=>a.profileId!==id)).toMatchObject({type:'SHORT',momentumReserved:true});
 expect(state.alerts.find(a=>a.profileId===id)).toMatchObject({type:'LONG',momentum:true});
});
test('Scanner loads the selected day from real reference provider independently from hourly data',async()=>{
 await mount();await send(100);
 binance.getReferencePrice.mockImplementation(async(_symbol,h)=>h===96?80:100);
 await act(async()=>state.setDayHours(96));
 expect(state.history.BTCUSDT.h96).toBe(80);
 expect(state.history.BTCUSDT.h1).toBe(100);
});
