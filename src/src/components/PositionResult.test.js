import { resultBar, targetProgress } from './PositionResult';
test('unknown target does not display ROE as target progress', () => {
  for (const side of ['LONG', 'SHORT']) {
    expect(resultBar({ side, pnl: 5, roe: 20 })).toEqual({ positive: true, left: 50, width: 0 });
    expect(resultBar({ side, pnl: -5, roe: -20 })).toEqual({ positive: false, left: 50, width: 0 });
  }
});

test('missing SL has no percentage and short trailing uses favorable downward price movement',()=>{
 expect(targetProgress({side:'LONG',averagePrice:100,currentPrice:99}).percent).toBeNull();
 const p={side:'SHORT',averagePrice:100,currentPrice:99.675,trailingState:{status:'WAITING',activationPercent:.65}};
 expect(targetProgress(p).percent).toBeCloseTo(50);
 expect(targetProgress({...p,trailingState:{...p.trailingState,status:'ACTIVE'}})).toMatchObject({percent:100,active:true});
 expect(targetProgress({...p,currentPrice:110,slPrice:105}).percent).toBe(100);
});

test('progress uses live SL and TP, without changing pnl or roe',()=>{
 const p={side:'SHORT',averagePrice:100,currentPrice:110,pnl:-10,roe:-50,orders:[{type:'STOP_MARKET',triggerPrice:120},{type:'TAKE_PROFIT_MARKET',triggerPrice:80}]};
 expect(targetProgress(p).percent).toBeCloseTo(50);
 expect(targetProgress({...p,orders:[{type:'STOP_MARKET',triggerPrice:140}]}).percent).toBeCloseTo(25);
 expect(targetProgress({...p,currentPrice:90}).percent).toBeCloseTo(50);
 expect(targetProgress({...p,currentPrice:100}).percent).toBe(0);
 expect(p.roe).toBe(-50);
});
test('trailing activation overrides TP and active trailing remains at full positive progress',()=>{
 const p={side:'LONG',averagePrice:100,currentPrice:100.325,tpPrice:105,trailingState:{status:'WAITING',activationPercent:0.65}};
 expect(targetProgress(p).percent).toBeCloseTo(50);
 expect(targetProgress({...p,trailingState:{...p.trailingState,status:'ACTIVE'}}).percent).toBe(100);
 expect(targetProgress({...p,currentPrice:105}).percent).toBe(100);
});
