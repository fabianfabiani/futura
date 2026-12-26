import StrategyStatistics from './StrategyStatistics';
import ChartFrame from './ChartFrame';
import React,{useEffect,useMemo,useState} from 'react';
import {Alert,Box,Button,MenuItem,Paper,Table,TableBody,TableCell,TableHead,TableRow,TextField,ToggleButton,ToggleButtonGroup,Typography} from '@mui/material';
import {useTrading} from '../context/TradingContext';
import {useRealAccount} from '../context/RealAccountContext';
import {createRealTradingActions} from '../services/realTradingActions';
import {statistics,localDate,periodBounds,closedOperationStats} from '../services/tradingStatistics';
import {displayMoney} from '../services/displayNumbers';
const reader=createRealTradingActions({bridge:()=>window.binanceDemo,isActive:()=>true});
const money=n=>displayMoney(n)+' USDT';
const STATS_KEY='fs-statistics-view';
function savedView(){try{return JSON.parse(localStorage.getItem(STATS_KEY))||{};}catch{return {};}}
export function StatisticsView({rows,cycles=rows,mode,error='',loading=false,capital=null}) {
 const [period,setPeriod]=useState(()=>['day','week','month'].includes(savedView().period)?savedView().period:'month'),[date,setDate]=useState(()=>{const d=savedView().date;return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&d<=localDate()?d:localDate();}),[symbol,setSymbol]=useState(''),[hover,setHover]=useState(null);
 const [resetAt,setResetAt]=useState(()=>Number(localStorage.getItem('fs-statistics-reset-'+mode))||0);
 const resetTotal=useMemo(()=>{const seen=new Set();return rows.reduce((sum,r)=>{const key=`${r.symbol}:${r.id}:${r.closedAt}`;if(seen.has(key)||!resetAt||r.closedAt<resetAt||r.net==null||!Number.isFinite(Number(r.net)))return sum;seen.add(key);return sum+Number(r.net);},0);},[rows,resetAt]);
 const data=useMemo(()=>statistics(rows,date,period,symbol),[rows,date,period,symbol]);
 const profitability=capital!=null&&Number.isFinite(Number(capital))&&Number(capital)>0?100*data.total/Number(capital):null;
 const operations=useMemo(()=>closedOperationStats(cycles,date,period,symbol),[cycles,date,period,symbol]);
 useEffect(()=>{try{localStorage.setItem(STATS_KEY,JSON.stringify({period,date}));}catch{}},[period,date]);
 const [today,setToday]=useState(localDate());
 useEffect(()=>{const timer=setInterval(()=>setToday(localDate()),30000);return()=>clearInterval(timer);},[]);
 const canNext=data.end<=periodBounds(today,period).start;
 const symbols=[...new Set(rows.map(r=>r.symbol))].sort();
 const width=1000,height=270,left=85,right=20,top=20,bottom=35;
 const values=[0,...data.bins.map(b=>b.cumulative)];
 const min=Math.min(...values),max=Math.max(...values),pad=Math.max((max-min)*.12,1),low=min-pad,high=max+pad;
 const x=i=>left+i/(values.length-1)*(width-left-right),y=v=>top+(high-v)/(high-low)*(height-top-bottom);
 const path=values.map((v,i)=>i?`H${x(i)} V${y(v)}`:`M${x(0)} ${y(v)}`).join(' ');
 const color=data.total>=0?'#0ecb81':'#f6465d';
 const label=at=>new Date(at).toLocaleString('es-AR',period==='day'?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit'});
 const shift=delta=>{if(delta>0&&!canNext)return;const d=new Date(data.start);if(period==='month')d.setMonth(d.getMonth()+delta);else d.setDate(d.getDate()+delta*(period==='week'?7:1));setDate(localDate(d)>localDate()?localDate():localDate(d));setHover(null);};
 return <Box sx={{maxWidth:1400,mx:'auto',display:'grid',gap:2}}>
  <Box sx={{display:'flex',gap:2,alignItems:'center',flexWrap:'wrap'}}><Typography variant="h5">Estadísticas</Typography><Typography color="text.secondary">{mode==='REAL'?'Binance REAL':'Simulación'}</Typography>
   <ToggleButtonGroup exclusive size="small" value={period} onChange={(_,p)=>{if(p){setPeriod(p);setHover(null);}}}>{[['day','Diario'],['week','Semanal'],['month','Mensual']].map(([p,l])=><ToggleButton key={p} value={p}>{l}</ToggleButton>)}</ToggleButtonGroup>
   <Button aria-label="Período anterior" onClick={()=>shift(-1)}>‹</Button><TextField size="small" type="date" inputProps={{max:today}} label="Fecha" value={date} InputLabelProps={{shrink:true}} onChange={e=>{if(e.target.value&&e.target.value<=localDate()){setDate(e.target.value);setHover(null);}}}/><Button aria-label="Período siguiente" disabled={!canNext} onClick={()=>shift(1)}>›</Button><Button onClick={()=>setDate(localDate())}>Hoy</Button>
   <TextField select SelectProps={{displayEmpty:true}} InputLabelProps={{shrink:true}} size="small" label="Par" value={symbol} onChange={e=>setSymbol(e.target.value)} sx={{minWidth:160}}><MenuItem value="">Todos los pares</MenuItem>{symbols.map(s=><MenuItem key={s} value={s}>{s}</MenuItem>)}</TextField>
  </Box>
  <Paper sx={{p:1,display:'flex',gap:2,alignItems:'center'}}><Typography>Desde mi reset: <span style={{color:resetTotal<0?'#f6465d':'#0ecb81'}}>{money(resetTotal)}</span></Typography><Button onClick={()=>{const at=Date.now();localStorage.setItem('fs-statistics-reset-'+mode,String(at));setResetAt(at);}}>Reset contador</Button>{resetAt>0&&<Typography variant="caption">{new Date(resetAt).toLocaleString()}</Typography>}</Paper>
  <Paper aria-label="Resumen del período" sx={{p:1.5,display:'flex',gap:3,alignItems:'center',flexWrap:'wrap'}}><Box><Typography variant="caption">Resultado neto · {({day:'día',week:'semana',month:'mes'})[period]} seleccionado</Typography><Typography sx={{fontSize:24,fontWeight:700,color:data.total>0?'success.main':data.total<0?'error.main':'text.secondary'}}>{money(data.total)}</Typography></Box><Box><Typography variant="caption">Operaciones cerradas</Typography><Typography sx={{fontSize:24,fontWeight:700}}>{operations.count}</Typography></Box><Box><Typography variant="caption">Rentabilidad sobre capital actual</Typography><Typography sx={{fontSize:24,fontWeight:700,color:profitability>0?'success.main':profitability<0?'error.main':'text.secondary'}}>{profitability==null?'—':displayMoney(profitability)+'%'}</Typography></Box><Typography variant="caption" color="text.secondary">Cada ciclo completo cuenta una vez. Reentradas y cierres parciales no suman operaciones. Rentabilidad = resultado neto del período ÷ saldo actual × 100. No usa el margen disponible ni el PnL flotante.</Typography></Paper>
  {mode==='REAL'&&<StrategyStatistics cycles={cycles} bounds={data} symbol={symbol}/>}
  {error&&<Alert severity="warning">{error}</Alert>}
  {rows.some(r=>r.pendingCost)&&<Alert severity="warning">Hay comisiones en otra moneda pendientes de conversión. El resultado USDT mostrado conserva el PnL verificado, pero todavía no descuenta esos costos.</Alert>}
  {data.excluded>0&&<Alert severity="info">{data.excluded} cierres excluidos: resultado neto en USDT no verificable.</Alert>}
  <Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:1}}>{[['Resultado neto',money(data.total)],['Ganancias',money(data.gains)],['Pérdidas',money(data.losses)],[rows.some(r=>r.realized)?'Ejecuciones con PnL':'Cierres',data.count],['Aciertos',data.winRate==null?'—':displayMoney(data.winRate)+'%'],['Comisiones USDT',money(data.fees)],['Caída máxima',money(data.drawdown)]].map(([title,value])=><Paper key={title} sx={{p:2}}><Typography variant="caption" color="text.secondary">{title}</Typography><Typography sx={{fontSize:20,fontWeight:600}}>{value}</Typography></Paper>)}</Box>
  <ChartFrame title="Estadísticas">{({expanded,control})=><Paper sx={{p:2,...(expanded?{height:'100%',display:'flex',flexDirection:'column'}:{})}}><Box sx={{display:'flex',justifyContent:'flex-end',gap:1,alignItems:'center'}}>{expanded&&<><ToggleButtonGroup exclusive size="small" value={period} onChange={(_,p)=>{if(p){setPeriod(p);setHover(null);}}}>{[['day','Diario'],['week','Semanal'],['month','Mensual']].map(([p,l])=><ToggleButton key={p} value={p}>{l}</ToggleButton>)}</ToggleButtonGroup><Button onClick={()=>shift(-1)}>Anterior</Button><Button disabled={!canNext} onClick={()=>shift(1)}>Siguiente</Button></>}{control}</Box><Typography>Resultado realizado acumulado · {new Date(data.start).toLocaleDateString('es-AR')} — {new Date(data.end-1).toLocaleDateString('es-AR')}</Typography>
   <Typography variant="caption" color="text.secondary">Comienza en cero en cada período. Incluye comisiones USDT verificadas y resultados parciales realizados. No incluye PnL flotante ni funding.</Typography>
   <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Curva de ganancias y pérdidas acumuladas" style={{width:'100%',minHeight:220,...(expanded?{flex:1,height:'100%'}:{})}}>
    {[low,(low+high)/2,high].map(v=><g key={v}><line x1={left} x2={width-right} y1={y(v)} y2={y(v)} stroke="#293440"/><text x={left-8} y={y(v)+4} textAnchor="end" fill="#9faebd" fontSize="12">{displayMoney(v)}</text></g>)}
    <line x1={left} x2={width-right} y1={y(0)} y2={y(0)} stroke="#778797" strokeDasharray="4 4"/>
    <path d={path} fill="none" stroke={color} strokeWidth="2.5"/>
    {data.bins.map((b,i)=><g key={b.at}><rect x={x(i)} y={top} width={x(i+1)-x(i)} height={height-top-bottom} fill="transparent" onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} tabIndex="0" aria-label={`${label(b.at)}: ${money(b.net)}, acumulado ${money(b.cumulative)}`}><title>{`${label(b.at)} · ${money(b.net)} · Acumulado ${money(b.cumulative)}`}</title></rect>{(i===0||i===data.bins.length-1||i%Math.ceil(data.bins.length/6)===0)&&<text x={x(i)} y={height-10} fill="#9faebd" fontSize="12">{label(b.at)}</text>}</g>)}
   </svg>
   <Typography variant="body2" sx={{minHeight:24}}>{data.bins[hover]?`${label(data.bins[hover].at)} · Resultado ${money(data.bins[hover].net)} · Acumulado ${money(data.bins[hover].cumulative)} · ${data.bins[hover].count} cierres`:data.count?'Pasá el puntero por la curva para ver el detalle.':loading?'Consultando cierres guardados…':'Sin cierres verificables en este período.'}</Typography>
  </Paper>}</ChartFrame>
  <Typography variant="caption" color="text.secondary">{mode==='REAL'?'Historial guardado de todos los pares. La recuperación de Binance consulta los últimos 7 días; períodos anteriores pueden estar incompletos.':'Historial disponible del simulador (hasta 200 registros; incluye reducciones parciales).'} La caída máxima mide el retroceso en USDT desde un máximo de la curva, considerando cada cierre.</Typography>
  <Typography variant="caption" color="text.secondary">{rows.some(r=>r.realized)?'Mostrando períodos con cierres o movimientos realizados.':'Mostrando períodos con operaciones cerradas.'}</Typography>
  <Paper sx={{maxHeight:330,overflow:'auto'}}><Table size="small" stickyHeader><TableHead><TableRow>{['Período','Cierres','Resultado neto','Acumulado'].map(s=><TableCell key={s}>{s}</TableCell>)}</TableRow></TableHead><TableBody>{data.bins.filter(b=>b.count>0||b.net!==0).map(b=><TableRow key={b.at}><TableCell>{label(b.at)}</TableCell><TableCell>{b.count}</TableCell><TableCell sx={{color:b.net>=0?'success.main':'error.main'}}>{money(b.net)}</TableCell><TableCell>{money(b.cumulative)}</TableCell></TableRow>)}</TableBody></Table></Paper>
 </Box>;
}
export default function Statistics(){
 const {settings,closedPositions=[],simulationBalance}=useTrading();const {account}=useRealAccount();
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const real=settings.mode==='REAL',connected=!!account;
 useEffect(()=>{setData(null);setError('');if(!real||!connected)return;let active=true,timer,running=false,again=false;
 const schedule=delay=>{clearTimeout(timer);timer=setTimeout(load,delay);};
 const load=async()=>{if(!active)return;if(running){again=true;return;}running=true;setLoading(true);try{const result=await reader.closedHistory();if(active){setData(result);setError('');}}catch(e){if(active)setError(e.message);}finally{running=false;if(active){setLoading(false);schedule(again?100:5000);again=false;}}};
 const off=window.binanceDemo?.onAccountChanged?.(event=>{if(event.environment==='REAL'&&event.historyUpdated){if(running)again=true;else schedule(100);}});
 load();return()=>{active=false;clearTimeout(timer);off?.();};},[real,connected]);
 const rows=real?(connected?data?.realized??data?.cycles??[]:[]):closedPositions.filter(p=>p.closeReason!=='SIN_ENTRADA').map(p=>({...p,net:p.pnl,fees:{USDT:Number(p.entryFees||0)+Number(p.closingFee||0)}}));
 return <StatisticsView key={settings.mode} rows={rows} cycles={real?(connected?data?.cycles??[]:[]):rows} mode={settings.mode} capital={real?account?.assets?.find(a=>a.asset==='USDT')?.walletBalance:simulationBalance} error={error||(data?.limitReached?'Histórico incompleto: se muestran únicamente resultados verificados disponibles.':'')|| (real&&!connected?'Esperando la cuenta vinculada para consultar el historial.':'')} loading={loading}/>;
}
