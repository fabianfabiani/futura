import React,{useEffect,useRef,useState} from 'react';
import {Box} from '@mui/material';
import icons from '../services/coinIcons.json';
const available=new Set(icons),requests=new Map();
function load(symbol){if(!window.futuraIcons?.get)return Promise.resolve(null);const old=requests.get(symbol);if(old&&old.until>Date.now())return old.promise;const entry={until:Date.now()+900000,promise:Promise.resolve().then(()=>window.futuraIcons.get(symbol)).catch(()=>null)};requests.set(symbol,entry);return entry.promise;}
export default function PairLabel({symbol}){
 const base=String(symbol||'').replace(/USDT$/,'').toLowerCase(),ref=useRef(null);
 const [remote,setRemote]=useState(null),[failed,setFailed]=useState([]);
 useEffect(()=>{let alive=true,observer;setRemote(null);setFailed([]);const run=()=>{observer?.disconnect();load(symbol).then(value=>{if(alive&&value?.src?.startsWith('data:image/'))setRemote({symbol,...value});});};if(typeof IntersectionObserver==='function'){observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))run();},{rootMargin:'100px'});if(ref.current)observer.observe(ref.current);}else run();return()=>{alive=false;observer?.disconnect();};},[symbol]);
 const local=available.has(base)?`${process.env.PUBLIC_URL||'.'}/coin-icons/${base}.svg`:null;
 const preferred=remote?.symbol===symbol?remote.src:local,src=preferred&&!failed.includes(preferred)?preferred:local&&!failed.includes(local)?local:null;
 return <Box ref={ref} component="span" sx={{display:'inline-flex',alignItems:'center',gap:.65,color:'inherit',fontWeight:'inherit',whiteSpace:'nowrap',verticalAlign:'middle'}}>
 {src?<Box component="img" alt="" src={src} onError={()=>setFailed(old=>[...old,src])} sx={{width:20,height:20,objectFit:'contain',flexShrink:0}}/>:<Box component="span" aria-hidden="true" sx={{width:20,height:20,borderRadius:'50%',bgcolor:'action.selected',color:'text.secondary',fontSize:9,lineHeight:'20px',textAlign:'center',flexShrink:0}}>{base.slice(0,2).toUpperCase()}</Box>}{symbol}</Box>;
}
