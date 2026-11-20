import {strategyName,strategyRule} from '../services/backtestStrategies';
import React,{useState} from 'react';
import {Box,Button,Paper,Stack,Dialog,DialogTitle,DialogContent,DialogActions,TextField,Typography} from '@mui/material';
import {definitions} from './backtestGuidance';
export const searchFields=[
 ['minVolume','Volumen 24 h · millones USDT','Entrada',1e6],['moveMin','Variación por ventana %','Entrada'],['windowMinutes','Ventana · minutos','Entrada'],
 ['orders','Órdenes incluyendo G1','Grid'],['step','Separación %','Grid'],['factor','Factor','Grid'],
 ['tp','TP % (0 apaga)','Salidas'],['sl','Stop loss %','Salidas'],['trailing','Activación trailing % (0 apaga)','Salidas'],['callback','Retroceso trailing %','Salidas']
];
export function defaultSearch(config){
 const ranges={};for(const [key,,,scale=1] of searchFields){const value=Number(config[key])/scale;ranges[key]={enabled:false,min:value,max:value,step:1};}
 for(const [key,step,min,max] of [['orders',1,1,12],['step',.1,.1,20],['factor',.2,1,3],['trailing',.2,0,30]]){const value=Number(config[key]);ranges[key]={enabled:key!=='trailing'||value>0,min:Number(Math.max(min,value-step).toFixed(8)),max:Number(Math.min(max,value+step).toFixed(8)),step};}
 return {autoLimit:false,maxCandidates:1024,minTrades:20,maxDrawdown:20,ranges};
}
// Convert old checkbox-based drafts once, preserving their effective values.
export function unifiedSearch(config,search){
 if(search.formVersion===3)return search;
 const ranges={};
 for(const [key,,,scale=1] of searchFields){const old=search.ranges?.[key],value=config[key]===''?'':Number(config[key])/scale;ranges[key]=(old&&(search.formVersion===2||old.enabled))?{min:old.min,max:old.max}:{min:value,max:value};}
 return {...search,formVersion:3,ranges};
}
const empty=v=>v===''||v===null||v===undefined;
const number=v=>Number(String(v).replace(',','.'));
const upper=(s,key)=>number(empty(s.ranges[key]?.max)?s.ranges[key]?.min:s.ranges[key]?.max);
export function rangeInactive(key,config,search){
 const s=unifiedSearch(config,search);
 return (config.entryStrategy==='INDICATORS_EMA_CROSS'&&['moveMin','windowMinutes'].includes(key))||(key==='slowHours'&&config.mode==='FAST')||(['step','factor'].includes(key)&&upper(s,'orders')===1)||(key==='callback'&&(!upper(s,'trailing')||empty(s.ranges.trailing?.min)));
}
export const fixedSearchStep=key=>['orders','windowMinutes','minVolume'].includes(key)?1:key==='callback'?.01:.1;
export function requiredRange(key,config,search){return !rangeInactive(key,config,search)&&!['minVolume','tp','trailing'].includes(key);}
export function searchPayload(config,search){
 const s=unifiedSearch(config,search),ranges={},base={...config,minPrice:0,cooldown:0,moveMax:200,thresholdOnly:true,signalMode:'DIRECTIONAL_WINDOW'};delete base.maxHours;
 for(const [key,,,scale=1] of searchFields){
  const r=s.ranges[key]||{},inactive=rangeInactive(key,config,s);
  if(inactive){base[key]=key==='windowMinutes'?30:key==='moveMin'?.01:key==='slowHours'?5:key==='callback'?.02:key==='factor'?1:.5;continue;}
  if(empty(r.min)&&empty(r.max)){base[key]=requiredRange(key,config,s)?'':0;continue;}
  const min=empty(r.min)?'':number(r.min)*scale,max=empty(r.max)?min:number(r.max)*scale;
  // Representative valid combination; candidates still explore every bound.
  base[key]=['sl','trailing','slowHours'].includes(key)?max:min;
  if(min!==max)ranges[key]={min,max,step:fixedSearchStep(key)*scale};
 }
 return {config:base,search:{autoLimit:false,maxCandidates:s.maxCandidates??1024,ranges}};
}
const bounds={minVolume:[0,1e6],moveMin:[.01,100],windowMinutes:[1,1440],orders:[1,12],step:[.1,20],factor:[1,3],tp:[0,100],sl:[.1,90],trailing:[0,30],callback:[.01,10]};
function invalidRange(key,config,s){
 if(rangeInactive(key,config,s))return false;
 const r=s.ranges[key]||{};
 if(empty(r.min))return requiredRange(key,config,s)||!empty(r.max);
 const a=number(r.min),b=empty(r.max)?a:number(r.max),[lo,hi]=bounds[key];
 return ![a,b].every(Number.isFinite)||a<lo||b>hi||b<a||(['orders','windowMinutes'].includes(key)&&(!Number.isInteger(a)||!Number.isInteger(b)));
}
export function combinationCount(config,search){
 const s=unifiedSearch(config,search);let count=1;
 for(const [key] of searchFields){
  if(rangeInactive(key,config,s))continue;
  const r=s.ranges[key]||{};
  if(invalidRange(key,config,s))return null;
  if(empty(r.min))continue;
  const a=number(r.min),b=empty(r.max)?a:number(r.max),step=fixedSearchStep(key);
  if(![a,b].every(Number.isFinite)||a>b)return null;
  count*=Math.floor((b-a)/step+1e-8)+1;if(!Number.isSafeInteger(count))return null;
 }
 return count;
}
export default function BacktestSearch({config,search,onChange,onStart,onCancel,running,busy,available,message,comparisonTotal=null,scrollRef,onScroll}){
 const s=unifiedSearch(config,search),count=combinationCount(config,s),limit=s.maxCandidates??1024;
 const validLimit=Number.isInteger(Number(limit))&&Number(limit)>=2&&Number(limit)<=2048,planned=count===null||!validLimit?0:Math.min(count,Number(limit));
 const [confirmLarge,setConfirmLarge]=useState(false);
 const days=Math.max(0,(Date.parse(config.end)-Date.parse(config.start))/86400000+1),visits=Math.ceil(days*1440*(comparisonTotal??planned));
 const effective=searchPayload(config,s).config;
 const fixed=searchFields.filter(([key])=>!rangeInactive(key,config,s)&&!empty(s.ranges[key]?.min)&&(empty(s.ranges[key]?.max)||number(s.ranges[key].min)===number(s.ranges[key].max))).map(([key,label,,scale=1])=>label+': '+effective[key]/scale).join(' · ');
 const range=(key,values)=>onChange({...s,ranges:{...s.ranges,[key]:{...s.ranges[key],...values}}});
 return <Paper ref={scrollRef} onScroll={onScroll} sx={{minHeight:0,overflowY:'auto',display:'grid',gap:1}}>
  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
   <Typography variant="body2">Combinaciones posibles: <strong>{count===null?'Completá los campos requeridos':count.toLocaleString('es-AR')}</strong>{comparisonTotal===null?<> · Se examinarán hasta {count===null?'—':planned.toLocaleString('es-AR')}. {count!==null&&validLimit?(planned===count?'Exhaustiva':'Muestreada')+' · '+(100*planned/count).toLocaleString('es-AR',{maximumSignificantDigits:4})+'% del total teórico':''}</>:<> por variante · Hasta {comparisonTotal.toLocaleString('es-AR')} en total, según los límites superiores.</>}</Typography>
   <Button disabled={running||busy} onClick={()=>onChange({...unifiedSearch(config,defaultSearch(config)),maxCandidates:limit,autoLimit:false})}>Restablecer rangos</Button>
  </Stack>
  {comparisonTotal===null&&<TextField size="small" type="number" label="Límite de combinaciones" value={limit??''} error={!validLimit} sx={{width:210}} inputProps={{min:2,max:2048,step:1}} disabled={running||busy} onChange={e=>onChange({...s,autoLimit:false,maxCandidates:e.target.value})}/>}
  {fixed&&<Typography variant="caption">Valores fijos efectivos: {fixed}</Typography>}
  <Typography variant="caption">Mínimo = Máximo prueba un valor fijo. Máximo vacío usa Mínimo. Los opcionales vacíos se omiten. <Box component="span" sx={{color:'error.light'}}>* Requerido</Box> · Usa par, fechas y capital de Datos comunes.</Typography>
  <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'1fr 1fr'},gridTemplateAreas:{xs:'"entry" "grid" "exits"',md:'"entry exits" "grid exits"'},gap:2,alignItems:'start'}}>
   {['Entrada','Grid','Salidas'].map(group=><Box key={group} sx={{gridArea:({Entrada:'entry',Grid:'grid',Salidas:'exits'})[group]}}>
    <Typography sx={{color:'primary.main',fontWeight:600,fontSize:14,mb:.75,borderBottom:1,borderColor:'divider',pb:.4}}>{group}</Typography>
    <Box sx={{display:'grid',maxWidth:500,gridTemplateColumns:'minmax(170px,270px) minmax(70px,110px) minmax(70px,110px)',gap:.65,alignItems:'center'}}>
     <Typography variant="caption">Parámetro</Typography><Typography variant="caption">Mínimo</Typography><Typography variant="caption">Máximo</Typography>
     {searchFields.filter(f=>f[2]===group).map(([key,label])=>{
      const r=s.ranges[key]||{},inactive=rangeInactive(key,config,s),required=requiredRange(key,config,s),invalid=invalidRange(key,config,s);
      return <React.Fragment key={key}>
       <Typography title={definitions[key]} sx={{fontSize:13,color:inactive?'text.disabled':'text.primary'}}>{label}{required&&<Box component="span" sx={{color:'error.light',ml:.4}}>*</Box>}</Typography>
       {['min','max'].map(k=><TextField key={k} size="small" value={r[k]??''} error={invalid} disabled={inactive||running||busy} placeholder={inactive?'No aplica':required?'':'Opcional'} inputProps={{'aria-label':`${label}: ${k}`,inputMode:'decimal','aria-required':required&&k==='min'}} onChange={e=>range(key,{[k]:e.target.value})}/>)}
      </React.Fragment>;
     })}
    </Box>
   </Box>)}
  </Box>
  <Typography variant="caption">{comparisonTotal===null?`${strategyName(config)}. ${strategyRule(config)}`:'Reversión: subida → SHORT, bajada → LONG. Continuación: subida → LONG, bajada → SHORT.'} La ventana se expresa en minutos. Según la dirección de Datos comunes. Mínimo y Máximo de variación son porcentajes a probar, no una banda de entrada.</Typography>
  {comparisonTotal===null&&<details><summary>Límite de trabajo y evaluación</summary><Typography variant="body2">Se exige ganancia realizada y variación positiva del patrimonio después de costos, con margen suficiente. Las posiciones abiertas al final no cuentan como cierres ni aciertos. La cantidad de cierres y la caída del capital se muestran como advertencias; no descartan por sí solas un candidato. No crean operaciones ni detienen el período. Primero se buscan candidatos en la primera mitad de las fechas, se validan en el siguiente cuarto y se hace una prueba final en el último cuarto. Se simula cada vela tocando primero el máximo o primero el mínimo: deben funcionar ambos casos. Por encima del límite se usa una muestra reproducible, no todas las combinaciones.</Typography></details>}
  {count!==null&&count<2&&<Typography color="warning.main">Completá un rango con al menos dos valores diferentes.</Typography>}
  <Typography variant="caption">Puede no encontrar candidatos que pasen los controles. La tasa de aciertos no determina el ganador. Reajustar mirando la prueba final deja de ser validación independiente.</Typography>
  <Stack direction="row" spacing={1} alignItems="center"><Button variant="contained" disabled={!available||running||busy||count===null||count<2||!validLimit} onClick={()=>(comparisonTotal??planned)>256?setConfirmLarge(true):onStart()}>{comparisonTotal===null?'Iniciar búsqueda robusta':'Iniciar comparación'}</Button><Button disabled={!running||busy} color="error" onClick={onCancel}>Cancelar búsqueda</Button>{running&&<Typography variant="caption">{message}</Typography>}</Stack>
 <Dialog open={confirmLarge} onClose={()=>setConfirmLarge(false)}><DialogTitle>Búsqueda grande: revisar carga</DialogTitle><DialogContent><Typography>{(comparisonTotal??planned).toLocaleString('es-AR')} combinaciones durante {days} días: aproximadamente {visits.toLocaleString('es-AR')} visitas a velas en ajuste (dos recorridos), más validación y prueba final. Puede tardar minutos u horas según el equipo y la estrategia. Un solo worker, memoria de heap limitada a 768 MB y límite técnico de 2 horas. Podés cancelar; no se pierde la caché. Se descartan combinaciones incompatibles.</Typography></DialogContent><DialogActions><Button onClick={()=>setConfirmLarge(false)}>Volver</Button><Button onClick={()=>{setConfirmLarge(false);onStart();}}>Iniciar búsqueda grande</Button></DialogActions></Dialog>
 </Paper>;
}
