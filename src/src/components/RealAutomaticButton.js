import React from 'react';
import {Alert,Box,Button,Typography} from '@mui/material';
import {useAutomaticTrading} from '../context/AutomaticTradingContext';
export default function RealAutomaticButton(){
 const a=useAutomaticTrading();
 return <Button size="small" color={a.paused?'warning':'primary'} variant={a.enabled?'contained':'outlined'} title={a.message || (a.enabled ? 'Automático activado' : 'Automático apagado')} aria-pressed={a.enabled} disabled={a.busy} onClick={()=>a.enabled?a.stop():a.arm()}>Automático</Button>;
}
export function AutomaticStatus(){const a=useAutomaticTrading();return a.message?<Alert sx={{mx:1.5,mt:1}} severity={a.enabled?'info':'warning'}>{a.message}</Alert>:null;}

export function AutomaticActivity(){
 const a=useAutomaticTrading();
 const labels={DONE:'Ejecutada',SKIPPED:'Omitida',REVIEW:'Revisar',PROCESSING:'En curso'};
 return <Box sx={{mt:2}}><Typography variant="h6">Actividad del automático REAL</Typography><Typography variant="body2">{a.enabled?'Activado':'Apagado'}. Para activarlo: iniciá Escanear y usá Automático en la barra superior.</Typography>
 {a.records.slice(0,20).map(r=><Box key={r.id} sx={{py:1,borderBottom:'1px solid',borderColor:'divider'}}><Typography variant="body2">{r.symbol} · {r.profileName} · {labels[r.status]||r.status} · {new Date(r.at).toLocaleString('es-AR')}</Typography><Typography variant="caption">{r.message}</Typography></Box>)}
 {!a.records.length&&<Typography variant="caption">Todavía no hay alertas procesadas en REAL.</Typography>}</Box>;
}
