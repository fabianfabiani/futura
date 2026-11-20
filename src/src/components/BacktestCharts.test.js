import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import BacktestCharts from './BacktestCharts';
import {createChart,createSeriesMarkers} from 'lightweight-charts';
jest.mock('lightweight-charts',()=>({createChart:jest.fn(),createSeriesMarkers:jest.fn(),CandlestickSeries:'candles',LineSeries:'line'}));
test('open position chart has entry markers and valuation time, never a fabricated closing arrow',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;global.ResizeObserver=class{observe(){}disconnect(){}};
 const range=jest.fn(),series={setData:jest.fn(),createPriceLine:jest.fn()};createChart.mockImplementation(()=>({addSeries:()=>series,timeScale:()=>({fitContent(){},setVisibleRange:range}),applyOptions(){},remove(){}}));
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const trade={side:'LONG',openedAt:3600000,closedAt:null,exit:null,valuationAt:7200000,average:100,fills:[{level:1,time:3600000,price:100}]};
 act(()=>root.render(<BacktestCharts result={{candles:[{time:3600,open:100,high:101,low:99,close:100}]}} run={{equity:[{time:3600,value:1000}]}} trade={trade}/>));
 expect(createSeriesMarkers.mock.calls[0][1]).toHaveLength(1);expect(createSeriesMarkers.mock.calls[0][1][0].text).toContain('G1');expect(range).toHaveBeenCalledWith({from:-3600,to:14400});expect(host.textContent).not.toContain('No se pudo');
 const count=createChart.mock.calls.length;
 act(()=>host.querySelector('[aria-label="Pantalla completa: Precio · velas de 1 h"]').click());expect(createChart.mock.calls.length).toBe(count);expect(host.querySelector('[data-chart-expanded="true"]')).not.toBeNull();
 act(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})));expect(createChart.mock.calls.length).toBe(count);
 act(()=>host.querySelector('[aria-label="Pantalla completa: Patrimonio con PnL flotante"]').click());expect(createChart.mock.calls.length).toBe(count);
 act(()=>host.querySelector('[aria-label="Salir de pantalla completa: Patrimonio con PnL flotante"]').click());expect(createChart.mock.calls.length).toBe(count);
 act(()=>root.unmount());host.remove();delete global.ResizeObserver;
});

test('hidden chart does not receive a fabricated size or recreate its instance',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;let resize;global.ResizeObserver=class{constructor(fn){resize=fn;}observe(){}disconnect(){}};
 const apply=jest.fn(),remove=jest.fn(),series={setData:jest.fn()};createChart.mockClear();createChart.mockImplementation(()=>({addSeries:()=>series,timeScale:()=>({fitContent(){}}),applyOptions:apply,remove}));
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 act(()=>root.render(<BacktestCharts result={{candles:[{time:3600,open:100,high:101,low:99,close:100}]}} run={{equity:[{time:3600,value:1000}]}}/>));
 apply.mockClear();act(()=>resize());expect(apply).not.toHaveBeenCalled();expect(createChart).toHaveBeenCalledTimes(2);expect(remove).not.toHaveBeenCalled();
 act(()=>root.unmount());host.remove();delete global.ResizeObserver;
});
