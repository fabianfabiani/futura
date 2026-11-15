import React from 'react';
import {Box,Typography,FormControlLabel,Checkbox,FormControl,InputLabel,Select,MenuItem,Stack} from '@mui/material';
import EditableField from './EditableField';
import IndicatorPresets from './IndicatorPresets';
export const filterDefaults={version:1,timeframe:15,ema:{enabled:false,fast:20,slow:50,rule:'ALIGNMENT'},rsi:{enabled:false,period:14,lower:45,upper:55,rule:'MOMENTUM'},stochastic:{enabled:false,period:14,smooth:3,d:3,lower:20,upper:80,rule:'REVERSION'},atr:{enabled:false,period:14,minPercent:.1,maxPercent:3},bollinger:{enabled:false,period:20,deviations:2,rule:'REENTRY'}};
const filterLabels={ema:'EMA',rsi:'RSI',stochastic:'Estocástico',atr:'ATR',bollinger:'Bollinger'};
export default function BacktestTechnicalFilters({value,onChange,disabled,independent=false}){
 const f={...filterDefaults,...value,...Object.fromEntries(Object.keys(filterLabels).map(key=>[key,{...filterDefaults[key],...value?.[key]}]))};
 const change=(key,patch)=>onChange({...f,[key]:{...f[key],...patch}});
 const select=(label,value,items,onChange)=> <FormControl size="small" sx={{minWidth:155}}><InputLabel>{label}</InputLabel><Select label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{items.map(([id,text])=><MenuItem key={id} value={id}>{text}</MenuItem>)}</Select></FormControl>;
 const number=(key,name,label,min,max,step=1)=> <EditableField type="number" integer={step===1} size="small" label={label} value={f[key][name]} disabled={disabled} inputProps={{min,max,step}} sx={{width:120}} onChange={e=>change(key,{[name]:Number(e.target.value)})}/>;
 return <Box data-technical-filters sx={{display:'grid',gap:.75}}>
  <Typography variant="subtitle2">{independent?"Disparador: cruce EMA · otros indicadores como filtros":"Filtros técnicos · solo investigación"}</Typography>
  {independent&&<Typography variant="caption">LONG cuando la rápida cruza por encima de la lenta; SHORT al cruzar debajo. Períodos y temporalidad fijos durante la búsqueda. Variación y ventana de volatilidad no se utilizan. Un preset cargado debe tener EMA activada en Cruce.</Typography>}
  <IndicatorPresets filters={f} onLoad={filters=>{if(independent&&(!filters.ema?.enabled||filters.ema.rule!=='CROSS'))throw Error('Elegí un preset con EMA activada en Cruce para este disparador.');onChange(filters);}} disabled={disabled}/>
  <Stack direction="row" alignItems="center" spacing={1} useFlexGap flexWrap="wrap">
   {Object.keys(filterLabels).map(key=><FormControlLabel key={key} control={<Checkbox size="small" disabled={disabled||(independent&&key==='ema')} checked={f[key].enabled} onChange={e=>change(key,{enabled:e.target.checked})}/>} label={filterLabels[key]}/>)}
   {(Object.keys(filterLabels).some(key=>f[key].enabled))&&select('Velas del indicador',f.timeframe,[1,5,15,30,60].map(n=>[n,n===60?'1 hora':`${n} minutos`]),timeframe=>onChange({...f,timeframe}))}
  </Stack>
  {f.ema.enabled&&<Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
   {number('ema','fast','EMA rápida',2,199)}{number('ema','slow','EMA lenta',3,200)}
   {!independent&&select('Regla EMA',f.ema.rule,[['ALIGNMENT','Precio y alineación'],['PRICE_SLOPE','Precio y pendiente rápida'],['CROSS','Cruce rápida/lenta']],rule=>change('ema',{rule}))}
  </Stack>}
  {f.ema.enabled&&<Typography variant="caption">LONG: cierre &gt; EMA rápida &gt; lenta; SHORT: lo inverso. Pendiente usa la rápida frente a su valor anterior. Cruce solo confirma en la vela que cruza.</Typography>}
  {f.rsi.enabled&&<Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
   {number('rsi','period','Período RSI',2,100)}{number('rsi','lower','RSI inferior',1,99)}{number('rsi','upper','RSI superior',1,99)}
   {select('Regla RSI',f.rsi.rule,[['MOMENTUM','Impulso'],['REVERSION','Sobrecompra / sobreventa'],['CROSS','Cruce de niveles']],rule=>change('rsi',{rule}))}
  </Stack>}
  {f.rsi.enabled&&<Typography variant="caption">Impulso: LONG ≥ superior; SHORT ≤ inferior. Reversión: LONG ≤ inferior; SHORT ≥ superior. Cruce: LONG supera el superior; SHORT cae bajo el inferior.</Typography>}
  {f.stochastic.enabled&&<>
   <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
    {number('stochastic','period','Período %K',2,200)}{number('stochastic','smooth','Suavizado %K',1,50)}{number('stochastic','d','Período %D',1,50)}
    {number('stochastic','lower','Estoc. inferior',1,99)}{number('stochastic','upper','Estoc. superior',1,99)}
    {select('Regla Estocástico',f.stochastic.rule,[['REVERSION','Sobrecompra / sobreventa'],['MOMENTUM','Impulso'],['CROSS','Cruce %K / %D']],rule=>change('stochastic',{rule}))}
   </Stack>
   <Typography variant="caption">Reversión: LONG con %K ≤ inferior; SHORT con %K ≥ superior. Impulso: LONG con %K ≥ superior y %K &gt; %D; SHORT a la inversa. Cruce: %K cruza %D, solo en esa vela.</Typography>
  </>}
  {f.atr.enabled&&<>
   <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
    {number('atr','period','Período ATR',2,200)}{number('atr','minPercent','ATR mínimo %',0,100,.01)}{number('atr','maxPercent','ATR máximo %',.01,100,.01)}
   </Stack>
   <Typography variant="caption">ATR % = 100 × ATR / cierre. Permite ambos lados si está dentro del rango. No cambia Grid, SL ni TP. No es la variación de precio de la señal.</Typography>
  </>}
  {f.bollinger.enabled&&<>
   <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
    {number('bollinger','period','Período Bollinger',2,200)}{number('bollinger','deviations','Desviaciones',.1,5,.1)}
    {select('Regla Bollinger',f.bollinger.rule,[['BREAKOUT','Ruptura'],['REVERSION','Fuera de bandas · reversión'],['REENTRY','Retorno dentro de bandas'],['EXPANSION','Expansión'],['CONTRACTION','Contracción']],rule=>change('bollinger',{rule}))}
   </Stack>
   <Typography variant="caption">Ruptura: LONG por encima de la banda superior, SHORT por debajo de la inferior. Reversión: al revés. Retorno: vuelve dentro tras estar afuera. Expansión/contracción compara el ancho porcentual con la vela anterior y permite ambos lados.</Typography>
  </>}
  <Typography variant="caption" color="text.secondary">Opcionales. Solo los filtros activados deben confirmar la señal; podés usar uno solo o combinarlos. Usan únicamente velas cerradas; la entrada sigue en el minuto siguiente. Estos valores se comparten con Prueba manual y Búsqueda automática, donde permanecen fijos en esta etapa.</Typography>
 </Box>;
}
