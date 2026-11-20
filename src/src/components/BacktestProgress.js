import React from 'react';
import {Box,LinearProgress,Typography} from '@mui/material';
export default function BacktestProgress({job}){
 if(job.status==='DONE')return null;
 if(['ERROR','CANCELED'].includes(job.status))return <Typography role="status" color={job.status==='ERROR'?'error.main':'text.secondary'}>{job.message}</Typography>;
 if(job.status!=='RUNNING')return null;
 const p=job.progress||{},determinate=p.determinate&&p.total>0,value=determinate?Math.min(100,100*p.completed/p.total):0;
 return <Box role="status" sx={{p:1,border:'1px solid',borderColor:'divider',borderRadius:1,flexShrink:0}}>
 <Typography variant="subtitle2">{p.phase||'Preparación y descarga'}</Typography>
 {p.variants&&<Typography variant="caption" component="div">{p.phase==='Prueba final'?'Candidato principal seleccionado':`Estrategia ${p.variant}/${p.variants} · ${p.name}`} · Progreso global: {p.completedVariants}/{p.variants} variantes evaluadas · {p.phase==='Prueba final'?'prueba final en curso':'después queda la prueba final'}.</Typography>}
 {determinate&&<Typography variant="caption" component="div">{p.completed.toLocaleString('es-AR')} / {p.total.toLocaleString('es-AR')} combinaciones — {value.toLocaleString('es-AR',{maximumFractionDigits:1})}% del ajuste, no de toda la búsqueda.</Typography>}
 <LinearProgress variant={determinate?'determinate':'indeterminate'} value={value} sx={{mt:.5}}/>
 <Typography variant="caption" color="text.secondary">{job.message}</Typography>
 </Box>;
}
