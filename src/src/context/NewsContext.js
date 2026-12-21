import React,{createContext,useContext,useCallback,useEffect,useRef,useState} from 'react';
import {NEWS_DEFAULTS,parseNews,articleText,speechChunks} from '../services/news';
import alertSound from '../services/alertSound';
import {watchVoice} from '../services/voiceActivity';
const Context=createContext(null);
function stored(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
export function NewsProvider({children}){
 const [settings,setSettingsState]=useState(()=>{const previous=stored('fs-news-settings',{});return {...NEWS_DEFAULTS,...previous,radar:previous.radar||{voice:previous.binanceVoice!==false}};}),[items,setItems]=useState([]),[error,setError]=useState(''),[speaking,setSpeaking]=useState(false);
 const setSettings=value=>{const next=typeof value==='function'?value(settings):value;localStorage.setItem('fs-news-settings',JSON.stringify(next));setSettingsState(next);};
 const pauseSeconds=useRef(settings.speechPauseSeconds??6);pauseSeconds.current=settings.speechPauseSeconds??6;
 const player=useRef({generation:0}),seen=useRef(new Set(stored('fs-news-seen',[]))),initial=useRef(true);
 const queue=useRef({version:0,items:[],running:false});
 const stopAudio=useCallback(()=>{const p=player.current;p.generation++;try{p.source?.stop();}catch{}p.cleanup?.();p.source=null;p.cleanup=null;setSpeaking(false);},[]);
 const stop=useCallback(()=>{queue.current.version++;queue.current.cancelWait?.();queue.current.nextAt=0;queue.current.items=[];queue.current.running=false;stopAudio();},[stopAudio]);
 const playItem=async(item,mode=settings.voice,preview)=>{if(alertSound.pending.size || Date.now()<(player.current.priorityUntil||0))return false;stopAudio();const p=player.current,version=p.generation;setError('');setSpeaking(true);
 try{if(!window.futuraNews)throw Error('La lectura necesita la aplicación de escritorio.');
 let body=mode==='read'?item.summary||'':'';
 if(mode==='article'){body=articleText(await window.futuraNews.article(item.url));if(version!==p.generation)return;}
 const text=item.title+(body?'. '+body:'');
 for(const chunk of speechChunks(text)){
 const spanish=item.language==='en'?await window.futuraNews.translate(chunk,'en'):chunk;if(version!==p.generation)return false;
 const wav=await window.futuraNews.speak(spanish,(preview||settings).voiceProfile||'dalia');if(version!==p.generation)return;
 const Audio=window.AudioContext||window.webkitAudioContext;p.ctx=p.ctx||new Audio();await p.ctx.resume();const buffer=await p.ctx.decodeAudioData(new Uint8Array(wav).buffer);if(version!==p.generation)return;
 const gain=p.ctx.createGain();gain.gain.value=Math.max(0,Math.min(100,(preview||settings).volume))/100;gain.connect(p.ctx.destination);
 const source=p.ctx.createBufferSource();source.buffer=buffer;source.connect(gain);p.source=source;const meter=watchVoice(p.ctx,gain);
 await new Promise(resolve=>{let cleaned=false;p.cleanup=()=>{if(cleaned)return;cleaned=true;meter();source.disconnect();gain.disconnect();resolve();};source.onended=()=>p.cleanup?.();source.start();});
 if(version!==p.generation)return;p.source=null;p.cleanup=null;
 }
 if(version===p.generation){stopAudio();return true;}
 }catch(e){if(version===p.generation){setError(e.message);stopAudio();return true;}}};
 const playRef=useRef(playItem);playRef.current=playItem;
 const wait=ms=>new Promise(resolve=>{const q=queue.current;let timer;const finish=()=>{clearTimeout(timer);if(q.cancelWait===finish)q.cancelWait=null;resolve();};q.cancelWait=finish;timer=setTimeout(finish,ms);});
 const drain=async()=>{const q=queue.current;if(q.running)return;q.running=true;const version=q.version;
  while(q.version===version&&q.items.length){
   if(Date.now()<(q.nextAt||0)){await wait(q.nextAt-Date.now());if(q.version!==version)return;continue;}
   if(alertSound.pending.size||Date.now()<(player.current.priorityUntil||0)){setSpeaking(true);await wait(300);continue;}
   const current=q.items[0];if(current.item.expires<Date.now()){q.items.shift();continue;}const done=await playRef.current(current.item,current.mode,current.preview);
   if(q.version!==version)return;if(done){q.items.shift();q.nextAt=Date.now()+Math.max(0,Math.min(120,Number(pauseSeconds.current)))*1000;}else await new Promise(r=>setTimeout(r,300));
  }
  if(q.version===version){q.running=false;setSpeaking(false);}
 };
 const speak=(item,mode=settings.voice,preview)=>{stop();queue.current.items=[{item,mode,preview}];return drain();};
 const speakAll=(item,mode=settings.voice,sourceItems=items)=>{stop();const index=sourceItems.findIndex(x=>x.id===item.id);const ordered=index<0?[item]:[...sourceItems.slice(index),...sourceItems.slice(0,index)];queue.current.items=ordered.map(item=>({item,mode:item.source==='Binance Futures'?'headline':mode}));return drain();};
 const enqueue=rows=>{const q=queue.current;for(const item of rows)if(!q.items.some(x=>x.item.id===item.id))q.items.push({item,mode:settings.voice});void drain();};
 const {enabled,minutes,crypto,fed,voice}=settings;
 const speakRef=useRef(enqueue);speakRef.current=enqueue;
 useEffect(()=>{const priority=()=>{player.current.priorityUntil=Date.now()+1500;stopAudio();if(queue.current.items.length)setSpeaking(true);};window.addEventListener('futura-priority-audio',priority);return ()=>{window.removeEventListener('futura-priority-audio',priority);stop();};},[stop,stopAudio]);

 useEffect(()=>{stop();},[settings.enabled,settings.voice,settings.volume,settings.voiceProfile,stop]);
 useEffect(()=>{if(!enabled||!window.futuraNews)return;let disposed=false,busy=false;
 const poll=async()=>{if(busy)return;busy=true;try{const rows=await window.futuraNews.read();if(disposed)return;
 const selected=rows.filter(r=>({crypto,fed})[r.id]),news=parseNews(selected),fresh=news.filter(x=>!seen.current.has(x.id));setItems(old=>news.length?news:old.filter(x=>selected.some(s=>s.name===x.source)));setError(selected.filter(x=>x.error).map(x=>x.name+': sin actualización reciente').join(' · '));
 news.forEach(x=>seen.current.add(x.id));seen.current=new Set([...seen.current].slice(-500));try{localStorage.setItem('fs-news-seen',JSON.stringify([...seen.current]));}catch{}
 if(!initial.current&&fresh.length&&voice!=='off')speakRef.current(fresh);initial.current=false;
 }catch(e){if(!disposed)setError(e.message);}finally{busy=false;}};
 poll();const timer=setInterval(poll,([2,5,15].includes(Number(minutes))?Number(minutes):5)*60000);return ()=>{disposed=true;clearInterval(timer);};
 },[enabled,minutes,crypto,fed,voice]);
 return <Context.Provider value={{settings,setSettings,items,error,speaking,speak,speakAll,enqueue,stop}}>{children}</Context.Provider>;
}
export const useNews=()=>useContext(Context);
