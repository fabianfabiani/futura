import React,{useEffect,useRef,useState,useCallback} from 'react';
import {Box,Button,Typography} from '@mui/material';
import {useTrading} from '../context/TradingContext';
import {simulationCycle} from '../services/simulationCycle';
export default function CelebrationBridge(){const trading=useTrading(),born=useRef(Date.now()),seen=useRef(new Set()),[clip,setClip]=useState(null),video=useRef(null),queue=useRef([]),playing=useRef(false);
 const next=useCallback(()=>{const item=queue.current.shift();playing.current=!!item;setClip(item||null);},[]);
 const receive=useCallback(async event=>{if(!(event.pnl>0&&event.level>=3))return;try{const file=await window.futuraCelebrations?.clip(event.level);if(!file)return;queue.current.push({...file,symbol:event.symbol,id:event.id});if(queue.current.length>10)queue.current.shift();if(!playing.current)next();}catch{}},[next]);
 useEffect(()=>window.futuraCelebrations?.onClosed(receive),[receive]);
 useEffect(()=>{if(trading.settings.mode!=='SIMULATION')return;for(const p of trading.closedPositions||[]){if(p.closedAt<born.current)continue;const event=simulationCycle(p,trading.closedPositions);if(!event||seen.current.has(event.id))continue;seen.current.add(event.id);void window.futuraTelegram?.publish(event).catch(()=>{});void receive(event);}},[trading.settings.mode,trading.closedPositions,receive]);
 useEffect(()=>{if(!clip)return;const v=video.current;if(v){v.volume=clip.volume/100;v.play()?.catch(()=>next());}const key=e=>{if(e.key==='Escape')next();};window.addEventListener('keydown',key);const timer=setTimeout(next,60000);return()=>{window.removeEventListener('keydown',key);clearTimeout(timer);};},[clip,next]);
 if(!clip)return null;return <Box role="dialog" aria-label="Celebración de ciclo cerrado" sx={{position:'fixed',inset:0,zIndex:1900,bgcolor:'#000d',display:'grid',placeItems:'center'}}><video ref={video} key={clip.id} src={clip.url} playsInline onEnded={next} onError={next} style={{width:'100%',height:'100%',objectFit:'contain'}}/><Typography sx={{position:'absolute',top:20,color:'#fff'}}>{clip.symbol} · Ciclo cerrado con ganancia neta</Typography><Button onClick={next} sx={{position:'absolute',bottom:20,right:20,bgcolor:'#222',color:'#fff'}}>Cerrar · Esc</Button></Box>;
}
