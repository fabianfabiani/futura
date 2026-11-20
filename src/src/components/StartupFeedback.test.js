import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import BacktestCompletionVoice from './BacktestCompletionVoice';
import StartupIntro from './StartupIntro';
import alertSound from '../services/alertSound';
jest.mock('../context/TradingContext',()=>({useTrading:()=>({settings:{alertVolume:40}})}));
jest.mock('../services/alertSound',()=>({informative:jest.fn().mockResolvedValue()}));
let host,root;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;jest.useFakeTimers();host=document.createElement('div');root=createRoot(host);alertSound.informative.mockClear();});
afterEach(()=>{act(()=>root.unmount());jest.useRealTimers();delete window.futuraBacktest;jest.restoreAllMocks();});
test('completion voice ignores old results and announces each new success or failure once',async()=>{
 let job={status:'DONE',resultId:'old',candidatePassed:true};window.futuraBacktest={state:async()=>job};
 await act(async()=>root.render(<BacktestCompletionVoice/>));expect(alertSound.informative).not.toHaveBeenCalled();
 job={status:'DONE',resultId:'new',candidatePassed:true};await act(async()=>jest.advanceTimersByTime(3000));expect(alertSound.informative).toHaveBeenLastCalledWith('backtest-found',40);
 await act(async()=>jest.advanceTimersByTime(3000));expect(alertSound.informative).toHaveBeenCalledTimes(1);
 job={status:'DONE',resultId:'failed',candidatePassed:false};await act(async()=>jest.advanceTimersByTime(3000));expect(alertSound.informative).toHaveBeenLastCalledWith('backtest-none',40);
 job={status:'ERROR',resultId:'error'};await act(async()=>jest.advanceTimersByTime(3000));expect(alertSound.informative).toHaveBeenCalledTimes(2);
});
test.each(['ended','error','escape','skip'])('intro exits on %s without unmounting application content',async mode=>{
 jest.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 await act(async()=>root.render(<><StartupIntro/><span>App activa</span></>));expect(host.querySelector('video')).not.toBeNull();
 act(()=>{if(mode==='escape')window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));else if(mode==='skip')host.querySelector('button').click();else host.querySelector('video').dispatchEvent(new Event(mode));});
 expect(host.querySelector('video')).toBeNull();expect(host.textContent).toBe('App activa');
});
