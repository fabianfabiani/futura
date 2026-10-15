import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import CandleChart from './CandleChart';
import {createChart} from 'lightweight-charts';
let mockFeed;
jest.mock('../services/candleFeed',()=>({INTERVALS:['5m'],loadCandles:jest.fn(),mergeCandles:(a,b)=>b,subscribeCandles:(s,i,callbacks)=>{mockFeed=callbacks;return ()=>{};}}));
jest.mock('./ChartOrders',()=>({__esModule:true,default:()=>null,chartLevels:()=>[]}));
jest.mock('./ChartRuler',()=>()=>null);
jest.mock('lightweight-charts',()=>({createChart:jest.fn(),CandlestickSeries:{},HistogramSeries:{},LineSeries:{},CrosshairMode:{Normal:0},LineStyle:{Dashed:2}}));
test('navigating away and back restores horizontal space and manual price scale',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();localStorage.setItem('fs-chart-preferences-v1',JSON.stringify({interval:'5m',volume:false,rsi:false,stochastic:false}));
 const charts=[];createChart.mockImplementation(()=>{
 let range=null;const ts={getVisibleLogicalRange:()=>range,setVisibleLogicalRange:jest.fn(r=>{range=r;})};
 const ps={getVisibleRange:()=>({from:80,to:130}),options:()=>({autoScale:false}),applyOptions:jest.fn(),setVisibleRange:jest.fn()};
 const series={setData:jest.fn(),createPriceLine:jest.fn(),removePriceLine:jest.fn(),applyOptions:jest.fn()};
 const chart={timeScale:()=>ts,priceScale:()=>ps,addSeries:()=>series,panes:()=>[],subscribeCrosshairMove:jest.fn(),remove:jest.fn()};charts.push(chart);return chart;
 });
 const host=document.createElement('div'),root=createRoot(host);
 await act(async()=>root.render(<CandleChart symbol="VIEWUSDT" height={400}/>));
 await act(async()=>mockFeed.onData([{time:100,open:100,high:101,low:99,close:100,volume:1},{time:200,open:100,high:101,low:99,close:100,volume:1}],true));
 charts[0].timeScale().setVisibleLogicalRange({from:-25,to:30});
 await act(async()=>root.render(null));
 await act(async()=>root.render(<CandleChart symbol="VIEWUSDT" height={400}/>));
 expect(charts[1].timeScale().setVisibleLogicalRange).toHaveBeenCalledWith({from:-25,to:30});
 expect(charts[1].priceScale().setVisibleRange).toHaveBeenCalledWith({from:80,to:130});
 await act(async()=>root.unmount());
});
