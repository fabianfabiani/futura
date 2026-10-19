export function persistChartPanes(chart, names, host) {
 const key='fs-chart-panes-v1:'+names.join(','),panes=chart.panes();
 let saved;try{saved=JSON.parse(localStorage.getItem(key));}catch{}
 const valid=Array.isArray(saved)&&saved.length===panes.length&&saved.every(v=>Number.isFinite(v)&&v>0);
 panes.forEach((p,i)=>p.setStretchFactor(valid?saved[i]:i===0?3.5:1));
 let timer=null,dragging=false;
 const save=()=>{const values=chart.panes().map(p=>p.getStretchFactor?.());if(values.length!==names.length||!values.every(v=>Number.isFinite(v)&&v>0))return;try{localStorage.setItem(key,JSON.stringify(values));}catch{}};
 const down=()=>{dragging=true;};
 const up=()=>{if(!dragging)return;dragging=false;clearTimeout(timer);timer=setTimeout(save,0);};
 host.addEventListener('pointerdown',down);host.addEventListener('mousedown',down);host.addEventListener('touchstart',down,{passive:true});
 for(const event of ['pointerup','mouseup','touchend','pointercancel'])window.addEventListener(event,up);
 window.addEventListener('pagehide',save);
 return ()=>{clearTimeout(timer);save();host.removeEventListener('pointerdown',down);host.removeEventListener('mousedown',down);host.removeEventListener('touchstart',down);for(const event of ['pointerup','mouseup','touchend','pointercancel'])window.removeEventListener(event,up);window.removeEventListener('pagehide',save);};
}
