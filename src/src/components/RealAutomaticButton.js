import React,{useState} from 'react';
import {Alert,Box,Button,Dialog,DialogActions,DialogContent,DialogTitle,Typography} from '@mui/material';
import {useAutomaticTrading} from '../context/AutomaticTradingContext';
export default function RealAutomaticButton(){
 const a=useAutomaticTrading(),[review,setReview]=useState(null);
 const signature=JSON.stringify(a.config),unchanged=review===signature;
 return <>
  <Button size="small" variant={a.enabled?'contained':'outlined'} title={a.message || (a.enabled ? 'Automático activado' : 'Automático apagado')} aria-pressed={a.enabled} disabled={a.busy} onClick={()=>a.enabled?a.stop():setReview(signature)}>Automático</Button>
  <Dialog open={review!==null} onClose={()=>setReview(null)}><DialogTitle>Activar automático REAL</DialogTitle><DialogContent>
   <Typography>Se enviarán órdenes con dinero real por alertas nuevas. Subida → SHORT; bajada → LONG.</Typography>
   <Box sx={{my:1}}><Typography>Presupuesto total por operación: {a.config?.budget.amount} {a.config?.budget.unit==='PERCENT'?'% del disponible':'USDT'}, con comisiones.</Typography><Typography>Máximo de posiciones/ciclos: {a.config?.maxOpenPositions} · {a.config?.leverage}x · {a.config?.marginType}</Typography><Typography>Entrada a mercado · {a.config?.grid?`${a.config.grid.count} reentradas locales`: 'Sin reentradas'} · TP {a.config?.protection.tpPercent}% · SL {a.config?.protection.slPercent}%</Typography><Typography>Perfiles ON: {a.config?.profiles.map(p=>p.name).join(', ')||'Ninguno'}</Typography></Box>
   <Typography variant="body2">El apalancamiento y margen deben coincidir con Binance para cada par. Se comprobará el presupuesto del conjunto antes de entrar. El grid y trailing requieren aplicación abierta. TP/SL se instalan después de la entrada. Si algo queda incompleto, se detienen entradas nuevas y se informa.</Typography>
   <Typography variant="body2" sx={{mt:1}}>Detener Automático no cierra posiciones ni detiene grids ya activados. Cambiar parámetros/perfiles, detener Escanear o reiniciar exige activar nuevamente.</Typography>
   {a.error&&<Alert severity="error">{a.error}</Alert>}{!unchanged&&<Alert severity="warning">La configuración cambió. Cancelá y revisá nuevamente.</Alert>}
  </DialogContent><DialogActions><Button onClick={()=>setReview(null)}>Cancelar</Button><Button color="warning" disabled={a.busy||!!a.error||!unchanged} onClick={()=>{setReview(null);a.arm();}}>Activar con dinero REAL</Button></DialogActions></Dialog>
 </>;
}
export function AutomaticStatus(){const a=useAutomaticTrading();return a.message?<Alert sx={{mx:1.5,mt:1}} severity={a.enabled?'info':'warning'}>{a.message}</Alert>:null;}

export function AutomaticActivity(){
 const a=useAutomaticTrading();
 const labels={DONE:'Ejecutada',SKIPPED:'Omitida',REVIEW:'Revisar',PROCESSING:'En curso'};
 return <Box sx={{mt:2}}><Typography variant="h6">Actividad del automático REAL</Typography><Typography variant="body2">{a.enabled?'Activado':'Apagado'}. Para activarlo: iniciá Escanear y usá Automático en la barra superior.</Typography>
 {a.records.slice(0,20).map(r=><Box key={r.id} sx={{py:1,borderBottom:'1px solid',borderColor:'divider'}}><Typography variant="body2">{r.symbol} · {r.profileName} · {labels[r.status]||r.status} · {new Date(r.at).toLocaleString('es-AR')}</Typography><Typography variant="caption">{r.message}</Typography></Box>)}
 {!a.records.length&&<Typography variant="caption">Todavía no hay alertas procesadas en REAL.</Typography>}</Box>;
}
