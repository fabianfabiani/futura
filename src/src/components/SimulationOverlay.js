import React,{useContext,useEffect,useRef,useState} from 'react';
import {Box} from '@mui/material';
import {placeOrderLabels} from './ChartOrders';
import {VisualContext} from './VisualGrid';

const pink='#ff74bc';
const fmt=(n,places=2)=>n==null||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('es-AR',{maximumFractionDigits:places});
const pct=n=>n==null?'—':fmt(n)+'%';
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export default function SimulationOverlay({api,symbol}){
 const ctx=useContext(VisualContext);
 return ctx?.active&&ctx.symbol===symbol?<Levels api={api} ctx={ctx}/>:null;
}
function Levels({api,ctx}){
 const {plan,edit,goal,symbol,side}=ctx;
 const [layout,setLayout]=useState({rows:[],right:85}),[pos,setPos]=useState({x:7,y:6});
 const root=useRef(),drag=useRef(),latest=useRef();
 latest.current=plan;
 useEffect(()=>{
   let frame,previous='',last=0;
   function update(at){
     frame=requestAnimationFrame(update);
     const view=api.current;
     if(!view||!root.current||(!drag.current&&at-last<40))return;
     last=at;
     const height=view.chart.panes()[0].getHeight(),right=view.chart.priceScale('right').width()+6;
     const p=latest.current;
     const levels=[...(p.rows||[])];
     if(p.avg)levels.push({id:'PROM',price:p.avg,enabled:true});
     if(p.liq)levels.push({id:'LIQ',price:p.liq,enabled:true});
     const lines=levels.map(r=>({...r,y:view.candle.priceToCoordinate(r.price)}))
       .filter(r=>Number.isFinite(r.y)).map(r=>({...r,out:r.y<0?'↑':r.y>height?'↓':'',y:clamp(r.y,0,height)}));
     const next={right,height,rows:placeOrderLabels(lines,height)};
     const key=JSON.stringify(next);
     if(key!==previous){previous=key;setLayout(next);}
   }
   frame=requestAnimationFrame(update);
   return ()=>cancelAnimationFrame(frame);
 },[api]);
 function begin(e,row){
   if(e.button!==0||ctx.locked||(row&&!row.canDrag))return;
   e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);
   drag.current={row,x:e.clientX,y:e.clientY,pos,w:e.currentTarget.offsetWidth,h:e.currentTarget.offsetHeight};
 }
 function move(e){
   const d=drag.current;if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
   const dx=e.clientX-d.x,dy=e.clientY-d.y;
   if(!d.row){setPos({x:clamp(d.pos.x+dx,0,root.current.clientWidth-d.w),y:clamp(d.pos.y+dy,0,root.current.clientHeight-d.h)});return;}
   if(Math.abs(dy)<2&&!d.moving)return;
   d.moving=true;
   const price=api.current?.candle.coordinateToPrice(clamp(d.row.y+dy,1,layout.height-1));
   if(price>0)edit(d.row.index,{price:Number(price.toPrecision(14))});
 }
 const gestures=row=>({onPointerDown:e=>begin(e,row),onPointerMove:move,onLostPointerCapture:()=>{drag.current=null;}});
 const color=n=>n==null||!(goal>0)?undefined:n>Number(goal)?'#49e2a8':n>=Number(goal)*.75?'#ffd05c':'#ff7183';
 const metrics=[
   ['Tamaño total',fmt(plan.sum)+' USDT'],
   ['Liquidación estimada',plan.liq?fmt(plan.liq,12):'No disponible'],
   ['Cobertura del grid',pct(plan.coverage)],
   ['Retroceso al promedio',pct(plan.recovery)],
   ['Liquidación desde primera',pct(plan.fromFirst),color(plan.fromFirst)],
   ['Liquidación desde última',pct(plan.fromLast),color(plan.fromLast)],
   ['Objetivo de holgura',pct(goal)]
 ];
 const button={color:'inherit',background:'none',padding:'0 5px',border:0,borderLeft:'1px solid #b25589',cursor:'pointer',fontSize:12,lineHeight:'16px'};
 return <div ref={root} style={{position:'absolute',inset:0,zIndex:6,pointerEvents:'none',overflow:'hidden',userSelect:'none'}}>
  {layout.rows.map(r=>{
    const isOrder=r.index!=null;
    const offset=layout.right+r.lane*205;
    const title=r.id===plan.active?.at(-1)?.id&&plan.avg?'Pérdida al completar · '+fmt(plan.loss)+' USDT':r.pinned?'Precio fijado manualmente':undefined;
    return <React.Fragment key={r.id}>
     {!r.out&&<div style={{position:'absolute',left:0,right:layout.right,top:r.y,borderTop:'1px dashed '+pink,opacity:r.enabled ? .85 : .3}}/>}
     <div data-visual-level={r.id} title={title} style={{position:'absolute',right:offset,top:r.labelY,height:18,display:'flex',alignItems:'center',background:'#271527',color:pink,whiteSpace:'nowrap',border:'1px solid currentColor',borderRadius:3,fontSize:10,opacity:r.enabled?1:.62,pointerEvents:isOrder&&!ctx.locked?'auto':'none'}}>
       {!r.out&&Math.abs(r.labelY+9-r.y)>3&&<i aria-hidden="true" style={{position:'absolute',right:-2,pointerEvents:'none',borderRight:'1px solid '+pink,opacity:.6,top:Math.min(8,r.y-r.labelY-1),height:Math.abs(r.labelY+9-r.y)}}/>}
       <span {...gestures(r)} style={{padding:'0 4px',cursor:r.canDrag?'ns-resize':'default',touchAction:'none'}}>{r.out} SIM {r.id} · {fmt(r.price,12)}{isOrder?' | '+fmt(r.notional):r.id==='LIQ'?' | '+pct(plan.fromLast):''}{r.pinned?' ◆':''}</span>
       {isOrder&&<><button style={button} disabled={ctx.locked} aria-label={'Incluir '+r.id} aria-pressed={r.enabled} onClick={()=>edit(r.index,{off:r.enabled})}>{r.enabled?'☑':'☐'}</button>
       <button style={button} disabled={ctx.locked} aria-label={'Eliminar '+r.id} onClick={()=>edit(r.index,{removed:true})}>×</button></>}
     </div>
    </React.Fragment>;
  })}
  <Box {...gestures(null)} sx={{position:'absolute',left:'min('+pos.x+'px, max(0px, 100% - 242px))',top:'min('+pos.y+'px, max(0px, 100% - 158px))',width:238,maxWidth:'95%',boxSizing:'border-box',px:1,py:.65,pointerEvents:'auto',cursor:'move',touchAction:'none',bgcolor:'rgba(20,17,34,.9)',color:'#f5edf6',fontSize:11,lineHeight:1.55,border:'1px solid #a65482',borderRadius:1,fontVariantNumeric:'tabular-nums'}}>
    <strong style={{color:pink}}>SIMULACIÓN {side} · {symbol}</strong>
    {metrics.map(([name,value,tint])=><div key={name} style={{display:'flex',justifyContent:'space-between'}}><span>{name}</span><b style={{color:tint}}>{value}</b></div>)}
    {plan.issue&&<div style={{color:'#ffc478'}}>{plan.issue}</div>}
  </Box>
 </div>;
}
