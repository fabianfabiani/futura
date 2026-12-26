import React from 'react';
import {Box,Typography} from '@mui/material';
import TextField from './EditableField';
export default function ExclusiveBudget({value,onChange,research,feedback}){return <Box sx={{display:'grid',gap:1}}>
 <Typography variant="subtitle2">Presupuesto total del grid</Typography>
 <Box sx={{display:'flex',gap:1,flexWrap:'wrap'}}><TextField select size="small" label="Presupuesto en" SelectProps={{native:true}} value={value.unit} onChange={e=>onChange({...value,unit:e.target.value})}><option value="USDT">USDT fijos</option><option value="PERCENT">Porcentaje del saldo disponible</option></TextField><TextField size="small" type="number" validateOnChange={!!feedback} {...feedback} label={value.unit==='PERCENT'?'Disponible por posición (%)':'Presupuesto total (USDT)'} value={value.amount} inputProps={{min:.00000001,max:value.unit==='PERCENT'?100:undefined,step:.1}} onChange={e=>onChange({...value,amount:e.target.value})}/></Box>
 <Typography variant="caption">Se reparte entre la entrada y todas las reentradas. Solo posiciones nuevas.{value.unit==='PERCENT'?' Se calcula una vez al abrir, con el disponible de REAL o SIM.':''}</Typography>
 {research&&<Typography variant="caption">Prueba original: capital {research.capital??'—'} USDT · presupuesto {research.budget}{research.budgetMode==='PERCENT'?'% del capital':' USDT'}. Los parámetros y resultados del candidato no cambian.</Typography>}
 </Box>;}
