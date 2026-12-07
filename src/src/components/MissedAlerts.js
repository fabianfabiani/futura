import PairLabel from './PairLabel';
import {useTrading} from '../context/TradingContext';
import React,{useState} from 'react';
import {Button,Box,Paper,Table,TableBody,TableCell,TableHead,TableRow,Typography} from '@mui/material';
import {useAutomaticTrading} from '../context/AutomaticTradingContext';
import {useRealAccount} from '../context/RealAccountContext';
import {useMarket} from '../context/MarketContext';
export function latestAutomaticRecord(records=[]){return [...records].sort((a,b)=>(b.at||0)-(a.at||0))[0];}
export function AutomaticNotice(){
 const {setSelectedSymbol}=useTrading();
 const a=useAutomaticTrading(),market=useMarket(),real=useRealAccount();
 const latest=latestAutomaticRecord((a.records||[]).filter(r=>r.at>(a.noticeSince||0)));
 const alert=[...(market.alerts||[])].filter(r=>r.timestamp>(a.noticeSince||0)).sort((a,b)=>b.timestamp-a.timestamp)[0];
 let text='';
 if(alert&&alert.id!==latest?.id&&alert.timestamp>(latest?.at||0))text=`${alert.type||''} ${alert.symbol} · ${a.enabled?'Evaluando alerta…':'Automático desactivado; no se envió una orden por esta alerta.'}`;
 else if(latest&&!(real?.account?.receivedAt>latest.at&&['DONE','REVIEW'].includes(latest.status)&&/Entrada (ejecutada|confirmada)/i.test(latest.message||'')&&!real.account.positions.some(p=>p.symbol===latest.symbol&&Number(p.quantity)!==0))&&['SKIPPED','REVIEW','DONE','PROCESSING'].includes(latest.status))text=`${latest.direction||''} ${latest.symbol} · ${latest.status==='REVIEW'?'Revisar: ':''}${latest.message||(latest.status==='DONE'?'Entrada confirmada.':'Procesando entrada…')}`;
 if(!text&&a.activationError)text='Automático: '+a.activationError;
 const symbol=alert&&text.includes(alert.symbol)?alert.symbol:latest&&text.includes(latest.symbol)?latest.symbol:null;
 return <Typography component={symbol?'button':'div'} onClick={()=>{if(symbol)setSelectedSymbol(symbol);}} role="status" sx={{border:0,bgcolor:'transparent',textAlign:'left',cursor:symbol?'pointer':'default',flex:1,minWidth:240,minHeight:32,display:'flex',alignItems:'center',px:1,whiteSpace:'normal',overflowWrap:'anywhere',color:latest?.status==='DONE'?'success.main':latest?.status==='REVIEW'?'error.main':'warning.main',lineHeight:1.35}}>{text}</Typography>;
}
export default function MissedAlerts(){
 const {records=[],clearNotice}=useAutomaticTrading();
 const [hidden,setHidden]=useState(()=>{try{const ids=JSON.parse(localStorage.getItem('fs-hidden-missed-alerts')||'[]');return Array.isArray(ids)?ids:[];}catch{return [];}});
 const clear=()=>{clearNotice?.();const ids=records.filter(r=>r.status!=='PROCESSING').map(r=>r.id);setHidden(ids);try{localStorage.setItem('fs-hidden-missed-alerts',JSON.stringify(ids));}catch{}};
 const rows=[...records].filter(r=>!hidden.includes(r.id)&&['SKIPPED','REVIEW','PROCESSING'].includes(r.status)).sort((a,b)=>b.at-a.at);
 return <Paper sx={{p:2}}><Typography variant="h5" sx={{mb:1}}>Alertas no ejecutadas</Typography>
 <Button onClick={clear} >Limpiar alertas</Button>
 <Typography variant="body2" color="text.secondary" sx={{mb:2}}>Registro del automático REAL · últimos 500 intentos visibles; diagnóstico conservado durante 10 días. En proceso muestra las señales en cola o en preparación. Omitida significa que no se envió la entrada. Revisar puede incluir una entrada ejecutada con un problema posterior.</Typography>
 <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Fecha y hora','Par','Perfil','Dirección','Estado','Motivo'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(r=><TableRow key={r.id}><TableCell sx={{whiteSpace:'nowrap'}}>{new Date(r.at).toLocaleString('es-AR')}</TableCell><TableCell><PairLabel symbol={r.symbol}/></TableCell><TableCell>{r.profileName||'—'}</TableCell><TableCell>{r.direction||'—'}</TableCell><TableCell sx={{color:r.status==='REVIEW'?'error.main':'warning.main'}}>{r.status==='REVIEW'?'Revisar':r.status==='PROCESSING'?'En proceso':'Omitida'}</TableCell><TableCell>{r.message}</TableCell></TableRow>)}</TableBody></Table></Box>
 {!rows.length&&<Typography sx={{mt:2}} color="text.secondary">No hay alertas omitidas ni pendientes de revisión en el registro disponible.</Typography>}
 </Paper>;
}
