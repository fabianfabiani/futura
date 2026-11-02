import React,{useRef,useState,useEffect} from 'react';
import {Dialog} from '@mui/material';
export default function MovableDialog({open,children,...props}){
 const [offset,setOffset]=useState({x:0,y:0}),drag=useRef(null);
 useEffect(()=>{if(!open){drag.current=null;setOffset({x:0,y:0});}},[open]);
 const down=e=>{if(e.button!==0||!e.target.closest('.MuiDialogTitle-root'))return;
  const bounds=e.currentTarget.getBoundingClientRect();drag.current={x:e.clientX,y:e.clientY,offset,bounds};e.currentTarget.setPointerCapture?.(e.pointerId);e.preventDefault();};
 const move=e=>{const d=drag.current;if(!d)return;const dx=Math.max(8-d.bounds.left,Math.min(window.innerWidth-8-d.bounds.right,e.clientX-d.x));const dy=Math.max(8-d.bounds.top,Math.min(window.innerHeight-8-d.bounds.bottom,e.clientY-d.y));setOffset({x:d.offset.x+dx,y:d.offset.y+dy});};
 return <Dialog {...props} open={open} PaperProps={{onPointerDown:down,onPointerMove:move,onPointerUp:()=>{drag.current=null;},onPointerCancel:()=>{drag.current=null;},onLostPointerCapture:()=>{drag.current=null;},style:{transform:`translate(${offset.x}px,${offset.y}px)`},sx:{'& .MuiDialogTitle-root':{cursor:'grab','&:active':{cursor:'grabbing'},touchAction:'none',userSelect:'none'}}}}>{children}</Dialog>;
}
