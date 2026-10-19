import React,{useState,useEffect} from 'react';
import {Alert,Box,IconButton,Table,TableHead,TableBody,TableRow,TableCell,Typography} from '@mui/material';
import {displayMoney,displayPrice} from '../services/displayNumbers';
import OrderDetails from './OrderDetails';
export default function RealHistory({symbol,readHistory}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState({});
 useEffect(()=>{let active=true,timer;const load=()=>{setBusy(true);Promise.resolve().then(()=>readHistory(symbol)).then(result=>{if(active){setData(result);setError('');}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active){setBusy(false);timer=setTimeout(load,5000);}});};load();return()=>{active=false;clearTimeout(timer);};},[symbol,readHistory]);
 const visible=data?.symbol===(symbol??null)?data:null;
 return <Box>
 {error&&<Alert severity="error">{error}</Alert>}{visible?.limitReached&&<Alert severity="info">El período supera 1.000 ejecuciones. No se muestran cierres incompletos.</Alert>}
 <Table stickyHeader size="small"><TableHead><TableRow>{['Par / lado','Apertura','Cierre','Cantidad','Entrada','Salida','Comisiones','Distancia %','PnL neto'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
 {(visible?.cycles||[]).map(p=><React.Fragment key={p.id}><TableRow><TableCell><IconButton size="small" aria-label={`Ejecuciones de ${p.symbol}`} onClick={()=>setExpanded(old=>({...old,[p.id]:!old[p.id]}))}>{expanded[p.id]?'▾':'▸'}</IconButton>{p.symbol} · {p.side}</TableCell><TableCell>{new Date(p.openedAt).toLocaleString('es-AR')}</TableCell><TableCell>{new Date(p.closedAt).toLocaleString('es-AR')}</TableCell><TableCell>{p.exitQuantity.toLocaleString('es-AR',{maximumFractionDigits:8})}</TableCell><TableCell>{displayPrice(p.entryPrice)}</TableCell><TableCell>{displayPrice(p.exitPrice)}</TableCell><TableCell>{Object.entries(p.fees).map(([asset,fee])=>`${displayMoney(fee)} ${asset}`).join(' · ')}</TableCell><TableCell sx={{color:p.distancePercent>=0?'success.main':'error.main'}}>{displayMoney(p.distancePercent)}%</TableCell><TableCell sx={{color:p.net>=0?'success.main':'error.main'}}>{p.net==null?'—':displayMoney(p.net)+' USDT'}</TableCell></TableRow>
 {expanded[p.id]&&<TableRow><TableCell colSpan={9}><OrderDetails historical position={p} rows={p.orders||p.fills.map(f=>({...f,label:f.side==='BUY'?'Compra':'Venta',price:Number(f.price),quantity:Number(f.quantity),filled:Number(f.quantity),percent:100,notional:Number(f.quantity)*Number(f.price),status:'FILLED'}))}/></TableCell></TableRow>}</React.Fragment>)}
 </TableBody></Table>{!busy&&visible&&!visible.cycles.length&&<Typography variant="caption">Sin cierres completos verificables en el historial disponible.</Typography>}{busy&&!visible&&<Typography variant="caption">Cargando historial…</Typography>}
 </Box>;
}
