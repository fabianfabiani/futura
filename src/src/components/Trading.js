import {VisualProvider} from './VisualGrid';
import PairLabel from './PairLabel';
import SensitiveAmount,{BalanceEye} from './BalanceVisibility';
import {IconButton,Tooltip,InputAdornment} from '@mui/material';
import { displayPrice } from '../services/displayNumbers';
import TextField from './EditableField';

import {SessionSummary} from './MarketSessions';
import PairMenu,{pairBadge} from './PairMenu';
import React, { useMemo, useState, useEffect, useRef } from 'react';
import {NewsTicker} from './News';
import CandleChart from './CandleChart';
import {AutomaticNotice} from './MissedAlerts';
import ManualTicket from './ManualTicket';
import ActivityPanel from './ActivityPanel';

import ResizeGrip from './ResizeGrip';
import { DEFAULT_LAYOUT, normalizeLayout } from '../services/workspaceLayout';
import {
  Alert, Box, Button, Chip, Divider, Paper, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions,
  ToggleButton, ToggleButtonGroup, Typography
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useMarket } from '../context/MarketContext';
import { useTrading } from '../context/TradingContext';
import useTradingEngine from '../context/useTradingEngine';
import { formatUsdt } from '../services/gridMath';
import { HISTORY_VISIBLE_MS } from '../services/historyCache';
import {simulationFills} from './ExecutionMarkers';

const formatPrice = displayPrice;

export default function Trading({ engine: suppliedEngine, orderPanel }) {
  const { market, history, setDayHours, dayLoading, alerts, status, profiles, postBlocks, settings:alertSettings, updatePair } = useMarket();
  const blockedPairs=[alertSettings?.noAutomatic,...Object.keys(postBlocks||{})].filter(Boolean).join(',');
  const [pairMenu,setPairMenu]=useState(null);
  const trading = useTrading();
  const engine = useTradingEngine(suppliedEngine);
  const real = engine.mode === 'REAL';
  const { settings } = trading;
  const { selectedSymbol, positions, account, capabilities, actions } = engine;
  const setSelectedSymbol = engine.selectSymbol;
  const lastMessage = real ? engine.error : trading.lastMessage;
  const [search, setSearch] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(true);
  const [ticketOpen,setTicketOpen]=useState(true),[activityOpen,setActivityOpen]=useState(true);
  const motion={transition:'grid-template-columns 230ms ease, height 230ms ease, opacity 230ms ease', '@media(prefers-reduced-motion: reduce)':{transition:'none'}};
  const hiddenPanel=open=>({opacity:open?1:0,visibility:open?'visible':'hidden',pointerEvents:open?'auto':'none',transition:'opacity 230ms ease, visibility 230ms', '@media(prefers-reduced-motion: reduce)':{transition:'none'}});
  useEffect(()=>{const reset=()=>setLayout({...DEFAULT_LAYOUT});window.addEventListener('futura-reset-layout',reset);return()=>window.removeEventListener('futura-reset-layout',reset);},[]);
  const [layout, setLayout] = useState(() => { try { return normalizeLayout(JSON.parse(localStorage.getItem('fs-workspace-layout') || '{}')); } catch { return DEFAULT_LAYOUT; } });
  useEffect(() => { try { localStorage.setItem('fs-workspace-layout', JSON.stringify(layout)); } catch {} }, [layout]);
  const panelsRef=useRef(null),[expandedHeight,setExpandedHeight]=useState(0);
  useEffect(()=>{const measure=()=>setExpandedHeight(Math.max(0,window.innerHeight-(panelsRef.current?.getBoundingClientRect().top||0)-20));measure();window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);},[activityOpen,layout.notice]);
  const topHeight=activityOpen?layout.top:Math.max(layout.top,expandedHeight);
  const resize = key => value => setLayout(old => normalizeLayout({ ...old, [key]: value }));
  const panelHeight = () => topHeight;
  const panelGrip = (key, label, min) => <ResizeGrip label={label} value={panelHeight(key)} min={min} max={layout.top} onChange={resize('top')} />;


  const [period, setPeriod] = useState('24');
  useEffect(()=>{setDayHours?.(Number(period)>24?Number(period):0);return ()=>setDayHours?.(0);},[period,setDayHours]);
  const tick = market[selectedSymbol];
  const provisional=real&&engine.orderPlan?.symbol===selectedSymbol?engine.orderPlan:null;
  const selectedPosition = positions.find(p => p.symbol === selectedSymbol && (!engine.selectedPositionId || p.id === engine.selectedPositionId));

  const scanner = useMemo(() => Object.values(market).map(row => {
    let change = row.change24h;
    if (period !== '24') {
      const entry = history[row.symbol];
      const age = Date.now() - (entry?.times?.['h' + period] || entry?.at || 0);
      const reference = age < HISTORY_VISIBLE_MS ? entry?.['h' + period] : null;
      change = reference ? ((row.price - reference) / reference) * 100 : null;
    }
    return { ...row, displayChange: change };
  }).filter(row => Number.isFinite(row.displayChange))
    .filter(row => !search || row.symbol.includes(search.trim().toUpperCase()))
    .sort((a, b) => b.displayChange - a.displayChange)
    .slice(0, 35), [market, history, period, search]);

  return <VisualProvider symbol={selectedSymbol} real={real} trading={trading} market={tick?.price} connected={status==='connected'&&!engine.blocked}><Box sx={{ display: 'grid', gap: .75 }}>

    <Paper sx={{position:'relative',px:1,py:.5,minHeight:layout.notice+8,display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',lg:'155px 190px minmax(170px,.8fr) minmax(250px,1.4fr) auto'},gap:1,alignItems:'center'}}>
      <Box sx={{position:'absolute',right:6,top:0,display:'flex',gap:.25}}>{[[scannerOpen,setScannerOpen,'mercado'],[ticketOpen,setTicketOpen,'órdenes'],[activityOpen,setActivityOpen,'posiciones']].map(([open,setOpen,name])=><Tooltip key={name} title={(open?'Ocultar ':'Mostrar ')+name}><IconButton size="small" aria-label={(open?'Ocultar ':'Mostrar ')+name} aria-pressed={open} onClick={()=>setOpen(!open)} sx={{p:.65}}><Box component="span" sx={{width:6,height:6,borderRadius:'50%',bgcolor:open?'primary.main':'transparent',border:'1px solid',borderColor:open?'primary.main':'text.secondary'}}/></IconButton></Tooltip>)}</Box>
      <Box sx={{display:'grid',justifyItems:'start','& button':{fontSize:10,whiteSpace:'nowrap',p:.5}}}>
        <SessionSummary/>

      </Box>
      <Box sx={{display:'grid',gap:.5,'& .MuiTypography-root':{fontSize:12}}}>
        <Typography><b>Margen ocupado:</b> <SensitiveAmount value={account.margin}/> USDT</Typography>
        <Typography><b>Disponible:</b> <SensitiveAmount value={account.available}/> USDT</Typography>
      </Box>
      <Box sx={{minWidth:0,'& [role="status"]':{minWidth:0,fontSize:12,px:0}}}>{real&&<AutomaticNotice/>}{status!=='connected'&&<Chip size="small" color="warning" label="Reconectando precios"/>}</Box>
      <Box sx={{minWidth:0,gridColumn:{xs:'1 / -1',lg:'auto'},gridRow:{xs:3,lg:'auto'}}}><NewsTicker height={layout.notice}/></Box>
      <Box sx={{pl:1,pt:1.5,borderLeft:'1px solid',borderColor:'divider',display:'grid',gap:.5,'& .MuiTypography-root':{fontSize:12}}}>
        {!real&&<BalanceEye/>}{capabilities.reset&&<Button size="small" onClick={()=>setResetOpen(true)}>Reiniciar SIM</Button>}
        {real&&<Typography sx={{display:'flex',alignItems:'center',gap:.5}}><BalanceEye/><b>Saldo:</b> <SensitiveAmount value={account.balance} integer/> USDT</Typography>}
        {real&&<Typography title={engine.error||'La conexión se mantiene automáticamente'} color={engine.connection==='BLOCKED'?'error.main':'primary.main'}>{engine.connection==='BLOCKED'?'Revisar acceso Binance':engine.connection==='RECOVERING'?'Restableciendo conexión':account.receivedAt?'Conectado a Binance':'Conectando a Binance'}</Typography>}
      </Box>
    </Paper>
    <ResizeGrip label="Altura de noticias e información" value={layout.notice} min={56} max={220} onChange={resize('notice')} />

    <Dialog open={resetOpen && capabilities.reset} onClose={() => setResetOpen(false)}>
      <DialogTitle>Reiniciar simulación</DialogTitle>
      <DialogContent><DialogContentText>
        El saldo volverá a {formatUsdt(settings.simulatedBalance)} USDT. Se eliminarán las posiciones, órdenes pendientes, ejecuciones e historial de la simulación y se apagará el automático. Tus configuraciones y alertas guardadas se conservan. No afecta a Binance ni a la cuenta real.
      </DialogContentText></DialogContent>
      <DialogActions><Button onClick={() => setResetOpen(false)}>Cancelar</Button><Button color="error" onClick={() => { actions.reset(); setResetOpen(false); }}>Reiniciar y borrar historial</Button></DialogActions>
    </Dialog>

    <Box ref={panelsRef} sx={{...motion, display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:`${scannerOpen?`min(${layout.left}px, 23vw)`:'0px'} ${scannerOpen?'10px':'0px'} minmax(0,1fr) ${ticketOpen?'10px':'0px'} ${ticketOpen?`min(${layout.right}px, 32vw)`:'0px'}`},gap:0,alignItems:'stretch',height:{lg:topHeight},minWidth:0}}>
      <Paper aria-hidden={!scannerOpen} inert={!scannerOpen?'':undefined} sx={{...hiddenPanel(scannerOpen),minWidth:0,height:{xs:scannerOpen?panelHeight('scanner'):0,lg:panelHeight('scanner')},overflow:'hidden'}}><Box sx={{ p: 1.5, height: 'calc(100% - 10px)', overflow: 'auto', boxSizing: 'border-box' }}>
        <Typography variant="subtitle1" fontWeight={700}>Mercado / Scanner</Typography>
        <TextField fullWidth size="small" placeholder="Buscar BTCUSDT" InputProps={{endAdornment:search?<InputAdornment position="end"><IconButton size="small" aria-label="Borrar búsqueda" onMouseDown={e=>e.preventDefault()} onClick={e=>{setSearch('');e.currentTarget.closest('.MuiInputBase-root')?.querySelector('input')?.focus();}}>×</IconButton></InputAdornment>:null}} value={search} onChange={e => setSearch(e.target.value)} sx={{ my: 1 }} />
        <ToggleButtonGroup aria-label="Período del scanner" fullWidth exclusive size="small" sx={{'& .MuiToggleButton-root':{flex:'1 1 0','&:nth-of-type(3)':{flexGrow:1.38},minWidth:0,px:0,py:'7px',fontSize:'clamp(10px,0.86vw,12px)',fontWeight:700,letterSpacing:0,lineHeight:'20px',textTransform:'none'}}} value={period} onChange={(_, v) => v && setPeriod(v)}>
          {[1,4,12,24,48,72,96].map(h=><ToggleButton key={h} value={String(h)}>{h<24?h+'h':h/24+'d'}</ToggleButton>)}
        </ToggleButtonGroup>
        <Box sx={{ minHeight: 0 }}>
          {Number(period)>24&&!scanner.length&&<Typography variant="caption" color="text.secondary">{dayLoading?'Cargando historial…':'Sin historial suficiente'}</Typography>}
          {pairMenu&&<PairMenu anchor={pairMenu} close={()=>setPairMenu(null)} profiles={profiles} manual={blockedPairs} updatePair={updatePair}/>}
          {scanner.map(row => <Box key={row.symbol} onContextMenu={e=>{e.preventDefault();setPairMenu({symbol:row.symbol,top:e.clientY,left:e.clientX});}} onClick={() => setSelectedSymbol(row.symbol)} sx={theme => ({
            display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 1, py: .75, px: 1, cursor: 'pointer', borderRadius: 1,
            bgcolor: row.symbol === selectedSymbol ? alpha(theme.palette.info.main, .12) : 'transparent',
            '&:hover': { bgcolor: alpha(theme.palette.info.main, .08) }
          })}>
            <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={700} noWrap title={row.symbol}><PairLabel symbol={row.symbol}/></Typography></Box>
            <Typography variant="body2" fontWeight={800} color={row.displayChange >= 0 ? 'success.main' : 'error.main'}>{row.displayChange >= 0 ? '+' : ''}{row.displayChange.toFixed(2)}%</Typography>
            <Typography variant="caption" color="text.secondary" sx={{gridColumn:'1/-1',display:'flex',gap:1,alignItems:'center'}}>{formatPrice(row.price)}{pairBadge(profiles,blockedPairs,row.symbol,row)}</Typography>
          </Box>)}
        </Box>
        <Divider sx={{ my: 1 }} />
        <Typography variant="caption" color="text.secondary">Últimas alertas</Typography>
        {alerts.slice(0, 3).map(a => <Box key={a.id} onClick={() => setSelectedSymbol(a.symbol)} sx={{ display: 'flex', justifyContent: 'space-between', py: .4, cursor: 'pointer' }}>
          <Typography variant="caption"><PairLabel symbol={a.symbol}/></Typography><Typography variant="caption" color={a.type === 'LONG' ? 'success.main' : 'error.main'} fontWeight={700}>{a.type}</Typography>
        </Box>)}
      </Box>{panelGrip('scanner', 'Altura del mercado', 240)}</Paper>
      <Box sx={{...hiddenPanel(scannerOpen),overflow:'hidden', display: { xs: 'none', lg: 'block' }, height: topHeight }}><ResizeGrip horizontal label="Ancho del mercado" value={layout.left} min={180} max={320} onChange={resize('left')} /></Box>
      <Paper sx={{ minWidth: 0, height: panelHeight('chart'), overflow: 'hidden' }}><Box sx={{ p: 1.5, height: '100%', overflow: 'auto', boxSizing: 'border-box' }}>
        <CandleChart simulatedFills={real?undefined:simulationFills([...(trading.positions||[]),...(trading.closedPositions||[])],selectedSymbol)} showSymbol real={real} readOnly={!capabilities.edit} quote={tick} height={Math.max(180, panelHeight('chart') - 105)} markPriceMaxAge={real ? 15000 : 5000} markPrice={real ? (!engine.blocked && selectedPosition ? { price: selectedPosition.currentPrice, at: selectedPosition.markReceivedAt || engine.account.receivedAt } : undefined) : trading.markPrices[selectedSymbol]} symbol={selectedSymbol} position={withPlan(selectedPosition || (real && engine.orders?.some(o => o.symbol === selectedSymbol) ? { id: 'orders:'+selectedSymbol, symbol: selectedSymbol, side: 'LONG', orders: engine.orders.filter(o => o.symbol === selectedSymbol), grid: [] } : null),provisional)} trailingEnabled={settings.trailingEnabled} onCancelOrder={actions.cancelOrder} onEditOrder={actions.editOrder} onClosePosition={actions.closePosition} />
        {!real && selectedPosition && !selectedPosition.contractRules && <Typography variant="caption" color="warning.main">SIM anterior: conserva cantidades teóricas. Las reglas del contrato se aplicarán al abrir una nueva operación.</Typography>}
        {selectedPosition?.protectionIssue && <Typography variant="caption" color="warning.main">{selectedPosition.protectionIssue}</Typography>}
      </Box></Paper>
      <Box sx={{...hiddenPanel(ticketOpen),overflow:'hidden', display: { xs: 'none', lg: 'block' }, height: topHeight }}><ResizeGrip horizontal reverse label="Ancho del panel de órdenes" value={layout.right} min={280} max={460} onChange={resize('right')} /></Box>
      <Paper aria-hidden={!ticketOpen} inert={!ticketOpen?'':undefined} sx={{...hiddenPanel(ticketOpen), minWidth: 0, height:{xs:ticketOpen?panelHeight('ticket'):0,lg:panelHeight('ticket')}, overflow: 'hidden' }}><Box sx={{ p: 1, minWidth:0, height: 'calc(100% - 10px)', overflowY:'hidden', overflowX:'hidden', boxSizing:'border-box', '& > *':{minWidth:0,maxWidth:'100%'}, '& .MuiInputBase-root':{minWidth:0,maxWidth:'100%'}, '& .MuiInputBase-input':{minWidth:0}, '& p':{overflowWrap:'anywhere'} }}>{orderPanel || <><ManualTicket engine={engine} symbol={selectedSymbol} price={Number(tick?.price || 0)} position={selectedPosition} /></>}</Box>{panelGrip('ticket', 'Altura del panel de órdenes', 280)}</Paper>
    </Box>

    {!real && lastMessage && <Alert onClose={real ? undefined : trading.dismissMessage} sx={{ py: 0, fontSize: 12 }} severity={real || trading.persistentMessage ? 'warning' : 'info'}>{lastMessage}</Alert>}

    <ResizeGrip label="Espacio entre herramientas y posiciones" value={layout.top} min={340} max={1000} onChange={resize('top')} />
    <Box aria-hidden={!activityOpen} inert={!activityOpen?'':undefined} sx={{display:'grid',gridTemplateRows:activityOpen?'1fr':'0fr',transition:'grid-template-rows 230ms ease','@media(prefers-reduced-motion: reduce)':{transition:'none'}}}><Box sx={{...hiddenPanel(activityOpen),minHeight:0,overflow:'hidden'}}><ActivityPanel engine={engine} /></Box></Box>
  </Box></VisualProvider>;
}










function withPlan(position,plan){return plan?{...(position||{id:'preview:'+plan.symbol,symbol:plan.symbol,grid:[],orders:[]}),side:position?.quantity>0?position.side:plan.side==='SELL'?'SHORT':'LONG',provisionalLevels:plan.levels}:position;}
