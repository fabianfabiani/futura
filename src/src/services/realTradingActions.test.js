import { createRealTradingActions } from './realTradingActions';
const data={environment:'REAL',symbol:'BTCUSDT',side:'BUY',quantity:'0.01',budgetCap:'5',leverage:20,marginType:'CROSSED'};
function setup(){
 let active=true,time=1000;
 const api={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),preview:jest.fn().mockResolvedValue({ok:true,data}),submit:jest.fn().mockResolvedValue({ok:true,data:{status:'FILLED'}}),reconcile:jest.fn().mockResolvedValue({ok:true,data:null})};
 const changed=jest.fn();
 return {api,changed,deactivate:()=>{active=false;},age:()=>{time+=31000;},actions:createRealTradingActions({bridge:()=>api,isActive:()=>active,isReady:()=>true,onChanged:changed,now:()=>time})};
}
const input={symbol:'BTCUSDT',side:'BUY',budget:{unit:'PERCENT',amount:'100'},protection:{slPercent:'3',tpPercent:'1'}};

test('position configuration preserves external order identity and changes only selected legs',async()=>{
 const f=setup(),position={symbol:'ETHUSDT',exchangeIdentity:{quantity:'-2',entryPrice:'100',updateTime:1}};
 f.api.moveProtection=jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}});
 f.api.protect=jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}});
 const order={editableProtection:'ALGO',clientAlgoId:'binance-tp',triggerPrice:'97'};
 await f.actions.configurePosition(position,[{kind:'TP',order,enabled:true,price:'98'},{kind:'TRAILING',enabled:true,activationPercent:'0.65',callbackPercent:'0.02'}]);
 expect(f.api.moveProtection).toHaveBeenCalledWith({symbol:'ETHUSDT',expectedPosition:position.exchangeIdentity,kind:'ALGO',clientAlgoId:'binance-tp',expectedTriggerPrice:'97',price:'98'});
 expect(f.api.protect).toHaveBeenCalledWith({symbol:'ETHUSDT',expectedPosition:position.exchangeIdentity,configure:'TRAILING',enabled:true,activationPercent:'0.65',callbackPercent:'0.02'});
 expect(f.api.submit).not.toHaveBeenCalled();expect(f.changed).toHaveBeenCalledTimes(1);
});
test('preview never sends; confirmation fixes reviewed budget and maximum quantity, once only',async()=>{
 const f=setup();const review=await f.actions.previewOrder(input);expect(f.api.submit).not.toHaveBeenCalled();
 await f.actions.createOrder(review.id);
 expect(f.api.submit).toHaveBeenCalledWith(expect.objectContaining({budget:{unit:'USDT',amount:'5'},quantityCap:'0.01',expectedConfig:{leverage:20,marginType:'CROSSED'}}));
 await expect(f.actions.createOrder(review.id)).rejects.toThrow('venció');expect(f.api.submit).toHaveBeenCalledTimes(1);
});
test('expired or inactive review cannot send',async()=>{
 const f=setup();const r=await f.actions.previewOrder(input);f.age();await expect(f.actions.createOrder(r.id)).rejects.toThrow('venció');expect(f.api.submit).not.toHaveBeenCalled();
 const g=setup();const r2=await g.actions.previewOrder(input);g.deactivate();await expect(g.actions.createOrder(r2.id)).rejects.toThrow('activa');expect(g.api.submit).not.toHaveBeenCalled();
});
test('REAL commands reject another environment and unknown sends consume the review',async()=>{
 const f=setup();f.api.config.mockResolvedValue({ok:true,data:{environment:'DEMO'}});await expect(f.actions.previewOrder(input)).rejects.toThrow('REAL');expect(f.api.preview).not.toHaveBeenCalled();
 const g=setup();const r=await g.actions.previewOrder(input);g.api.submit.mockResolvedValue({ok:false,error:'Envío sin confirmación'});await expect(g.actions.createOrder(r.id)).rejects.toThrow('confirmación');await expect(g.actions.createOrder(r.id)).rejects.toThrow('venció');expect(g.api.submit).toHaveBeenCalledTimes(1);
});
test('changing mode while environment check is pending prevents send',async()=>{
 const f=setup();const r=await f.actions.previewOrder(input);let resolve;f.api.config.mockImplementation(()=>new Promise(done=>{resolve=done;}));const sending=f.actions.createOrder(r.id);f.deactivate();resolve({ok:true,data:{environment:'REAL'}});await expect(sending).rejects.toThrow('activa');expect(f.api.submit).not.toHaveBeenCalled();
});

test('protection move uses existing engine and refuses external orders or invalid prices',async()=>{
 const f=setup();f.api.moveProtection=jest.fn().mockResolvedValue({ok:true,data:{change:{phase:'CONFIRMED'}}});
 const position={symbol:'BTCUSDT',exchangeIdentity:{quantity:'1',entryPrice:'100',updateTime:1}};
 const order={symbol:'BTCUSDT',clientAlgoId:'owned',editableProtection:'SL',status:'NEW',closePosition:true,triggerPrice:'97'};
 await expect(f.actions.moveProtection(position,{...order,editableProtection:null},'99')).rejects.toThrow('protecciones');
 await expect(f.actions.moveProtection(position,order,'-1')).rejects.toThrow('Precio');
 expect(f.api.moveProtection).not.toHaveBeenCalled();
 await f.actions.moveProtection(position,order,'99,5');
 expect(f.api.moveProtection).toHaveBeenCalledWith({symbol:'BTCUSDT',kind:'SL',clientAlgoId:'owned',price:'99.5',expectedPosition:position.exchangeIdentity,expectedTriggerPrice:'97'});
 expect(f.changed).toHaveBeenCalledTimes(1);
});
test('stale account can stop a grid but cannot resume it',async()=>{
 const api={config:jest.fn().mockResolvedValue({ok:true,data:{environment:'REAL'}}),controlGrid:jest.fn().mockResolvedValue({ok:true,data:{status:'PAUSED'}})};
 const a=createRealTradingActions({bridge:()=>api,isActive:()=>true,isReady:()=>false,onChanged:jest.fn()});
 await a.controlGrid({id:'g',action:'PAUSE'});expect(api.controlGrid).toHaveBeenCalledTimes(1);
 await expect(a.controlGrid({id:'g',action:'RESUME'})).rejects.toThrow('Actualizá');expect(api.controlGrid).toHaveBeenCalledTimes(1);
});

test('reduction review preserves position identity and uses the same single-use submission',async()=>{
 const f=setup(),position={symbol:'BTCUSDT',exchangeIdentity:{quantity:'1',entryPrice:'100',updateTime:1}};
 f.api.preview.mockResolvedValue({ok:true,data:{environment:'REAL',symbol:'BTCUSDT',action:'REDUCE',quantity:'0.25',remainingQuantity:'0.75',credentialRevision:2}});
 const r=await f.actions.previewReduction(position,'25');expect(f.api.submit).not.toHaveBeenCalled();
 await f.actions.createOrder(r.id);expect(f.api.submit).toHaveBeenCalledWith({symbol:'BTCUSDT',action:'REDUCE',percent:'25',expectedPosition:position.exchangeIdentity,quantityCap:'0.25',expectedCredentialRevision:2});
 await expect(f.actions.createOrder(r.id)).rejects.toThrow('venció');expect(f.api.submit).toHaveBeenCalledTimes(1);
});

test('addition review binds position, budget, quantity, keys and exchange configuration',async()=>{
 const f=setup(),position={symbol:'BTCUSDT',exchangeIdentity:{quantity:'1',entryPrice:'100',updateTime:1}};
 f.api.preview.mockResolvedValue({ok:true,data:{...data,action:'ADD',credentialRevision:3}});
 const r=await f.actions.previewAddition(position,{unit:'PERCENT',amount:'100'});
 expect(f.api.submit).not.toHaveBeenCalled();await f.actions.createOrder(r.id);
 expect(f.api.submit).toHaveBeenCalledWith(expect.objectContaining({action:'ADD',expectedPosition:position.exchangeIdentity,budget:{unit:'USDT',amount:'5'},quantityCap:'0.01',expectedCredentialRevision:3}));
 await expect(f.actions.createOrder(r.id)).rejects.toThrow('venció');expect(f.api.submit).toHaveBeenCalledTimes(1);
});

test('integrated manual strategy confirms through shared review using backend token once',async()=>{
 const f=setup();f.api.previewStrategy=jest.fn().mockResolvedValue({ok:true,data:{...data,token:'strategy'}});f.api.submitStrategy=jest.fn().mockResolvedValue({ok:true,data:{entry:{status:'FILLED'},grid:{status:'ACTIVE'}}});
 const r=await f.actions.previewStrategy(input);expect(f.api.submitStrategy).not.toHaveBeenCalled();await f.actions.createOrder(r.id);expect(f.api.submitStrategy).toHaveBeenCalledWith({token:'strategy'});expect(f.api.submit).not.toHaveBeenCalled();await expect(f.actions.createOrder(r.id)).rejects.toThrow('venció');
});

test('direct manual send calls backend once and refreshes even on unknown status',async()=>{
 const f=setup();f.api.executeManual=jest.fn().mockResolvedValue({ok:false,error:'Envío sin confirmación'});
 await expect(f.actions.executeManual(input)).rejects.toThrow('sin confirmación');
 expect(f.api.executeManual).toHaveBeenCalledTimes(1);expect(f.api.preview).not.toHaveBeenCalled();expect(f.api.submit).not.toHaveBeenCalled();
});


test('same side adds and opposite side reduces without reversing LONG or SHORT',async()=>{
 for(const short of [false,true]){
 const f=setup(),p={symbol:'BTCUSDT',initialMargin:20,availableForAdjustment:100,exchangeIdentity:{quantity:short?'-1':'1',entryPrice:'100',updateTime:1}};
 await f.actions.adjustPosition(p,short?'SELL':'BUY',{unit:'USDT',amount:'5'});expect(f.api.submit).toHaveBeenLastCalledWith(expect.objectContaining({action:'ADD',budget:{unit:'USDT',amount:'5'}}));
 await f.actions.adjustPosition(p,short?'BUY':'SELL',{unit:'USDT',amount:'5'});expect(f.api.submit).toHaveBeenLastCalledWith(expect.objectContaining({action:'REDUCE',percent:'25.00000000'}));
 await f.actions.adjustPosition(p,short?'BUY':'SELL',{unit:'USDT',amount:'50'});expect(f.api.submit).toHaveBeenLastCalledWith(expect.objectContaining({action:'CLOSE'}));
 await f.actions.reducePosition(p,'100');expect(f.api.submit).toHaveBeenLastCalledWith(expect.objectContaining({action:'CLOSE'}));
 }
});

test('existing position LIMIT addition retains price; opposite direction never silently sends MARKET',async()=>{
 const f=setup(),p={symbol:'BTCUSDT',initialMargin:20,exchangeIdentity:{quantity:'1',entryPrice:'100',updateTime:1}};
 await f.actions.adjustPosition(p,'BUY',{unit:'USDT',amount:'5'},{entryType:'LIMIT',limitPrice:'99'});
 expect(f.api.submit).toHaveBeenCalledWith(expect.objectContaining({action:'ADD',entryType:'LIMIT',limitPrice:'99'}));
 await expect(f.actions.adjustPosition(p,'SELL',{unit:'USDT',amount:'5'},{entryType:'LIMIT',limitPrice:'110'})).rejects.toThrow('a mercado');
 expect(f.api.submit).toHaveBeenCalledTimes(1);
});
test('grid selection uses the shared preview and activation for existing position, no immediate addition',async()=>{
 const f=setup(),p={symbol:'BTCUSDT',exchangeIdentity:{quantity:'-1'}};
 f.api.previewGrid=jest.fn().mockResolvedValue({ok:true,data:{token:'grid-token'}});f.api.activateGrid=jest.fn().mockResolvedValue({ok:true,data:{id:'g'}});
 await f.actions.adjustPosition(p,'SELL',{unit:'USDT',amount:'20'},{grid:{count:3,stepPercent:'2',factor:'1.8'}});
 expect(f.api.previewGrid).toHaveBeenCalledWith({symbol:'BTCUSDT',budget:{unit:'USDT',amount:'20'},count:3,stepPercent:'2',factor:'1.8'});
 expect(f.api.activateGrid).toHaveBeenCalledWith({token:'grid-token'});expect(f.api.submit).not.toHaveBeenCalled();
});

test('verified full close receipt reaches account state without waiting for the next poll',async()=>{
 const f=setup(),p={symbol:'BTCUSDT',exchangeIdentity:{quantity:'-1',entryPrice:'100',updateTime:1}};
 const receipt={symbol:'BTCUSDT',action:'CLOSE',status:'FILLED',quantity:'1',executedQty:'1',previousPosition:p.exchangeIdentity};
 f.api.submit.mockResolvedValue({ok:true,data:receipt});await f.actions.reducePosition(p,100);
 expect(f.changed).toHaveBeenCalledWith(receipt);
});
