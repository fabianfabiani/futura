import {strategyName,technicalSummary} from '../services/backtestStrategies';
import React from 'react';
import {Box,Typography} from '@mui/material';
const value=v=>v===undefined||v===null||v===''?'—':String(v);
export default function BacktestParameters({config}){
 if(!config)return null;
 const rows=[[
  ['Presupuesto',config.budget,' USDT'],['Apalancamiento',config.leverage,'x'],['Órdenes',config.orders,''],['Separación',config.step,'%']
 ],[
  ['Factor',config.factor,''],['TP',config.tp,'%'],['SL',config.sl,'%'],['Trailing',config.trailing,'%'],['Retroceso',config.callback,'%']
 ],[
  ['Filtros',technicalSummary(config),''],['Estrategia',strategyName(config),''],['Versión',config.strategyVersion??'anterior',''],['Comisión',config.fee,'%'],['Deslizamiento',config.slippage,'%']
 ]];
 return <Box role="group" aria-label="Parámetros de la prueba seleccionada" sx={{minWidth:0,display:'grid',gap:.3}}>{rows.map((row,i)=><Box key={i} sx={{display:'flex',flexWrap:'wrap',columnGap:1.2,rowGap:.25}}>{row.map(([label,n,unit])=><Typography component="span" key={label} sx={{fontSize:12,lineHeight:1.5,whiteSpace:'nowrap'}}><Box component="span" sx={{color:'text.secondary'}}>{label} </Box>{value(n)}{n===undefined||n===null||n===''?'':unit}</Typography>)}</Box>)}</Box>;
}
