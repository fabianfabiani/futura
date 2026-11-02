import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import {DialogTitle,DialogContent} from '@mui/material';
import MovableDialog from './MovableDialog';
test('only the title drags the chart dialog, clamps movement and resets on reopen',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const view=open=><MovableDialog open={open}><DialogTitle>Configuración del gráfico</DialogTitle><DialogContent><input/></DialogContent></MovableDialog>;
 try{act(()=>root.render(view(true)));const paper=document.querySelector('.MuiDialog-paper'),title=document.querySelector('.MuiDialogTitle-root');paper.getBoundingClientRect=()=>({left:200,right:600,top:100,bottom:400});
 act(()=>Simulate.pointerDown(title,{button:0,clientX:250,clientY:120}));act(()=>Simulate.pointerMove(paper,{clientX:280,clientY:160}));expect(paper.style.transform).toBe('translate(30px,40px)');act(()=>Simulate.pointerUp(paper));
 act(()=>Simulate.pointerDown(paper.querySelector('input'),{button:0,clientX:250,clientY:120}));act(()=>Simulate.pointerMove(paper,{clientX:300,clientY:200}));expect(paper.style.transform).toBe('translate(30px,40px)');
 act(()=>root.render(view(false)));act(()=>root.render(view(true)));expect(document.querySelector('.MuiDialog-paper').style.transform).toBe('translate(0px,0px)');
 }finally{act(()=>root.unmount());host.remove();}
});
