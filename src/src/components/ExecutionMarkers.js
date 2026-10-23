import React,{useEffect,useRef,useState} from 'react';
export function mergeFills(old,rows,symbol){
 const map=new Map(old.filter(r=>r.symbol===symbol).map(r=>[String(r.id),r]));
 for(const r of rows)if(r.symbol===symbol&&['BUY','SELL'].includes(r.side)&&Number(r.price)>0&&Number(r.time)>0)map.set(String(r.id),r);
 return [...map.values()].sort((a,b)=>a.time-b.time).slice(-10000);
}
export function simulationFills(positions,symbol){
 const rows=[];
 for(const p of positions.filter(p=>p.symbol===symbol)){
  for(const f of p.fills||[])rows.push({id:f.id,symbol,side:p.side==='LONG'?'BUY':'SELL',price:f.price,time:f.timestamp});
  if(p.closedAt&&p.exitPrice&&p.quantity>0)rows.push({id:p.id+':close:'+p.closedAt,symbol,side:p.side==='LONG'?'SELL':'BUY',price:p.exitPrice,time:p.closedAt});
 }
 return mergeFills([],rows,symbol);
}
export default function ExecutionMarkers({api,symbol,real,candles,simulated=[]}){
 const [fills,setFills]=useState([]),[points,setPoints]=useState([]),latest=useRef({});
 latest.current={fills:real?fills:simulated,candles};
 useEffect(()=>{
  setFills([]);if(!real)return;
  let active=true,busy=false,timer;
  const load=async()=>{if(busy)return;busy=true;try{const r=await window.binanceDemo?.executions?.({symbol});if(active&&r?.ok&&r.data.environment==='REAL'&&r.data.symbol===symbol)setFills(old=>mergeFills(old,r.data.executions,symbol));}catch{}finally{busy=false;if(active)timer=setTimeout(load,15000);}};
  const off=window.binanceDemo?.onAccountChanged?.(event=>{if(event.environment!=='REAL')return;const f=event.delta?.fill;if(f?.symbol===symbol)setFills(old=>mergeFills(old,[f],symbol));});
  window.binanceDemo?.executions?.({symbol,cachedOnly:true}).then(r=>{if(active&&r?.ok&&r.data?.environment==='REAL'&&r.data.symbol===symbol)setFills(old=>mergeFills(old,r.data.executions||[],symbol));}).catch(()=>{});
  load();return()=>{active=false;clearTimeout(timer);off?.();};
 },[symbol,real]);
 useEffect(()=>{
  let frame,last=0,key='';
  const draw=now=>{
   try {
   const view=api.current,{fills:rows,candles:bars}=latest.current;
   if(view&&bars.length&&view.chart.panes()?.[0]&&now-last>100){
    last=now;const height=view.chart.panes()[0].getHeight(),scale=view.chart.timeScale(),range=scale.getVisibleLogicalRange();
    const result=[];
    for(const f of rows){
     const time=f.time/1000;if(time<bars[0].time)continue;
     let lo=0,hi=bars.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(bars[mid].time<=time)lo=mid;else hi=mid-1;}
     const width=(bars[lo+1]?.time-bars[lo].time)||(bars[lo].time-bars[lo-1]?.time)||60;
     const logical=lo+(time-bars[lo].time)/width;
     if(range&&(logical<range.from-1||logical>range.to+1))continue;
     const anchor=scale.timeToCoordinate?.(bars[lo].time);
     const next=scale.timeToCoordinate?.(bars[lo+1]?.time??bars[lo].time);
     const previous=lo>0?scale.timeToCoordinate?.(bars[lo-1].time):null;
     const spacing=next!=null&&next!==anchor?next-anchor:previous!=null?anchor-previous:null;
     const x=anchor!=null&&spacing!=null?anchor+(logical-lo)*spacing:scale.logicalToCoordinate(logical),y=view.candle.priceToCoordinate(Number(f.price));
     if(x!==null&&y!==null&&y>=0&&y<=height)result.push({id:f.id,x,y,buy:f.side==='BUY'});
    }
    const next=JSON.stringify(result);if(next!==key){key=next;setPoints(result);}
   }
   } catch { /* The chart can be recreated while changing indicators. Retry the next frame. */ }
   finally { frame=requestAnimationFrame(draw); }
  };frame=requestAnimationFrame(draw);return()=>cancelAnimationFrame(frame);
 },[api]);
 return <svg aria-label="Ejecuciones confirmadas" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',zIndex:4,overflow:'hidden'}}>{points.map(p=><path key={p.id} transform={`translate(${p.x},${p.y})`} fill={p.buy?'#0ecb81':'#f6465d'} stroke="#111923" strokeWidth=".6" d={p.buy?'M0 0 L-5 7 L-2 7 L-2 12 L2 12 L2 7 L5 7 Z':'M0 0 L-5 -7 L-2 -7 L-2 -12 L2 -12 L2 -7 L5 -7 Z'}/>)}</svg>;
}
