import GridDistanceFields from './GridDistanceFields';
import React, {useState,useRef,useEffect} from 'react';
import {Alert,Box,Button,MenuItem,TextField,Typography,Table,TableHead,TableBody,TableRow,TableCell} from '@mui/material';
import {displayMoney,displayPrice} from '../services/displayNumbers';
const labels={ACTIVE:'Activo',PAUSED:'Pausado',FINISHED:'Finalizado',CANCELED:'Cancelado',WAITING:'Esperando',FILLED:'Ejecutado',PARTIAL:'Parcial',UNFILLED:'Sin ejecución',SKIPPED:'Cancelado',UNKNOWN:'Por verificar',PENDING:'En Binance',SETTLING:'Conciliando',SENDING:'Enviando',REJECTED:'Rechazado',REVIEW:'Revisar en Binance'};
export default function RealGridControls({engine,position,existingOnly=false}) {
 const [unit,setUnit]=useState('USDT'),[amount,setAmount]=useState('10'),[count,setCount]=useState('2'),[step,setStep]=useState('1'),[factor,setFactor]=useState('1.8');
 const [initial,setInitial]=useState('1.8'),[multiplier,setMultiplier]=useState('');
 const [review,setReview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[clock,setClock]=useState(Date.now);
 const lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;const t=setInterval(()=>setClock(Date.now()),1000);return()=>{mounted.current=false;clearInterval(t);};},[]);
 const grid=(engine.grids||[]).find(g=>g.symbol===position.symbol&&!['FINISHED','CANCELED'].includes(g.status));
 const last=grid||(engine.grids||[]).find(g=>g.symbol===position.symbol);
 const ready=engine.capabilities.create&&!busy;
 async function run(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(mounted.current)setError(e.message);}finally{lock.current=false;if(mounted.current)setBusy(false);}}
 const field=(label,value,setter)=><TextField size="small" label={label} value={value} disabled={busy} inputProps={{inputMode:'decimal'}} onChange={e=>{setter(e.target.value.replace(',','.'));setReview(null);}}/>;
 const control=action=>run(async()=>{const r=await engine.actions.controlGrid({id:grid.id,action});if(mounted.current)setMessage(r.message);});
 const rows=review?.levels||last?.levels||[];
 return <Box sx={{display:'grid',gap:1,borderTop:'1px solid',borderColor:'divider',pt:1}}>
  <Typography variant="subtitle2">Grid REAL · {position.symbol} · reentradas</Typography>
  {!grid&&!existingOnly&&<>
   <Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1}}>
    <TextField select size="small" label="Presupuesto en" value={unit} disabled={busy} onChange={e=>{setUnit(e.target.value);setReview(null);}}><MenuItem value="USDT">USDT</MenuItem><MenuItem value="PERCENT">% disponible</MenuItem></TextField>
    {field('Presupuesto total',amount,setAmount)}{field('Reentradas',count,setCount)}<GridDistanceFields step={step} initial={initial} multiplier={multiplier} onStep={v=>{setStep(v);setReview(null);}} onInitial={v=>{setInitial(v);setReview(null);}} onMultiplier={v=>{setMultiplier(v);setReview(null);}} disabled={busy}/>{field('Factor de importe',factor,setFactor)}
   </Box>
   <Typography variant="caption">Presupuesto adicional para todas las reentradas, con margen y comisiones. La entrada actual no se incluye. Reentradas LIMIT alojadas en Binance.</Typography>
   <Button disabled={!ready} onClick={()=>run(async()=>{setReview(null);const r=await engine.queries.previewGrid({symbol:position.symbol,budget:{unit,amount},count:Number(count),stepPercent:step,factor,...(multiplier!==''?{initialStepPercent:initial,distanceMultiplier:multiplier}:{})});if(mounted.current)setReview(r);})}>Calcular grid REAL</Button>
  </>}
  {grid&&<><Typography>{labels[grid.status]||grid.status} · Reserva {displayMoney(grid.remainingBudget)} USDT</Typography><Typography variant="caption">{grid.message}</Typography><Box sx={{display:'flex',flexWrap:'wrap'}}>{grid.executionMode!=='EXCHANGE'&&<Button disabled={busy||(grid.status!=='ACTIVE'&&!ready)} onClick={()=>control(grid.status==='ACTIVE'?'PAUSE':'RESUME')}>{grid.status==='ACTIVE'?'Pausar grid':'Reanudar grid'}</Button>}<Button disabled={busy} color="warning" onClick={()=>control('CANCEL')}>Cancelar reentradas</Button></Box></>}
  {!!rows.length&&<Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Nivel','Precio','Cantidad','USDT','Ejecutado'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(l=><TableRow key={l.index}><TableCell>G{l.index+1}</TableCell><TableCell>{displayPrice(l.price)}</TableCell><TableCell>{l.quantity}</TableCell><TableCell>{displayMoney(l.notional)}</TableCell><TableCell>{(100*Number(l.executedQty||0)/Number(l.quantity)).toFixed(0)}% · {labels[l.status]||'Revisión'}</TableCell></TableRow>)}</TableBody></Table></Box>}
  {review&&!grid&&<><Typography variant="caption">Reserva máxima {displayMoney(review.budgetCap)} USDT · Costo previsto {displayMoney(review.estimatedRequired)} USDT. TP {review.protectionSettings?.tpMode==='PRICE'?displayPrice(review.protectionSettings.tpPrice)+' USDT':displayMoney(review.protectionSettings?.tpPercent)+'%'} · SL {displayMoney(review.protectionSettings?.slPercent)}%. Se conservan estas distancias respecto del promedio nuevo tras cada ejecución; reemplazarlos tiene un intervalo sin ese nivel. Una respuesta incierta detiene nuevas entradas.</Typography><Button variant="contained" color="warning" disabled={!ready||clock-review.at>30000} onClick={()=>run(async()=>{const token=review.token;setReview(null);const r=await engine.actions.activateGrid(token);if(mounted.current)setMessage(r.message);})}>Confirmar y activar grid REAL</Button></>}
  {message&&<Alert severity="info">{message}</Alert>}{error&&<Alert severity="error">{error}</Alert>}
 </Box>;
}
