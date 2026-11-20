import React from 'react';
import {Box,Typography,Table,TableHead,TableBody,TableRow,TableCell} from '@mui/material';
const money=n=>Number(n||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const reasons={SL:'Stop Loss',TP:'Take Profit',TRAIL:'Trailing',CROSS_LIQUIDATION:'Agotamiento de margen CROSS',TIME:'Tiempo (modelo anterior)',END:'Fin del período (modelo anterior)'};
export default function BacktestDiagnostics({metrics,title='Diagnóstico de operaciones cerradas'}){
 const d=metrics?.diagnostics;
 return <Box component="details" sx={{my:1}}><Typography component="summary" sx={{cursor:'pointer',color:'primary.main'}}>{title}</Typography>
 {!d?<Typography variant="body2">Este resultado anterior no contiene el diagnóstico completo. Ejecutá una nueva prueba para obtenerlo; no se recalcula automáticamente.</Typography>:<>
 <Typography variant="body2">{d.total.trades} cierres · ganancias netas acumuladas: {money(d.total.gains)} USDT · pérdidas netas acumuladas: {money(d.total.lossAmount)} USDT · resultado neto: {money(d.total.net)} USDT.</Typography>
 <Typography variant="caption">Importes netos: ya incluyen comisiones y funding de las operaciones cerradas. Las pérdidas se muestran como importes positivos. Cada fila agrupa ciclos completos, no órdenes individuales. No sumes los distintos grupos ni los recorridos OHLC/OLHC.</Typography>
 <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Grupo','Cierres','Ganadores','Perdedores','Sin ganancia/pérdida','Ganancias USDT','Pérdidas USDT','Neto USDT'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
 {[[['Total',d.total]],Object.entries(d.bySide),Object.entries(d.byReason).map(([k,v])=>[reasons[k]||k,v]),Object.entries(d.byLevel).map(([k,v])=>['Máximo alcanzado: G'+k,v])].flat().map(([label,b])=><TableRow key={label}><TableCell>{label}</TableCell>{[b.trades,b.wins,b.losses,b.breakeven,money(b.gains),money(b.lossAmount),money(b.net)].map((v,i)=><TableCell key={i}>{v}</TableCell>)}</TableRow>)}
 </TableBody></Table></Box>
 <Typography variant="caption">G3 significa que la operación llegó a ejecutar G1, G2 y G3. Una salida por TP o trailing también puede resultar perdedora después de costos.</Typography>
 <Typography variant="body2">Posiciones abiertas al final: {metrics.openPositions||0} · PnL flotante: {money(metrics.unrealizedPnl)} USDT (excluido de los cierres). Caída máxima del patrimonio: {money(metrics.maxDrawdownPercent)}%. Señales omitidas: {metrics.skipped||0}. Reentradas rechazadas por margen: {metrics.rejectedDca||0}.</Typography>
 </>}
 </Box>;
}
export function PathDiagnostics({summary,title}){
 return <Box>{summary?.paths?.map((m,i)=><BacktestDiagnostics key={i} metrics={m} title={`${title} · ${m.scenario}`}/>)}</Box>;
}
