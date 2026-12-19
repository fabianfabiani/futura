import {protectionKind} from './positionConfiguration';

export function reflected(position, change) {
  if (change.kind==='TRAILING') {
    const t=position.trailingState;
    return change.enabled ? !!t && Number(t.activationPercent??t.tpPercent)===Number(change.activationPercent)
      && Number(t.callbackPercent)===Number(change.callbackPercent) : !t;
  }
  const orders=position.orders.filter(o=>protectionKind(o)===change.kind);
  if(!change.enabled)return !orders.some(o=>o.clientAlgoId===change.order?.clientAlgoId);
  return orders.some(o=>(!o.status||o.status==='NEW') && (!change.confirmedId||change.confirmedId===o.clientAlgoId) && Number(o.triggerPrice||o.price)===Number(change.price)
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
  for(const requested of changes){
    let change=requested;
    try {
      for(let attempt=0;;attempt++){
        const p=current();
        if(attempt>0&&reflected(p,change))break;
        try {
          const result=await send(p,[change]);
          if(result?.confirmedId)change={...change,...result};
          break;
        } catch(error){
          const before=/^(Ya hay una solicitud de envío o consulta en curso|Hay una operación en curso|Hay una operación pendiente\.|Primero verificá la operación en curso|Hay una reentrada enviada pendiente|Hay una protección en ejecución o pendiente|Hay una protección pendiente de confirmar|Hay un cambio de nivel pendiente)/.test(error.message);
          if(before){
            if(attempt>=24)throw Error('El motor sigue ocupado. No se envió '+change.kind+'.');
            await wait(3000);
            continue;
          }
          if(!/pendiente|sin confirmar|no está confirmado|no se confirmó|confirmación verificable/i.test(error.message))throw error;
          break;
        }
      }
      // An acknowledgement is not an active order. Wait for the actual
      // replacement before removing the preview or disabling trailing.
      for(let i=0;!reflected(current(),change);i++){
        if(i>=24)throw Error('Binance no confirmó '+change.kind+' entre las órdenes activas.');
        if(i%3===0)refresh();
        await wait(3000);
      }
    } catch(error){
      error.configurationChange=change;
      throw error;
    }
  }
}
