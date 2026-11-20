import React from 'react';
import {Box,Typography} from '@mui/material';
export default function ActivityChart({bins}){
 const max=Math.max(.001,...bins.map(b=>b.eventsPerHour||0));
 return <Box><Typography variant="subtitle2">Eventos por hora observada · hora argentina</Typography><Box component="svg" viewBox="0 0 760 180" role="img" aria-label="Comparación horaria de actividad: laborables y fines de semana" sx={{width:'100%',maxHeight:210,color:'text.secondary'}}>
 {[0,.5,1].map(t=><g key={t}><line x1="45" x2="752" y1={140-t*115} y2={140-t*115} stroke="currentColor" opacity=".18"/><text x="2" y={144-t*115} fill="currentColor" fontSize="10">{(max*t).toFixed(2)}</text></g>)}
 {Array.from({length:24},(_,h)=><g key={h}>{[false,true].map((weekend,j)=>{const b=bins.find(b=>b.hour===h&&b.weekend===weekend),rate=b?.eventsPerHour||0;return <rect key={j} x={48+h*29+j*11} y={140-rate/max*115} width="9" height={rate/max*115} fill={j?'#e5b657':'#56c6b2'}><title>{h}:00 · {weekend?'Fin de semana':'Laborables'}: {b?.observedMinutes?rate.toFixed(3)+' eventos/h':'sin observación'}</title></rect>;})}<text x={48+h*29} y="156" fill="currentColor" fontSize="9">{h}</text></g>)}
 <text x="48" y="177" fill="#56c6b2" fontSize="11">Laborables</text><text x="150" y="177" fill="#e5b657" fontSize="11">Fin de semana</text></Box></Box>;
}
