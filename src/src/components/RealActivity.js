import PositionSummaryBar from './PositionSummaryBar';
import LatestExecutions from './LatestExecutions';
import React, { useState, useRef } from 'react';
import { Box, Button, IconButton, Paper, Tabs, Tab, Table, TableHead, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import PositionCells, { positionHeaders, pendingHeaders } from './PositionCells';
import { activityTabsSx, activityBodySx, openPositionsSx } from './TerminalPresentation';
import OrderDetails from './OrderDetails';
import RealExecutions from './RealExecutions';
import RealHistory from './RealHistory';
import { displayPrice } from '../services/displayNumbers';
import PairLabel from './PairLabel';
import PositionConfiguration from './PositionConfiguration';
export function realDetailRows(p) {
 return [...(p.entryDetails?[{...p.entryDetails,filled:Number(p.entryDetails.executedQty),percent:100,quantity:Number(p.entryDetails.quantity),price:Number(p.entryDetails.price),executionPrice:Number(p.entryDetails.executionPrice),notional:Number(p.entryDetails.quantity)*Number(p.entryDetails.price)}]:[]),...(p.manualDetails||[]).map(o=>({...o,label:'Manual',side:o.side,type:o.entryType,price:Number(o.avgPrice),quantity:Number(o.quantity),filled:Number(o.executedQty),percent:100*Number(o.executedQty)/Number(o.quantity),executionPrice:Number(o.avgPrice)})),...(p.orders||[]).map(o=>{const price=Number(o.triggerPrice)||Number(o.price)||null;const quantity=o.closePosition?null:Number(o.quantity)||null;return {...o,label:o.type,price,quantity,percent:quantity>0&&o.filled!=null?Math.min(100,Number(o.filled)/quantity*100):null,notional:quantity>0&&price>0?quantity*price:null};}),...(p.gridDetails||p.grid||[]).map(o=>({...o,id:o.id||o.clientOrderId||('grid-'+o.index),label:`G${o.index}${o.local?" local":""}`,side:p.side==='SHORT'?'SELL':'BUY',type:'LIMIT',price:Number(o.price),quantity:Number(o.quantity),filled:Number(o.executedQty||0),percent:Number(o.quantity)>0?Number(o.executedQty||0)/Number(o.quantity)*100:null,notional:Number(o.price)*Number(o.quantity),executionPrice:Number(o.executedQty)>0&&Number(o.executionPrice??o.averagePrice)>0?Number(o.executionPrice??o.averagePrice):null}))].sort((a,b)=>{const rank=o=>/^G\d+(?: local)?$/.test(o.label)?Number(o.label.match(/\d+/)[0]):/TAKE_PROFIT/.test(o.type)?1001:/STOP/.test(o.type)?1002:1000;return rank(a)-rank(b);});
}
const qty = n => n == null ? '—' : Number(n).toLocaleString('es-AR', { maximumFractionDigits: 8 });
export default function RealActivity({ engine }) {
 const [tab,setTab]=useState(0),[expanded,setExpanded]=useState({}),[closing,setClosing]=useState(null),[closeError,setCloseError]=useState('');
 const closeLock=useRef(false);
 const [paginationTarget,setPaginationTarget]=useState(null);
 const [configuration,setConfiguration]=useState(null);
 const close=async p=>{if(closeLock.current)return;closeLock.current=true;setClosing(p.id);setCloseError('');try{await engine.actions.closePosition(p);}catch(e){setCloseError(e.message);}finally{closeLock.current=false;setClosing(null);}};
 const {positions,orders=[]}=engine;
 const symbols=[...new Set([...orders.map(o=>o.symbol),...positions.filter(p=>p.grid?.length).map(p=>p.symbol)])];
 const groups=symbols.map(symbol=>{const p=positions.find(p=>p.symbol===symbol)||{id:symbol,symbol,quantity:0,grid:[]};return {...p,entryDetails:null,manualDetails:[],orders:orders.filter(o=>o.symbol===symbol),gridDetails:(p.grid||[]).map(o=>({...o,executedQty:o.executedQty||0}))};});
 const pendingCount=orders.length+positions.reduce((sum,p)=>sum+(p.grid||[]).length,0);
 const arrow=(p,key)=><IconButton size="small" aria-label={`Órdenes de ${p.symbol}`} aria-expanded={!!expanded[key]} onClick={e=>{e.stopPropagation();setExpanded(old=>({...old,[key]:!old[key]}));}} sx={{width:28,height:28,mr:.5}}>{expanded[key]?'▾':'▸'}</IconButton>;
 return <Paper sx={{overflow:'hidden'}}>
  <PositionSummaryBar positions={positions} active={tab===0}><Tabs value={tab} onChange={(_,v)=>setTab(v)} variant="scrollable" sx={{...activityTabsSx,minWidth:0,flex:1}}><Tab label={`Posiciones (${positions.length})`}/><Tab label={`Pendientes (${pendingCount})`}/><Tab label="Ejecuciones"/><Tab label="Historial"/><Tab label="Últimas ejecuciones"/></Tabs><Box ref={setPaginationTarget}/></PositionSummaryBar>
  {closeError&&<Typography color="error" sx={{px:2}}>{closeError}</Typography>}
  <Box sx={activityBodySx}>
   {tab===4?<LatestExecutions engine={engine}/>:tab===2?<RealExecutions symbol={engine.selectedSymbol} readExecutions={engine.queries.executions}/>:tab===3?<RealHistory paginationTarget={paginationTarget} readHistory={engine.queries.closedHistory} onSelectSymbol={engine.selectSymbol}/>:tab===0?<Table stickyHeader size="small" sx={openPositionsSx}><TableHead><TableRow>{positionHeaders.map((t,i)=><TableCell key={i}>{t}</TableCell>)}</TableRow></TableHead><TableBody>
    {positions.map(p=><React.Fragment key={p.id}><TableRow hover tabIndex={0} onClick={()=>engine.selectPosition(p)} onKeyDown={e=>{if(e.key==='Enter'&&e.target===e.currentTarget)engine.selectPosition(p);}} sx={{cursor:'pointer'}}>
     <PositionCells real position={p} expandControl={arrow(p,p.id)} symbolControl={<Button size="small" sx={{color:'white',px:0}} onClick={e=>{e.stopPropagation();engine.selectPosition(p);}}><PairLabel symbol={p.symbol}/></Button>}
      configure={<Button size="small" variant="outlined" sx={{borderColor:'divider',color:'text.primary',borderRadius:1}} aria-label={`Configurar ${p.symbol}`} onClick={e=>{e.stopPropagation();setConfiguration(p);}}>Configurar</Button>}
      actions={<IconButton color="error" sx={{border:'1px solid',borderColor:'error.main',borderRadius:'7px',width:34,height:24,fontSize:22,'&:hover':{bgcolor:'rgba(246,70,93,.12)'}}} aria-label={`Cerrar completamente ${p.symbol}`} disabled={!!closing||!engine.capabilities?.create} onClick={e=>{e.stopPropagation();close(p);}}>×</IconButton>} />
    </TableRow>{expanded[p.id]&&<TableRow><TableCell colSpan={positionHeaders.length} sx={{bgcolor:'action.hover'}}>
      <OrderDetails position={p} rows={realDetailRows(p)} />
      {!(p.orders||[]).length&&!(p.grid||[]).length&&<Typography variant="caption">Sin órdenes pendientes para esta posición.</Typography>}
    </TableCell></TableRow>}</React.Fragment>)}
   </TableBody></Table>:<Table stickyHeader size="small"><TableHead><TableRow>{pendingHeaders.map((h,i)=><TableCell key={i}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{groups.map(p=><React.Fragment key={p.symbol}><TableRow hover onClick={()=>engine.selectSymbol(p.symbol)} sx={{cursor:'pointer'}}><TableCell>{arrow(p,`pending-${p.symbol}`)}{p.symbol}</TableCell><TableCell>{p.orders.length+(p.grid||[]).length}</TableCell><TableCell>{qty(p.quantity)}</TableCell><TableCell>{p.averagePrice>0?displayPrice(p.averagePrice):'—'}</TableCell><TableCell>{p.quantity>0?'En posición':'Sin entrada'}</TableCell><TableCell/></TableRow>{expanded[`pending-${p.symbol}`]&&<TableRow><TableCell colSpan={pendingHeaders.length}><OrderDetails position={p} rows={realDetailRows(p)}/></TableCell></TableRow>}</React.Fragment>)}</TableBody></Table>}
   {tab<2&&!(tab===0?positions:groups).length&&<Typography sx={{p:2,display:'block'}} variant="caption">{engine.account.receivedAt?'Sin registros.':'Esperando datos de Binance.'}</Typography>}
  </Box>
  {configuration&&<PositionConfiguration engine={engine} position={configuration} onClose={()=>setConfiguration(null)}/>}
 </Paper>;
}
