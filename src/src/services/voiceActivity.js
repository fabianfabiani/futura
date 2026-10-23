const listeners=new Set(), levels=new Map();
export function subscribeVoice(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
function emit(){const level=Math.max(0,...levels.values());listeners.forEach(fn=>fn(level));}
export function watchVoice(ctx,node){
 if(!ctx.createAnalyser || typeof requestAnimationFrame==='undefined')return ()=>{};
 const analyser=ctx.createAnalyser();analyser.fftSize=256;node.connect(analyser);
 const data=new Uint8Array(256),key={},sample=()=>{analyser.getByteTimeDomainData(data);let sum=0;for(const x of data)sum+=((x-128)/128)**2;levels.set(key,Math.min(1,Math.sqrt(sum/data.length)*6));emit();frame=requestAnimationFrame(sample);};
 let frame=requestAnimationFrame(sample);
 return ()=>{cancelAnimationFrame(frame);levels.delete(key);emit();try{node.disconnect(analyser);}catch{}analyser.disconnect();};
}
export function interruptNews(){if(typeof window!=='undefined')window.dispatchEvent(new Event('futura-priority-audio'));}
