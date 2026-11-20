import React,{useState,useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Alert,Box,Button,IconButton,Table,TableHead,TableBody,TableRow,TableCell,Typography} from '@mui/material';
import {displayMoney,displayPrice} from '../services/displayNumbers';
import OrderDetails from './OrderDetails';
import {claimHistoryHighlight} from '../services/historyHighlight';
export default function RealHistory({symbol,readHistory,onSelectSymbol,paginationTarget}){
 const [view,setView]=useState('cycles');const latestSeen=useRef(null);const [flash,setFlash]=useState(null);
 useEffect(()=>{if(!flash)return;const timer=setTimeout(()=>setFlash(null),5000);return()=>clearTimeout(timer);},[flash]);
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState({}),[page,setPage]=useState(0);
 useEffect(()=>{setPage(0);setExpanded({});},[symbol]);
 useEffect(()=>{
  let active=true,timer,running=false,again=false;
  const schedule=delay=>{clearTimeout(timer);timer=setTimeout(load,delay);};
  const load=async()=>{if(!active)return;if(running){again=true;return;}running=true;setBusy(true);
   let delay=10000;
   try{const result=await readHistory(symbol,false,{limit:15,offset:page*15,...(view==='realized'?{view}:{})});if(active){setData(result);setError('');const newest=page===0?result.cycles?.[0]:null;if(newest&&newest.id!==latestSeen.current){latestSeen.current=newest.id;if(claimHistoryHighlight(newest))setFlash(newest.id);}if(result.refreshing)delay=2000;}}
   catch(e){if(active)setError(e.message);}
   finally{running=false;if(active){setBusy(false);schedule(again?100:delay);again=false;}}
  };
  const off=window.binanceDemo?.onAccountChanged?.(event=>{
   if(event.environment!=='REAL')return;
   if(event.historyUpdated||event.delta?.fill||event.delta?.positions?.length){if(running)again=true;else schedule(100);}
  });
  load();return()=>{active=false;clearTimeout(timer);off?.();};
 },[symbol,readHistory,page,view]);
 const visible=data?.symbol===(symbol??null)?data:null;
 const total=visible?.total??visible?.cycles?.length??0,offset=visible?.offset??page*15;
 const rows=visible?.limit===15?visible.cycles:(visible?.cycles||[]).slice(page*15,page*15+15);
 const changePage=value=>{setExpanded({});setPage(value);};
 const pagination=<Box aria-label="Paginación del historial" sx={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:1,py:.25,whiteSpace:'nowrap',flexShrink:0}}>
 <Typography variant="caption">{total?`${offset+1}–${Math.min(offset+15,total)} de ${total}`:'0 operaciones'}</Typography>
 <Button size="small" disabled={busy||offset===0} onClick={()=>changePage(Math.max(0,Math.floor(offset/15)-1))}>Anteriores</Button>
 <Button size="small" disabled={busy||offset+15>=total} onClick={()=>changePage(Math.floor(offset/15)+1)}>Siguientes</Button>
 </Box>;
 return <Box><Box sx={{display:'flex',gap:1}}><Button onClick={()=>{setView('cycles');setPage(0);}}>Ciclos completos</Button><Button onClick={()=>{setView('realized');setPage(0);}}>Resultados realizados</Button></Box>
 <Typography variant="caption">La API recupera ventanas recientes de siete días y conserva los registros ya descargados. Los períodos no recuperados no equivalen a cero ganancias o pérdidas.</Typography>{paginationTarget?createPortal(pagination,paginationTarget):pagination}
 {error&&<Alert severity="error">{error}</Alert>}{visible?.limitReached&&<Alert severity="info">La consulta alcanzó el límite de recuperación. Se conservan los cierres verificados; no se reconstruyen ventanas incompletas.</Alert>}
 {view==='realized'?<Box><Typography variant="caption">Cada ejecución se contabiliza una vez, incluidos cierres parciales y comisiones. No sumar estos movimientos a los ciclos completos. Ciclo pendiente significa que falta reconstruir su entrada, no que el PnL sea desconocido.</Typography><Table size="small"><TableHead><TableRow>{['Fecha','Par','Ejecución / orden','PnL realizado','Comisión','Resultado USDT','Ciclo'].map(t=><TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>{(visible?.realized||[]).map(r=><TableRow key={r.id}><TableCell>{new Date(r.closedAt).toLocaleString('es-AR')}</TableCell><TableCell><Button onClick={()=>onSelectSymbol?.(r.symbol)}>{r.symbol}</Button></TableCell><TableCell>{r.executionId} / {r.orderId}</TableCell><TableCell>{displayMoney(r.gross)}</TableCell><TableCell>{Object.entries(r.fees).map(([asset,n])=>displayMoney(n)+' '+asset).join(' · ')}</TableCell><TableCell>{displayMoney(r.net)}{r.pendingCost?' · costo pendiente':''}</TableCell><TableCell>{r.cycleId||'Abierto o pendiente de reconstrucción'}</TableCell></TableRow>)}</TableBody></Table></Box>:<Table stickyHeader size="small"><TableHead><TableRow>{['Par / lado','Apertura','Cierre','Cantidad','Entrada','Salida','Comisiones','Distancia %','PnL neto'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
 {rows.map(p=><React.Fragment key={p.id}><TableRow data-history-highlight={flash===p.id?'true':undefined} sx={flash===p.id?{animation:'history-arrival 1s ease-in-out 5','@keyframes history-arrival':{'0%,100%':{backgroundColor:'rgba(255,241,150,.06)'},'50%':{backgroundColor:'rgba(255,241,150,.38)'}},'@media (prefers-reduced-motion: reduce)':{animation:'none',backgroundColor:'rgba(255,241,150,.25)'}}:undefined}><TableCell><IconButton size="small" aria-label={`Ejecuciones de ${p.symbol}`} onClick={()=>setExpanded(old=>({...old,[p.id]:!old[p.id]}))}>{expanded[p.id]?'▾':'▸'}</IconButton><Button size="small" sx={{color:'text.primary',p:0,minWidth:0}} onClick={()=>onSelectSymbol?.(p.symbol)} aria-label={`Ver gráfico de ${p.symbol}`}>{p.symbol}</Button> · <Box component="span" sx={{color:p.side==='LONG'?'success.main':p.side==='SHORT'?'error.main':'text.primary'}}>{p.side}</Box></TableCell><TableCell>{new Date(p.openedAt).toLocaleString('es-AR')}</TableCell><TableCell>{new Date(p.closedAt).toLocaleString('es-AR')}</TableCell><TableCell>{p.exitQuantity.toLocaleString('es-AR',{maximumFractionDigits:8})}</TableCell><TableCell>{displayPrice(p.entryPrice)}</TableCell><TableCell>{displayPrice(p.exitPrice)}</TableCell><TableCell>{Object.entries(p.fees).map(([asset,fee])=>`${displayMoney(fee)} ${asset}`).join(' · ')}</TableCell><TableCell sx={{color:p.distancePercent>=0?'success.main':'error.main'}}>{displayMoney(p.distancePercent)}%</TableCell><TableCell sx={{color:p.net>=0?'success.main':'error.main'}}>{p.net==null?'—':displayMoney(p.net)+' USDT'}</TableCell></TableRow>
 {expanded[p.id]&&<TableRow><TableCell colSpan={9}><OrderDetails historical position={p} rows={p.orders||p.fills.map(f=>({...f,label:f.side==='BUY'?'Compra':'Venta',price:Number(f.price),quantity:Number(f.quantity),filled:Number(f.quantity),percent:100,notional:Number(f.quantity)*Number(f.price),status:'FILLED'}))}/></TableCell></TableRow>}</React.Fragment>)}
 </TableBody></Table>}{!busy&&visible&&!visible.cycles.length&&<Typography variant="caption">Sin cierres completos verificables en el historial disponible.</Typography>}{busy&&!visible&&<Typography variant="caption">Cargando historial…</Typography>}
 </Box>;
}
