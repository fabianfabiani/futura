import { displayPrice } from '../services/displayNumbers';
import TextField from './EditableField';

import React, { useMemo, useState, useEffect } from 'react';
import {NewsTicker} from './News';
import CandleChart from './CandleChart';
import {AutomaticNotice} from './MissedAlerts';
import ManualTicket from './ManualTicket';
import ActivityPanel from './ActivityPanel';
import PositionControls from './PositionControls';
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
  const { market, history, alerts, status } = useMarket();
  const trading = useTrading();
  const engine = useTradingEngine(suppliedEngine);
  const real = engine.mode === 'REAL';
  const { settings } = trading;
  const { selectedSymbol, positions, account, capabilities, actions } = engine;
  const setSelectedSymbol = engine.selectSymbol;
  const lastMessage = real ? engine.error : trading.lastMessage;
  const display = value => value === null || value === undefined ? '—' : formatUsdt(value);
  const [search, setSearch] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(true);
  const [layout, setLayout] = useState(() => { try { return normalizeLayout(JSON.parse(localStorage.getItem('fs-workspace-layout') || '{}')); } catch { return DEFAULT_LAYOUT; } });
  useEffect(() => { try { localStorage.setItem('fs-workspace-layout', JSON.stringify(layout)); } catch {} }, [layout]);
  const resize = key => value => setLayout(old => normalizeLayout({ ...old, [key]: value }));
  const panelHeight = () => layout.top;
  const panelGrip = (key, label, min) => <ResizeGrip label={label} value={panelHeight(key)} min={min} max={layout.top} onChange={resize('top')} />;


  const [period, setPeriod] = useState('24');
  const [minMove, setMinMove] = useState(0);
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
    .filter(row => Math.abs(row.displayChange) >= Number(minMove || 0))
    .sort((a, b) => b.displayChange - a.displayChange)
    .slice(0, 35), [market, history, period, search, minMove]);

  return <Box sx={{ display: 'grid', gap: .75 }}>

    <Paper sx={{px:1,py:.5,minHeight:layout.notice+8,display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',lg:'155px 190px minmax(170px,.8fr) minmax(250px,1.4fr) auto'},gap:1,alignItems:'center'}}>
      <Box sx={{display:'grid',justifyItems:'start','& button':{fontSize:10,whiteSpace:'nowrap',p:.5}}}>
        <Button size="small" onClick={()=>setLayout({...DEFAULT_LAYOUT})}>Restablecer distribución</Button>
        <Button size="small" onClick={()=>setScannerOpen(!scannerOpen)}>{scannerOpen?'Ocultar mercado':'Mostrar mercado'}</Button>
      </Box>
      <Box sx={{display:'grid',gap:.5,'& .MuiTypography-root':{fontSize:12}}}>
        <Typography><b>Margen ocupado:</b> {display(account.margin)} USDT</Typography>
        <Typography><b>Disponible:</b> {display(account.available)} USDT</Typography>
      </Box>
      <Box sx={{minWidth:0,'& [role="status"]':{minWidth:0,fontSize:12,px:0}}}>{real&&<AutomaticNotice/>}{status!=='connected'&&<Chip size="small" color="warning" label="Reconectando precios"/>}</Box>
      <Box sx={{minWidth:0,gridColumn:{xs:'1 / -1',lg:'auto'},gridRow:{xs:3,lg:'auto'}}}><NewsTicker height={layout.notice}/></Box>
      <Box sx={{pl:1,borderLeft:'1px solid',borderColor:'divider',display:'grid',gap:.5,'& .MuiTypography-root':{fontSize:12}}}>
        {capabilities.reset&&<Button size="small" onClick={()=>setResetOpen(true)}>Reiniciar SIM</Button>}
        {real&&<Typography><b>Saldo:</b> {display(account.balance)} USDT</Typography>}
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

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: scannerOpen ? `min(${layout.left}px, 23vw) 10px minmax(0,1fr) 10px min(${layout.right}px, 32vw)` : `minmax(0,1fr) 10px min(${layout.right}px, 32vw)` }, gap: .5, alignItems: 'start', height: { lg: layout.top }, minWidth: 0 }}>      <Paper sx={{ minWidth: 0, display: scannerOpen ? 'block' : 'none', height: panelHeight('scanner'), overflow: 'hidden' }}><Box sx={{ p: 1.5, height: 'calc(100% - 10px)', overflow: 'auto', boxSizing: 'border-box' }}>
        <Typography variant="subtitle1" fontWeight={700}>Mercado / Scanner</Typography>
        <TextField fullWidth size="small" placeholder="Buscar BTCUSDT" value={search} onChange={e => setSearch(e.target.value)} sx={{ my: 1 }} />
        <ToggleButtonGroup fullWidth exclusive size="small" value={period} onChange={(_, v) => v && setPeriod(v)}>
          <ToggleButton value="1">1h</ToggleButton><ToggleButton value="4">4h</ToggleButton><ToggleButton value="12">12h</ToggleButton><ToggleButton value="24">24h</ToggleButton>
        </ToggleButtonGroup>
        <TextField fullWidth size="small" type="number" inputProps={{ step: 'any' }} label="Movimiento mínimo %" value={minMove} onChange={e => setMinMove(e.target.value)} sx={{ my: 1 }} />
        <Box sx={{ minHeight: 0 }}>
          {scanner.map(row => <Box key={row.symbol} onClick={() => setSelectedSymbol(row.symbol)} sx={theme => ({
            display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 1, py: .75, px: 1, cursor: 'pointer', borderRadius: 1,
            bgcolor: row.symbol === selectedSymbol ? alpha(theme.palette.info.main, .12) : 'transparent',
            '&:hover': { bgcolor: alpha(theme.palette.info.main, .08) }
          })}>
            <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={700} noWrap title={row.symbol}>{row.symbol}</Typography><Typography variant="caption" color="text.secondary">{formatPrice(row.price)}</Typography></Box>
            <Typography variant="body2" fontWeight={800} color={row.displayChange >= 0 ? 'success.main' : 'error.main'}>{row.displayChange >= 0 ? '+' : ''}{row.displayChange.toFixed(2)}%</Typography>
          </Box>)}
        </Box>
        <Divider sx={{ my: 1 }} />
        <Typography variant="caption" color="text.secondary">Últimas alertas</Typography>
        {alerts.slice(0, 3).map(a => <Box key={a.id} onClick={() => setSelectedSymbol(a.symbol)} sx={{ display: 'flex', justifyContent: 'space-between', py: .4, cursor: 'pointer' }}>
          <Typography variant="caption">{a.symbol}</Typography><Typography variant="caption" color={a.type === 'LONG' ? 'success.main' : 'error.main'} fontWeight={700}>{a.type}</Typography>
        </Box>)}
      </Box>{panelGrip('scanner', 'Altura del mercado', 240)}</Paper>
      {scannerOpen && <Box sx={{ display: { xs: 'none', lg: 'block' }, height: layout.top }}><ResizeGrip horizontal label="Ancho del mercado" value={layout.left} min={180} max={320} onChange={resize('left')} /></Box>}
      <Paper sx={{ minWidth: 0, height: panelHeight('chart'), overflow: 'hidden' }}><Box sx={{ p: 1.5, height: '100%', overflow: 'auto', boxSizing: 'border-box' }}>
        <CandleChart simulatedFills={real?undefined:simulationFills([...(trading.positions||[]),...(trading.closedPositions||[])],selectedSymbol)} showSymbol real={real} readOnly={!capabilities.edit} quote={tick} height={Math.max(180, panelHeight('chart') - 105)} markPriceMaxAge={real ? 15000 : 5000} markPrice={real ? (!engine.blocked && selectedPosition ? { price: selectedPosition.currentPrice, at: selectedPosition.markReceivedAt || engine.account.receivedAt } : undefined) : trading.markPrices[selectedSymbol]} symbol={selectedSymbol} position={withPlan(selectedPosition || (real && engine.orders?.some(o => o.symbol === selectedSymbol) ? { id: 'orders:'+selectedSymbol, symbol: selectedSymbol, side: 'LONG', orders: engine.orders.filter(o => o.symbol === selectedSymbol), grid: [] } : null),provisional)} trailingEnabled={settings.trailingEnabled} onCancelOrder={actions.cancelOrder} onEditOrder={actions.editOrder} onClosePosition={actions.closePosition} />
        {!real && selectedPosition && !selectedPosition.contractRules && <Typography variant="caption" color="warning.main">SIM anterior: conserva cantidades teóricas. Las reglas del contrato se aplicarán al abrir una nueva operación.</Typography>}
        {selectedPosition?.protectionIssue && <Typography variant="caption" color="warning.main">{selectedPosition.protectionIssue}</Typography>}
      </Box></Paper>
      <Box sx={{ display: { xs: 'none', lg: 'block' }, height: layout.top }}><ResizeGrip horizontal reverse label="Ancho del panel de órdenes" value={layout.right} min={280} max={460} onChange={resize('right')} /></Box>
      <Paper sx={{ minWidth: 0, height: panelHeight('ticket'), overflow: 'hidden' }}><Box sx={{ p: 1, minWidth:0, height: 'calc(100% - 10px)', overflowY:'auto', overflowX:'hidden', boxSizing:'border-box', '& > *':{minWidth:0,maxWidth:'100%'}, '& .MuiInputBase-root':{minWidth:0,maxWidth:'100%'}, '& .MuiInputBase-input':{minWidth:0}, '& p':{overflowWrap:'anywhere'} }}>{orderPanel || <><ManualTicket engine={engine} symbol={selectedSymbol} price={Number(tick?.price || 0)} position={selectedPosition} />{selectedPosition?.quantity > 0 && <PositionControls engine={engine} key={selectedPosition.id} position={selectedPosition} />}</>}</Box>{panelGrip('ticket', 'Altura del panel de órdenes', 280)}</Paper>
    </Box>

    {!real && lastMessage && <Alert onClose={real ? undefined : trading.dismissMessage} sx={{ py: 0, fontSize: 12 }} severity={real || trading.persistentMessage ? 'warning' : 'info'}>{lastMessage}</Alert>}

    <ResizeGrip label="Espacio entre herramientas y posiciones" value={layout.top} min={340} max={1000} onChange={resize('top')} />
    <ActivityPanel engine={engine} />
  </Box>;
}










function withPlan(position,plan){return plan?{...(position||{id:'preview:'+plan.symbol,symbol:plan.symbol,grid:[],orders:[]}),side:position?.quantity>0?position.side:plan.side==='SELL'?'SHORT':'LONG',provisionalLevels:plan.levels}:position;}
