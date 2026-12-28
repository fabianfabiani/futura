import CelebrationBridge from './components/CelebrationBridge';
import SessionAnnouncements from './components/SessionAnnouncements';
import StartupIntro from './components/StartupIntro';
import BacktestCompletionVoice from './components/BacktestCompletionVoice';
import TelegramBridge from './components/TelegramBridge';
import React, { useMemo, useState } from 'react';
import { HashRouter, useLocation, Navigate, Route, Routes } from 'react-router-dom';
import { createTheme, CssBaseline, ThemeProvider } from '@mui/material';
import {AutomaticTradingProvider} from './context/AutomaticTradingContext';

import {NewsProvider} from './context/NewsContext';
import Navigation from './components/Navigation';
import {VolatilityWatchProvider} from './context/VolatilityWatchContext';
import Capital,{CapitalBridge} from './components/Capital';
import Radar from './components/Radar';
import {RadarBridge} from './components/RadarBridge';
import Markets from './components/Markets';
import {AnnouncementsProvider} from './context/AnnouncementsContext';
import {palette} from './services/appearance';
import {useMarket} from './context/MarketContext';
import Trading from './components/Trading';
import Volatility from './components/Volatility';
import Alerts from './components/Alerts';
import Settings from './components/Settings';
import OperationsSettings from './components/OperationsSettings';
import RealWorkspace from './components/RealWorkspace';
import Help from './components/Help';
import Backtesting from './components/Backtesting';
import Statistics from './components/Statistics';
import MissedAlerts from './components/MissedAlerts';
import { RealAccountProvider } from './context/RealAccountContext';
import { MarketProvider } from './context/MarketContext';
import { TradingProvider, useTrading } from './context/TradingContext';
function PersistentConfiguration(){
 const {pathname}=useLocation();const active=pathname==='/operation-settings';const [visited,setVisited]=useState(active);
 React.useEffect(()=>{if(active)setVisited(true);},[active]);
 return visited||active?<div hidden={!active}><OperationsSettings active={active}/></div>:null;
}
function Workspace() {
  const { settings } = useTrading();
  const real = settings.mode === 'REAL';const {setGlobalAlertVolume}=useMarket();const [preview,setPreview]=useState(null);
  React.useEffect(()=>{setGlobalAlertVolume?.(settings.alertVolume);},[setGlobalAlertVolume,settings.alertVolume]);
  React.useEffect(()=>{const listen=e=>setPreview(e.detail);window.addEventListener('futura-theme-preview',listen);return()=>window.removeEventListener('futura-theme-preview',listen);},[]);
  React.useEffect(()=>{window.futuraInformation?.theme(preview||settings.appearanceTheme||'classic').catch(()=>{});},[preview,settings.appearanceTheme]);
  const theme = useMemo(() => createTheme({
    palette: palette(preview||settings.appearanceTheme||'classic',real),
    shape: { borderRadius: (preview||settings.appearanceTheme)==='terminal'?0:8 }, typography: { fontFamily: (preview||settings.appearanceTheme)==='terminal'?'Consolas, Courier New, monospace':'Inter, Segoe UI, Roboto, Arial, sans-serif' }
  }), [real,preview,settings.appearanceTheme]);
  return <ThemeProvider theme={theme}><CssBaseline /><HashRouter><NewsProvider><AnnouncementsProvider><VolatilityWatchProvider><RadarBridge><TelegramBridge/><CelebrationBridge/><SessionAnnouncements/><BacktestCompletionVoice/><StartupIntro/><CapitalBridge><Navigation />
    <PersistentConfiguration/><main style={{ padding: '3px 12px 12px' }}><Routes>
      <Route path="/" element={real ? <RealWorkspace /> : <Trading />} />
      <Route path="/missed-alerts" element={<MissedAlerts />} />
      <Route path="/statistics" element={<Statistics />} />
      <Route path="/alerts" element={<Alerts />} />
      <Route path="/capital" element={<Capital/>}/>
      <Route path="/radar" element={<Radar/>}/>
      <Route path="/markets" element={<Markets/>}/><Route path="/help" element={<Help />} />
      <Route path="/backtesting" element={<Backtesting />} />
      <Route path="/alert-settings" element={<Settings />} />
      <Route path="/operation-settings" element={null} />
      <Route path="/binance-demo" element={<Navigate to="/" replace />} />
      <Route path="/volatility" element={<Volatility />} />
      <Route path="/settings" element={<Navigate to="/alert-settings" replace />} />
    </Routes></main>
  </CapitalBridge></RadarBridge></VolatilityWatchProvider></AnnouncementsProvider></NewsProvider></HashRouter></ThemeProvider>;
}
export default function App() {
  return <MarketProvider><TradingProvider><RealAccountProvider><AutomaticTradingProvider><Workspace /></AutomaticTradingProvider></RealAccountProvider></TradingProvider></MarketProvider>;
}
