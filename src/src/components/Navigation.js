import {RadarBadge} from './RadarBridge';
import ScannerStatus from './ScannerStatus';
import {VolatilityLights} from './VolatilityWatch';
import RealAutomaticButton from './RealAutomaticButton';
import VoiceBox from './VoiceBox';
import ScanButton from './ScanButton';
import {useAutomaticTrading} from '../context/AutomaticTradingContext';
import React,{useEffect,useRef} from 'react';
import { NavLink } from 'react-router-dom';
import { AppBar, Toolbar, Button, Box, Typography, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useMarket } from '../context/MarketContext';
import { useTrading } from '../context/TradingContext';
export default function Navigation() {
  const header=useRef(null);useEffect(()=>{const update=()=>document.documentElement.style.setProperty('--futura-nav-height',(header.current?.getBoundingClientRect().height||0)+'px');update();const observer=typeof ResizeObserver==='function'?new ResizeObserver(update):null;if(header.current)observer?.observe(header.current);return()=>observer?.disconnect();},[]);
  const automatic=useAutomaticTrading();
  const { settings, setSettings } = useTrading();
  const { scanning, status, start, stop } = useMarket();
  return <AppBar ref={header} position="sticky" elevation={0} sx={{ bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider' }}>
    {window.futuraInformation&&<Box sx={{height:30,display:'flex',alignItems:'center',px:2,pr:'140px',WebkitAppRegion:'drag'}}><Typography variant="caption">FuturaSignals</Typography></Box>}<Toolbar variant="dense" sx={{ flexWrap: 'wrap', gap: 1, py: .5 }}>
      <Typography sx={{ mr: 1, color: 'primary.main', fontWeight: 800 }}>FuturaSignals</Typography>
      <Box component="nav" aria-label="Secciones" sx={{ display: 'flex', gap: .5, flexGrow: 0, flexWrap: 'wrap' }}>
        {[['/', 'Operar'], ['/alerts', 'Alertas'], ['/statistics', 'Estadísticas'], ['/capital', 'Capital'], ['/missed-alerts', 'Alertas no ejecutadas'], ['/alert-settings', 'Config. alertas'], ['/operation-settings', 'Configuración'], ['/backtesting', 'Backtesting'], ['/markets', 'Mercados'], ['/radar', <RadarBadge/>], ['/help', 'Ayuda']].map(([path, label]) =>
          <Button key={path} color="inherit" component={NavLink} end to={path} sx={theme => ({ textTransform: 'none', fontSize: 13,
            '&.active': { bgcolor: alpha(theme.palette.primary.main, .16), color: 'primary.main', boxShadow: `inset 0 -2px ${theme.palette.primary.main}` }
          })}>{label}</Button>)}
      </Box>
      <VoiceBox/><ScannerStatus/><VolatilityLights/>
      <ScanButton scanning={scanning} disabled={!scanning && status !== 'connected'} onClick={scanning ? ()=>{if(settings.mode==='REAL')automatic.stop();stop();} : start}/>
      {settings.mode==='REAL'?<RealAutomaticButton/>:<Box title={!settings.slEnabled?'Activá Stop Loss en Config. operaciones':'Abrir nuevas operaciones por alertas'}>
        <Button size="small" variant={settings.autoByAlerts?'contained':'outlined'} aria-pressed={settings.autoByAlerts} disabled={!settings.autoByAlerts&&!settings.slEnabled}
          onClick={()=>setSettings({...settings,autoByAlerts:!settings.autoByAlerts})}>Automático</Button>
      </Box>}
      <ToggleButtonGroup exclusive size="small" value={settings.mode} aria-label="Modo de operación"
        onChange={(_, mode) => {if(mode){if(settings.mode==='REAL')automatic.stop();setSettings({ ...settings, mode, autoByAlerts: false });}}}>
        <ToggleButton value="SIMULATION" aria-label="Simulación">SIM</ToggleButton><ToggleButton value="REAL">Real</ToggleButton>
      </ToggleButtonGroup>
    </Toolbar>
  </AppBar>;
}
