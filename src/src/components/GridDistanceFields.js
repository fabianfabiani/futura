import React from 'react';
import {TextField} from '@mui/material';

export default function GridDistanceFields({step,initial,multiplier,onStep,onInitial,onMultiplier,disabled=false}) {
 const progressive=multiplier!==''&&multiplier!==undefined&&multiplier!==null;
 const field=(label,value,onChange,inactive=false,help)=> <TextField size="small" label={label} value={value??''}
  disabled={disabled||inactive} helperText={help} inputProps={{inputMode:'decimal'}}
  sx={inactive?{'& .MuiInputBase-root':{bgcolor:'action.disabledBackground'}}:undefined}
  onChange={e=>onChange(e.target.value.replace(',','.'))}/>;
 return <>
  {field('Separación fija %',step,onStep,progressive)}
  {field('Multiplicador de distancia',multiplier,onMultiplier,false,'Vacío: fija · 0,9 a 1,3: progresiva')}
  {progressive&&field('Separación inicial %',initial,onInitial,false,'Primera distancia: G1 → G2')}
 </>;
}
