import {protectionKind} from './positionConfiguration';

export function reflected(position, change) {
  if (change.kind==='TRAILING') {
    const t=position.trailingState;
    return change.enabled ? !!t && Number(t.activationPercent??t.tpPercent)===Number(change.activationPercent)
      && Number(t.callbackPercent)===Number(change.callbackPercent) : !t;
  }
  const orders=position.orders.filter(o=>protectionKind(o)===change.kind);
  if(!change.enabled)return !orders.some(o=>o.clientAlgoId===change.order?.clientAlgoId);
  return orders.some(o=>Number(o.triggerPrice||o.price)===Number(change.price)
    && (!change.order || o.clientAlgoId===change.order.clientAlgoId ||
      !orders.some(old=>old.clientAlgoId===change.order.clientAlgoId)));
}

// Retry only refusals known to precede dispatch. For ambiguous writes read
// the account until the intended result appears, never replay the command.
export async function applyConfiguration(position,changes,{read,send,refresh,wait}) {
  const current=()=>{
    const p=read(position.id);
    if(!p||p.side!==position.side||p.quantity!==position.quantity||p.averagePrice!==position.averagePrice
      ||String(p.exchangeIdentity.updateTime)!==String(position.exchangeIdentity.updateTime))
      throw Error('La posición cambió. Revisá sus protecciones.');
    return p;
  };
  for(const change of changes){
    for(let attempt=0;;attempt++){
      const p=current();
      try {await send(p,[change]);break;}
      catch(error){
        const before=/^(Hay una operación en curso|Primero verificá la operación en curso|Hay una reentrada enviada pendiente|Hay una protección en ejecución o pendiente|Hay una protección pendiente de confirmar|Hay un cambio de nivel pendiente)/.test(error.message);
        if(before){
          if(attempt>=24)throw Error('No se pudo aplicar '+change.kind+'. Revisá las órdenes activas.');
          await wait(3000);
          continue;
        }
        if(!/pendiente|sin confirmar|no está confirmado|no se confirmó|confirmación verificable/i.test(error.message))throw error;
        for(let i=0;i<24;i++){
          refresh();
          await wait(3000);
          if(reflected(current(),change))break;
          if(i===23)throw Error('No se pudo verificar '+change.kind+'. Revisá las órdenes activas.');
        }
        break;
      }
    }
  }
  // Keep the preview through the next account refresh, including tick rounding.
  for(let i=0;i<10;i++){
    if(changes.every(c=>reflected(current(),c)))break;
    if(i%4===0)refresh();
    await wait(600);
  }
}
