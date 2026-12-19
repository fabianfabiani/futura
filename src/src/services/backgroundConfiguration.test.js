import {applyConfiguration} from './backgroundConfiguration';
import {chartLevels} from '../components/ChartOrders';
const order={id:'1',clientAlgoId:'old',type:'TAKE_PROFIT_MARKET',triggerPrice:'98'};
const position={id:'A',side:'SHORT',quantity:1,averagePrice:100,exchangeIdentity:{updateTime:1},orders:[order],trailingState:{status:'WAITING'}};
const changes=[{kind:'TP',enabled:true,price:'97',order},{kind:'TRAILING',enabled:false}];
test('preview keeps old TP without offering a cancel action',()=>{
 const levels=chartLevels({...position,pendingConfiguration:changes});
 expect(levels.some(l=>l.price===98)).toBe(true);
 expect(levels.find(l=>l.price===97)).toMatchObject({kind:'PREVIEW',label:'TP · pendiente'});
});
test('delayed confirmation advances to trailing without replaying TP',async()=>{
 let latest=position;
 const send=jest.fn().mockRejectedValueOnce(Error('Cambio pendiente de confirmar.')).mockImplementation(async()=>{latest={...latest,trailingState:null};});
 const wait=async()=>{latest={...latest,orders:[{...order,triggerPrice:'97',clientAlgoId:'new'}]};};
 await applyConfiguration(position,changes,{send,read:()=>latest,wait,refresh:jest.fn()});
 expect(send.mock.calls.map(c=>c[1][0].kind)).toEqual(['TP','TRAILING']);
});
test('position change stops queued writes',async()=>{
 const send=jest.fn();
 await expect(applyConfiguration(position,changes,{send,read:()=>({...position,quantity:2})})).rejects.toThrow(/cambió/);
 expect(send).not.toHaveBeenCalled();
});

test('missing TP after acknowledgement does not disable trailing or silently succeed',async()=>{
 const send=jest.fn().mockResolvedValue({confirmedId:'new',price:'97'});
 const wait=jest.fn();
 await expect(applyConfiguration(position,changes,{send,read:()=>position,wait,refresh:jest.fn()}))
   .rejects.toMatchObject({configurationChange:{kind:'TP',price:'97'}});
 expect(send).toHaveBeenCalledTimes(1);
 const levels=chartLevels({...position,pendingConfiguration:[changes[0]],configurationFailure:'missing'});
 expect(levels.find(l=>l.price===97)).toMatchObject({label:'TP · sin confirmar',kind:'PREVIEW'});
 expect(levels.some(l=>l.price===98)).toBe(true);
});
test('delayed rounded TP requires matching live id before stopping trailing',async()=>{
 let latest=position,ticks=0;
 const send=jest.fn().mockResolvedValueOnce({confirmedId:'replacement',price:'97.1'})
  .mockImplementation(async()=>{expect(ticks).toBe(5);latest={...latest,trailingState:null};});
 const wait=async()=>{ticks++;latest={...latest,orders:[{...order,status:'NEW',triggerPrice:'97.1',clientAlgoId:ticks<5?'other':'replacement'}]};};
 await applyConfiguration(position,changes,{send,read:()=>latest,wait,refresh:jest.fn()});
 expect(send).toHaveBeenCalledTimes(2);
});

test('a competing foreground read is retried before dispatch; new marks do not reset confirmation',async()=>{
 let latest=position;
 const send=jest.fn().mockRejectedValueOnce(Error('Ya hay una solicitud de envío o consulta en curso.'))
  .mockResolvedValueOnce({confirmedId:'live',price:'97'})
  .mockImplementation(async()=>{latest={...latest,trailingState:null};});
 let tick=0;
 const wait=async()=>{latest={...latest,currentPrice:99+0.1*(++tick)};
  if(tick===4)latest.orders=[{...order,status:'NEW',clientAlgoId:'live',triggerPrice:'97'}];};
 await applyConfiguration(position,changes,{send,read:()=>latest,wait,refresh:jest.fn()});
 expect(send.mock.calls.map(c=>c[1][0].kind)).toEqual(['TP','TP','TRAILING']);
});
