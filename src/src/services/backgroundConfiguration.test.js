import {applyConfiguration} from './backgroundConfiguration';
import {chartLevels} from '../components/ChartOrders';
const order={id:'1',clientAlgoId:'old',type:'TAKE_PROFIT_MARKET',triggerPrice:'98'};
const position={id:'A',side:'SHORT',quantity:1,averagePrice:100,exchangeIdentity:{updateTime:1},orders:[order],trailingState:{status:'WAITING'}};
const changes=[{kind:'TP',enabled:true,price:'97',order},{kind:'TRAILING',enabled:false}];
test('preview replaces old TP without offering a cancel action',()=>{
 const levels=chartLevels({...position,pendingConfiguration:changes});
 expect(levels.some(l=>l.price===98)).toBe(false);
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
