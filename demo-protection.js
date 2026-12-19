const { randomUUID } = require('node:crypto');
const { validateTrailing } = require('./futures-trailing');
const DONE = new Set(['CANCELED', 'EXPIRED', 'REJECTED', 'FINISHED', 'SKIPPED']);
const SCALE = 10n ** 36n;
function decimal(value, label) {
  const text = String(value);
  if (!/^\d+(\.\d{1,36})?$/.test(text)) throw Error(label?`${label}: ${value==null||String(value).trim()===''?'falta completar el valor':'valor decimal inválido'}.`:'Valor decimal inválido.');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(36, '0'));
}
function format(value) {
  const fraction = (value % SCALE).toString().padStart(36, '0').replace(/0+$/, '');
  return String(value / SCALE) + (fraction ? '.' + fraction : '');
}
function validateProtection(input) {
  if (!input || typeof input !== 'object') throw Error('Indicá TP y SL.');
  if(input.maxHours!==undefined&&(!Number.isFinite(Number(input.maxHours))||Number(input.maxHours)<.1||Number(input.maxHours)>720))throw Error('Duración máxima inválida.');
  for (const key of ['tpPercent', 'slPercent']) {
    if(input[key==='tpPercent'?'tpEnabled':'slEnabled']===false)continue;
    if (key === 'tpPercent' && input.tpMode === 'PRICE') {
      if (decimal(input.tpPrice,'Precio de Take Profit') <= 0n) throw Error('El TP por precio debe ser positivo.');
      continue;
    }
    const n = decimal(input[key],key==='tpPercent'?'Take Profit (%)':'Stop Loss (%)');
    if (n <= 0n || n >= 100n * SCALE) throw Error('TP y SL deben ser mayores que 0 y menores que 100%.');
  }
  return { ...(input.maxHours!==undefined?{maxHours:Number(input.maxHours)}:{}), ...(input.tpEnabled===false?{tpEnabled:false}:{}),...(input.slEnabled===false?{slEnabled:false}:{}), ...(input.tpMode === 'PRICE' ? { tpMode: 'PRICE', tpPrice: String(input.tpPrice) } : { tpPercent: String(input.tpPercent) }), slPercent: String(input.slPercent),
    ...(input.trailing === true ? { trailing: true, ...validateTrailing(input) } : {}) };
}
function buildProtection(position, settings, contract) {
  settings = validateProtection(settings);
  const filter = contract.filters.find(f => f.filterType === 'PRICE_FILTER');
  if (!filter) throw Error('Faltan reglas de precio del contrato.');
  const tick = decimal(filter.tickSize);
  const entry = decimal(position.entryPrice);
  if (tick <= 0n || entry <= 0n || !Number.isFinite(Number(position.quantity)) || !Number(position.quantity)) throw Error('Posición o paso de precio inválido.');
  const long = Number(position.quantity) > 0;
  const group = { id: 'fs-' + randomUUID().replace(/-/g, ''), symbol: position.symbol,
    direction: long ? 'LONG' : 'SHORT', entryPrice: position.entryPrice, quantity: position.quantity,
    positionVersion: position.updateTime, tickSize: filter.tickSize, settings, createdAt: Date.now(), closed: false, message: '', legs: [] };
  for (const kind of ['SL', 'TP']) {
    if(settings[kind==='SL'?'slEnabled':'tpEnabled']===false)continue;
    const byPrice = kind === 'TP' && settings.tpMode === 'PRICE';
    const pct = byPrice ? 0n : decimal(kind === 'SL' ? settings.slPercent : settings.tpPercent);
    const upward = kind === 'TP' ? long : !long;
    const raw = byPrice ? decimal(settings.tpPrice) : entry * (100n * SCALE + (upward ? pct : -pct)) / (100n * SCALE);
    if (byPrice && raw % tick !== 0n) throw Error('El precio del TP debe respetar el paso de precio del contrato.');
    // SL rounds toward entry; TP rounds away from entry. Both respect tickSize exactly.
    const roundUp = long;
    const price = (raw / tick + (roundUp && raw % tick ? 1n : 0n)) * tick;
    if (price <= 0n || (upward ? price <= entry : price >= entry) ||
      (decimal(filter.minPrice) > 0n && price < decimal(filter.minPrice)) ||
      (decimal(filter.maxPrice) > 0n && price > decimal(filter.maxPrice))) throw Error('TP/SL demasiado cerca de la entrada o fuera del rango del contrato.');
    group.legs.push({ kind, status: 'PLANNED', params: {
      clientAlgoId: 'fs-' + randomUUID().replace(/-/g, ''), symbol: position.symbol,
      algoType: 'CONDITIONAL', side: long ? 'SELL' : 'BUY', positionSide: 'BOTH',
      type: kind === 'SL' ? 'STOP_MARKET' : 'TAKE_PROFIT_MARKET',
      triggerPrice: format(price), workingType: 'MARK_PRICE', closePosition: 'true'
    } });
  }
  return group;
}

// All calls are serialized by the parent order engine. Store contains no credentials.
function createDemoProtection({ client, store }) {
  const list = () => store.get();
  function save(group) {
    const all = list().filter(g => g.id !== group.id);
    // Never discard unresolved groups, even when trimming history.
    store.set([group, ...all.filter(g => !g.closed), ...all.filter(g => g.closed).slice(0, 100)]);
  }
  const active = symbol => list().find(g => g.symbol === symbol && !g.closed);
  async function positionFor(symbol) {
    return (await client.snapshot()).positions.find(p => p.symbol === symbol);
  }
  function samePosition(group, position) {
    return position && (Number(position.quantity) > 0 ? 'LONG' : 'SHORT') === group.direction &&
      Number(position.entryPrice) === Number(group.entryPrice) && Number(position.quantity) === Number(group.quantity);
  }
  async function query(group, leg) {
    if (leg.status === 'PLANNED' || DONE.has(leg.status)) return;
    const order = await client.signed('/fapi/v1/algoOrder', { clientAlgoId: leg.params.clientAlgoId });
    if (order.clientAlgoId !== leg.params.clientAlgoId || order.symbol !== group.symbol || typeof order.algoStatus !== 'string') {
      throw Error('Respuesta de protección no coincide con la orden registrada.');
    }
    if(order.triggerPrice!==undefined&&decimal(order.triggerPrice)!==decimal(leg.params.triggerPrice)){
      if((order.orderType||order.type)!==leg.params.type||order.side!==leg.params.side||order.positionSide!=='BOTH'||![true,'true'].includes(order.closePosition)||decimal(order.triggerPrice)<=0n)throw Error('La protección fue modificada fuera de la aplicación; su identidad no coincide.');
      leg.params.triggerPrice=order.triggerPrice;
    }
    leg.status = order.algoStatus;
    leg.actualOrderId = order.actualOrderId || null;
    save(group);
  }
  async function cleanup(group) {
    // Only called after a fresh account snapshot shows no position (or opposite side).
    for (const leg of group.legs) {
      if (leg.status === 'PLANNED') { leg.status = 'SKIPPED'; save(group); continue; }
      await query(group, leg);
      if (DONE.has(leg.status)) continue;
      if (leg.status !== 'NEW') throw Error('Protección en transición: se verificará antes de cancelar.');
      leg.status = 'CANCELING'; save(group);
      const canceled = await client.signed('/fapi/v1/algoOrder', { clientAlgoId: leg.params.clientAlgoId }, 'DELETE');
      if (String(canceled.code) !== '200' || canceled.clientAlgoId !== leg.params.clientAlgoId) throw Error('Cancelación pendiente de verificar.');
      leg.status = 'CANCELED'; save(group);
    }
    group.closed = group.legs.every(l => DONE.has(l.status));
    group.message = group.closed ? 'Protecciones finalizadas.' : 'Cancelación pendiente.';
    save(group);
  }
  async function sendPlanned(group) {
    for (const leg of group.legs) {
      if (leg.status !== 'PLANNED') continue;
      if(leg.retryAt&&Date.now()<leg.retryAt)throw Error('Protección pendiente: esperando la pausa indicada por Binance.');
      if (group.legs.some(l => !['PLANNED', 'NEW'].includes(l.status))) throw Error('Hay protecciones sin confirmar. No se enviarán duplicados.');
      const [position, price] = await Promise.all([positionFor(group.symbol), client.markPrice(group.symbol)]);
      if (!samePosition(group, position)) throw Error('La posición cambió. No se enviará la protección pendiente.');
      const mark = Number(price.markPrice), trigger = Number(leg.params.triggerPrice);
      const firesAbove = (leg.kind === 'SL') === (group.direction === 'SHORT');
      if (!Number.isFinite(mark) || mark <= 0 || (firesAbove ? mark >= trigger : mark <= trigger)) {
        throw Error('El precio ya alcanzó el nivel previsto. Revisá o cerrá la posición en la cuenta conectada.');
      }
      leg.status = 'SENDING'; leg.submittedAt=Date.now(); save(group);
      try {
        const result = await client.signed('/fapi/v1/algoOrder', leg.params, 'POST');
        if (result.clientAlgoId !== leg.params.clientAlgoId || result.symbol !== group.symbol || result.algoStatus !== 'NEW') {
          throw Error('Protección no confirmada como activa.');
        }
        leg.status = 'NEW'; save(group);
      } catch (error) {
        const retryable=error.notDispatched||error.definitiveRejection&&[-1003,-1015,-1021].includes(error.code);
        leg.status=retryable?'PLANNED':error.definitiveRejection?'REJECTED':'UNKNOWN';if(retryable)leg.retryAt=Number(error.retryAt)||Date.now()+10000;save(group);
        throw Error('Protección sin confirmar. No se repite el envío; consultá el estado.');
      }
    }
    if (!group.legs.every(l => l.status === 'NEW')) throw Error('Las protecciones no están ambas activas. Revisá el rechazo o la ejecución en la cuenta Binance conectada.');
    group.message = `${group.settings.trailing ? 'Trailing gestionado por Electron' : group.legs.length ? 'Niveles configurados confirmados' : 'Posición registrada sin TP ni SL'} · Binance ${client.environment || 'DEMO'}.`; save(group);
    return group;
  }
  // Explicit edits target a verified live close-position order, not the old
  // entry quantity. A DCA fill may legitimately have changed the average.
  async function refreshForEdit(group,position) {
    if(!position||!Number(position.quantity)||(Number(position.quantity)>0?'LONG':'SHORT')!==group.direction)throw Error('La posición finalizó o cambió de lado.');
    if(group.change&&!['CONFIRMED','FAILED'].includes(group.change.phase)){
      try {await advanceMove(group);}
      catch(error){
        // Only this previous change was processed. The new edit has not been sent.
        if(group.change.phase!=='FAILED')throw Error('Hay un cambio de nivel pendiente de verificar.');
      }
    }
    for(const leg of group.legs){
      await query(group,leg);
      if(!['NEW',...DONE].includes(leg.status))throw Error('Hay una protección en ejecución o pendiente de confirmar.');
    }
    const latest=await positionFor(group.symbol);
    if(!latest||['quantity','entryPrice','updateTime'].some(k=>String(latest[k])!==String(position[k])))throw Error('La posición se está actualizando en Binance; intentá nuevamente.');
    group.quantity=position.quantity;group.entryPrice=position.entryPrice;group.positionVersion=position.updateTime;save(group);
  }
  async function validateMove(group, params) {
    const [position,info,markData]=await Promise.all([positionFor(group.symbol),client.exchangeInfo(),client.markPrice(group.symbol)]);
    if (!samePosition(group, position) || String(group.positionVersion)!==String(position.updateTime)) {
      // Never resume a canceled replacement on a different position.
      if(group.change?.phase==='PLANNED'){
        if(!group.gridRebase||group.gridRebase.done)group.change.phase='FAILED';
        throw Error('La posición cambió tras la cancelación. Revisá la protección.');
      }
      await refreshForEdit(group,position);
    }
    const contract = info.symbols.find(s => s.symbol === group.symbol && s.status === 'TRADING');
    const filter = contract?.filters.find(f => f.filterType === 'PRICE_FILTER');
    if (!filter) throw Error('Faltan reglas de precio.');
    const price = decimal(params.triggerPrice), tick = decimal(filter.tickSize);
    if (!price || !tick || price % tick || price < decimal(filter.minPrice) || (decimal(filter.maxPrice) && price > decimal(filter.maxPrice))) throw Error('Nivel fuera del rango o paso permitido por Binance.');
    const mark = decimal(markData.markPrice);
    const above = (params.type === 'STOP_MARKET') === (group.direction === 'SHORT');
    if (!mark || (above ? price <= mark : price >= mark)) throw Error('El nuevo nivel ya está alcanzado por el precio de marca.');
  }
  async function advanceMove(group) {
    const change = group.change;
    if (!change || ['CONFIRMED', 'FAILED'].includes(change.phase)) return;
    const old = group.legs.find(l => l.params.clientAlgoId === change.oldId);
    if (!old) throw Error('No se encuentra la protección anterior.');
    const current = await positionFor(group.symbol);
    if (!current || (Number(current.quantity) > 0 ? 'LONG' : 'SHORT') !== group.direction) {
      if (['SENDING', 'UNKNOWN', 'VERIFY'].includes(change.phase)) {
        const result = await client.signed('/fapi/v1/algoOrder', { clientAlgoId: change.params.clientAlgoId });
        if (result.clientAlgoId !== change.params.clientAlgoId || result.symbol !== group.symbol || typeof result.algoStatus !== 'string') throw Error('Protección nueva pendiente de verificar para limpiar.');
        group.legs.push({ kind: change.kind, params: change.params, status: result.algoStatus });
      }
      change.phase = 'FAILED'; change.error = 'La posición finalizó; no se recrea la protección.'; save(group);
      return;
    }
    if (change.phase === 'CANCELING') {
      await query(group, old);
      if (old.status !== 'CANCELED') {
        if(old.status==='NEW'){
          change.firstStillOpen ??= Date.now();
          if(Date.now()-change.firstStillOpen>=60000){
            change.phase='FAILED';change.error='La orden anterior sigue activa. No se envió un reemplazo.';
          }
          save(group);
        }
        if (DONE.has(old.status)) { change.phase = 'FAILED'; change.error = 'La orden anterior finalizó; no se crea otra.'; save(group); }
        throw Error('Cancelación anterior sin confirmar. No se envía otra protección.');
      }
      change.phase = 'PLANNED'; save(group);
    }
    if (change.phase === 'PLANNED') {
      // Revalidate after cancellation; never resurrect a closed or changed position.
      try { await validateMove(group, change.params); }
      catch (error) {
        if(/^(Nivel fuera del rango|El nuevo nivel ya está alcanzado)/.test(error.message))change.phase='FAILED';
        change.error = 'Nivel anterior cancelado. ' + error.message; save(group); throw Error(change.error); }
      change.phase = 'SENDING'; change.submittedAt=Date.now(); save(group);
      try {
        const result = await client.signed('/fapi/v1/algoOrder', change.params, 'POST');
        if (result.clientAlgoId !== change.params.clientAlgoId || result.symbol !== group.symbol || result.algoStatus !== 'NEW') throw Error('Respuesta sin confirmar');
        change.phase = 'VERIFY'; save(group);
      } catch (error) {
        change.phase = error.definitiveRejection ? 'FAILED' : 'UNKNOWN';
        change.error = 'El nivel anterior está cancelado y el nuevo no está confirmado. Revisá la protección.'; save(group);
        throw Error(change.error);
      }
    }
    if (['VERIFY', 'UNKNOWN', 'SENDING'].includes(change.phase)) {
      let result;
      try { result = await client.signed('/fapi/v1/algoOrder', { clientAlgoId: change.params.clientAlgoId }); }
      catch(error) {
        if(error.code!==-2013)throw error;
        const now=Date.now();
        if(!change.absentSince){change.absentSince=now;save(group);throw error;}
        if(now-change.absentSince<60000)throw error;
        const open=await client.signed('/fapi/v1/openAlgoOrders',{symbol:group.symbol});
        if(!Array.isArray(open)||open.some(o=>o.symbol!==group.symbol||typeof o.clientAlgoId!=='string')||open.some(o=>o.clientAlgoId===change.params.clientAlgoId))throw error;
        change.phase='FAILED';change.error='Binance no encuentra el reemplazo y confirma que no está abierto. No se reenvía; revisá el nivel actual.';
        // A user may have restored this protection directly in Binance. Adopt
        // only one verified full-position replacement, never create a duplicate.
        const matches=open.filter(o=>o.clientAlgoId!==old.params.clientAlgoId&&o.algoStatus==='NEW'&&
          (o.orderType||o.type)===old.params.type&&o.side===old.params.side&&o.positionSide==='BOTH'&&
          [true,'true'].includes(o.closePosition)&&['MARK_PRICE','CONTRACT_PRICE'].includes(o.workingType)&&
          /^\d+(\.\d+)?$/.test(String(o.triggerPrice))&&decimal(o.triggerPrice)>0n);
        if(matches.length===1&&samePosition(group,current)){
          const external=matches[0];group.retired=[...(group.retired||[]),{...old}].slice(-100);
          old.params={...old.params,clientAlgoId:external.clientAlgoId,triggerPrice:external.triggerPrice,workingType:external.workingType};old.status='NEW';
          // Keep the user's external price when completing the interrupted rebase.
          const target=group.gridRebase?.targets.find(t=>t.kind===old.kind);if(target)target.price=external.triggerPrice;
          change.error='Protección externa confirmada y sincronizada; no se repite el reemplazo anterior.';
        }
        save(group);return;
      }
      if (result.clientAlgoId !== change.params.clientAlgoId || result.symbol !== group.symbol || decimal(result.triggerPrice) !== decimal(change.params.triggerPrice)) throw Error('El nuevo nivel aún no tiene confirmación verificable.');
      if (result.algoStatus !== 'NEW') {
        if (DONE.has(result.algoStatus)) { change.phase = 'FAILED'; change.error = 'La nueva protección finalizó; revisá la posición.'; save(group); }
        throw Error('La nueva protección no está confirmada como activa.');
      }
      group.retired = [...(group.retired || []), { ...old }].slice(-100);
      old.params = change.params; old.status = 'NEW';
      if(change.fixedTP)Object.assign(group.settings,{tpMode:'PRICE',tpPrice:change.params.triggerPrice});
      change.phase = 'CONFIRMED'; change.error = ''; group.message = 'Cambio de nivel confirmado por Binance.'; save(group);
    }
  }
  async function move(input) {
    await adoptChartLeg(input);
    const group = active(input.symbol);
    if (!group || !['SL', 'TP'].includes(input.kind)) throw Error('Protección no disponible.');
    if (group.change && !['CONFIRMED', 'FAILED'].includes(group.change.phase)) throw Error('Hay un cambio de nivel pendiente de verificar.');
    const old = group.legs.find(l => l.kind === input.kind);
    if (!old || old.params.clientAlgoId !== input.clientAlgoId) throw Error('El nivel cambió desde la última consulta. Actualizá el gráfico.');
    if(input.expectedTriggerPrice!==undefined&&decimal(old.params.triggerPrice)!==decimal(input.expectedTriggerPrice))throw Error('El precio anterior cambió; revisá nuevamente.');
    await query(group, old);
    if(input.expectedTriggerPrice!==undefined&&decimal(old.params.triggerPrice)!==decimal(input.expectedTriggerPrice))throw Error('El precio cambió en Binance; usá el nivel actualizado.');
    if (old.status !== 'NEW' && !(old.status === 'CANCELED' && group.change?.phase === 'FAILED')) throw Error('La protección no está activa para moverla.');
    const params = { ...old.params, triggerPrice: format(decimal(input.price)), clientAlgoId: 'fs-' + randomUUID().replace(/-/g, '') };
    await validateMove(group, params);
    group.change = { oldId: old.params.clientAlgoId, oldPrice: old.params.triggerPrice, kind: old.kind, params, fixedTP:old.kind==='TP'&&input.fixedTP===true,
      phase: old.status === 'CANCELED' ? 'PLANNED' : 'CANCELING', error: '' }; save(group);
    if (old.status === 'NEW') {
      old.status = 'CANCELING'; save(group);
      try {
        const result = await client.signed('/fapi/v1/algoOrder', { clientAlgoId: old.params.clientAlgoId }, 'DELETE');
        if (String(result.code) !== '200' || result.clientAlgoId !== old.params.clientAlgoId) throw Error('Cancelación no confirmada');
      } catch (error) {
        if (error.definitiveRejection) { old.status = 'NEW'; group.change.phase = 'FAILED'; group.change.error = 'Binance rechazó la cancelación. El nivel anterior sigue registrado.'; save(group); }
        throw Error('Cambio pendiente: no se confirmó la cancelación anterior.');
      }
    }
    await advanceMove(group);
    return group;
  }
  async function install(symbol, settings) {
    validateProtection(settings);
    if (active(symbol)) throw Error('Este par ya tiene un ciclo de protección. Usá Completar protecciones pendientes.');
    // Independent reads overlap; every validation still completes before any POST.
    const [mode, existing, position, info] = await Promise.all([
      client.signed('/fapi/v1/positionSide/dual'), client.signed('/fapi/v1/openAlgoOrders', { symbol }),
      positionFor(symbol), client.exchangeInfo()
    ]);
    if (mode.dualSidePosition !== false) throw Error('La protección requiere One-way.');
    if (!Array.isArray(existing) || existing.length) throw Error('Ya hay órdenes condicionales en el par; no se reemplazan automáticamente.');
    if (!position) throw Error('No hay posición para proteger.');
    const contract = info.symbols.find(s => s.symbol === symbol && s.status === 'TRADING' && s.quoteAsset === 'USDT' && s.contractType === 'PERPETUAL');
    if (!contract) throw Error('Contrato no disponible.');
    const group = buildProtection(position, settings, contract);
    save(group);
    try { return await sendPlanned(group); }
    catch (error) { group.message = error.message; save(group); throw error; }
  }
  async function configureLeg(input) {
    if(!['TP','SL'].includes(input.kind)||typeof input.enabled!=='boolean')throw Error('Configuración de protección inválida.');
    const position=await positionFor(input.symbol);
    if(!position||!input.expectedPosition||['quantity','entryPrice','updateTime'].some(k=>String(position[k])!==String(input.expectedPosition[k])))throw Error('La posición cambió; abrí nuevamente Configurar.');
    let group=active(input.symbol);
    if(group)await refreshForEdit(group,position);
    const prior=group?.legs.find(l=>l.kind===input.kind&&!DONE.has(l.status));
    if(prior){
      if(prior.params.clientAlgoId!==input.clientAlgoId)throw Error('La orden cambió; abrí nuevamente Configurar.');
      if(input.enabled)return move({...input,fixedTP:input.kind==='TP'&&input.percent===undefined});
      group=await cancelLeg(input);
      group.retired=[...(group.retired||[]),...group.legs.filter(l=>l.params.clientAlgoId===input.clientAlgoId)].slice(-100);
      group.legs=group.legs.filter(l=>l.params.clientAlgoId!==input.clientAlgoId);
      group.settings[input.kind==='TP'?'tpEnabled':'slEnabled']=false;save(group);
      return {...group,change:{phase:'CONFIRMED'}};
    }
    if(input.clientAlgoId)throw Error('La orden ya no está activa; abrí nuevamente Configurar.');
    if(!input.enabled)return {change:{phase:'CONFIRMED'}};
    const [mode,remote,info]=await Promise.all([client.signed('/fapi/v1/positionSide/dual'),client.signed('/fapi/v1/openAlgoOrders',{symbol:input.symbol}),client.exchangeInfo()]);
    if(mode.dualSidePosition!==false||!Array.isArray(remote))throw Error('No se pudieron verificar las protecciones.');
    if(remote.some(o=>input.kind==='TP'?/TAKE_PROFIT/.test(o.orderType||o.type):/^STOP/.test(o.orderType||o.type)))throw Error('Ya existe esa protección en Binance; actualizá antes de agregar otra.');
    const contract=info.symbols.find(s=>s.symbol===input.symbol&&s.status==='TRADING'&&s.quoteAsset==='USDT'&&s.contractType==='PERPETUAL');
    if(!contract)throw Error('Contrato no disponible.');
    if(!group)group=buildProtection(position,{tpEnabled:false,slEnabled:false,tpPercent:'1',slPercent:'3'},contract);
    for(const leg of group.legs)await query(group,leg);
    if(group.legs.some(l=>!DONE.has(l.status)&&l.status!=='NEW'))throw Error('Hay una protección pendiente de confirmar.');
    const price=input.percent===undefined?format(decimal(input.price)):buildProtection(position,{tpEnabled:input.kind==='TP',slEnabled:input.kind==='SL',tpPercent:input.percent,slPercent:input.percent},contract).legs[0].params.triggerPrice;
    const params={algoType:'CONDITIONAL',symbol:input.symbol,side:group.direction==='LONG'?'SELL':'BUY',positionSide:'BOTH',type:input.kind==='TP'?'TAKE_PROFIT_MARKET':'STOP_MARKET',triggerPrice:price,workingType:'MARK_PRICE',closePosition:'true',clientAlgoId:'fs-'+randomUUID().replace(/-/g,'')};
    await validateMove(group,params);
    group.retired=[...(group.retired||[]),...group.legs.filter(l=>DONE.has(l.status))].slice(-100);
    group.legs=group.legs.filter(l=>!DONE.has(l.status));
    group.legs.push({kind:input.kind,params,status:'PLANNED'});
    group.settings[input.kind==='TP'?'tpEnabled':'slEnabled']=true;
    const distance=decimal(price)>decimal(position.entryPrice)?decimal(price)-decimal(position.entryPrice):decimal(position.entryPrice)-decimal(price);
    group.settings[input.kind==='TP'?'tpPercent':'slPercent']=format(distance*100n*SCALE/decimal(position.entryPrice));
    if(input.kind==='TP'&&input.percent===undefined)Object.assign(group.settings,{tpMode:'PRICE',tpPrice:price});
    else if(input.kind==='TP'){delete group.settings.tpMode;delete group.settings.tpPrice;}
    save(group);
    await sendPlanned(group);return {...group,change:{phase:'CONFIRMED'}};
  }
  async function trailingSettings(input,position) {
    const valid=input.enabled?validateTrailing(input):{};
    const settings=input.enabled?{activationPercent:valid.activationPercent??valid.tpPercent,callbackPercent:valid.callbackPercent}:{};
    let group=active(input.symbol);
    if(!group){
      const contract=(await client.exchangeInfo()).symbols.find(s=>s.symbol===input.symbol&&s.status==='TRADING');
      if(!contract)throw Error('Contrato no disponible.');
      group=buildProtection(position,{tpEnabled:false,slEnabled:false,tpPercent:'1',slPercent:'3'},contract);
    }
    // Stopping the local watcher does not replace any exchange order.
    if(input.enabled)await refreshForEdit(group,position);
    else if(group.direction!==(Number(position.quantity)>0?'LONG':'SHORT'))throw Error('La posición cambió de lado.');
    group.settings={...group.settings,trailing:input.enabled,...settings};save(group);return group;
  }
  async function cancelLeg(input) {
    await adoptChartLeg(input);
    const group=active(input.symbol);
    if(!group || group.change&&!['CONFIRMED','FAILED'].includes(group.change.phase))throw Error('Hay un cambio de protección pendiente.');
    const leg=group.legs.find(l=>l.params.clientAlgoId===input.clientAlgoId&&l.kind===input.kind);
    if(!leg)throw Error('La protección no pertenece a este ciclo.');
    const position=await positionFor(input.symbol);
    if(!position || !input.expectedPosition || ['quantity','entryPrice','updateTime'].some(k=>String(position[k])!==String(input.expectedPosition[k])))throw Error('La posición cambió antes de cancelar.');
    await query(group,leg);
    if(leg.status!=='NEW')throw Error('La protección ya no está pendiente.');
    leg.status='CANCELING';save(group);
    try {
      const result=await client.signed('/fapi/v1/algoOrder',{clientAlgoId:leg.params.clientAlgoId},'DELETE');
      if(String(result.code)!=='200'||result.clientAlgoId!==leg.params.clientAlgoId)throw Error('Cancelación pendiente de verificar.');
      leg.status='CANCELED';leg.userCanceled=true;save(group);return group;
    } catch(error) { if(error.definitiveRejection){leg.status='NEW';save(group);}throw error; }
  }
  async function resume(symbol) {
    const group = active(symbol);
    if (!group) throw Error('No hay un ciclo pendiente.');
    if (group.change && !['CONFIRMED', 'FAILED'].includes(group.change.phase)) { await advanceMove(group); return group; }
    for (const leg of group.legs) await query(group, leg);
    return sendPlanned(group);
  }
  // An explicit chart action may target a replacement made in Binance.
  // Adopt only the exact full-position TP/SL the user selected, after checking
  // its live identity and the position. Never restart trailing here.
  async function adoptChartLeg(input) {
    let group=active(input.symbol);
    if(group?.legs.some(l=>l.params.clientAlgoId===input.clientAlgoId))return;
    if(!input.expectedPosition)throw Error('El nivel cambió desde la última consulta. Actualizá el gráfico.');
    if(group?.change&&!['CONFIRMED','FAILED'].includes(group.change.phase))throw Error('Protección pendiente de verificar.');
    const position=await positionFor(input.symbol);
    if(!position||['quantity','entryPrice','updateTime'].some(k=>String(position[k])!==String(input.expectedPosition[k])))throw Error('La posición cambió antes de modificar la protección.');
    const remote=await client.signed('/fapi/v1/openAlgoOrders',{symbol:input.symbol});
    const order=Array.isArray(remote)&&remote.find(o=>o.clientAlgoId===input.clientAlgoId);
    const type=input.kind==='TP'?'TAKE_PROFIT_MARKET':input.kind==='SL'?'STOP_MARKET':null;
    if(!type||!order||order.symbol!==input.symbol||order.algoStatus!=='NEW'||(order.orderType||order.type)!==type||![true,'true'].includes(order.closePosition)||order.positionSide!=='BOTH'||order.side!==(Number(position.quantity)>0?'SELL':'BUY'))throw Error('La protección seleccionada ya no corresponde a la posición.');
    if(input.expectedTriggerPrice!==undefined&&decimal(order.triggerPrice)!==decimal(input.expectedTriggerPrice))throw Error('El precio anterior cambió; revisá nuevamente.');
    if(!group){const contract=(await client.exchangeInfo()).symbols.find(c=>c.symbol===input.symbol);if(!contract)throw Error('Contrato no disponible.');group=buildProtection(position,{tpEnabled:false,slEnabled:false},contract);}
    const previous=group.legs.find(l=>l.kind===input.kind);
    if(previous){await query(group,previous);if(!DONE.has(previous.status))throw Error('La protección anterior sigue activa; no se sustituye su registro.');}
    const leg={kind:input.kind,status:'NEW',params:{clientAlgoId:order.clientAlgoId,symbol:input.symbol,algoType:'CONDITIONAL',side:order.side,positionSide:'BOTH',type,triggerPrice:order.triggerPrice,workingType:order.workingType||'MARK_PRICE',closePosition:'true'}};
    group.legs=group.legs.filter(l=>l.kind!==input.kind).concat(leg);
    group.settings={...group.settings,[input.kind==='TP'?'tpEnabled':'slEnabled']:true,...(input.kind==='TP'?{tpMode:'PRICE',tpPrice:order.triggerPrice}:{slPercent:String(Math.abs(Number(order.triggerPrice)/Number(position.entryPrice)-1)*100)})};
    group.quantity=position.quantity;group.entryPrice=position.entryPrice;group.positionVersion=position.updateTime;
    group.direction=Number(position.quantity)>0?'LONG':'SHORT';
    save(group);
  }
  async function adoptCanceledReplacements(group,position) {
    const canceled=group.legs.filter(l=>l.status==='CANCELED');
    const stable=p=>samePosition(group,p)&&String(group.positionVersion??'')===String(p?.updateTime??'');
    if(!canceled.length||!stable(position)||group.change&&!['CONFIRMED','FAILED'].includes(group.change.phase))return;
    const open=await client.signed('/fapi/v1/openAlgoOrders',{symbol:group.symbol});
    if(!Array.isArray(open)||open.some(o=>o.symbol!==group.symbol||typeof o.clientAlgoId!=='string')||new Set(open.map(o=>o.clientAlgoId)).size!==open.length)throw Error('No se pudo verificar el reemplazo externo de la protección.');
    const replacements=canceled.map(leg=>({leg,matches:open.filter(o=>o.clientAlgoId!==leg.params.clientAlgoId&&o.algoStatus==='NEW'&&
      (o.orderType||o.type)===leg.params.type&&o.side===leg.params.side&&o.positionSide==='BOTH'&&
      [true,'true'].includes(o.closePosition)&&['MARK_PRICE','CONTRACT_PRICE'].includes(o.workingType)&&
      /^\d+(\.\d+)?$/.test(String(o.triggerPrice))&&decimal(o.triggerPrice)>0n)})).filter(r=>r.matches.length===1);
    if(!replacements.length||!stable(await positionFor(group.symbol)))return;
    for(const {leg,matches:[external]} of replacements){
      group.retired=[...(group.retired||[]),structuredClone(leg)].slice(-100);
      leg.params={...leg.params,clientAlgoId:external.clientAlgoId,triggerPrice:external.triggerPrice,workingType:external.workingType};
      leg.status='NEW';leg.actualOrderId=external.actualOrderId||null;
      const target=group.gridRebase?.targets.find(t=>t.kind===leg.kind);if(target)target.price=external.triggerPrice;
      if(group.change?.kind===leg.kind)group.change.error='Reemplazo externo verificado y sincronizado; no se reenvía la protección anterior.';
    }
    save(group);
  }
  async function reconcileMissingFlat(group) {
    // A missing historical algo must not prevent checking current exposure.
    // Never infer that an UNKNOWN order was filled, rejected or canceled.
    const first=await client.snapshot();
    if(!Array.isArray(first?.positions))throw Error('No se pudo comprobar la posición actual.');
    if(first.positions.some(p=>p.symbol===group.symbol&&Number(p.quantity)!==0))return false;
    const ambiguous=group.legs.filter(l=>['SENDING','UNKNOWN','CANCELING'].includes(l.status));
    const changed=group.change&&!['CONFIRMED','FAILED'].includes(group.change.phase);
    const legacyReplacement=(changed&&!group.change.submittedAt)||((group.retired?.length||0)>0&&ambiguous.some(l=>!l.submittedAt));
    if(legacyReplacement&&!group.flatObservedAt){group.flatObservedAt=Date.now();save(group);}
    const lastDispatch=Math.max(Number(group.createdAt)||Date.now(),...ambiguous.map(l=>Number(l.submittedAt)||0),changed?Number(group.change.submittedAt)||0:0,legacyReplacement?group.flatObservedAt:0);
    if(Date.now()-lastDispatch<60000)throw Error('El par está sin posición; verificando que no quede un envío reciente de protección. Se revisa automáticamente, sin reenviar.');
    const [normal,conditional]=await Promise.all([
      client.signed('/fapi/v1/openOrders',{symbol:group.symbol}),
      client.signed('/fapi/v1/openAlgoOrders',{symbol:group.symbol})
    ]);
    if(!Array.isArray(normal)||!Array.isArray(conditional))throw Error('La consulta de órdenes no está completa; se conserva el registro.');
    if(normal.length||conditional.length)throw Error('Binance todavía informa órdenes abiertas en '+group.symbol+'; no se archiva el ciclo como vacío.');
    const final=await client.snapshot();
    if(!Array.isArray(final?.positions))throw Error('No se pudo reconfirmar la posición actual.');
    if(final.positions.some(p=>p.symbol===group.symbol&&Number(p.quantity)!==0))throw Error('La posición cambió durante la comprobación; se conserva el ciclo.');
    group.closed=true;group.resolution='RECONCILED_FLAT';group.resolvedAt=Date.now();group.historicalOutcome='UNKNOWN';
    group.message='Ciclo archivado: Binance confirmó el par sin posición ni órdenes normales/condicionales. No se recrean protecciones; resultado histórico desconocido.';
    save(group);return true;
  }
  async function monitor(symbol,shouldYield=()=>false) {
    const warnings = [];
    for (const group of list().filter(g => !g.closed&&(!symbol||g.symbol===symbol))) {
      if(shouldYield())break;
      try {
        const recoverPlanned = group.legs.some(l => l.status === 'PLANNED') && group.legs.every(l => ['PLANNED', 'NEW'].includes(l.status));
        if (group.change && !['CONFIRMED', 'FAILED'].includes(group.change.phase)) await advanceMove(group);
        for (const leg of group.legs) await query(group, leg);
        const position = await positionFor(group.symbol);
        if (!position || (Number(position.quantity) > 0 ? 'LONG' : 'SHORT') !== group.direction) {
          await cleanup(group);
        } else {
          if (!group.tickSize) {
            const contract = (await client.exchangeInfo()).symbols.find(s => s.symbol === group.symbol);
            group.tickSize = contract?.filters.find(f => f.filterType === 'PRICE_FILTER')?.tickSize;
          }
          // Recover only never-dispatched legs. Unknown/rejected/canceled legs
          // remain reviewable, and a new position cycle must not inherit them.
          if (recoverPlanned && samePosition(group, position) && (!group.positionVersion || String(group.positionVersion) === String(position.updateTime)) &&
              (!group.change || ['CONFIRMED', 'FAILED'].includes(group.change.phase)) &&
              group.legs.some(l => l.status === 'PLANNED') && group.legs.every(l => ['PLANNED', 'NEW'].includes(l.status))) await sendPlanned(group);
          await adoptCanceledReplacements(group,position);
          group.message = !samePosition(group, position) ? 'La posición cambió; revisá los niveles antes de continuar.' :
            group.legs.every(l => l.status === 'NEW') ? (group.settings.trailing ? 'TP y SL activos; trailing gestionado por Electron.' : 'TP y SL activos.') : 'Protección incompleta o en ejecución: revisá el estado.';
          save(group);
          if (!group.legs.every(l => l.status === 'NEW') || !samePosition(group, position)) warnings.push(group.symbol + ': ' + group.message);
        }
      } catch (error) {
        if(error.code===-2013){
          try{if(await reconcileMissingFlat(group))continue;}catch(verificationError){error=verificationError;}
        }
        group.message=error.message;save(group);warnings.push(group.symbol+': '+error.message);
      }
    }
    return warnings;
  }
  async function adoptResize({symbol,groupId,previous,position,orderId},addition=false) {
    const group=active(symbol);
    if(!group||group.id!==groupId)throw Object.assign(Error('Cambió la protección durante la reducción.'),{reviewRequired:true});
    const fresh=await positionFor(symbol);
    if(!fresh||['quantity','entryPrice','updateTime'].some(k=>String(fresh[k])!==String(position[k])))throw Object.assign(Error('La posición cambió después de reducir.'),{reviewRequired:true});
    if(group[addition?'lastAdditionId':'lastReductionId']===orderId)return group;
    if(!samePosition(group,previous)||String(group.positionVersion)!==String(previous.updateTime))throw Object.assign(Error('La protección no coincide con la posición anterior.'),{reviewRequired:true});
    for(const leg of group.legs){await query(group,leg);if(leg.status!=='NEW'&&leg.status!=='CANCELED')throw Object.assign(Error('Protección modificada o ejecutada durante reducción.'),{reviewRequired:true});}
    group.quantity=position.quantity;group.entryPrice=position.entryPrice;group.positionVersion=position.updateTime;group[addition?'lastAdditionId':'lastReductionId']=orderId;
    group.message=addition?'Aporte confirmado. TP/SL conservan sus precios y cubren la posición ampliada.':'Reducción confirmada. TP/SL conservan sus precios y cubren la posición restante.';save(group);return group;
  }
  async function rebaseGrid({symbol,groupId,previous,position,fillId,settings}) {
    let group=active(symbol);
    if(!group||group.id!==groupId)throw Error('Cambió el ciclo de protección del grid.');
    const fresh=await positionFor(symbol);
    if(!fresh||['quantity','entryPrice','updateTime'].some(k=>String(fresh[k])!==String(position[k])))throw Error('La posición cambió antes de ajustar TP/SL.');
    if(group.gridRebase?.fillId!==fillId){
      if(!samePosition(group,previous)||String(group.positionVersion)!==String(previous.updateTime))throw Error('Identidad de protección modificada fuera del grid.');
      const contract=(await client.exchangeInfo()).symbols.find(c=>c.symbol===symbol);
      const planned=buildProtection(position,settings||group.settings,contract);
      group.settings=planned.settings;
      group.gridRebase={fillId,targets:planned.legs.map(l=>({kind:l.kind,price:l.params.triggerPrice})),done:false};
      group.quantity=position.quantity;group.entryPrice=position.entryPrice;group.positionVersion=position.updateTime;save(group);
    }
    if(group.change&&!['CONFIRMED','FAILED'].includes(group.change.phase))await advanceMove(group);
    for(const target of group.gridRebase.targets){
      group=active(symbol);
      const leg=group.legs.find(l=>l.kind===target.kind);
      if(leg.status==='NEW'&&decimal(leg.params.triggerPrice)===decimal(target.price))continue;
      await move({symbol,kind:target.kind,clientAlgoId:leg.params.clientAlgoId,price:target.price});
    }
    group=active(symbol);group.gridRebase.done=true;save(group);return group;
  }
  return { list, active, install, resume, monitor, move, cancelLeg, configureLeg, trailingSettings, rebaseGrid, adoptReduction:input=>adoptResize(input), adoptAddition:input=>adoptResize(input,true),
    owns: order => list().some(g => g.legs.some(l => l.params.clientAlgoId === order.clientAlgoId) || g.change?.params.clientAlgoId === order.clientAlgoId) };
}
module.exports = { createDemoProtection, buildProtection, validateProtection };
