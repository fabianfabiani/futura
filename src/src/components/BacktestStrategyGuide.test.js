import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import BacktestStrategyGuide,{oscillatorY} from './BacktestStrategyGuide';
let host,root;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(()=>{act(()=>root.unmount());host.remove();});
const render=filters=>act(()=>root.render(<BacktestStrategyGuide config={{entryStrategy:'INDICATORS_EMA_CROSS',mode:'BOTH',technicalFilters:filters}}/>));
test('EMA labels and geometry follow the active rule without historical APIs',()=>{
 const api=jest.fn();window.futuraBacktest={start:api,candles:api};
 render({ema:{enabled:true,fast:3,slow:9,rule:'CROSS'}});const cross=host.querySelector('svg').innerHTML;expect(host.textContent).toContain('EMA 3/9');
 render({ema:{enabled:true,fast:5,slow:13,rule:'ALIGNMENT'}});expect(host.textContent).toContain('EMA 5/13');expect(host.querySelector('svg').innerHTML).not.toBe(cross);expect(host.textContent).toContain('No exige un cruce');
 const aligned=host.querySelector('svg').innerHTML;render({ema:{enabled:true,fast:5,slow:13,rule:'PRICE_SLOPE'}});expect(host.querySelector('svg').innerHTML).not.toBe(aligned);expect(host.textContent).toContain('La lenta no decide');expect(api).not.toHaveBeenCalled();delete window.futuraBacktest;
});
test('RSI thresholds use proportional 0–100 coordinates and respond to edits',()=>{
 render({rsi:{enabled:true,period:14,lower:45,upper:55,rule:'MOMENTUM'}});
 expect(host.querySelector('[data-threshold="lower"]').getAttribute('y1')).toBe(String(oscillatorY(45)));
 const momentum=host.querySelector('svg').innerHTML;
 render({rsi:{enabled:true,period:14,lower:30,upper:70,rule:'REVERSION'}});
 expect(host.querySelector('[data-threshold="upper"]').getAttribute('y1')).toBe(String(oscillatorY(70)));expect(host.querySelector('svg').innerHTML).not.toBe(momentum);expect(host.textContent).toContain('LONG: RSI ≤ inferior');
 render({rsi:{enabled:true,period:14,lower:30,upper:70,rule:'CROSS'}});expect(host.textContent).toContain('pasa de debajo');
});
test('only enabled indicators are represented and non-directional filters stay non-directional',()=>{
 render({stochastic:{enabled:true,rule:'CROSS'},atr:{enabled:true,minPercent:.2,maxPercent:2},bollinger:{enabled:true,rule:'EXPANSION'}});
 expect(host.querySelectorAll('[data-guide-panel]')).toHaveLength(3);expect(host.textContent).toContain('Los niveles no condicionan el cruce');
 const atr=host.querySelector('[data-guide-panel="ATR 14"]');expect(atr.textContent).toContain('0.2%');expect(atr.textContent).not.toMatch(/LONG|SHORT/);
 const bb=host.querySelector('[data-rule="EXPANSION"]');expect(bb.textContent).toContain('sin elegir dirección');const expansion=bb.querySelector('svg').innerHTML;
 render({bollinger:{enabled:true,rule:'CONTRACTION'}});expect(host.querySelectorAll('[data-guide-panel]')).toHaveLength(1);expect(host.querySelector('svg').innerHTML).not.toBe(expansion);
});
test('incomplete oscillator and ATR ranges never generate invalid SVG coordinates',()=>{
 render({rsi:{enabled:true,lower:70,upper:30},atr:{enabled:true,minPercent:2,maxPercent:1}});
 expect(host.textContent).toContain('Completá');expect(host.innerHTML).not.toContain('NaN');expect(host.querySelector('svg')).toBeNull();
});

test('ATR supports an equal positive minimum and maximum like the engine',()=>{
 render({atr:{enabled:true,minPercent:1,maxPercent:1}});expect(host.textContent).toContain('Valor fijo admitido');expect(host.textContent).not.toContain('Completá');expect(host.querySelector('svg')).not.toBeNull();
 render({atr:{enabled:true,minPercent:0,maxPercent:0}});expect(host.textContent).toContain('Completá');
});
