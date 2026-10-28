import React from 'react';
import {Alert,Box,Button,Paper,Table,TableBody,TableCell,TableHead,TableRow,Typography} from '@mui/material';
const num=v=>Number(v||0).toLocaleString('es-AR',{maximumFractionDigits:2});
export default function BacktestSearchResults({search,onLoad}){
 const chosen=search.ranking.find(r=>r.id===search.selectedId);
 return <Paper sx={{display:'grid',gap:1}}>
  <Typography variant="h6">Búsqueda automática · {search.tested} variantes evaluadas</Typography>
  <Alert severity={search.passed?'success':'warning'}>{search.passed?'Candidato que pasó los controles exploratorios; requiere validación con datos nuevos.':'No se encontró un candidato que superara todos los controles.'} {search.reasons.join(' ')}</Alert>
  <Typography variant="caption">{search.generated.exhaustive?'Se recorrió toda la grilla de rangos.':'Muestreo determinista de la grilla; no se exploraron todas las combinaciones.'} {search.generated.sampled} combinaciones examinadas de {search.settings.combinations}; {search.generated.invalid} inválidas y {search.generated.duplicates} equivalentes descartadas. Comparar regímenes puede generar dos variantes por combinación.</Typography>
  <Typography variant="body2">Selección: {chosen.config.mode==='FAST'?'Rápido':'Lento'} · {chosen.config.orders} órdenes · separación {chosen.config.step}% · factor {chosen.config.factor} · SL {chosen.config.sl}% · trailing {chosen.config.trailing}% / {chosen.config.callback}%.</Typography>
  <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Tramo / fechas UTC','Neto peor recorrido','Caída máxima','Mín. operaciones'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
   {[['Ajuste',search.periods.train,chosen.train],['Validación',search.periods.validation,chosen.validation],['Validación · costos ×2',search.periods.validation,search.stress],['Prueba final reservada',search.periods.test,search.test]].map(([name,p,m])=><TableRow key={name}><TableCell>{name} · {p.start} → {p.end}</TableCell><TableCell>{num(m.net)} USDT</TableCell><TableCell>{num(m.drawdown)}%</TableCell><TableCell>{m.trades}</TableCell></TableRow>)}
  </TableBody></Table></Box>
  <Typography variant="body2">Sensibilidad: {search.neighborPassed} de {search.neighbors.length} vecinos superaron los criterios en validación (mínimo 60%). Esto no es una probabilidad de éxito. El candidato quedó elegido antes de abrir la prueba final.</Typography>
  <Button variant="outlined" sx={{justifySelf:'start'}} onClick={()=>onLoad(chosen.config)}>Cargar candidato para investigar</Button>
  <Typography variant="caption">Los gráficos y operaciones siguientes corresponden únicamente a la prueba final. Cargar el candidato no crea alertas ni activa operaciones reales. Objetivo de selección: {search.objective}</Typography>
  <details><summary>Comparación de candidatos (mejores 20 por ajuste)</summary><Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Régimen / parámetros','Neto ajuste','Caída ajuste','Neto validación'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{search.ranking.slice(0,20).map(r=><TableRow key={r.id} selected={r.id===search.selectedId}><TableCell>{r.config.mode} · G{r.config.orders} / {r.config.step}% / factor {r.config.factor} / SL {r.config.sl}% / trailing {r.config.trailing}%<details><summary>Todos los parámetros</summary><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(r.config,null,2)}</pre></details></TableCell><TableCell>{num(r.train.net)}</TableCell><TableCell>{num(r.train.drawdown)}%</TableCell><TableCell>{r.validation?num(r.validation.net):'No fue finalista'}</TableCell></TableRow>)}</TableBody></Table></Box></details>
 </Paper>;
}
