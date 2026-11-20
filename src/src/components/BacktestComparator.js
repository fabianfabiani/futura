import React,{useEffect,useState} from 'react';
import {PathDiagnostics} from './BacktestDiagnostics';
import {Alert,Box,Button,Checkbox,FormControlLabel,TextField,Typography,Table,TableHead,TableRow,TableCell,TableBody} from '@mui/material';
import BacktestSearch,{combinationCount,searchPayload} from './BacktestSearch';
import {REVERSAL,CONTINUATION,EMA_CROSS,strategyName} from '../services/backtestStrategies';
const key='fs-backtest-comparator-v1';
const initial=()=>{try{return JSON.parse(localStorage.getItem(key))||{};}catch{return {};}};
export default function BacktestComparator(props){
 const [presets,setPresets]=useState([]),[options,setOptions]=useState(initial),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;setLoading(true);Promise.resolve().then(()=>window.futuraBacktest.indicatorPresets()).then(p=>{if(active)setPresets(p);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(options));}catch{}},[options]);
 const variants=[{id:'none',name:'Sin indicadores',filters:null},...presets].flatMap(p=>[REVERSAL,CONTINUATION,...(p.filters?.ema?.enabled&&p.filters.ema.rule==='CROSS'?[EMA_CROSS]:[])].map(entryStrategy=>({id:entryStrategy+':'+p.id,name:strategyName({entryStrategy})+' · '+p.name,entryStrategy,presetId:p.id==='none'?null:p.id,filters:p.filters})));
 const selected=variants.filter(v=>options.selected?.[v.id]);
 const rangeConfig={...props.config,entryStrategy:REVERSAL};
 const limit=v=>Number(options.limits?.[v.id]??props.search.maxCandidates??1024);
 const total=selected.reduce((n,v)=>n+Math.min(combinationCount({...rangeConfig,entryStrategy:v.entryStrategy},props.search)||0,limit(v)||0),0);
 const dd=Number(String(options.maxDrawdown??20).replace(',','.'));
 const valid=selected.length>=2&&dd>0&&dd<100&&selected.every(v=>Number.isInteger(limit(v))&&limit(v)>=2&&limit(v)<=2048&&(combinationCount({...rangeConfig,entryStrategy:v.entryStrategy},props.search)||0)>=2);
 return <Box ref={loading?undefined:props.scrollRef} onScroll={loading?undefined:props.onScroll} sx={{minHeight:0,overflowY:'auto',display:'grid',gap:1}}>
 <Typography>Comparador de estrategias · mismos datos, capital, costos y dirección. Seleccioná al menos dos variantes.</Typography>
 {error&&<Alert severity="error">{error}</Alert>}
 {selected.some(v=>v.entryStrategy===EMA_CROSS&&(combinationCount({...rangeConfig,entryStrategy:EMA_CROSS},props.search)||0)<2)&&<Alert severity="info">Para EMA, variá al menos un rango de volumen, Grid o salidas: variación y ventana de volatilidad no generan combinaciones en este modo.</Alert>}
 <Box sx={{display:'flex',gap:1,flexWrap:'wrap'}}>{variants.map(v=><Box key={v.id} sx={{display:'flex',alignItems:'center',gap:.5}}><FormControlLabel label={v.name} control={<Checkbox checked={!!options.selected?.[v.id]} disabled={props.running||props.busy||loading} onChange={e=>setOptions(o=>({...o,selected:{...o.selected,[v.id]:e.target.checked}}))}/>}/>{options.selected?.[v.id]&&<TextField size="small" label="Combinaciones" type="number" sx={{width:135}} inputProps={{min:2,max:2048,'aria-label':'Límite '+v.name}} value={options.limits?.[v.id]??props.search.maxCandidates??1024} disabled={props.running||props.busy} onChange={e=>setOptions(o=>({...o,limits:{...o.limits,[v.id]:e.target.value}}))}/>}</Box>)}</Box>
 <TextField size="small" label="Caída máxima % · solo comparador" sx={{width:290}} value={options.maxDrawdown??20} error={!(dd>0&&dd<100)} disabled={props.running||props.busy} onChange={e=>setOptions(o=>({...o,maxDrawdown:e.target.value}))}/>
 <Typography variant="caption">{selected.length} variantes · hasta {total.toLocaleString('es-AR')} combinaciones en total, hasta 2.048 por variante. Los indicadores de cada preset quedan fijos. Cruce EMA independiente aparece para presets con EMA activada en Cruce y omite los rangos de variación y ventana. El límite se exige en ajuste, validación, vecinos, costos duplicados y prueba final. Solo se abre la prueba final del candidato principal; si falla, no se elige otro. Una comparación incompleta no tiene ganador definitivo.</Typography>
 <BacktestSearch {...props} scrollRef={undefined} onScroll={undefined} config={rangeConfig} comparisonTotal={total} available={props.available&&valid&&!loading} onStart={()=>props.onStart({...searchPayload(rangeConfig,props.search),maxDrawdown:dd,variants:selected.map(v=>({...v,maxCandidates:limit(v)}))})}/>
 </Box>;
}
export function ComparisonResults({comparison:c,onLoad}){
 const fmt=n=>Number(n||0).toLocaleString('es-AR',{maximumFractionDigits:2});
 return <Box sx={{display:'grid',gap:1}}><Alert severity={c.status==='INCOMPLETE'?'warning':c.passed?'success':'info'}>Comparador · {c.status==='INCOMPLETE'?'INCOMPLETO':c.passed?'Candidato aprobado':'Sin candidato aprobado'} · {c.completed}/{c.total} variantes · {c.tested} evaluadas / {c.planned??'—'} previstas. {c.reason}</Alert>
 <Typography variant="caption">Ranking por validación, antes de la prueba final. Límite de caída: {c.maxDrawdown}%. {c.objective}</Typography>
 <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Variante','Evaluadas / límite','Neto validación','Caída validación','Puntuación','Estado','Detalles'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{c.ranking.map(r=><TableRow key={r.id} selected={r.id===c.selectedVariantId}><TableCell>{r.name}</TableCell><TableCell>{r.tested} / {r.limit}</TableCell><TableCell>{fmt(r.validation.net)} USDT</TableCell><TableCell>{fmt(r.validation.drawdown)}%</TableCell><TableCell>{fmt(r.score)}</TableCell><TableCell>{r.id===c.selectedVariantId?'Principal congelado':r.eligible?'Pasó validación y robustez':'Descartado'}</TableCell><TableCell><details><summary>Ver</summary><Typography variant="caption">{r.reasons.join(' ')} Vecinos aprobados: {r.neighborPassed}/{r.neighbors.length}. Costos duplicados: {fmt(r.stress.net)} USDT · caída {fmt(r.stress.drawdown)}%. Descartes: {r.generated.invalid} incompatibles, {r.generated.duplicates} repetidas. Ajuste: {fmt(r.train.net)} USDT · caída {fmt(r.train.drawdown)}%.</Typography><Box component="pre" sx={{maxWidth:380,whiteSpace:'pre-wrap',fontSize:11}}>{JSON.stringify(r.config,null,2)}</Box><Button onClick={()=>onLoad(r.config)}>Cargar para investigar</Button></details></TableCell></TableRow>)}</TableBody></Table></Box>
 <Box component="details"><summary>Diagnóstico de las variantes · validación</summary><Typography variant="caption">Se utilizan los tramos ya evaluados. No se abre la prueba final de variantes descartadas. Consultá también sus motivos de descarte en el ranking.</Typography>{c.ranking.map(r=><Box key={r.id}><Typography variant="subtitle2">{r.name}</Typography><PathDiagnostics summary={r.validation} title="Validación"/><PathDiagnostics summary={r.stress} title="Validación con costos duplicados"/></Box>)}</Box>
 {c.test&&<Typography>Prueba final del principal: {fmt(c.test.net)} USDT · caída {fmt(c.test.drawdown)}% · {c.test.trades} cierres. Los gráficos inferiores corresponden únicamente a esta prueba final.</Typography>}
 </Box>;
}
