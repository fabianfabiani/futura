import React from 'react';
import {TableCell,Typography} from '@mui/material';
import PositionResult from './PositionResult';
import {displayPrice,displayMoney} from '../services/displayNumbers';
export const pendingHeaders=['Par','Pendientes','Cantidad ejecutada','Promedio','Estado',''];
export const positionHeaders=['Posición','PAR','Cantidad','Entrada','Marca','Distancia','Liquidación','Margen','Tamaño USDT','Resultado / ROE','Riesgo','',''];
const quantity=n=>n==null?'—':Number(n).toLocaleString('es-AR',{maximumFractionDigits:8});
export default function PositionCells({position:p,real=false,symbolControl,expandControl,configure,actions}) {
 const mark=real?p.currentPrice:(p.markPrice??p.currentPrice);
 const distance=p.averagePrice>0&&mark>0?(mark/p.averagePrice-1)*(p.side==='SHORT'?-1:1)*100:null;
 const color=p.side==='SHORT'?'#f6465d':'#0ecb81';
 return <>
  <TableCell><span style={{display:'inline-flex',alignItems:'center',color}}>{expandControl}<span>{p.side}<Typography component="span" sx={{display:'block',fontSize:11,lineHeight:'13px',color:'inherit'}}>{p.leverage??'—'}x · {(p.marginType||p.strategy?.marginType||'—').replace('CROSSED','CROSS')}</Typography></span></span></TableCell>
  <TableCell>{symbolControl}</TableCell>
  <TableCell>{quantity(p.quantity)}</TableCell>
  <TableCell>{displayPrice(p.averagePrice)}</TableCell>
  <TableCell>{displayPrice(mark)}</TableCell>
  <TableCell sx={{color:distance==null?'text.secondary':distance>=0?'success.main':'error.main'}}>{distance==null?'—':(distance>0?'+':'')+displayMoney(distance)+'%'}</TableCell>
  <TableCell aria-label={real&&p.riskPending?'Liquidación: actualizando desde Binance':undefined}>{real&&p.liquidationPrice>0?displayPrice(p.liquidationPrice):real&&p.riskPending?<Typography component="span" sx={{fontSize:11,color:'text.secondary'}}>Actualizando…</Typography>:'—'}</TableCell>
  <TableCell>{displayMoney(real?p.initialMargin:p.usedInitialMargin)} USDT</TableCell>
  <TableCell title="Valor actual de la posición: cantidad × precio de marca. No incluye reentradas pendientes.">{Number.isFinite(Number(p.quantity)) && Number(mark)>0 ? displayMoney(Math.abs(Number(p.quantity))*Number(mark))+' USDT' : '—'}</TableCell>
  <TableCell><PositionResult compact position={p}/></TableCell>
  <TableCell title={p.marginType==='ISOLATED'?'Margen de mantenimiento / garantía de esta posición':'Margen de mantenimiento / garantía de toda la cuenta CROSS'}>{real&&p.marginRatio!=null?displayMoney(p.marginRatio)+'%':'—'}</TableCell>
  <TableCell>{configure}</TableCell><TableCell>{actions}</TableCell>
 </>;
}
