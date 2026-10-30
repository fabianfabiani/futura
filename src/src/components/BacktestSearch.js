import React,{useState,useEffect} from 'react';
import {Alert,Box,Button,Checkbox,FormControlLabel,Paper,Stack,Tab,Tabs,MenuItem,TextField,Typography} from '@mui/material';
import {definitions,rememberedTab} from './backtestGuidance';
export const searchFields=[
 ['minVolume','Volumen 24 h · millones USDT','Entrada',1e6],['moveMin','Variación en 30 minutos %','Entrada'],['surge','Subida acumulada en horas %','Entrada'],['fastHours','Ventana rápida h · SHORT','Ventanas'],['slowHours','Ventana lenta h · LONG/SHORT','Ventanas'],
 ['orders','Órdenes incluyendo G1','Grid'],['step','Separación %','Grid'],['factor','Factor','Grid'],
 ['tp','TP % (0 apaga)','Salidas'],['sl','Stop loss %','Salidas'],['trailing','Activación trailing % (0 apaga)','Salidas'],['callback','Retroceso trailing %','Salidas'],['maxHours','Duración máxima h','Salidas']
];
export function defaultSearch(config){
 const ranges={};for(const [key,,,scale=1] of searchFields){const value=Number(config[key])/scale;ranges[key]={enabled:false,min:value,max:value,step:1};}
 for(const [key,step,min,max] of [['orders',1,1,12],['step',.1,.1,20],['factor',.2,1,3],['trailing',.2,0,30]]){const value=Number(config[key]);ranges[key]={enabled:key!=='trailing'||value>0,min:Number(Math.max(min,value-step).toFixed(8)),max:Number(Math.min(max,value+step).toFixed(8)),step};}
 return {autoLimit:true,maxCandidates:64,minTrades:20,maxDrawdown:20,ranges};
}
export function rangeInactive(key,config,search){
 if(key==='slowHours'&&config.mode==='FAST')return true;
 const maxOrders=search.ranges.orders?.enabled?Number(search.ranges.orders.max):Number(config.orders);
 const maxTrailing=search.ranges.trailing?.enabled?Number(search.ranges.trailing.max):Number(config.trailing);
 return (['step','factor'].includes(key)&&maxOrders===1)||(key==='callback'&&maxTrailing===0);
}
export const fixedSearchStep=key=>['orders','fastHours','slowHours','minVolume','maxHours'].includes(key)?1:key==='callback'?.01:.1;
export function searchPayload(config,search){
 const ranges={};for(const [key,,,scale=1] of searchFields){const r=search.ranges[key];if(r?.enabled&&!rangeInactive(key,config,search))ranges[key]={min:r.min===''?'':Number(r.min)*scale,max:r.max===''?'':Number(r.max)*scale,step:fixedSearchStep(key)*scale};}
 return {config:{...config,minPrice:0,cooldown:0,moveMax:200,thresholdOnly:true},search:{autoLimit:search.autoLimit!==false,maxCandidates:search.maxCandidates,minTrades:search.minTrades,maxDrawdown:search.maxDrawdown,ranges}};
}
export function combinationCount(config,search){
 const {ranges}=searchPayload(config,search).search;let count=1;
 for(const r of Object.values(ranges)){const a=Number(r.min),b=Number(r.max),step=Number(r.step);if([r.min,r.max,r.step].some(v=>v==='')||![a,b,step].every(Number.isFinite)||b<a||step<=0)return null;count*=Math.floor((b-a)/step+1e-8)+1;if(!Number.isSafeInteger(count))return null;}
 return count;
}
export default function BacktestSearch({config,onConfigChange,search,onChange,onStart,onCancel,running,busy,available,message}){
 const [group,setGroup]=useState(()=>rememberedTab('fs-backtest-search-group-v1',['Entrada','Ventanas','Grid','Salidas'],'Grid'));
 useEffect(()=>{try{localStorage.setItem('fs-backtest-search-group-v1',JSON.stringify(group));}catch{}},[group]);
 const count=combinationCount(config,search),automatic=search.autoLimit!==false;
 const hasRanges=searchFields.some(([key,,section])=>section===group&&search.ranges[key]?.enabled&&!rangeInactive(key,config,search));
 const additions=searchFields.filter(([key,,section])=>section===group&&!search.ranges[key]?.enabled&&!rangeInactive(key,config,search));
 const patch=(key,value)=>onChange({...search,[key]:value});
 const range=(key,values)=>onChange({...search,ranges:{...search.ranges,[key]:{...search.ranges[key],...values}}});
 return <Paper sx={{minHeight:0,overflowY:'auto',display:'grid',gap:1}}>
  <Typography variant="caption">Usa Datos comunes (mínimo 120 días). Capital, presupuesto y apalancamiento no se optimizan. Los valores fijos y rangos de esta pestaña son independientes de la prueba manual.</Typography>
  <Stack direction="row" spacing={1} flexWrap="wrap">
   <Typography variant="body2" sx={{alignSelf:'center'}}>Combinaciones posibles (antes de descartar incompatibles): <strong>{count===null?'Revisá los rangos':count.toLocaleString('es-AR')}</strong> · Se examinarán hasta {count===null?'—':Math.min(count,automatic?256:Number(search.maxCandidates)||0).toLocaleString('es-AR')}. {config.mode==='COMPARE'?'Hasta dos variantes por combinación al comparar regímenes.':''}</Typography>
   <Button disabled={running||busy} onClick={()=>onChange(defaultSearch(config))}>Rangos desde valores actuales</Button>
  </Stack>
  <details><summary>Criterios de evaluación y límite de trabajo</summary><Stack direction="row" spacing={1} sx={{my:1}} flexWrap="wrap">
 <FormControlLabel label="Cantidad automática" control={<Checkbox checked={automatic} disabled={running||busy} onChange={e=>patch('autoLimit',e.target.checked)}/>}/>
 {!automatic&&<TextField size="small" type="number" label="Límite de combinaciones" value={search.maxCandidates} inputProps={{min:2,max:256}} onChange={e=>patch('maxCandidates',e.target.value)} disabled={running||busy}/>}
 <TextField sx={{width:280}} size="small" type="number" label="Mín. cierres para evaluar cada tramo" value={search.minTrades} inputProps={{min:10,max:500}} onChange={e=>patch('minTrades',e.target.value)} disabled={running||busy}/>
 <TextField sx={{width:290}} size="small" type="number" label="Caída máxima aceptable del capital %" value={search.maxDrawdown} inputProps={{min:.1,max:50}} onChange={e=>patch('maxDrawdown',e.target.value)} disabled={running||busy}/>
 </Stack><Typography variant="body2">Estos criterios califican el resultado después de simular: no crean operaciones ni detienen el período. Mínimo de cierres evita aprobar una muestra demasiado pequeña. Caída del capital mide el descenso desde un máximo acumulado, incluyendo pérdidas flotantes; no reemplaza al SL de cada operación. Cantidad automática explora todas las combinaciones hasta 256; por encima usa una muestra reproducible.</Typography></details>
  <Tabs value={group} onChange={(_,v)=>setGroup(v)} sx={{minHeight:28,'& .MuiTab-root':{minHeight:28,py:.5}}}>{['Entrada','Ventanas','Grid','Salidas'].map(v=><Tab key={v} value={v} label={v}/>)}</Tabs>
  {additions.length>0&&<TextField select size="small" label="Agregar parámetro a explorar" value="" sx={{maxWidth:360}} disabled={running||busy} onChange={e=>{const key=e.target.value,scale=searchFields.find(f=>f[0]===key)[3]||1,value=Number(config[key])/scale;const saved=search.ranges[key];range(key,{...(saved||{min:value,max:value,step:fixedSearchStep(key)}),enabled:true});}}><MenuItem value="" disabled>Elegir parámetro</MenuItem>{additions.map(([key,label])=><MenuItem key={key} value={key}>{label}</MenuItem>)}</TextField>}
  {!hasRanges&&<Typography variant="body2">No hay rangos seleccionados en este grupo. Se usarán sus valores fijos.</Typography>}
  {additions.length>0&&<details key={group+'-fixed'}><summary>Valores fijos · no se exploran ({additions.length})</summary><Typography variant="caption">Desmarcar un rango no desactiva la condición: conserva su valor fijo. El régimen se elige en Datos comunes.</Typography><Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(185px,1fr))',gap:1,pt:1}}>
   {additions.map(([key,label,,scale=1])=><TextField key={key} size="small" type="number" label={label} title={definitions[key]} value={config[key]===''?'':Number(config[key])/scale} inputProps={{step:'any','aria-label':`${label}: fijo`}} disabled={running||busy} onChange={e=>onConfigChange(key,e.target.value===''?'':Number(e.target.value)*scale)}/>)}
  </Box></details>}
  {hasRanges&&<Box sx={{display:'grid',gridTemplateColumns:'minmax(180px,360px) repeat(2,minmax(85px,140px))',maxWidth:660,gap:.7,alignItems:'center'}}>
   <Typography variant="caption">Parámetro a explorar</Typography>{['Mínimo','Máximo'].map(v=><Typography key={v} variant="caption">{v}</Typography>)}
   {searchFields.filter(([key,,section])=>section===group&&search.ranges[key]?.enabled&&!rangeInactive(key,config,search)).map(([key,label])=>{const r=search.ranges[key]||{enabled:false,min:config[key],max:config[key],step:1},inactive=rangeInactive(key,config,search);return <React.Fragment key={key}>
    <FormControlLabel sx={{m:0,'& .MuiTypography-root':{fontSize:14}}} title={definitions[key]} label={label} control={<Checkbox title="Dejar de explorar el rango y usar su valor fijo" size="small" sx={{p:.4}} checked={r.enabled} disabled={inactive||running||busy} onChange={e=>range(key,{enabled:e.target.checked})}/>}/>
    {['min','max'].map(k=><TextField key={k} type="number" size="small" value={r[k]} inputProps={{'aria-label':`${label}: ${k}`,step:'any'}} disabled={running||busy} onChange={e=>range(key,{[k]:e.target.value})}/>)}
   </React.Fragment>;})}
  </Box>}
  {group==='Entrada'&&<Alert severity="info">Son dos condiciones: «Variación en 30 minutos» dispara la señal; «Subida acumulada en horas» clasifica rápido/lento. Ejemplo: 0,5% en 30 minutos y 1% en la ventana de 2 o 5 horas. Ese 1 es un ejemplo para entender la regla, no un resultado validado.</Alert>}
  {group==='Ventanas'&&<Typography variant="body2">Rápido: solo SHORT. Lento: LONG/SHORT; también necesita la ventana rápida para excluir movimientos clasificados como rápidos. Una ventana de 0 horas no es válida.</Typography>}
  <Typography variant="caption">Mínimo y Máximo indican los valores que se probarán, incluyendo ambos extremos. Los incrementos se aplican automáticamente.</Typography>
  <Typography variant="caption">Primero se buscan candidatos en la primera mitad de las fechas. Se comprueban en el siguiente cuarto y se hace una prueba final en el último cuarto, sin ajustar sus parámetros con esos datos. En cada vela probamos qué ocurre si el precio toca primero el máximo o primero el mínimo: deben funcionar ambos casos. Se prueban como máximo 256 combinaciones (o el límite menor elegido); si hay más, se selecciona una muestra, no todas.</Typography>
  {count!==null&&count<2&&<Typography color="warning.main">Activá al menos un parámetro con dos valores distintos.</Typography>}
  <Alert severity="info">Puede no encontrar un candidato que pase los controles. La tasa de aciertos no determina el ganador. Volver a ajustar mirando la prueba final deja de ser validación independiente.</Alert>
  <Stack direction="row" spacing={1} alignItems="center"><Button variant="contained" disabled={!available||running||busy||count===null||count<2} onClick={onStart}>Iniciar búsqueda robusta</Button><Button disabled={!running||busy} color="error" onClick={onCancel}>Cancelar búsqueda</Button><Typography variant="caption">{message}</Typography></Stack>
 </Paper>;
}
