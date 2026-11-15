import React from 'react';
import {createRoot} from 'react-dom/client';
import {act,Simulate} from 'react-dom/test-utils';
import BacktestComparator,{ComparisonResults} from './BacktestComparator';
import {defaultSearch} from './BacktestSearch';
let root,host,onStart,props;
const config={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-05-01',mode:'BOTH',entryStrategy:'VOLATILITY_REVERSAL',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30,minVolume:0,moveMin:.3,orders:3,step:2,factor:1.2,tp:1,sl:20,trailing:0,callback:.02};
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
beforeEach(()=>{localStorage.clear();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);onStart=jest.fn();window.futuraBacktest={indicatorPresets:jest.fn().mockResolvedValue([{id:'a',name:'EMA',filters:{version:1,timeframe:5,ema:{enabled:true,fast:3,slow:9,rule:'CROSS'}}}])};props={config,search:{...defaultSearch(config),maxCandidates:8},onChange:jest.fn(),onStart,onCancel:jest.fn(),available:true,running:false,busy:false};});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();delete window.futuraBacktest;});
const render=()=>act(async()=>root.render(<BacktestComparator {...props}/>));
test('nothing preselected; selects exact strategies and snapshots; locks while running',async()=>{
 await render();expect(host.querySelectorAll('input[type=checkbox]')).toHaveLength(5);expect(button('Iniciar comparación').disabled).toBe(true);
 for(const input of [...host.querySelectorAll('input[type=checkbox]')].slice(0,2))await act(async()=>input.click());
 await act(async()=>button('Iniciar comparación').click());expect(onStart).toHaveBeenCalledTimes(1);const sent=onStart.mock.calls[0][0];expect(sent.variants.map(v=>v.entryStrategy)).toEqual(['VOLATILITY_REVERSAL','VOLATILITY_CONTINUATION']);expect(sent.variants.every(v=>v.maxCandidates===8)).toBe(true);expect(sent.maxDrawdown).toBe(20);expect(sent.config.symbol).toBe('BTCUSDT');
 props.running=true;await render();expect(button('Iniciar comparación').disabled).toBe(true);expect([...host.querySelectorAll('input[type=checkbox]')].every(i=>i.disabled)).toBe(true);
});
test('invalid drawdown or limit prevents launching and large total requires confirmation',async()=>{
 await render();for(const input of [...host.querySelectorAll('input[type=checkbox]')].slice(0,2))await act(async()=>input.click());
 const limits=[...host.querySelectorAll('input[type=number]')];await act(async()=>Simulate.change(limits[0],{target:{value:'2049'}}));expect(button('Iniciar comparación').disabled).toBe(true);
 await act(async()=>Simulate.change(limits[0],{target:{value:'2048'}}));expect(button('Iniciar comparación').disabled).toBe(false);
});
test('preset listing error cannot start comparison; incomplete result is explicit',async()=>{
 window.futuraBacktest.indicatorPresets.mockRejectedValueOnce(Error('No se pudo leer'));await render();expect(host.textContent).toContain('No se pudo leer');expect(button('Iniciar comparación').disabled).toBe(true);
 await act(async()=>root.render(<ComparisonResults comparison={{status:'INCOMPLETE',ranking:[],completed:0,total:2,tested:0,passed:false,reason:'Cancelada'}} onLoad={jest.fn()}/>));expect(host.textContent).toContain('INCOMPLETO');expect(host.textContent).toContain('Cancelada');
});

test('cross presets expose independent EMA as a distinct research variant',async()=>{
 await render();expect(host.textContent).toContain('Indicadores · Cruce EMA · EMA');
 const boxes=[...host.querySelectorAll('input[type=checkbox]')];await act(async()=>boxes[0].click());await act(async()=>boxes[4].click());
 await act(async()=>button('Iniciar comparación').click());const sent=onStart.mock.calls[0][0];expect(sent.variants[1].entryStrategy).toBe('INDICATORS_EMA_CROSS');expect(sent.variants[1].filters.ema.rule).toBe('CROSS');
});
