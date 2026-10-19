import React, {useState} from 'react';
import {Box} from '@mui/material';
import icons from '../services/coinIcons.json';
const available=new Set(icons);
export default function PairLabel({symbol}) {
 const base=String(symbol||'').replace(/USDT$/,'').toLowerCase();
 const [failed,setFailed]=useState('');
 return <Box component="span" sx={{display:'inline-flex',alignItems:'center',gap:.65,color:'#fff',fontWeight:600,whiteSpace:'nowrap'}}>
  {available.has(base)&&failed!==base?<Box component="img" alt="" src={`${process.env.PUBLIC_URL||'.'}/coin-icons/${base}.svg`} onError={()=>setFailed(base)} sx={{width:16,height:16,flexShrink:0}}/>:<Box component="span" aria-hidden="true" sx={{width:16,height:16,borderRadius:'50%',bgcolor:'#39434d',color:'#d9e0e7',fontSize:8,lineHeight:'16px',textAlign:'center',flexShrink:0}}>{base.slice(0,2).toUpperCase()}</Box>}
  {symbol}
 </Box>;
}
