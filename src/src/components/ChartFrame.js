import React,{useEffect,useId,useRef,useState} from 'react';
import {Box,Button,IconButton,Tooltip} from '@mui/material';
import FullscreenOutlined from '@mui/icons-material/FullscreenOutlined';
// Shared live-chart expansion: same DOM, same chart instance, no portal/reparenting.
export default function ChartFrame({title,children}){
 const id=useId(),host=useRef(null),button=useRef(null),placeholder=useRef(0),restoreFocus=useRef(false);
 const [expanded,setExpanded]=useState(false);
 const close=()=>setExpanded(false);
 useEffect(()=>{const other=e=>{if(e.detail!==id)setExpanded(false);};window.addEventListener('fs-chart-expand',other);return()=>window.removeEventListener('fs-chart-expand',other);},[id]);
 useEffect(()=>{
  if(!expanded){if(restoreFocus.current){button.current?.focus();restoreFocus.current=false;}return;}
  restoreFocus.current=true;
  const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
  const key=e=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
   if(e.key==='Tab'&&!document.querySelector('[role="dialog"],[role="listbox"]')){
    const nodes=[...host.current.querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(n=>!n.disabled&&n.getClientRects().length);
    if(nodes.length){const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
   }
  };
  window.addEventListener('keydown',key,true);button.current?.focus();
  return()=>{document.body.style.overflow=overflow;window.removeEventListener('keydown',key,true);};
 },[expanded]);
 const toggle=()=>{if(expanded){close();return;}placeholder.current=host.current?.getBoundingClientRect().height||0;window.dispatchEvent(new CustomEvent('fs-chart-expand',{detail:id}));setExpanded(true);};
 const control=expanded?<Button ref={button} size="small" onClick={toggle} aria-label={'Salir de pantalla completa: '+title}>Volver · Esc</Button>:<Tooltip title="Pantalla completa"><IconButton ref={button} size="small" onClick={toggle} aria-label={'Pantalla completa: '+title}><FullscreenOutlined fontSize="small"/></IconButton></Tooltip>;
 return <Box ref={host} sx={{minWidth:0,height:expanded?placeholder.current||undefined:undefined}}><Box data-chart-expanded={expanded?'true':'false'} role="region" aria-label={title} sx={expanded?{position:'fixed',inset:0,zIndex:1299,p:1.5,bgcolor:'background.default',boxSizing:'border-box',overflow:'auto',minWidth:0}:{minWidth:0}}>{children({expanded,control})}</Box></Box>;
}
