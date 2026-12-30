import {useDefense} from './DefenseSettings';
import React,{useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,Dialog,DialogActions,DialogContent,DialogTitle,FormControlLabel,MenuItem,Switch,TextField,Typography} from '@mui/material';
import {configurationDraft,configurationChanges,configuredPrice,configurationIdentity} from '../services/positionConfiguration';
import {displayMoney,displayPrice} from '../services/displayNumbers';
import PairLabel from './PairLabel';
export default function PositionConfiguration({engine,position,onClose}) {
 const real=engine.mode==='REAL',initial=useRef(position),[draft,setDraft]=useState(()=>configurationDraft(position,real));
 const defense=useDefense(real,position.symbol);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(false),lock=useRef(false),retry=useRef(0),retryPosition=useRef(null),[retryPending,setRetryPending]=useState(false);
 const current=engine.positions.find(p=>p.id===initial.current.id);
 const [offset,setOffset]=useState({x:0,y:0}),drag=useRef(null);
 const changed=!current||configurationIdentity(current)!==configurationIdentity(initial.current);
 let changes=[],invalid='';try{changes=configurationChanges(draft,initial.current);}catch(e){invalid=e.message;}
 useEffect(()=>{if(current&&changed&&!busy&&current.side===initial.current.side)reloadData();},[current,changed,busy,reload]); // eslint-disable-line react-hooks/exhaustive-deps
 function reloadData(){
  if(!current||busy)return;
  const fresh=configurationDraft(current,real),before=configurationDraft(initial.current,real);
  fresh.rows=fresh.rows.map(row=>{
   const edited=draft.rows.find(old=>old.kind===row.kind&&(old.order?.id===row.order?.id||!old.order||!row.order))||(draft.rows.filter(old=>old.kind===row.kind).length===1&&draft.rows.find(old=>old.kind===row.kind));
   if(!edited)return row;
   const old=before.rows.find(item=>item.kind===edited.kind&&item.order?.id===edited.order?.id);
   const fields={};for(const key of ['enabled','mode','value'])if(!old||edited[key]!==old[key])fields[key]=edited[key];
   return {...row,...fields};
  });
  for(const key of Object.keys(draft.trail))if(draft.trail[key]!==before.trail[key])fresh.trail[key]=draft.trail[key];
  initial.current=current;setDraft(fresh);setReload(false);setError('');
 }
 useEffect(()=>{if(retryPending&&!busy&&current&&current!==retryPosition.current&&!changed&&!reload){setRetryPending(false);save();}},[retryPending,busy,current,changed,reload]); // eslint-disable-line react-hooks/exhaustive-deps
 const rowChange=(i,fields)=>setDraft(old=>({...old,rows:old.rows.map((row,n)=>n===i?{...row,...fields}:row)}));
 const trailChange=fields=>setDraft(old=>({...old,trail:{...old.trail,...fields}}));
 const disabled=busy||!engine.capabilities.edit;
 async function save(){
  if(lock.current||disabled||changed||reload||invalid||defense.invalid||(!changes.length&&!defense.dirty))return;
  lock.current=true;setBusy(true);setError('');
  try{if(defense.dirty)await defense.save(initial.current.exchangeIdentity);if(changes.length)await engine.actions.configurePosition(initial.current,changes);retry.current=0;onClose();}
  catch(e){if(retry.current<2&&/^La posición cambió;( abrí nuevamente Configurar\.| revisá los niveles\.)$|^La posición cambió antes de modificar la protección\.$/.test(e.message)){retry.current++;retryPosition.current=current;setRetryPending(true);engine.refresh?.();}else{setError(e.message);setReload(true);engine.refresh?.();}}
  finally{lock.current=false;setBusy(false);}
 }
 return <Dialog open fullWidth maxWidth="sm" PaperProps={{style:{transform:`translate(${offset.x}px,${offset.y}px)`}}} onClose={()=>{if(!busy)onClose();}} aria-labelledby="position-config-title">
  <DialogTitle id="position-config-title" onPointerDown={e=>{if(e.button!==0)return;const rect=e.currentTarget.closest('[role="dialog"]').getBoundingClientRect();drag.current={x:e.clientX,y:e.clientY,offset,rect};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const d=drag.current;if(!d)return;setOffset({x:d.offset.x+Math.max(-d.rect.left,Math.min(window.innerWidth-d.rect.right,e.clientX-d.x)),y:d.offset.y+Math.max(-d.rect.top,Math.min(window.innerHeight-d.rect.bottom,e.clientY-d.y))});}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}} sx={{display:'flex',gap:1,alignItems:'center',cursor:'move',touchAction:'none',userSelect:'none'}}><PairLabel symbol={position.symbol}/><Typography color={position.side==='SHORT'?'error.main':'success.main'}>{position.side} · {position.leverage}x</Typography></DialogTitle>
  <DialogContent sx={{display:'grid',gap:1.5}}>
   {draft.rows.map((row,i)=><Box key={row.order?.id||row.kind} sx={{display:'grid',gridTemplateColumns:'92px 95px 1fr',gap:1,pt:.75,alignItems:'center'}}>
    <FormControlLabel sx={{m:0}} label={row.kind} control={<Switch size="small" checked={row.enabled} disabled={disabled} onChange={e=>rowChange(i,{enabled:e.target.checked})}/>}/>
    <TextField select size="small" label="Unidad" value={row.mode} disabled={disabled||!row.enabled} onChange={e=>{const mode=e.target.value;let price;try{price=Number(configuredPrice({...row,enabled:true},initial.current));}catch{price=initial.current.averagePrice;}const factor=(position.side==='SHORT'?-1:1)*(row.kind==='SL'?-1:1);rowChange(i,{mode,value:String(mode==='USDT'?Math.abs(price-initial.current.averagePrice)*(row.order?.closePosition===false&&Number(row.order.quantity)>0?Math.min(Number(initial.current.quantity),Number(row.order.quantity)):Number(initial.current.quantity)):mode==='PRICE'?price:Math.abs((price/initial.current.averagePrice-1)*100*factor))});}}><MenuItem value="PRICE">Precio</MenuItem><MenuItem value="PERCENT">%</MenuItem>{row.kind==='TP'&&<MenuItem value="USDT">USDT brutos</MenuItem>}</TextField>
    <TextField size="small" label={row.mode==='USDT'?'Ganancia USDT bruta':row.kind+(row.mode==='PRICE'?' precio':' %')} value={row.value} disabled={disabled||!row.enabled} inputProps={{inputMode:'decimal'}} onChange={e=>rowChange(i,{value:e.target.value.replace(',','.')} )}/>
   </Box>)}
   <Box><FormControlLabel label="Trailing take profit" control={<Switch checked={draft.trail.enabled} disabled={disabled} onChange={e=>trailChange({enabled:e.target.checked})}/>}/><Typography variant="caption" color="text.secondary">{!draft.trail.enabled?'Desactivado':current?.trailingState?.status|| (position.trailingActive?'ACTIVE':'Sin activar')}</Typography></Box>
   {draft.trail.enabled&&<Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1}}><TextField size="small" label="Activación %" value={draft.trail.activation} disabled={disabled} onChange={e=>trailChange({activation:e.target.value.replace(',','.')})}/><TextField size="small" label="Retroceso %" value={draft.trail.callback} disabled={disabled} onChange={e=>trailChange({callback:e.target.value.replace(',','.')})}/></Box>}
   {real&&defense.control}
   <Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1,p:1.25,bgcolor:'action.hover',borderRadius:1,fontSize:12}}>
    <span>Entrada: {displayPrice(position.averagePrice)}</span><span>Marca: {displayPrice(current?.currentPrice??position.currentPrice)}</span>
    <span>Equilibrio: {displayPrice(position.breakEvenPrice)}</span><span>Liquidación: {displayPrice(position.liquidationPrice)}</span>
    <span>Margen: {displayMoney(real?position.initialMargin:position.usedInitialMargin)} USDT</span><span>Riesgo {position.marginType==='ISOLATED'?'posición':'cuenta CROSS'}: {position.marginRatio==null?'—':displayMoney(position.marginRatio)+'%'}</span>
    {draft.rows.map((row,i)=>{let price;try{price=Number(configuredPrice(row,initial.current));}catch{return null;}const qty=!row.order?.closePosition&&Number(row.order?.quantity)>0?Math.min(position.quantity,Number(row.order.quantity)):position.quantity;const pnl=(price-position.averagePrice)*qty*(position.side==='SHORT'?-1:1);return <span key={i}>{row.kind}: {row.enabled?(real&&row.mode!=='PRICE'?String(price)+' · ':'')+displayMoney(pnl)+' USDT bruto':'Sin '+row.kind}</span>;})}
    <span>Comisiones de entrada: {position.openCommissionUsdt==null?'—':displayMoney(position.openCommissionUsdt)+' USDT'}</span>
   </Box>
   {(!current||reload)&&<Alert severity="info" action={<Button disabled={!current||busy} onClick={reloadData}>Actualizar datos</Button>}>La posición o sus órdenes cambiaron o requieren revisión. Actualizá los datos y revisá tus valores antes de guardar.</Alert>}
   {invalid&&<Alert severity="warning">{invalid}</Alert>}{error&&<Alert severity="error">{error}</Alert>}
  </DialogContent>
  <DialogActions><Button disabled={busy} onClick={onClose}>Cancelar</Button><Button variant="contained" disabled={disabled||changed||reload||!!invalid||!!defense.invalid||(!changes.length&&!defense.dirty)} onClick={save}>{busy?'Guardando…':'Guardar cambios'}</Button></DialogActions>
 </Dialog>;
}
