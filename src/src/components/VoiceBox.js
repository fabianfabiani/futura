import React,{useEffect,useState} from 'react';
import {Box} from '@mui/material';
import {subscribeVoice} from '../services/voiceActivity';
export default function VoiceBox(){
 const [level,setLevel]=useState(0);useEffect(()=>subscribeVoice(setLevel),[]);
 return <Box sx={{flexGrow:1,minWidth:171,display:'flex',justifyContent:'center',alignSelf:'stretch',alignItems:'center'}}><svg width="171" height="48" preserveAspectRatio="none" viewBox="0 0 114 44" role="img" aria-label={level>.01?'Voz activa':'Voz en silencio'} style={{background:'transparent',borderRadius:5}}>
 {[0,1,2].map(col=>Array.from({length:20},(_,row)=>{const distance=Math.abs(row-9.5)/10;const lit=level>.01 && distance<level*(col===1?1:.78);return <rect key={col+'-'+row} x={15+col*28} y={2+row*2} width="24" height="1.55" fill={lit?'#ff1717':'transparent'} opacity={lit?Math.max(.35,1-distance*.55):1}/>;}))}</svg></Box>;
}
