/** @jest-environment node */
import {configurationDraft,configurationChanges} from './positionConfiguration';
import {applyConfiguration} from './backgroundConfiguration';
import {createRealTradingActions} from './realTradingActions';
import {realAdapter} from './tradingAdapters';
import {createDemoOrders} from '../../../demo-orders';
import {createDemoProtection} from '../../../demo-protection';
import {createTrailing} from '../../../futures-trailing';
import assert from 'assert';

function memory(){
 const copy=value=>JSON.parse(JSON.stringify(value));
 let data=[];
 return {get:()=>copy(data),set:rows=>{data=copy(rows);}};
}
test('SHORT: first TP in USDT plus SL and trailing with lagging orders and changing marks',async()=>{
 const symbol='TESTUSDT';
 const raw={symbol,positionSide:'BOTH',quantity:'-3612',entryPrice:'0.1100000',updateTime:123,markPrice:'0.109'};
 const remote=new Map(),posts=[];
 const client={
  snapshot:async()=>({positions:[raw]}),
  markPrice:async()=>({markPrice:raw.markPrice}),
  exchangeInfo:async()=>({symbols:[{symbol,status:'TRADING',quoteAsset:'USDT',contractType:'PERPETUAL',
    filters:[{filterType:'PRICE_FILTER',tickSize:'0.00001',minPrice:'0.00001',maxPrice:'1000'}]}]}),
  signed:async(path,params,method='GET')=>{
   if(path.endsWith('/dual'))return {dualSidePosition:false};
   if(path.endsWith('/openAlgoOrders'))return [...remote.values()];
   assert.equal(path,'/fapi/v1/algoOrder');
   if(method==='POST'){
    posts.push(params.type);
    remote.set(params.clientAlgoId,{...params,algoStatus:'NEW',status:'NEW',id:params.clientAlgoId});
   }
   return remote.get(params.clientAlgoId);
  }
 };
 const protection=createDemoProtection({client,store:memory()});
 const trailing=createTrailing({store:memory()});
 const engine=createDemoOrders({client,protection,trailing,journal:{get:()=>null}});
 const api={config:async()=>({ok:true,data:{environment:'REAL'}}),
   protect:async input=>({ok:true,data:await engine.protect(input)})};
 const commands=createRealTradingActions({bridge:()=>api,isActive:()=>true,isReady:()=>true,onChanged:()=>{}});
 let openOrders=[],ticks=0;
 const read=()=>realAdapter({account:{environment:'REAL',assets:[],positions:[raw],openOrders,
  priceTicks:{[symbol]:'0.00001'},trailing:trailing.list()},commands}).positions[0];
 const position=read(),draft=configurationDraft(position,true);
 Object.assign(draft.rows[0],{enabled:true,mode:'PERCENT',value:'3'});
 Object.assign(draft.rows[1],{enabled:true,mode:'USDT',value:'25'});
 draft.trail.enabled=true;
 const changes=configurationChanges(draft,position);
 await applyConfiguration(position,changes,{read,send:commands.configurePosition,refresh:()=>{},wait:async()=>{
  raw.markPrice=String(0.109+(++ticks%8)*0.00001);
  if(ticks%5===0)openOrders=[...remote.values()];
 }});
 assert.deepEqual(posts,['STOP_MARKET','TAKE_PROFIT_MARKET']);
 assert.deepEqual(read().orders.map(o=>o.triggerPrice),['0.1133','0.10307']);
 assert.equal(read().trailingState.status,'WAITING');
 assert.equal(ticks,10);
});
