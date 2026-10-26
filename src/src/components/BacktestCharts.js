import React,{useEffect,useRef,useState} from 'react';
import {createChart,CandlestickSeries,LineSeries,createSeriesMarkers} from 'lightweight-charts';
import {Box,Typography} from '@mui/material';
export default function BacktestCharts({result,run,trade}){
 const priceHost=useRef(),equityHost=useRef();const [error,setError]=useState('');
 useEffect(()=>{
  if(!result||!run)return;
  let charts=[],observer;
  try{
   const options={layout:{background:{color:'#10161e'},textColor:'#c7d0dc'},grid:{vertLines:{color:'#202a36'},horzLines:{color:'#202a36'}},timeScale:{timeVisible:true},height:270};
   const chart=createChart(priceHost.current,{...options,width:priceHost.current.clientWidth});charts.push(chart);
   const lowest=Math.min(...result.candles.map(c=>c.low)),precision=Math.min(10,Math.max(2,4-Math.floor(Math.log10(lowest))));
   const candles=chart.addSeries(CandlestickSeries,{priceFormat:{type:'price',precision,minMove:10**-precision},upColor:'#0ecb81',downColor:'#f6465d',borderVisible:false,wickUpColor:'#0ecb81',wickDownColor:'#f6465d'});candles.setData(result.candles);
   if(trade){
    const markers=[...trade.fills.map(f=>({time:Math.floor(f.time/3600000)*3600,position:trade.side==='LONG'?'belowBar':'aboveBar',color:trade.side==='LONG'?'#0ecb81':'#f6465d',shape:trade.side==='LONG'?'arrowUp':'arrowDown',text:'G'+f.level+' · '+f.price.toPrecision(6)})),{time:Math.floor(trade.closedAt/3600000)*3600,position:trade.side==='LONG'?'aboveBar':'belowBar',color:trade.side==='LONG'?'#f6465d':'#0ecb81',shape:trade.side==='LONG'?'arrowDown':'arrowUp',text:'Salida · '+trade.exit.toPrecision(6)}].sort((a,b)=>a.time-b.time);
    createSeriesMarkers(candles,markers);candles.createPriceLine({price:trade.average,color:'#29b6f6',lineWidth:1,title:'Promedio final'});
    chart.timeScale().setVisibleRange({from:Math.floor(trade.openedAt/3600000)*3600-7200,to:Math.floor(trade.closedAt/3600000)*3600+7200});
   }else chart.timeScale().fitContent();
   const account=createChart(equityHost.current,{...options,height:190,width:equityHost.current.clientWidth});charts.push(account);const series=account.addSeries(LineSeries,{color:'#57c7b1',lineWidth:2});series.setData(run.equity);account.timeScale().fitContent();
   observer=new ResizeObserver(()=>{chart.applyOptions({width:priceHost.current?.clientWidth||600});account.applyOptions({width:equityHost.current?.clientWidth||600});});observer.observe(priceHost.current);setError('');
  }catch(e){setError('No se pudo dibujar el gráfico: '+e.message);}
  return()=>{observer?.disconnect();charts.forEach(c=>c.remove());};
 },[result,run,trade]);
 return <Box sx={{minWidth:0}}>{error&&<Typography color="error">{error}</Typography>}<Typography variant="subtitle2">Precio · velas de 1 hora para visualizar · cálculo interno de 1 minuto</Typography><Box ref={priceHost} sx={{width:'100%',minHeight:270}}/><Typography variant="subtitle2" sx={{mt:1}}>Capital con PnL flotante · muestra diaria</Typography><Box ref={equityHost} sx={{width:'100%',minHeight:190}}/></Box>;
}
