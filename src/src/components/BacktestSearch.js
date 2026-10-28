import React,{useState} from 'react';
import {Alert,Box,Button,Checkbox,FormControlLabel,Paper,Stack,Tab,Tabs,TextField,Typography} from '@mui/material';
export const searchFields=[
 ['minVolume','Volumen 24 h · millones USDT','Entrada',1e6],['minPrice','Precio mínimo','Entrada'],['moveMin','Variación 30m mínima %','Entrada'],['moveMax','Variación 30m máxima %','Entrada'],['surge','Subida del régimen %','Entrada'],['fastHours','Ventana rápida h','Ventanas'],['slowHours','Ventana lenta h','Ventanas'],['cooldown','Pausa entre entradas min','Ventanas'],
 ['orders','Órdenes incluyendo G1','Grid'],['step','Separación %','Grid'],['factor','Factor','Grid'],
 ['tp','TP % (0 apaga)','Salidas'],['sl','Stop loss %','Salidas'],['trailing','Activación trailing % (0 apaga)','Salidas'],['callback','Retroceso trailing %','Salidas'],['maxHours','Duración máxima h','Salidas']
];
export function defaultSearch(config){
 const ranges={};for(const [key,,,scale=1] of searchFields){const value=Number(config[key])/scale;ranges[key]={enabled:false,min:value,max:value,step:1};}
 for(const [key,step,min,max] of [['orders',1,1,12],['step',.1,.1,20],['factor',.2,1,3],['trailing',.2,0,30]]){const value=Number(config[key]);ranges[key]={enabled:key!=='trailing'||value>0,min:Number(Math.max(min,value-step).toFixed(8)),max:Number(Math.min(max,value+step).toFixed(8)),step};}
 return {maxCandidates:64,minTrades:20,maxDrawdown:20,ranges};
}
export function rangeInactive(key,config,search){
 if(key==='slowHours'&&config.mode==='FAST')return true;
 const maxOrders=search.ranges.orders?.enabled?Number(search.ranges.orders.max):Number(config.orders);
 const maxTrailing=search.ranges.trailing?.enabled?Number(search.ranges.trailing.max):Number(config.trailing);
 return (['step','factor'].includes(key)&&maxOrders===1)||(key==='callback'&&maxTrailing===0);
}
export function searchPayload(config,search){
 const ranges={};for(const [key,,,scale=1] of searchFields){const r=search.ranges[key];if(r?.enabled&&!rangeInactive(key,config,search))ranges[key]={min:r.min===''?'':Number(r.min)*scale,max:r.max===''?'':Number(r.max)*scale,step:r.step===''?'':Number(r.step)*scale};}
 return {config,search:{maxCandidates:search.maxCandidates,minTrades:search.minTrades,maxDrawdown:search.maxDrawdown,ranges}};
}
export default function BacktestSearch({config,search,onChange,onStart,onCancel,running,busy,available,message}){
 const [group,setGroup]=useState('Grid');
 const patch=(key,value)=>onChange({...search,[key]:value});
 const range=(key,values)=>onChange({...search,ranges:{...search.ranges,[key]:{...search.ranges[key],...values}}});
 return <Paper sx={{minHeight:0,overflowY:'auto',display:'grid',gap:1}}>
  <Typography variant="subtitle2">{config.symbol} · {config.start} → {config.end} · {config.mode==='COMPARE'?'Comparar ambos regímenes':config.mode==='FAST'?'Rápido':'Lento'}</Typography>
  <Typography variant="caption">Usa el par, fechas y valores fijos de Configuración (mínimo 120 días). Capital, presupuesto y apalancamiento no se optimizan. Marcá las variables a explorar; las demás conservan su valor fijo.</Typography>
  <Stack direction="row" spacing={1} flexWrap="wrap">
   {[['maxCandidates','Máx. combinaciones',2,256],['minTrades','Mín. operaciones por tramo',10,500],['maxDrawdown','Caída máxima capital %',.1,50]].map(([key,label,min,max])=><TextField key={key} size="small" sx={{width:190}} type="number" label={label} value={search[key]} inputProps={{min,max,name:'search-'+key}} disabled={running||busy} onChange={e=>patch(key,e.target.value)}/>)}
   <Button disabled={running||busy} onClick={()=>onChange(defaultSearch(config))}>Rangos desde valores actuales</Button>
  </Stack>
  <Tabs value={group} onChange={(_,v)=>setGroup(v)} sx={{minHeight:28,'& .MuiTab-root':{minHeight:28,py:.5}}}>{['Entrada','Ventanas','Grid','Salidas'].map(v=><Tab key={v} value={v} label={v}/>)}</Tabs>
  <Box sx={{display:'grid',gridTemplateColumns:'minmax(220px,1fr) repeat(3,minmax(85px,140px))',gap:.7,alignItems:'center'}}>
   {['Explorar parámetro','Desde','Hasta','Paso'].map(v=><Typography key={v} variant="caption">{v}</Typography>)}
   {searchFields.filter(f=>f[2]===group).map(([key,label])=>{const r=search.ranges[key]||{enabled:false,min:config[key],max:config[key],step:1},inactive=rangeInactive(key,config,search);return <React.Fragment key={key}>
    <FormControlLabel sx={{m:0,'& .MuiTypography-root':{fontSize:12}}} label={label} control={<Checkbox size="small" sx={{p:.4}} checked={r.enabled} disabled={inactive||running||busy} onChange={e=>range(key,{enabled:e.target.checked})}/>}/>
    {['min','max','step'].map(k=><TextField key={k} type="number" size="small" value={r[k]} inputProps={{'aria-label':`${label}: ${k}`,step:'any'}} disabled={!r.enabled||inactive||running||busy} onChange={e=>range(key,{[k]:e.target.value})}/>)}
   </React.Fragment>;})}
  </Box>
  <Typography variant="caption">50% ajuste → 25% validación → 25% prueba final reservada. Se examinan hasta cinco finalistas, parámetros vecinos y costos duplicados. Ambos recorridos OHLC/OLHC deben pasar. Si hay más combinaciones que el límite, se toma una muestra reproducible; no se exploran todas.</Typography>
  <Alert severity="info">Puede no encontrar un candidato que pase los controles. La tasa de aciertos no determina el ganador. Volver a ajustar mirando la prueba final deja de ser validación independiente.</Alert>
  <Stack direction="row" spacing={1} alignItems="center"><Button variant="contained" disabled={!available||running||busy} onClick={onStart}>Iniciar búsqueda robusta</Button><Button disabled={!running||busy} color="error" onClick={onCancel}>Cancelar búsqueda</Button><Typography variant="caption">{message}</Typography></Stack>
 </Paper>;
}
