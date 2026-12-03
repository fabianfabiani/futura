import {configurationDraft,configurationChanges,configurationIdentity,configuredPrice} from './positionConfiguration';
const position={id:'BTC:BOTH',symbol:'BTCUSDT',side:'LONG',quantity:1,averagePrice:100,currentPrice:100,orders:[{id:'tp',type:'TAKE_PROFIT_MARKET',triggerPrice:'103',status:'NEW'}]};
test('opening configuration does not change orders; only edited fields become commands',()=>{
 const draft=configurationDraft(position,true);expect(configurationChanges(draft,position)).toEqual([]);
 draft.rows[0].enabled=true;draft.rows[0].value='.5';
 expect(configurationChanges(draft,position)).toEqual([{kind:'SL',enabled:true,order:undefined,price:'99.5',percent:'0.5'}]);
 draft.trail.enabled=true;draft.trail.activation='.65';draft.trail.callback='.02';
 expect(configurationChanges(draft,position)[1]).toEqual({kind:'TRAILING',enabled:true,activationPercent:'0.65',callbackPercent:'0.02'});
});
test('SHORT percentages go to the opposite side and unrelated market ticks do not invalidate editing',()=>{
 const p={...position,side:'SHORT',orders:[]};const draft=configurationDraft(p,true);
 draft.rows.forEach(r=>{r.enabled=true;r.value='2';});
 expect(configurationChanges(draft,p).map(r=>r.price)).toEqual(['102','98']);
 expect(configurationIdentity({...p,currentPrice:101,pnl:-1})).toBe(configurationIdentity(p));
 expect(configurationIdentity({...p,quantity:2})).not.toBe(configurationIdentity(p));
});
test('SL cannot cross a pending grid level in either price or percentage mode',()=>{
 for(const side of ['SHORT','LONG']){
  const p={...position,side,orders:[],grid:[{status:'PENDING',price:side==='SHORT'?110:90}]};
  const draft=configurationDraft(p,true),sl=draft.rows[0];sl.enabled=true;sl.value='5';
  expect(()=>configurationChanges(draft,p)).toThrow('reentradas');
  sl.mode='PRICE';sl.value=side==='SHORT'?'105':'95';
  expect(()=>configurationChanges(draft,p)).toThrow('reentradas');
  sl.value=side==='SHORT'?'115':'85';expect(configurationChanges(draft,p)).toHaveLength(1);
 }
});

test('gross USDT targets use current quantity and direction',()=>{for(const side of ['LONG','SHORT']){const p={...position,side,quantity:2};expect(configuredPrice({kind:'TP',enabled:true,mode:'USDT',value:'20'},p)).toBe(side==='LONG'?'110':'90');expect(configuredPrice({kind:'TP',enabled:true,mode:'USDT',value:'20',order:{closePosition:false,quantity:1}},p)).toBe(side==='LONG'?'120':'80');}expect(()=>configuredPrice({kind:'TP',enabled:true,mode:'USDT',value:'200'},{...position,side:'SHORT'})).toThrow('Precio inválido');});
