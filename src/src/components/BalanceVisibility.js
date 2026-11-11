import React,{useSyncExternalStore} from 'react';
import {IconButton,Tooltip} from '@mui/material';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
// Session-only visual preference. Never changes account values or trading settings.
let hidden=false;const listeners=new Set();
const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
export function useBalanceVisibility(){
 const value=useSyncExternalStore(subscribe,()=>hidden,()=>false);
 return {hidden:value,toggle:()=>{hidden=!hidden;listeners.forEach(fn=>fn());}};
}
export function BalanceEye(){const {hidden,toggle}=useBalanceVisibility();const label=hidden?'Mostrar saldos':'Ocultar saldos';return <Tooltip title={label}><IconButton size="small" aria-label={label} aria-pressed={hidden} onClick={toggle} sx={{p:.4,color:'text.secondary'}}>{hidden?<VisibilityOffOutlined sx={{fontSize:17}}/>:<VisibilityOutlined sx={{fontSize:17}}/>}</IconButton></Tooltip>;}
export default function SensitiveAmount({value,integer=false}){const {hidden}=useBalanceVisibility();return <span>{hidden?'••••':value==null||!Number.isFinite(Number(value))?'—':Number(value).toLocaleString('es-AR',{minimumFractionDigits:integer?0:2,maximumFractionDigits:integer?0:2})}</span>;}
