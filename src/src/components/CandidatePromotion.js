import React,{useState,useRef} from 'react';
import {Box,Button,Typography} from '@mui/material';
import {Link} from 'react-router-dom';
import ExclusiveBudget from './ExclusiveBudget';
export default function CandidatePromotion({config,created,disabled,onCreate}){
 const form=useRef(null);
 const [budget,setBudget]=useState({unit:'USDT',amount:String(config.budget)});
 return <Box ref={form} sx={{display:'grid',gap:1}}><ExclusiveBudget value={budget} onChange={setBudget} research={config}/><Box sx={{display:'flex',gap:1,alignItems:'center',flexWrap:'wrap'}}><Button variant="contained" disabled={disabled||created} onClick={()=>{if(!form.current?.querySelector('[data-numeric-invalid="true"]'))onCreate(budget);}}>Crear alerta para este par</Button><Typography variant="caption">{created?'Ya existe una alerta exclusiva para '+config.symbol:config.symbol+' · '+config.leverage+'x · CROSS'}{disabled&&!created?' · Solo investigación: la alerta especial de Continuación queda para una etapa posterior.':''}</Typography><Button component={Link} to="/settings">Config. alertas</Button></Box></Box>;
}
