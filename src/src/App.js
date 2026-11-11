import React, { useMemo, useState } from 'react';
import { HashRouter, useLocation, Navigate, Route, Routes } from 'react-router-dom';
import { createTheme, CssBaseline, ThemeProvider } from '@mui/material';
import {AutomaticTradingProvider} from './context/AutomaticTradingContext';

import {NewsProvider} from './context/NewsContext';
import Navigation from './components/Navigation';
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
  const real = settings.mode === 'REAL';
  const theme = useMemo(() => createTheme({
    palette: { mode: 'dark', background: { default: '#0b0f14', paper: '#151b23' },
      primary: { main: real ? '#57c7b1' : '#f0b90b' }, success: { main: '#0ecb81' }, error: { main: '#f6465d' }, info: { main: '#29b6f6' } },
    shape: { borderRadius: 8 }, typography: { fontFamily: 'Inter, Segoe UI, Roboto, Arial, sans-serif' }
  }), [real]);
  return <ThemeProvider theme={theme}><CssBaseline /><HashRouter><NewsProvider><Navigation />
    <PersistentConfiguration/><main style={{ padding: '3px 12px 12px' }}><Routes>
      <Route path="/" element={real ? <RealWorkspace /> : <Trading />} />
      <Route path="/missed-alerts" element={<MissedAlerts />} />
      <Route path="/statistics" element={<Statistics />} />
      <Route path="/alerts" element={<Alerts />} />
      <Route path="/help" element={<Help />} />
      <Route path="/backtesting" element={<Backtesting />} />
      <Route path="/alert-settings" element={<Settings />} />
      <Route path="/operation-settings" element={null} />
      <Route path="/binance-demo" element={<Navigate to="/" replace />} />
      <Route path="/volatility" element={<Volatility />} />
      <Route path="/settings" element={<Navigate to="/alert-settings" replace />} />
    </Routes></main>
  </NewsProvider></HashRouter></ThemeProvider>;
}
export default function App() {
  return <MarketProvider><TradingProvider><RealAccountProvider><AutomaticTradingProvider><Workspace /></AutomaticTradingProvider></RealAccountProvider></TradingProvider></MarketProvider>;
}
