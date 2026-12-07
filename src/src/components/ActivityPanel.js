import PositionSummaryBar from './PositionSummaryBar';
import LatestExecutions from './LatestExecutions';
import { displayPrice, displayMoney } from '../services/displayNumbers';
import RealActivity from './RealActivity';
import React, { useMemo, useState } from 'react';
import { Box, Button, IconButton, Paper, Tab, Tabs, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { closePercent } from '../services/orderDetails';
import OrderDetails from './OrderDetails';
import PositionCells, { positionHeaders, pendingHeaders } from './PositionCells';
import { activityTabsSx, activityBodySx, openPositionsSx } from './TerminalPresentation';
import useTradingEngine from '../context/useTradingEngine';
import PairLabel from './PairLabel';
import PositionConfiguration from './PositionConfiguration';
const EMPTY_HISTORY = [];
export default function ActivityPanel({ engine: suppliedEngine }) {
  const engine = useTradingEngine(suppliedEngine);
  const { positions } = engine;
  const closedPositions = engine.source?.closedPositions || EMPTY_HISTORY;
  const { closePosition: closeSimulation, cancelOrder: cancelGridOrder } = engine.actions;
  const setSelectedSymbol = engine.selectSymbol;
  const [tab, setTab] = useState(0);
  const [expanded, setExpanded] = useState({});
  const [configuration,setConfiguration]=useState(null);
  const keyFor = p => `${tab}-${p.id}-${p.closedAt || ''}`;
  const toggle = p => { const key = keyFor(p); setExpanded(old => ({ ...old, [key]: !old[key] })); };
  const arrow = p => <IconButton size="small" aria-label={`Órdenes de ${p.symbol}`} aria-expanded={!!expanded[keyFor(p)]} onClick={e => { e.stopPropagation(); toggle(p); }} onKeyDown={e => e.stopPropagation()} sx={{ width: 28, height: 28, mr: .5 }}>{expanded[keyFor(p)] ? '▾' : '▸'}</IconButton>;
  const details = p => expanded[keyFor(p)] && <TableRow><TableCell colSpan={head.length} sx={{ bgcolor: 'action.hover' }}><OrderDetails position={p} historical={tab === 3} cancel={cancelGridOrder} /></TableCell></TableRow>;
  const pending = positions.flatMap(p => p.grid.filter(o => o.status === 'PENDING').map(o => ({ ...o, parent: p })));
  const executions = useMemo(() => {
    const entries = new Map();
    [...positions, ...closedPositions].forEach(p => (p.fills || []).forEach(f => entries.set(f.id, { ...f, symbol: p.symbol, side: p.side })));
    return [...entries.values()].sort((a,b) => b.timestamp - a.timestamp);
  }, [positions, closedPositions]);
  const price = n => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 8 });
  const head = tab === 0 ? positionHeaders : tab === 1 ? pendingHeaders : tab === 2 ? ['Fecha', 'Par', 'Tipo', 'Precio', 'Cantidad', 'Importe USDT'] : ['Fecha', 'Par', 'Lado', 'Salida', 'Tamaño cerrado (USDT)', 'Motivo', 'Cierre %', 'PnL neto'];
  if (engine.mode === 'REAL') return <RealActivity engine={engine} />;
  return <Paper sx={{ overflow: 'hidden' }}>
    <PositionSummaryBar positions={positions} active={tab===0}><Tabs value={tab} onChange={(_,v) => setTab(v)} variant="scrollable" sx={activityTabsSx}>
      <Tab label={`Posiciones (${positions.length})`} /><Tab label={`Pendientes (${pending.length})`} /><Tab label="Ejecuciones" /><Tab label="Historial" /><Tab label="Últimas ejecuciones" />
    </Tabs></PositionSummaryBar>
    <Box sx={activityBodySx}>
      {tab===4?<LatestExecutions engine={engine}/>:<Table stickyHeader size="small" sx={tab===0?openPositionsSx:undefined}><TableHead><TableRow>{head.map((h,i) => <TableCell key={i}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
        {tab === 0 && positions.map(p => <React.Fragment key={p.id}><TableRow hover tabIndex={0} onKeyDown={e => { if(e.key === 'Enter' && e.target === e.currentTarget) setSelectedSymbol(p.symbol); }} sx={{ cursor: 'pointer' }} onClick={() => setSelectedSymbol(p.symbol)}>
          <PositionCells position={p} expandControl={arrow(p)} symbolControl={<PairLabel symbol={p.symbol}/>}
            configure={<Button size="small" variant="outlined" sx={{borderColor:'divider',color:'text.primary',borderRadius:1}} aria-label={`Configurar ${p.symbol}`} onClick={e=>{e.stopPropagation();setConfiguration(p);}}>Configurar</Button>}
            actions={<IconButton color="error" aria-label={`Cerrar completamente ${p.symbol}`} sx={{border:'1px solid',borderColor:'error.main',borderRadius:'7px',width:34,height:24,fontSize:22}} onClick={e => { e.stopPropagation(); closeSimulation(p.id); }}>×</IconButton>} />
        </TableRow>{details(p)}</React.Fragment>)}
        {tab === 1 && positions.filter(p => p.grid.some(o => o.status === 'PENDING')).map(p => <React.Fragment key={p.id}>
          <TableRow hover tabIndex={0} onKeyDown={e => { if(e.key === 'Enter' && e.target === e.currentTarget) setSelectedSymbol(p.symbol); }} onClick={() => setSelectedSymbol(p.symbol)} sx={{ cursor: 'pointer' }}>
            {[<>{arrow(p)}<PairLabel symbol={p.symbol}/></>,p.grid.filter(o => o.status === 'PENDING').length,price(p.quantity),p.quantity > 0 ? displayPrice(p.averagePrice) : '—',p.quantity > 0 ? 'En posición' : 'Sin entrada',''].map((v,i) => <TableCell key={i}>{v}</TableCell>)}
          </TableRow>{details(p)}</React.Fragment>)}
        {tab === 2 && executions.map(f => <TableRow key={f.id}>{[new Date(f.timestamp).toLocaleString(),f.symbol,f.kind,displayPrice(f.price),price(f.quantity),displayMoney(f.notional)].map((v,i) => <TableCell key={i}>{v}</TableCell>)}</TableRow>)}
        {tab === 3 && closedPositions.map(p => { const change = closePercent(p); return <React.Fragment key={p.id+'-'+p.closedAt}><TableRow hover onClick={() => setSelectedSymbol(p.symbol)} sx={{ cursor: 'pointer' }}>
          <TableCell>{new Date(p.closedAt).toLocaleString()}</TableCell><TableCell>{arrow(p)}<PairLabel symbol={p.symbol}/></TableCell><TableCell>{p.side}</TableCell><TableCell>{displayPrice(p.exitPrice)}</TableCell><TableCell>{displayMoney(Number(p.exitPrice)*Number(p.quantity))}</TableCell><TableCell>{p.closeReason}</TableCell>
          <TableCell title="Precio efectivo de salida respecto del promedio de entrada, ajustado al lado; sin comisiones ni apalancamiento" sx={{ color: change > 0 ? 'success.main' : change < 0 ? 'error.main' : 'text.secondary' }}>{change === null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}</TableCell>
          <TableCell sx={{ color: p.pnl > 0 ? 'success.main' : p.pnl < 0 ? 'error.main' : 'text.secondary', fontWeight: 700 }}>{p.pnl > 0 ? '+' : ''}{Number(p.pnl).toFixed(2)}</TableCell>
        </TableRow>{details(p)}</React.Fragment>; })}
      </TableBody></Table>}
      {((tab === 0 && !positions.length) || (tab === 1 && !pending.length) || (tab === 2 && !executions.length) || (tab === 3 && !closedPositions.length)) && <Typography variant="caption" sx={{ p: 2, display: 'block' }}>Sin registros.</Typography>}
    </Box>
    {configuration&&<PositionConfiguration engine={engine} position={configuration} onClose={()=>setConfiguration(null)}/>}
  </Paper>;
}






