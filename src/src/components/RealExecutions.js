import PairLabel from './PairLabel';
import React,{useEffect,useState} from 'react';
import {Alert,Box,Table,TableHead,TableBody,TableCell,TableRow,Typography} from '@mui/material';
import {displayPrice,displayMoney} from '../services/displayNumbers';
export default function RealExecutions({symbol,readExecutions}) {
 const [data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  let active=true,timer,busy=false,dirty=false;
  const load=async()=>{
   if(busy){dirty=true;return;}busy=true;dirty=false;clearTimeout(timer);
   try{const result=await readExecutions(symbol);if(active){setData(result);setError('');}}
   catch(e){if(active)setError(e.message||'No se pudieron consultar las ejecuciones.');}
   finally{busy=false;if(active)timer=setTimeout(load,dirty?1000:15000);}
  };
  const unsubscribe=window.binanceDemo?.onAccountChanged?.(event=>{
   if(event.environment&&event.environment!=='REAL')return;
   if(event.symbol&&event.symbol!==symbol)return;
   if(event.delta?.order&&!(Number(event.delta.order.filled)>0))return;
   if(busy){dirty=true;return;}clearTimeout(timer);timer=setTimeout(load,500);
  });
  load();return()=>{active=false;clearTimeout(timer);unsubscribe?.();};
 },[symbol,readExecutions]);
 const visible=data?.symbol===symbol?data:null;
 return <Box>
  {error&&<Alert severity="warning">{error}{visible?' · Datos anteriores; no se actualizaron.':''}</Alert>}
  {visible?.limitReached&&<Alert severity="info">Se alcanzó el límite de 1.000 ejecuciones. Esta lista puede estar incompleta.</Alert>}
  <Table stickyHeader size="small"><TableHead><TableRow>{['Fecha','Par','Compra / venta','Precio','Cantidad','Comisión','Resultado realizado (USDT)','Orden'].map(t=><TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>
   {visible?.executions.map(e=><TableRow key={e.id}><TableCell>{new Date(e.time).toLocaleString('es-AR')}</TableCell><TableCell><PairLabel symbol={e.symbol}/></TableCell><TableCell sx={{color:e.side==='BUY'?'success.main':'error.main'}}>{e.side==='BUY'?'Compra':'Venta'}</TableCell><TableCell>{displayPrice(e.price)}</TableCell><TableCell>{Number(e.quantity).toLocaleString('es-AR',{maximumFractionDigits:8})}</TableCell><TableCell>{displayMoney(e.commission)} {e.commissionAsset}</TableCell><TableCell sx={{color:Number(e.realizedPnl)<0?'error.main':Number(e.realizedPnl)>0?'success.main':'text.secondary'}}>{displayMoney(e.realizedPnl)}</TableCell><TableCell>{e.orderId}</TableCell></TableRow>)}
  </TableBody></Table>
  {visible&&!visible.executions.length&&<Typography variant="caption" sx={{p:1}}>Sin ejecuciones para este par en el período consultado.</Typography>}
 </Box>;
}
