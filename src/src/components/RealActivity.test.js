import {realDetailRows} from './RealActivity';
test('grid rows are numerically ordered before TP and SL',()=>{
 const rows=realDetailRows({side:'SHORT',entryDetails:{label:'G1',quantity:1,executedQty:1,price:100},gridDetails:[{index:10,price:110,quantity:1},{index:2,price:102,quantity:1}],orders:[{type:'STOP_MARKET',triggerPrice:120},{type:'TAKE_PROFIT_MARKET',triggerPrice:90}]});
 expect(rows.map(r=>r.label)).toEqual(['G1','G2','G10','TAKE_PROFIT_MARKET','STOP_MARKET']);
});
