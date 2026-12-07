import PairLabel from './PairLabel';
import React,{useMemo} from 'react';
import {Box,Button,Table,TableBody,TableCell,TableHead,TableRow,Typography} from '@mui/material';
import {useRealAccount} from '../context/RealAccountContext';
import {simulationExecutions} from '../services/recentExecutions';
import {displayPrice,displayMoney} from '../services/displayNumbers';
export default function LatestExecutions({engine}){
 const {recentExecutions=[]}=useRealAccount(),source=engine.source;
 const simulated=useMemo(()=>engine.mode==='REAL'?[]:simulationExecutions(engine.positions||[],source?.closedPositions||[]),[engine.mode,engine.positions,source?.closedPositions]);
 const rows=engine.mode==='REAL'?recentExecutions:simulated;
 return <Box><Typography variant="caption">Últimas 20 ejecuciones · {engine.mode==='REAL'?'REAL · recibidas durante esta sesión':'SIMULACIÓN'} · cada fill puede ser parcial.</Typography>
 <Table size="small" stickyHeader><TableHead><TableRow>{['Fecha y hora','Par','Lado','Tipo','Nivel','Precio','Cantidad','USDT','Detalle'].map(t=><TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(r=><TableRow key={r.key}><TableCell>{new Date(r.time).toLocaleString('es-AR')}</TableCell><TableCell><Button onClick={()=>engine.selectSymbol(r.symbol)}><PairLabel symbol={r.symbol}/></Button></TableCell><TableCell>{r.side}</TableCell><TableCell>{r.type}</TableCell><TableCell>{r.level?'G'+r.level:'—'}</TableCell><TableCell>{displayPrice(r.price)}</TableCell><TableCell>{r.quantity}</TableCell><TableCell>{displayMoney(r.notional)}</TableCell><TableCell><details><summary>Ver</summary><Typography variant="caption">Orden: {r.orderId??'—'} · Ejecución: {r.id} · Comisión: {r.commission??'—'} {r.commissionAsset||''} · {r.status} · {r.origin}</Typography></details></TableCell></TableRow>)}</TableBody></Table>
 {!rows.length&&<Typography variant="caption">Sin ejecuciones confirmadas recibidas.</Typography>}</Box>;
}
