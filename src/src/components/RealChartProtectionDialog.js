import React,{useState,useRef,useEffect} from 'react';
import {Alert,Button,Dialog,DialogActions,DialogContent,DialogTitle,Typography} from '@mui/material';
import {displayPrice} from '../services/displayNumbers';
export default function RealChartProtectionDialog({engine,request,onClose}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[,setClock]=useState(Date.now);
 const lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;const t=setInterval(()=>setClock(Date.now()),1000);return()=>{mounted.current=false;clearInterval(t);};},[]);
 const position=engine.positions.find(p=>p.id===request?.position.id);
 const order=position?.orders.find(o=>o.clientAlgoId===request?.order.clientAlgoId&&o.editableProtection===request?.order.editableProtection&&o.status==='NEW');
 const changed=!!request&&(!position||position.chartEditsBlocked||!order||String(order.triggerPrice)!==String(request.order.triggerPrice)||JSON.stringify(position.exchangeIdentity)!==JSON.stringify(request.position.exchangeIdentity)||engine.selectedSymbol!==request.position.symbol);
 const expired=!!request&&(Date.now()-request.at>30000||Date.now()<request.at);
 const ready=engine.capabilities.edit&&!busy&&!changed&&!expired;
 async function confirm(){
  if(lock.current||!ready||!request)return;lock.current=true;setBusy(true);setMessage('');const chosen=request;onClose();
  try{const result=await engine.actions.moveProtection(chosen.position,chosen.order,chosen.price);if(mounted.current)setMessage(result?.change?.phase==='CONFIRMED'?'Cambio confirmado por Binance.':'Cambio sin confirmar. Revisá las protecciones antes de repetir.');}
  catch(e){if(mounted.current)setMessage(e.message);}finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <>
  {message&&<Alert severity="info" onClose={()=>setMessage('')}>{message}</Alert>}
  <Dialog open={!!request} onClose={()=>{if(!busy)onClose();}}><DialogTitle>Revisar cambio desde el gráfico REAL</DialogTitle><DialogContent>
   <Typography>{request?.position.symbol} · {request?.order.editableProtection}: {displayPrice(request?.order.triggerPrice)} → {displayPrice(request?.price)}</Typography>
   <Typography variant="body2">Soltar la línea no envía cambios. Al confirmar se cancela el nivel anterior y se crea el nuevo; durante el reemplazo puede faltar esa protección. Binance se vuelve a consultar antes de modificar.</Typography>
   {changed&&<Alert severity="warning">La posición u orden cambió. Cancelá y arrastrá nuevamente.</Alert>}
   {expired&&<Alert severity="warning">La revisión venció. Volvé a arrastrar el nivel.</Alert>}
  </DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>Cancelar</Button><Button color="warning" disabled={!ready} onClick={confirm}>Confirmar cambio REAL</Button></DialogActions></Dialog>
 </>;
}
