import {mergeExecutions,realFill,simulationExecutions} from './recentExecutions';
test('last twenty confirmed fills are deduplicated, ordered and scoped to symbol and environment',()=>{
 const rows=Array.from({length:25},(_,i)=>({id:String(i),environment:'REAL',symbol:'BTCUSDT',price:10,quantity:2,time:i}));
 let result=mergeExecutions([],rows);expect(result).toHaveLength(20);expect(result[0].time).toBe(24);result=mergeExecutions(result,[rows[24]]);expect(result).toHaveLength(20);
 expect(mergeExecutions([], [{...rows[0],quantity:0}])).toEqual([]);
 expect(mergeExecutions([],[rows[0],{...rows[0],symbol:'ETHUSDT'},{...rows[0],environment:'SIMULATION'}])).toHaveLength(3);
});
test('only stream fills are accepted and grid labels require a matching known order',()=>{
 const e={environment:'REAL',delta:{fill:{id:'1',symbol:'BTCUSDT',orderId:'100'},order:{clientOrderId:'g2',type:'LIMIT',status:'PARTIALLY_FILLED'}}};
 expect(realFill({...e,environment:'SIMULATION'})).toBeNull();expect(realFill({environment:'REAL',delta:{order:{filled:10}}})).toBeNull();expect(realFill(e).level).toBeNull();
 expect(realFill(e,[{symbol:'BTCUSDT',levels:[{clientOrderId:'g2',index:1}]}])).toMatchObject({level:2,status:'PARTIALLY_FILLED'});
});
test('simulation fills and closes remain simulated and exclude pending orders',()=>{
 const p={id:'p',symbol:'ETHUSDT',side:'LONG',quantity:2,fills:[{id:'f',kind:'ENTRY',timestamp:100,price:10,quantity:2}],grid:[{status:'PENDING',quantity:5,price:8}]};
 expect(simulationExecutions([p],[])).toHaveLength(1);expect(simulationExecutions([],[{...p,closedAt:200,exitPrice:11}])[0]).toMatchObject({environment:'SIMULATION',type:'Cierre',side:'SELL',notional:22});
});

test('simulation level indexes use G1 for grid entry and G2 for the first reentry',()=>{
 const rows=simulationExecutions([{symbol:'BTCUSDT',strategy:{gridEnabled:true},fills:[{id:'g1',kind:'ENTRY',price:10,quantity:2,timestamp:1},{id:'g2',kind:'GRID',gridIndex:1,price:9,quantity:2,timestamp:2}]}],[]);expect(rows.map(r=>r.level)).toEqual([2,1]);
});
