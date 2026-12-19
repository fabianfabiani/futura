import {protectionPrice} from './contractRules';
const fixed=n=>Number(n).toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:18});
export const protectionKind=order=>/TAKE_PROFIT/.test(order.type)?'TP':/^STOP/.test(order.type)?'SL':null;
export function configurationDraft(position,real) {
 const rows=[];
 for(const kind of ['SL','TP']){
  const orders=real?(position.orders||[]).filter(o=>protectionKind(o)===kind):[];
  if(orders.length)for(const order of orders)rows.push({kind,order,enabled:true,initialEnabled:true,mode:'PRICE',value:String(order.triggerPrice||order.price),initialPrice:Number(order.triggerPrice||order.price)});
  else {const value=real?0:Number(position[kind==='TP'?'tpPrice':'slPrice'])||0;rows.push({kind,enabled:value>0,initialEnabled:value>0,mode:value?'PRICE':'PERCENT',value:value?String(value):kind==='TP'?'2':'3',initialPrice:value});}
 }
 const t=position.trailingState,enabled=real?!!t&&!['STOPPED','FINISHED'].includes(t.status):!!position.strategy?.trailingEnabled;
 const trail={enabled,activation:String(t?.activationPercent??t?.tpPercent??position.strategy?.trailingActivationPercent??'0.65'),callback:String(t?.callbackPercent??position.strategy?.trailingCallbackPercent??'0.02')};
 return {rows,trail,initialTrail:{...trail}};
}
export function configuredPrice(row,position) {
 if(!row.enabled)return null;
 const value=Number(row.value);
 if(!(value>0)||!Number.isFinite(value)||(row.mode==='PERCENT'&&value>=100))throw Error(row.kind+': indicá un valor válido.');
 const direction=(position.side==='SHORT'?-1:1)*(row.kind==='SL'?-1:1);
 const quantity=row.order?.closePosition===false&&Number(row.order.quantity)>0?Math.min(Number(position.quantity),Number(row.order.quantity)):Number(position.quantity);
 if(row.mode==='USDT'&&(row.kind!=='TP'||!(quantity>0)))throw Error('Cantidad de posición inválida para TP USDT.');
 const tickSize=position.priceTick||row.order?.priceTick;
 if(tickSize)return protectionPrice({entry:position.exchangeIdentity?.entryPrice??position.averagePrice,
  quantity,mode:row.mode,value:fixed(value),kind:row.kind,side:position.side,tickSize});
 const price=row.mode==='USDT'?Number(position.averagePrice)+direction*value/quantity:row.mode==='PERCENT'?position.averagePrice*(1+direction*value/100):value;

 if(!(price>0))throw Error('Precio inválido.');return fixed(price);
}
export function configurationChanges(draft,position) {
 const changes=[];
 for(const row of draft.rows){
  const price=configuredPrice(row,position);
  if(row.kind==='SL'&&row.enabled&&(position.grid||[]).some(l=>l.status==='PENDING'&&(position.side==='LONG'?Number(l.price)<=Number(price):Number(l.price)>=Number(price))))throw Error('El SL debe quedar después de las reentradas pendientes. Revisá el precio del último nivel del grid.');
  if(row.enabled!==row.initialEnabled||(row.enabled&&Number(price)!==row.initialPrice))changes.push({kind:row.kind,order:row.order,enabled:row.enabled,price,...(row.enabled&&!row.order&&row.mode==='PERCENT'?{percent:fixed(Number(row.value))}:{})});
 }
 if(JSON.stringify(draft.trail)!==JSON.stringify(draft.initialTrail)){
  const {enabled,activation,callback}=draft.trail;
  if(enabled&&(!(Number(activation)>0)||Number(activation)>=100||!(Number(callback)>0)||Number(callback)>=Number(activation)))throw Error('El retroceso debe ser positivo y menor que la activación del trailing.');
  changes.push({kind:'TRAILING',enabled,activationPercent:fixed(Number(activation)),callbackPercent:fixed(Number(callback))});
 }
 return changes;
}
export const configurationIdentity=p=>JSON.stringify([p.id,p.quantity,p.averagePrice,p.priceTick,p.exchangeIdentity,p.tpPrice,p.slPrice,(p.orders||[]).filter(protectionKind).map(o=>[o.id,o.triggerPrice,o.price,o.status,o.quantity,o.side,o.workingType]).sort()]);
