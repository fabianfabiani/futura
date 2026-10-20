import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import binance from '../services/binanceService';
import alertSound from '../services/alertSound';
import { loadHistoryCache, readSymbolHistory } from '../services/historyCache';

import { PROFILE_KEY, signalSettings, scanRule, soundSettings } from '../services/alertProfiles';

const C = createContext(null);
const DEFAULT = { threshold: 5, windowMinutes: 30, minPrice: 0, minVolume: 0, whitelist: '',
  soundEnabled: true, longSound: 'ascenso', shortSound: 'descenso', soundVolume: 70 };

export function MarketProvider({ children }) {
  const [settings, setSettingsState] = useState(() => {
    try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem('fs-settings') || '{}') }; }
    catch { return DEFAULT; }
  });
  const settingsRef = useRef(settings);
  const [profiles, setProfilesState] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(PROFILE_KEY)); return Array.isArray(saved) ? saved.map(p => ({ ...p, ...signalSettings(p), ...soundSettings({ ...settings, ...p }) })) : null; } catch { return null; }
  });
  const profilesRef = useRef(profiles);
  const currentProfiles = () => profilesRef.current ?? [{ ...signalSettings(settingsRef.current), ...soundSettings(settingsRef.current), id: 'legacy', name: 'Alerta 1', enabled: true }];
  const setProfiles = value => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(value));
    const previous = currentProfiles();
    const signature = p => p ? JSON.stringify({ ...signalSettings(p), enabled: p.enabled }) : null;
    for (const key of refs.current.keys()) {
      const id = key.slice(0, key.indexOf(':'));
      if (signature(previous.find(p => p.id === id)) !== signature(value.find(p => p.id === id))) refs.current.delete(key);
    }
    profilesRef.current = value; setProfilesState(value);
  };
  const saveProfile = (value, id) => {
    const rule = { ...signalSettings(value), ...soundSettings(value) }, previous = currentProfiles();
    const existing = previous.find(p => p.id === id);
    const number = Math.max(Number(localStorage.getItem('fs-alert-sequence') || 1), ...previous.map(p => Number(p.name.replace(/[^0-9]/g, '')) || 0)) + 1;
    const next = existing ? previous.map(p => p.id === id ? { ...p, ...rule } : p) : [...previous, { ...rule, id: Date.now() + '-' + Math.random(), name: 'Alerta ' + number, enabled: true }];
    setProfiles(next); if (!existing) localStorage.setItem('fs-alert-sequence', String(number));
    return existing?.id || next[next.length - 1].id;
  };
  const toggleProfile = id => setProfiles(currentProfiles().map(p => p.id === id ? { ...p, enabled: !p.enabled } : p));
  const deleteProfile = id => setProfiles(currentProfiles().filter(p => p.id !== id));
  const isAlertEnabled = alert => currentProfiles().some(p => p.enabled && p.id === (alert.profileId || 'legacy'));

  const [market, setMarket] = useState({});
  const marketRef = useRef({});
  const [status, setStatus] = useState('connecting');
  const [scanning, setScanning] = useState(false);
  const scanRef = useRef(false);
  const refs = useRef(new Map());
  const activeSymbols = useRef(new Set());
  const [alerts, setAlerts] = useState([]);
  const [history, setHistory] = useState(loadHistoryCache);
  const [historyStatus, setHistoryStatus] = useState('loading');
  const [historyRetryAt, setHistoryRetryAt] = useState(0);
  const [historyProgress, setHistoryProgress] = useState({ done: 0, total: 0 });
  const retryHistoryRef = useRef(() => {});
  const [audioStatus, setAudioStatus] = useState('pending');
  const [audioError, setAudioError] = useState('');
  const lastTick = useRef(0);
  const [lastUpdate, setLastUpdate] = useState(0);

  const setSettings = value => {
    const changedSignal = ['threshold', 'windowMinutes', 'minPrice', 'minVolume', 'whitelist']
      .some(key => value[key] !== settingsRef.current[key]);
    settingsRef.current = value;
    setSettingsState(value);
    localStorage.setItem('fs-settings', JSON.stringify(value));
    if (changedSignal) refs.current.clear();
  };

  const enableAudio = async () => {
    try { await alertSound.unlock(); setAudioStatus('ready'); setAudioError(''); }
    catch (error) { setAudioStatus('error'); setAudioError(error.message); }
  };
  const testSound = async (type, draft) => {
    const s = soundSettings(draft || settingsRef.current);
    setAudioStatus('testing');
    setAudioError('');
    try {
      if(s.voiceEnabled)await alertSound.announce(type,'BRUSDT',s.soundVolume??70);
      else await alertSound.play(type === 'LONG' ? s.longSound || 'ascenso' : s.shortSound || 'descenso', s.soundVolume ?? 70);
      setAudioStatus('ready');
      return true;
    } catch (error) {
      setAudioStatus('error'); setAudioError(error.message);
      return false;
    }
  };

  useEffect(() => {
    let live = true;
    let retryTimer;
    let historyTimer;
    let historyBusy = false;
    const controller = new AbortController();
    const soundReady = () => { if (live) { setAudioStatus('ready'); setAudioError(''); } };
    const soundFailed = error => { if (live) { setAudioStatus('error'); setAudioError(error.message); } };
    const process = tick => {
      if (!scanRef.current || !activeSymbols.current.has(tick.symbol)) return;
      const now = Date.now();
      const generated = [];
      for (const rule of currentProfiles()) {
        const key = rule.id + ':' + tick.symbol;
        const result = scanRule(rule, tick, refs.current.get(key), now);
        if (result.reference) refs.current.set(key, result.reference); else refs.current.delete(key);
        if (result.change === undefined) continue;
        const type = result.change > 0 ? 'SHORT' : 'LONG';
        generated.push({ id: key + '-' + now, profileId: rule.id, profileName: rule.name, type,
          direction: result.change > 0 ? 'UP' : 'DOWN', symbol: tick.symbol, change: result.change,
          volume24h: tick.volume24h, price: tick.price, timestamp: now, sound: soundSettings(rule) });
      }
      if (!generated.length) return;
      setAlerts(old => [...generated, ...old].slice(0, 1000));
      for (const alert of generated) {
        const s = alert.sound;
        if (!s.soundEnabled || s.soundVolume <= 0) continue;
        (s.voiceEnabled?alertSound.announce(alert.type,alert.symbol,s.soundVolume):alertSound.play(alert.type === 'LONG' ? s.longSound : s.shortSound, s.soundVolume))
          .then(soundReady).catch(soundFailed);
      }
    };

    const refreshHistory = async () => {
      if (!live || historyBusy) return;
      historyBusy = true;
      setHistoryStatus('loading');
      setHistoryRetryAt(0);
      const symbols = [...activeSymbols.current].sort((a, b) =>
        Math.abs(marketRef.current[b]?.change24h || 0) - Math.abs(marketRef.current[a]?.change24h || 0));
      let index = 0;
      let completed = 0;
      setHistoryProgress({ done: 0, total: symbols.length });
      let failed = false;
      let retryAfterMs = 0;
      const worker = async () => {
        while (live && !retryAfterMs && index < symbols.length) {
          const symbol = symbols[index++];
          try {
            const [h1, h4, h12] = await Promise.all([1, 4, 12].map(hours =>
              binance.getReferencePrice(symbol, hours, controller.signal)));
            if (!live) return;
            const cached = readSymbolHistory(symbol);
            setHistory(old => ({ ...old, [symbol]: { h1, h4, h12, at: cached.at || Date.now(), times: cached.times } }));
          } catch (error) {
            if (live && !failed) console.warn('No se pudo cargar el historial de ' + symbol, error);
            failed = true;
            retryAfterMs = Math.max(retryAfterMs, error.retryAfterMs || 0);
          }
          completed++;
          if (live) setHistoryProgress({ done: completed, total: symbols.length });
          // Pace public REST requests; publish each result as it arrives.
          if (live) await new Promise(resolve => setTimeout(resolve, 250));
        }
      };
      await Promise.all(Array.from({ length: 3 }, worker));
      historyBusy = false;
      if (!live) return;
      setHistoryStatus(retryAfterMs ? 'limited' : failed ? 'partial' : 'ready');
      const delay = retryAfterMs ? Math.max(1000, retryAfterMs + 1000) : failed ? 30000 : 60000;
      if (retryAfterMs) setHistoryRetryAt(Date.now() + delay);
      historyTimer = setTimeout(refreshHistory, delay);
    };
    retryHistoryRef.current = () => {
      if (historyBusy) return;
      clearTimeout(historyTimer);
      refreshHistory();
    };

    const initialize = async () => {
      try {
        const symbols = activeSymbols.current.size ? [...activeSymbols.current]
          : await binance.getActiveUsdtPerpetuals(controller.signal);
        // StrictMode/unmount may cancel an earlier request before it resolves.
        if (!live) return;
        activeSymbols.current = new Set(symbols);
        localStorage.setItem('fs-active-symbols', JSON.stringify({ symbols, at: Date.now() }));
        binance.connect(tick => {
          if (!live || !activeSymbols.current.has(tick.symbol)) return false;
          marketRef.current[tick.symbol] = tick;
          lastTick.current = tick.timestamp;
          process(tick);
          return true;
        }, value => {
          if (!live) return;
          setStatus(value);
          // A data gap must not produce an alert against an old baseline.
          if (value !== 'connected' && value !== 'waiting') refs.current.clear();
        });
        refreshHistory();
      } catch (error) {
        if (!live) return;
        console.error(error);
        setStatus(error.retryAfterMs ? 'limited' : 'error');
        retryTimer = setTimeout(initialize, Math.max(10000, error.retryAfterMs || 0));
      }
    };
    initialize();
    const publishTimer = setInterval(() => {
      setMarket({ ...marketRef.current });
      setLastUpdate(lastTick.current);
    }, 1000);
    return () => {
      live = false;
      controller.abort();
      clearTimeout(retryTimer);
      clearTimeout(historyTimer);
      clearInterval(publishTimer);
      binance.disconnect();
      retryHistoryRef.current = () => {};
    };
  }, []);

  useEffect(() => { localStorage.removeItem('fs-alerts'); }, []);

  const start = () => {
    if (currentProfiles().some(p => p.enabled && p.soundEnabled && p.soundVolume > 0)) enableAudio();
    if (status !== 'connected' || !lastTick.current || Date.now() - lastTick.current > 15000) return;
    refs.current.clear();
    for (const tick of Object.values(marketRef.current)) {
      for (const rule of currentProfiles().filter(p => p.enabled)) refs.current.set(rule.id + ':' + tick.symbol, { price: tick.price, startedAt: Date.now() });
    }
    scanRef.current = true;
    setScanning(true);
  };
  const stop = () => {
    scanRef.current = false;
    setScanning(false);
    refs.current.clear();
  };

  return <C.Provider value={{ profiles: profiles ?? currentProfiles(), saveProfile, toggleProfile, deleteProfile, isAlertEnabled, settings, setSettings, market, status, scanning, start, stop,
    alerts, setAlerts, history, historyStatus, historyRetryAt, historyProgress,
    retryHistory: () => retryHistoryRef.current(), audioStatus, audioError, enableAudio, testSound, lastUpdate }}>{children}</C.Provider>;
}

export const useMarket = () => useContext(C);
