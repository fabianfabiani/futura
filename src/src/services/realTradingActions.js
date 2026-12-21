// Commands share the existing main-process engine. Never fall back to SIM.
export function createRealTradingActions({ bridge, isActive, isReady, onChanged, now = Date.now }) {
  let busy = false, review = null, nextId = 0;
  const active = () => { if (!isActive()) throw Error('La pantalla REAL ya no está activa.'); };
  const ready = () => { active(); if (!isReady()) throw Error('Actualizá la cuenta REAL antes de operar.'); };
  async function call(method, input) {
    active();
    const api = bridge();
    if (!api?.config || !api[method]) throw Error('Abrí el ejecutable actualizado para operar.');
    const config = await api.config();
    active();
    if (!config.ok || config.data?.environment !== 'REAL') throw Error('El motor no corresponde a REAL.');
    const response = await api[method](input);
    if (!response.ok) throw Error(response.error || 'Binance no confirmó la operación.');
    if(method==='submit'&&response.data?.action==='CLOSE'&&response.data.status==='FILLED')onChanged(response.data);
    return response.data;
  }
  async function locked(fn) {
    if (busy) throw Error('Hay una operación en curso.');
    busy = true;
    try { return await fn(); } finally { busy = false; }
  }
  return {
    configurePosition:(position,changes)=>locked(async()=>{
      ready();if(!position?.exchangeIdentity||!Array.isArray(changes))throw Error('Posición inválida.');
      let done=0,confirmation;
      try{
        for(const change of changes){
          const {kind,order,enabled,price,percent,activationPercent,callbackPercent}=change;
          const base={symbol:position.symbol,expectedPosition:{...position.exchangeIdentity}};
          let result;
          if(kind==='TRAILING')result=await call('protect',{...base,configure:'TRAILING',enabled,activationPercent,callbackPercent});
          else if(order?.editableProtection==='ALGO'){
            const input={...base,kind:'ALGO',clientAlgoId:order.clientAlgoId,expectedTriggerPrice:order.triggerPrice};
            result=await call(enabled?'moveProtection':'cancelChartOrder',{...input,...(enabled?{price}:{})});
          }else result=await call('protect',{...base,configure:'LEG',kind,enabled,price,percent,clientAlgoId:order?.clientAlgoId,expectedTriggerPrice:order?.triggerPrice});
          if(enabled&&result?.change?.phase!=='CONFIRMED')throw Error('Cambio pendiente de confirmar.');
          if(enabled&&kind!=='TRAILING'){
            const leg=result?.legs?.find(l=>l.kind===kind&&l.status==='NEW');
            const confirmedId=leg?.params?.clientAlgoId||result?.change?.clientAlgoId;
            if(confirmedId)confirmation={confirmedId,price:leg?.params?.triggerPrice??price};
          }
          done++;
        }
        return confirmation;
      }catch(e){throw Error((done?'Se aplicaron '+done+' cambios. ':'')+e.message);}
      finally{onChanged();}
    }),
    adjustPosition: (position, side, budget, options = {}) => locked(async()=>{
      ready();review=null;
      if(!position?.exchangeIdentity||!['BUY','SELL'].includes(side))throw Error('Posición inválida.');
      const same=side===(Number(position.exchangeIdentity.quantity)>0?'BUY':'SELL');
      let input={symbol:position.symbol,expectedPosition:{...position.exchangeIdentity}};
      if(same) {
        if(options.grid) {
          const plan=await call('previewGrid',{symbol:position.symbol,budget:{...budget},...options.grid});
          try{return await call('activateGrid',{token:plan.token});}finally{onChanged();}
        }
        input={...input,action:'ADD',budget:{...budget},entryType:options.entryType||'MARKET',...(options.entryType==='LIMIT'?{limitPrice:options.limitPrice}:{})};
      }
      else {
        if(options.entryType==='LIMIT')throw Error('La reducción por importe se ejecuta a mercado. Elegí Mercado o usá Cerrar.');
        const base=budget.unit==='NOTIONAL'?Math.abs(Number(position.exchangeIdentity.quantity))*Number(position.currentPrice):Number(position.initialMargin);
        const amount=Number(budget.amount);
        const funds=budget.unit==='PERCENT'?Number(position.availableForAdjustment)*amount/100:amount;
        if(!['USDT','PERCENT','NOTIONAL'].includes(budget.unit)||!(amount>0)||!Number.isFinite(funds)||!(base>0)||(budget.unit==='PERCENT'&&amount>100))throw Error('Importe o margen no disponible.');
        const percent=Math.min(100,funds/base*100);
        if(!(percent>0))throw Error('Importe insuficiente.');
        input={...input,action:percent>=100?'CLOSE':'REDUCE',percent:String(percent.toFixed(8))};
      }
      try{return await call('submit',input);}finally{onChanged();}
    }),
    reducePosition: (position,percent) => locked(async()=>{
      ready();review=null;
      if(!position?.exchangeIdentity||![25,50,75,100].includes(Number(percent)))throw Error('Porcentaje de cierre inválido.');
      try{return await call('submit',{symbol:position.symbol,action:Number(percent)===100?'CLOSE':'REDUCE',percent:String(percent),expectedPosition:{...position.exchangeIdentity}});}finally{onChanged();}
    }),
    cancelChartOrder: input => locked(async()=>{ready();try{return await call('cancelChartOrder',input);}finally{onChanged();}}),
    closedHistory: async (symbol,force=false,page) => {const data=await call('closedHistory',{symbol,force,...(page?{limit:page.limit,offset:page.offset,view:page.view}:{})});if(data?.environment!=='REAL'||data.symbol!==(symbol??null)||!Array.isArray(data.cycles))throw Error('Historial de otra cuenta o par.');return data;},
    symbolSettings: input => call('symbolSettings', input),
    executeManual: input => locked(async()=>{ready();review=null;try{return await call('executeManual',JSON.parse(JSON.stringify(input)));}finally{onChanged();}}),
    previewOrder: input => locked(async () => {
      ready(); review = null;
      const frozen = JSON.parse(JSON.stringify(input));
      const data = await call('preview', frozen);
      ready();
      if (data?.environment !== 'REAL' || data.symbol !== frozen.symbol || data.side !== frozen.side ||
          !(Number(data.quantity) > 0) || !(Number(data.budgetCap) > 0)) throw Error('Revisión de orden inválida.');
      const id = ++nextId;
      review = { id, at: now(), input: { ...frozen, action: 'OPEN', budget: { unit: 'USDT', amount: data.budgetCap },
        quantityCap: data.quantity, expectedCredentialRevision: data.credentialRevision, expectedConfig: { leverage: data.leverage, marginType: data.marginType } } };
      return { id, at: review.at, data };
    }),
    previewStrategy: input => locked(async()=>{
      ready();review=null;const data=await call('previewStrategy',JSON.parse(JSON.stringify(input)));ready();
      if(data?.environment!=='REAL'||data.symbol!==input.symbol||data.side!==input.side||!data.token||!(Number(data.budgetCap)>0))throw Error('Revisión de estrategia inválida.');
      const id=++nextId;review={id,at:now(),method:'submitStrategy',input:{token:data.token}};return {id,at:review.at,data:{...data,strategy:true}};
    }),
    previewAddition: (position,budget) => locked(async()=>{
      ready();review=null;
      if(!position?.exchangeIdentity)throw Error('Actualizá la posición antes de sumar.');
      const input={symbol:position.symbol,action:'ADD',budget:JSON.parse(JSON.stringify(budget)),expectedPosition:{...position.exchangeIdentity}};
      const data=await call('preview',input);ready();
      if(data?.environment!=='REAL'||data.symbol!==input.symbol||data.action!=='ADD'||!(Number(data.quantity)>0)||!(Number(data.budgetCap)>0))throw Error('Revisión de aporte inválida.');
      const id=++nextId;review={id,at:now(),input:{...input,budget:{unit:'USDT',amount:data.budgetCap},quantityCap:data.quantity,expectedCredentialRevision:data.credentialRevision,expectedConfig:{leverage:data.leverage,marginType:data.marginType}}};
      return {id,at:review.at,data};
    }),
    previewReduction: (position,percent) => locked(async()=>{
      ready();review=null;
      if(!position?.exchangeIdentity)throw Error('Actualizá la posición antes de reducir.');
      const input={symbol:position.symbol,action:'REDUCE',percent:String(percent),expectedPosition:{...position.exchangeIdentity}};
      const data=await call('preview',input);ready();
      if(data?.environment!=='REAL'||data.symbol!==input.symbol||data.action!=='REDUCE'||!(Number(data.quantity)>0)||!(Number(data.remainingQuantity)>0))throw Error('Revisión de reducción inválida.');
      const id=++nextId;review={id,at:now(),input:{...input,quantityCap:data.quantity,expectedCredentialRevision:data.credentialRevision}};
      return {id,at:review.at,data};
    }),
    createOrder: id => locked(async () => {
      ready();
      const selected = review; review = null;
      if (!selected || selected.id !== id || now() - selected.at > 30000 || now() < selected.at) throw Error('La revisión venció; revisá la orden nuevamente.');
      try { return await call(selected.method||'submit', selected.input); } finally { onChanged(); }
    }),
    closePosition: position => locked(async () => {
      ready(); review = null;
      if (!position?.exchangeIdentity) throw Error('Actualizá la posición antes de cerrarla.');
      const input = { symbol: position.symbol, action: 'CLOSE', expectedPosition: { ...position.exchangeIdentity } };
      try { return await call('submit', input); } finally { onChanged(); }
    }),
    previewGrid: input => locked(async()=>{ready();return call('previewGrid',input);}),
    activateGrid: token => locked(async()=>{ready();try{return await call('activateGrid',{token});}finally{onChanged();}}),
    controlGrid: input => locked(async()=>{if(input.action==='RESUME')ready();else active();try{return await call('controlGrid',input);}finally{onChanged();}}),
    protectPosition: (position,settings) => locked(async()=>{ready();if(!position?.exchangeIdentity)throw Error('Actualizá la posición.');try{return await call('protect',{...settings,symbol:position.symbol,expectedPosition:{...position.exchangeIdentity}});}finally{onChanged();}}),
    moveProtection: (position, order, price) => locked(async () => {
      ready(); review = null;
      if(order?.editableProtection==='ALGO'){try{return await call('moveProtection',{symbol:order.symbol,kind:'ALGO',clientAlgoId:order.clientAlgoId,price,expectedTriggerPrice:order.triggerPrice});}finally{onChanged();}}
      if(order?.editableProtection==='LIMIT'){
        try{return await call('moveProtection',{symbol:order.symbol,kind:'LIMIT',orderId:order.id,price,expectedPrice:order.price});}finally{onChanged();}
      }
      if (!position?.exchangeIdentity || order?.symbol !== position.symbol || !order.clientAlgoId || !['TP','SL'].includes(order.editableProtection) || order.status !== 'NEW' || !order.closePosition) throw Error('Actualizá las protecciones de esta posición.');
      const value = String(price).trim().replace(',', '.');
      if (!/^\d+(\.\d{1,18})?$/.test(value) || !(Number(value) > 0) || !Number.isFinite(Number(value))) throw Error('Precio de protección inválido.');
      try { return await call('moveProtection', { symbol: position.symbol, kind: order.editableProtection, clientAlgoId: order.clientAlgoId, price: value, expectedPosition:{...position.exchangeIdentity}, expectedTriggerPrice:String(order.triggerPrice) }); }
      finally { onChanged(); }
    }),
    reconcile: () => locked(async () => { review = null; try { return await call('reconcile'); } finally { onChanged(); } })
  };
}
