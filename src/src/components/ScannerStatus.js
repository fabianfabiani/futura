import React,{useEffect,useState} from 'react';
import {Box,Typography} from '@mui/material';
import {useMarket} from '../context/MarketContext';
export default function ScannerStatus(){
 const {market={},scanning,status,lastUpdate,scannerDiagnostics={}}=useMarket();
 const [now,setNow]=useState(Date.now());useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 const symbols=Object.keys(market).sort(),fresh=status==='connected'&&lastUpdate&&now-lastUpdate<15000;
 const symbol=scanning&&fresh&&symbols.length?symbols[Math.floor(now/1000)%symbols.length]:'—';
 return <Box aria-label="Estado del escáner" sx={{flex:'1 1 0',minWidth:160,px:1,borderLeft:1,borderColor:'divider',overflow:'hidden'}} title="Pares recibidos por WebSocket. El símbolo rota para recorrer la lista; la antigüedad refleja la última actualización real.">
  <Typography sx={{fontSize:12,color:scanning&&fresh?'success.main':'warning.main',whiteSpace:'nowrap'}}>{!scanning?'Escáner detenido':!fresh?'Esperando datos':`${symbols.length} pares · ${scannerDiagnostics.eligible??0} elegibles`}</Typography>
  <Typography sx={{fontSize:11,color:'text.secondary',whiteSpace:'nowrap'}}>{symbol} · {lastUpdate?`${Math.max(0,Math.floor((now-lastUpdate)/1000))} s desde el último dato`:'Sin datos'}</Typography>
 </Box>;
}
