import React,{act} from 'react';import {createRoot} from 'react-dom/client';import LatestExecutions from './LatestExecutions';
jest.mock('../context/RealAccountContext',()=>({useRealAccount:()=>({recentExecutions:[{key:'real:1',id:'1',symbol:'ETHUSDT',time:1,price:10,quantity:2,side:'BUY',level:null,notional:20}]})}));
test('selecting a confirmed execution only navigates to its symbol and never sends an order',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const h=document.createElement('div'),r=createRoot(h),engine={mode:'REAL',selectSymbol:jest.fn(),actions:{createOrder:jest.fn()}};
 act(()=>r.render(<LatestExecutions engine={engine}/>));act(()=>h.querySelector('button').click());expect(engine.selectSymbol).toHaveBeenCalledWith('ETHUSDT');expect(engine.actions.createOrder).not.toHaveBeenCalled();expect(h.textContent).toContain('REAL');
 act(()=>r.render(<LatestExecutions engine={{...engine,mode:'SIMULATION',positions:[],source:{closedPositions:[]}}}/>));expect(h.textContent).not.toContain('ETHUSDT');act(()=>r.unmount());
});
