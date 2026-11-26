import {useEffect,useRef} from 'react';
import {useNews} from '../context/NewsContext';
import {markets,parts,status} from '../services/marketSessions';
import alertSound from '../services/alertSound';
export default function SessionAnnouncements(){const news=useNews(),current=useRef(news?.settings);current.current=news?.settings;
 useEffect(()=>{let previous=Date.now();const timer=setInterval(()=>{const now=Date.now(),settings=current.current;
 if(settings?.sessionVoice&&now-previous<90000)for(const market of markets){const p=parts(now,market.zone),s=status(market,now),before=parts(previous,market.zone);
 if(s.verified&&s.open&&p.minute===market.segments[0][0]&&(before.date!==p.date||before.minute!==p.minute)&&(settings.sessionMarkets||[]).includes(market.id)){
 const key='fs-session-voice:'+market.id;try{if(localStorage.getItem(key)===p.date)continue;localStorage.setItem(key,p.date);}catch{continue;}
 void alertSound.informative('session-'+market.id,settings.volume).catch(()=>{});
 }}previous=now;},10000);return()=>clearInterval(timer);},[]);return null;}
