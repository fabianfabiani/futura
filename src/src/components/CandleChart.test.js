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
 const chart={timeScale:()=>ts,priceScale:()=>ps,addSeries:()=>series,panes:()=>[],subscribeCrosshairMove:jest.fn(),applyOptions:jest.fn(),remove:jest.fn()};charts.push(chart);return chart;
 });
 const host=document.createElement('div'),root=createRoot(host);
 await act(async()=>root.render(<CandleChart symbol="VIEWUSDT" height={400}/>));
 await act(async()=>mockFeed.onData([{time:100,open:100,high:101,low:99,close:100,volume:1},{time:200,open:100,high:101,low:99,close:100,volume:1}],true));
 await act(async()=>host.querySelector('[aria-label="Configuración del gráfico"]').click());
 const toggle=Array.from(document.querySelectorAll('input[type="checkbox"]')).find(el=>el.closest('label')?.textContent.includes('Mostrar flechas'));
 expect(toggle).toBeTruthy();await act(async()=>toggle.click());
 expect(JSON.parse(localStorage.getItem('fs-chart-preferences-v1')).executions).toBe(false);
 charts[0].timeScale().setVisibleLogicalRange({from:-25,to:30});
 await act(async()=>root.render(null));
 await act(async()=>root.render(<CandleChart symbol="VIEWUSDT" height={400}/>));
 expect(charts[1].timeScale().setVisibleLogicalRange).toHaveBeenCalledWith({from:-25,to:30});
 expect(charts[1].priceScale().setVisibleRange).toHaveBeenCalledWith({from:80,to:130});
 const before=charts.length;
 await act(async()=>host.querySelector('[aria-label="Pantalla completa: Operar · VIEWUSDT"]').click());expect(host.querySelector('[data-chart-expanded="true"]')).not.toBeNull();expect(charts).toHaveLength(before);
 await act(async()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})));expect(host.querySelector('[data-chart-expanded="true"]')).toBeNull();expect(charts).toHaveLength(before);expect(charts[1].timeScale().getVisibleLogicalRange()).toEqual({from:-25,to:30});
 await act(async()=>root.unmount());
});

test('yesterday opens at latest preserving zoom; a dragged history view survives new candles and latest resets scale',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();localStorage.setItem('fs-chart-preferences-v1',JSON.stringify({interval:'5m',volume:false,rsi:false,stochastic:false}));
 const candles=Array.from({length:200},(_,i)=>({time:100+i,open:100,high:101,low:99,close:100,volume:1}));
 localStorage.setItem('fs-chart-view-v1:OLDUSDT:5m',JSON.stringify({range:{from:0,to:50},anchor:299,index:199,priceRange:{from:50,to:60},autoScale:false,lastSeen:Date.now()-86400000}));
 let range=null;const ts={width:()=>320,getVisibleLogicalRange:()=>range,setVisibleLogicalRange:jest.fn(r=>{range=r;})};const ps={width:()=>85,getVisibleRange:()=>({from:80,to:130}),options:()=>({autoScale:false}),applyOptions:jest.fn(),setVisibleRange:jest.fn()};
 const series={setData:jest.fn(),createPriceLine:jest.fn(),removePriceLine:jest.fn(),applyOptions:jest.fn()};const chart={timeScale:()=>ts,priceScale:()=>ps,addSeries:()=>series,panes:()=>[],subscribeCrosshairMove:jest.fn(),applyOptions:jest.fn(),remove:jest.fn()};createChart.mockImplementation(()=>chart);
 const host=document.createElement('div'),root=createRoot(host);try{
 await act(async()=>root.render(<CandleChart symbol="OLDUSDT" height={400} position={{id:'position',side:'LONG'}}/>));await act(async()=>mockFeed.onData(candles,true));
 expect(range.to-range.from).toBeCloseTo(50);expect(range.to).toBeGreaterThan(199);expect(ps.applyOptions).toHaveBeenCalledWith({autoScale:true});expect(ps.setVisibleRange).not.toHaveBeenCalled();
 const pane=host.querySelector('[aria-label="Velas japonesas de OLDUSDT, 5m"]');act(()=>pane.dispatchEvent(new Event('pointerdown',{bubbles:true})));ts.setVisibleLogicalRange({from:10,to:60});
 await act(async()=>mockFeed.onData([...candles,{...candles[199],time:300}],false));expect(range).toEqual({from:10,to:60});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Última vela').click());expect(range.to-range.from).toBeCloseTo(50);expect((range.to-200)/50*320).toBeGreaterThanOrEqual(246-1e-8);expect(ps.applyOptions).toHaveBeenLastCalledWith({autoScale:true});
 }finally{await act(async()=>root.unmount());}
});
