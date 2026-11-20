import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,Dialog,DialogActions,DialogContent,DialogTitle,FormControlLabel,Radio,RadioGroup,Table,TableBody,TableCell,TableHead,TableRow,Typography} from '@mui/material';
const size=n=>(Number(n||0)/1048576).toLocaleString('es-AR',{maximumFractionDigits:2})+' MB';
export default function BacktestStorage({commitRef,onDirty,active}){
 const api=window.futuraBacktest,[data,setData]=useState(null),[target,setTarget]=useState(''),[mode,setMode]=useState('keep'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmation,setConfirmation]=useState(null),lock=useRef(false),alive=useRef(true);
 const load=useCallback(async()=>{if(!api?.storage)return;const info=await api.storage();if(alive.current)setData(info);},[api]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(active)load().catch(e=>setError(e.message));},[active,load]); // Refresh only when opening storage, not polling archive files.
 const run=async fn=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(alive.current)setError(e.message);}finally{lock.current=false;if(alive.current)setBusy(false);}};
 if(commitRef)commitRef.current=async()=>{
  if(!target)return;if(lock.current)throw Error('Esperá a que termine la administración de históricos.');
  if(mode==='copy'){const accepted=await new Promise(resolve=>setConfirmation({copy:true,resolve}));if(!accepted)throw Error('Copia cancelada; la carpeta no cambió.');}
  lock.current=true;setBusy(true);try{await api.changeStorage({directory:target,mode,confirm:mode==='copy'});setTarget('');onDirty(false);await load();}finally{lock.current=false;setBusy(false);}
 };
 const dismiss=()=>{confirmation?.resolve?.(false);setConfirmation(null);};
 return <Box sx={{display:'grid',gap:1}}><Typography variant="h6">Históricos de Backtesting</Typography>
 {!api?.storage&&<Alert severity="info">Esta función requiere el portable actualizado.</Alert>}
 {error&&<Alert severity="error">{error}</Alert>}{busy&&<Typography role="status" variant="caption">Administrando históricos…</Typography>}
 <Typography sx={{overflowWrap:'anywhere'}}>Carpeta actual: {data?.directory||'Sin consultar'}</Typography>
 <Typography variant="caption">{data?.count||0} archivos · {size(data?.bytes)}. Resultados, perfiles y claves permanecen en su ubicación actual. Solo se gestionan ZIP reconocidos con su archivo SHA-256; los archivos ajenos o no identificados se conservan.</Typography>
 <Box sx={{display:'flex',flexWrap:'wrap',gap:1}}><Button disabled={busy||!api?.storage} onClick={()=>run(load)}>Actualizar</Button><Button disabled={busy||!api?.openStorage} onClick={()=>run(()=>api.openStorage())}>Abrir carpeta</Button><Button disabled={busy||data?.busy||!api?.chooseStorage} onClick={()=>run(async()=>{const dir=await api.chooseStorage();if(dir&&dir!==data?.directory){setTarget(dir);onDirty(true);}})}>Elegir carpeta</Button></Box>
 {data?.busy&&<Alert severity="info">Hay una tarea activa. Cancelala o esperá a que termine y pulsá Actualizar.</Alert>}
 {target&&<Box><Typography sx={{overflowWrap:'anywhere'}}>Destino pendiente: {target}</Typography><RadioGroup value={mode} onChange={e=>setMode(e.target.value)}><FormControlLabel value="keep" control={<Radio/>} label="Usar la nueva carpeta; conservar los archivos anteriores donde están"/><FormControlLabel value="copy" control={<Radio/>} label="Copiar y verificar los históricos; conservar también el origen"/></RadioGroup><Typography variant="caption">La ubicación cambia al presionar GUARDAR.</Typography></Box>}
 <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Par','Meses','Archivos','Espacio',''].map((x,i)=><TableCell key={i}>{x}</TableCell>)}</TableRow></TableHead><TableBody>{data?.pairs.map(p=><TableRow key={p.symbol}><TableCell>{p.symbol}</TableCell><TableCell sx={{maxWidth:400,overflowWrap:'anywhere'}}>{p.months.join(' · ')}</TableCell><TableCell>{p.count}</TableCell><TableCell>{size(p.bytes)}</TableCell><TableCell><Button color="error" disabled={busy||data.busy} onClick={()=>run(async()=>setConfirmation(await api.previewCacheDelete(p.symbol)))}>Eliminar {p.symbol}</Button></TableCell></TableRow>)}</TableBody></Table></Box>
 <Button color="error" sx={{justifySelf:'start'}} disabled={busy||data?.busy||!data?.count} onClick={()=>run(async()=>setConfirmation(await api.previewCacheDelete(null)))}>Limpiar toda la caché</Button>
 <Dialog open={!!confirmation} onClose={busy?undefined:dismiss}><DialogTitle>{confirmation?.copy?'Confirmar copia de históricos':'Eliminar históricos'}</DialogTitle><DialogContent>{confirmation?.copy?`${data?.count||0} archivos · ${size(data?.bytes)}. Se verificará la integridad y se conservará el origen.`:`${confirmation?.symbol||'Todos los pares'} · ${confirmation?.count||0} archivos · ${size(confirmation?.bytes)}. Podrán descargarse de nuevo. No se eliminan resultados, perfiles ni archivos ajenos.`}</DialogContent><DialogActions><Button disabled={busy} onClick={dismiss}>Cancelar</Button><Button disabled={busy} onClick={()=>{if(confirmation.copy){confirmation.resolve(true);setConfirmation(null);}else void run(async()=>{await api.deleteCache({token:confirmation.token,confirm:true});setConfirmation(null);await load();});}}>Confirmar</Button></DialogActions></Dialog>
 </Box>;
}
