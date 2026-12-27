import {chartTime} from '../services/chartTime';
import ChartFrame from './ChartFrame';
import {useTheme} from '@mui/material/styles';
import {chartAppearance} from '../services/chartAppearance';
import React,{useEffect,useRef,useState} from 'react';
import {createChart,CandlestickSeries,LineSeries,createSeriesMarkers} from 'lightweight-charts';
import {Box,Typography,TextField,MenuItem} from '@mui/material';
export default function BacktestCharts({result,run,trade,compact=false,trades=[],onSelectTrade}){
 const theme=useTheme();const priceHost=useRef(),equityHost=useRef(),api=useRef(null);const [error,setError]=useState('');
 useEffect(()=>{
  if(!result||!run)return;
  let charts=[],observer;
  try{
   const time=chartTime();
   const options={localization:time.localization,layout:{background:{color:'#10161e'},textColor:'#c7d0dc'},grid:{vertLines:{color:'#202a36'},horzLines:{color:'#202a36'}},timeScale:{tickMarkFormatter:time.tickMarkFormatter,timeVisible:true,lockVisibleTimeRangeOnResize:true},height:priceHost.current.clientHeight||270};
   const chart=createChart(priceHost.current,{...options,width:priceHost.current.clientWidth});charts.push(chart);
   const lowest=Math.min(...result.candles.map(c=>c.low)),precision=Math.min(10,Math.max(2,4-Math.floor(Math.log10(lowest))));
   const candles=chart.addSeries(CandlestickSeries,{priceFormat:{type:'price',precision,minMove:10**-precision},upColor:'#0ecb81',downColor:'#f6465d',borderVisible:false,wickUpColor:'#0ecb81',wickDownColor:'#f6465d'});candles.setData(result.candles);
   chart.timeScale().fitContent();
   const account=createChart(equityHost.current,{...options,height:equityHost.current.clientHeight||190,width:equityHost.current.clientWidth});charts.push(account);const series=account.addSeries(LineSeries,{color:'#57c7b1',lineWidth:2});series.setData(run.equity);account.timeScale().fitContent();
   api.current={chart,candles,account};
   observer=new ResizeObserver(()=>{if(priceHost.current?.clientWidth>0&&priceHost.current?.clientHeight>0)chart.applyOptions({width:priceHost.current.clientWidth,height:priceHost.current.clientHeight});if(equityHost.current?.clientWidth>0&&equityHost.current?.clientHeight>0)account.applyOptions({width:equityHost.current.clientWidth,height:equityHost.current.clientHeight});});observer.observe(priceHost.current);observer.observe(equityHost.current);setError('');
  }catch(e){setError('No se pudo dibujar el gráfico: '+e.message);}
  return()=>{api.current=null;observer?.disconnect();charts.forEach(c=>c.remove());};
 },[result,run]);
 useEffect(()=>{api.current?.chart.applyOptions(chartAppearance(theme));api.current?.account.applyOptions(chartAppearance(theme));},[theme,result,run]);
 useEffect(()=>{
  const view=api.current;if(!view)return;const {chart,candles}=view;
  let markers,line;
  if(trade){
   const rows=[...trade.fills.map(f=>({time:Math.floor(f.time/3600000)*3600,position:trade.side==='LONG'?'belowBar':'aboveBar',color:trade.side==='LONG'?'#0ecb81':'#f6465d',shape:trade.side==='LONG'?'arrowUp':'arrowDown',text:'G'+f.level+' · '+f.price.toPrecision(6)})),...(trade.closedAt==null?[]:[{time:Math.floor(trade.closedAt/3600000)*3600,position:trade.side==='LONG'?'aboveBar':'belowBar',color:trade.side==='LONG'?'#f6465d':'#0ecb81',shape:trade.side==='LONG'?'arrowDown':'arrowUp',text:'Salida · '+trade.exit.toPrecision(6)}])].sort((a,b)=>a.time-b.time);
   markers=createSeriesMarkers(candles,rows);line=candles.createPriceLine({price:trade.average,color:'#29b6f6',lineWidth:1,title:'Promedio final'});
   chart.timeScale().setVisibleRange({from:Math.floor(trade.openedAt/3600000)*3600-7200,to:Math.floor((trade.closedAt??trade.valuationAt)/3600000)*3600+7200});
  }
  return()=>{markers?.detach?.();if(line)candles.removePriceLine?.(line);};
 },[result,run,trade]);
 const inspection=expanded=>expanded&&<Box sx={{flexShrink:0,display:'flex',gap:1,alignItems:'center',flexWrap:'wrap',py:.5}}>
 {onSelectTrade&&<TextField select size="small" label="Inspeccionar operación" value={trade?.id||''} onChange={e=>onSelectTrade(e.target.value||null)} sx={{minWidth:260,maxWidth:'100%'}}><MenuItem value="">Vista general</MenuItem>{trades.map(t=><MenuItem key={t.id} value={t.id}>{t.side} · {new Date(t.openedAt).toLocaleString('es-AR')} · {t.net==null?'Abierta':Number(t.net).toFixed(2)+' USDT'}</MenuItem>)}</TextField>}
 {trade&&<Typography variant="caption" sx={{maxHeight:65,overflow:'auto'}}>Promedio {trade.average.toPrecision(7)} · {trade.side} · {trade.fills.map(f=>'G'+f.level+': '+f.price.toPrecision(7)).join(' · ')}{trade.closedAt!=null?' · Salida '+trade.exit.toPrecision(7)+' · '+trade.reason:''}</Typography>}
 </Box>;
 return <Box sx={{minWidth:0,display:'grid',gridTemplateColumns:compact?{xs:'minmax(0,1fr)',md:'minmax(0,1.5fr) minmax(0,1fr)'}:'minmax(0,1fr)',gap:1}}>
 {error&&<Typography color="error" sx={{gridColumn:'1/-1'}}>{error}</Typography>}
 {[['Precio · velas de 1 h',priceHost,compact?210:270],['Patrimonio con PnL flotante',equityHost,compact?210:190]].map(([title,ref,height])=><ChartFrame key={title} title={title}>{({expanded,control})=><Box sx={{minWidth:0,...(expanded?{height:'100%',display:'flex',flexDirection:'column'}:{})}}><Box sx={{display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}><Typography variant="caption">{title}</Typography>{control}</Box>{inspection(expanded)}<Box ref={ref} sx={{width:'100%',height:expanded?'auto':height,minHeight:180,...(expanded?{flex:1}:{})}}/></Box>}</ChartFrame>)}
 </Box>;
}
