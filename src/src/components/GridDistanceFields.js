import React from 'react';
import {TextField} from '@mui/material';
import EditableField from './EditableField';

export default function GridDistanceFields({step,initial,multiplier,onStep,onInitial,onMultiplier,disabled=false,fixedDraft=false,compact=false}) {
 const progressive=multiplier!==''&&multiplier!==undefined&&multiplier!==null;
 const Field=fixedDraft?EditableField:TextField;
 const field=(label,value,onChange,inactive=false,help)=> <Field type={fixedDraft?"number":"text"} {...(fixedDraft?{allowEmpty:label==='Multiplicador de distancia'}:{})} size="small" InputLabelProps={{shrink:true}} label={label} value={value??''}
  disabled={disabled||inactive} helperText={compact?undefined:help} inputProps={{inputMode:'decimal',min:label==='Multiplicador de distancia'?.9:.00000001,max:label==='Multiplicador de distancia'?1.3:undefined,step:.01}}
  sx={inactive?{'& .MuiInputBase-root':{bgcolor:'action.disabledBackground'}}:undefined}
  onChange={e=>onChange(e.target.value.replace(',','.'))}/>;
 return <>
  {fixedDraft?<EditableField type="number" size="small" label="Separación fija %" value={step} disabled={disabled||progressive} inputProps={{min:0.00000001,inputMode:'decimal'}} sx={progressive?{'& .MuiInputBase-root':{bgcolor:'action.disabledBackground'}}:undefined} onChange={e=>onStep(e.target.value)}/>:field('Separación fija %',step,onStep,progressive)}
  {field('Multiplicador de distancia',multiplier,onMultiplier,false,'Vacío: fija · 0,9 a 1,3: progresiva')}
  {(progressive||compact)&&field('Separación inicial %',initial,onInitial,!progressive,'Primera distancia: G1 → G2')}
 </>;
}
