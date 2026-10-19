import React,{useRef,useState} from 'react';
import {Alert,Box,Button,Dialog,DialogActions,DialogContent,DialogTitle,FormControlLabel,MenuItem,Switch,TextField,Typography} from '@mui/material';
import {configurationDraft,configurationChanges,configuredPrice,configurationIdentity} from '../services/positionConfiguration';
import {displayMoney,displayPrice} from '../services/displayNumbers';
import PairLabel from './PairLabel';
export default function PositionConfiguration({engine,position,onClose}) {
 const real=engine.mode==='REAL',initial=useRef(position),[draft,setDraft]=useState(()=>configurationDraft(position,real));
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(false),lock=useRef(false);
 const current=engine.positions.find(p=>p.id===initial.current.id);
 const changed=!current||configurationIdentity(current)!==configurationIdentity(initial.current);
 let changes=[],invalid='';try{changes=configurationChanges(draft,initial.current);}catch(e){invalid=e.message;}
 const rowChange=(i,fields)=>setDraft(old=>({...old,rows:old.rows.map((row,n)=>n===i?{...row,...fields}:row)}));
 const trailChange=fields=>setDraft(old=>({...old,trail:{...old.trail,...fields}}));
 const disabled=busy||changed||reload||!engine.capabilities.edit;
 async function save(){
  if(lock.current||disabled||invalid||!changes.length)return;
  lock.current=true;setBusy(true);setError('');
  try{await engine.actions.configurePosition(initial.current,changes);onClose();}
  catch(e){setError(e.message);setReload(true);}
  finally{lock.current=false;setBusy(false);}
 }
 return <Dialog open fullWidth maxWidth="sm" onClose={()=>{if(!busy)onClose();}} aria-labelledby="position-config-title">
  <DialogTitle id="position-config-title" sx={{display:'flex',gap:1,alignItems:'center'}}><PairLabel symbol={position.symbol}/><Typography color={position.side==='SHORT'?'error.main':'success.main'}>{position.side} · {position.leverage}x</Typography></DialogTitle>
  <DialogContent sx={{display:'grid',gap:1.5}}>
   {draft.rows.map((row,i)=><Box key={row.order?.id||row.kind} sx={{display:'grid',gridTemplateColumns:'92px 95px 1fr',gap:1,pt:.75,alignItems:'center'}}>
    <FormControlLabel sx={{m:0}} label={row.kind} control={<Switch size="small" checked={row.enabled} disabled={disabled} onChange={e=>rowChange(i,{enabled:e.target.checked})}/>}/>
    <TextField select size="small" label="Unidad" value={row.mode} disabled={disabled||!row.enabled} onChange={e=>{const mode=e.target.value;let price;try{price=Number(configuredPrice({...row,enabled:true},initial.current));}catch{price=initial.current.averagePrice;}const factor=(position.side==='SHORT'?-1:1)*(row.kind==='SL'?-1:1);rowChange(i,{mode,value:String(mode==='PRICE'?price:Math.abs((price/initial.current.averagePrice-1)*100*factor))});}}><MenuItem value="PRICE">Precio</MenuItem><MenuItem value="PERCENT">%</MenuItem></TextField>
    <TextField size="small" label={row.kind+(row.mode==='PRICE'?' precio':' %')} value={row.value} disabled={disabled||!row.enabled} inputProps={{inputMode:'decimal'}} onChange={e=>rowChange(i,{value:e.target.value.replace(',','.')} )}/>
   </Box>)}
   <Box><FormControlLabel label="Trailing take profit" control={<Switch checked={draft.trail.enabled} disabled={disabled} onChange={e=>trailChange({enabled:e.target.checked})}/>}/><Typography variant="caption" color="text.secondary">{current?.trailingState?.status|| (position.trailingActive?'ACTIVE':'Sin activar')}</Typography></Box>
   {draft.trail.enabled&&<Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1}}><TextField size="small" label="Activación %" value={draft.trail.activation} disabled={disabled} onChange={e=>trailChange({activation:e.target.value.replace(',','.')})}/><TextField size="small" label="Retroceso %" value={draft.trail.callback} disabled={disabled} onChange={e=>trailChange({callback:e.target.value.replace(',','.')})}/></Box>}
   <Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1,p:1.25,bgcolor:'action.hover',borderRadius:1,fontSize:12}}>
    <span>Entrada: {displayPrice(position.averagePrice)}</span><span>Marca: {displayPrice(current?.currentPrice??position.currentPrice)}</span>
    <span>Equilibrio: {displayPrice(position.breakEvenPrice)}</span><span>Liquidación: {displayPrice(position.liquidationPrice)}</span>
    <span>Margen: {displayMoney(real?position.initialMargin:position.usedInitialMargin)} USDT</span><span>Riesgo {position.marginType==='ISOLATED'?'posición':'cuenta CROSS'}: {position.marginRatio==null?'—':displayMoney(position.marginRatio)+'%'}</span>
    {draft.rows.map((row,i)=>{let price;try{price=Number(configuredPrice(row,initial.current));}catch{return null;}const qty=!row.order?.closePosition&&Number(row.order?.quantity)>0?Math.min(position.quantity,Number(row.order.quantity)):position.quantity;const pnl=(price-position.averagePrice)*qty*(position.side==='SHORT'?-1:1);return <span key={i}>{row.kind}: {row.enabled?displayMoney(pnl)+' USDT bruto':'Sin '+row.kind}</span>;})}
    <span>Comisiones de entrada: {position.openCommissionUsdt==null?'—':displayMoney(position.openCommissionUsdt)+' USDT'}</span>
   </Box>
   {changed&&<Alert severity="info">La posición o sus órdenes cambiaron. Cerrá y abrí Configurar para usar los datos actuales.</Alert>}
   {invalid&&<Alert severity="warning">{invalid}</Alert>}{error&&<Alert severity="error">{error} Cerrá y revisá el estado actualizado antes de volver a guardar.</Alert>}
  </DialogContent>
  <DialogActions><Button disabled={busy} onClick={onClose}>Cancelar</Button><Button variant="contained" disabled={disabled||!!invalid||!changes.length} onClick={save}>{busy?'Guardando…':'Guardar cambios'}</Button></DialogActions>
 </Dialog>;
}
