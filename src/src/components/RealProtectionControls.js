import React, { useState, useRef, useEffect } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material';
import { displayPrice } from '../services/displayNumbers';
export default function RealProtectionControls({engine,position}) {
 const [orderId,setOrderId]=useState(''),[price,setPrice]=useState(''),[review,setReview]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [tp,setTp]=useState('1'),[sl,setSl]=useState('3');
 async function install(resume=false){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await engine.actions.protectPosition(position,resume?{resume:true}:{tpPercent:tp,slPercent:sl});if(mounted.current)setMessage('TP/SL actualizados.');}catch(e){if(mounted.current)setError(e.message);}finally{lock.current=false;if(mounted.current)setBusy(false);}}
 const lock=useRef(false), mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const orders=(position.orders || []).filter(o=>o.editableProtection && o.status==='NEW');
 const selected=orders.find(o=>o.id===orderId);
 const valid=selected && /^\d+(\.\d{1,18})?$/.test(price) && Number(price)>0 && Number.isFinite(Number(price));
 const ready=engine.capabilities.create && !busy;
 const changed=review && !orders.some(o=>o.clientAlgoId===review.order.clientAlgoId && o.triggerPrice===review.order.triggerPrice);
 async function confirm(){
  if(lock.current || !review || changed || !ready)return;
  const request=review;setReview(null);lock.current=true;setBusy(true);setError('');setMessage('');
  try {
   const result=await engine.actions.moveProtection(request.position,request.order,request.price);
   if(mounted.current){if(result?.change?.phase==='CONFIRMED')setMessage('Cambio de protección confirmado por Binance.');else setError('Cambio sin confirmar. Revisá el estado de protección antes de repetir.');}
  }catch(e){if(mounted.current)setError(e.message);}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <Box sx={{display:'grid',gap:1,borderTop:'1px solid',borderColor:'divider',pt:1}}>
  <Typography variant="subtitle2">TP / SL de la posición REAL</Typography>
  {!orders.length ? <Typography variant="caption">No hay protecciones propias activas para modificar. Las órdenes externas se consultan en Pendientes y se gestionan en Binance.</Typography> : <>
   <TextField select size="small" label="Protección a modificar" value={selected?orderId:''} disabled={busy} onChange={e=>{setOrderId(e.target.value);setPrice(String(orders.find(o=>o.id===e.target.value)?.triggerPrice || ''));setReview(null);}}>
    {orders.map(o=><MenuItem key={o.id} value={o.id}>{o.editableProtection} · {displayPrice(o.triggerPrice)}</MenuItem>)}
   </TextField>
   <TextField size="small" label="Nuevo precio de protección" value={price} disabled={busy} inputProps={{inputMode:'decimal'}} onChange={e=>{setPrice(e.target.value.replace(',','.'));setReview(null);}} />
   <Button disabled={!ready || !valid} onClick={()=>setReview({position,order:{...selected},price})}>Revisar cambio TP / SL</Button>
  </>}
  {!orders.length&&<Box sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)',gap:1}}><TextField size="small" label="TP %" value={tp} disabled={busy} onChange={e=>setTp(e.target.value.replace(',','.'))}/><TextField size="small" label="SL %" value={sl} disabled={busy} onChange={e=>setSl(e.target.value.replace(',','.'))}/><Button disabled={!ready} onClick={()=>install()}>Guardar TP/SL</Button></Box>}
  {orders.length<2&&<Button disabled={!ready} onClick={()=>install(true)}>Completar TP/SL pendientes</Button>}
  {message && <Alert severity="success">{message}</Alert>}{error && <Alert severity="error">{error}</Alert>}
  <Dialog open={!!review} onClose={()=>{if(!busy)setReview(null);}}><DialogTitle>Modificar protección REAL</DialogTitle><DialogContent>
   <Typography>{position.symbol} · {review?.order.editableProtection}: {displayPrice(review?.order.triggerPrice)} → {displayPrice(review?.price)}</Typography>
   <Typography variant="body2">Se cancela el nivel anterior y se crea el nuevo. Hay un intervalo sin esa protección; si falla el reemplazo, la aplicación informará que está incompleto. Binance se vuelve a consultar antes del cambio.</Typography>
   {changed && <Alert severity="warning">La orden cambió. Actualizá y revisá nuevamente.</Alert>}
  </DialogContent><DialogActions><Button onClick={()=>setReview(null)} disabled={busy}>Cancelar</Button><Button color="warning" disabled={!ready || changed} onClick={confirm}>Confirmar cambio REAL</Button></DialogActions></Dialog>
 </Box>;
}
