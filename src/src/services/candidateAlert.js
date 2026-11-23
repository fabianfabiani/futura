import {canCreateLiveAlert} from './backtestStrategies';
// A promoted profile owns its symbol and retains an immutable research snapshot.
export function candidateAlert(c, sourceId, budget) {
 if(c.signalMode!=='DIRECTIONAL_WINDOW'||!['LONG','SHORT','BOTH'].includes(c.mode))throw Error('Este resultado usa reglas anteriores. Repetí la búsqueda con variación por ventana.');
 if(!canCreateLiveAlert(c))throw Error('Esta estrategia es solo de investigación. Las alertas con Continuación o filtros técnicos todavía no están implementadas.');
 if(!/^[\p{L}\p{N}]{1,40}USDT$/u.test(c.symbol))throw Error('Par inválido.');
 const strategy={entryType:'MARKET',firstPricePercent:0,leverage:Number(c.leverage),marginType:'CROSSED',budget:exclusiveBudget(budget||{unit:c.budgetMode||'USDT',amount:String(c.budget)}),
  grid:Number(c.orders)>1?{count:Number(c.orders)-1,stepPercent:String(c.step),factor:String(c.factor)}:null,
  protection:{tpEnabled:Number(c.tp)>0,tpPercent:String(c.tp),slEnabled:true,slPercent:String(c.sl),...(c.maxHours!==undefined?{maxHours:Number(c.maxHours)}:{}),...(Number(c.trailing)>0?{trailing:true,activationPercent:String(c.trailing),callbackPercent:String(c.callback)}:{})}};
 return {exclusiveSymbol:c.symbol,signalMode:'CLOSED_WINDOW',threshold:Number(c.moveMin),windowMinutes:Number(c.windowMinutes),minPrice:Number(c.minPrice||0),minVolume:Number(c.minVolume||0),whitelist:'',direction:({LONG:'DOWN',SHORT:'UP',BOTH:'BOTH'})[c.mode],strategy,research:{sourceId,config:{...c}},name:'Backtest · '+c.symbol};
}
export const reservedSymbols=profiles=>new Set(profiles.filter(p=>p.exclusiveSymbol).map(p=>p.exclusiveSymbol));
export const routedProfiles=(profiles,symbol)=>{const reserved=reservedSymbols(profiles).has(symbol);return profiles.filter(p=>p.exclusiveSymbol?p.exclusiveSymbol===symbol:!reserved);};

export function exclusiveBudget(value){
 const unit=value?.unit,amount=String(value?.amount??'').trim().replace(',','.');
 if(!['USDT','PERCENT'].includes(unit)||!/^\d+(\.\d{1,18})?$/.test(amount)||!Number.isFinite(Number(amount))||Number(amount)<=0||(unit==='PERCENT'&&Number(amount)>100))throw Error('Presupuesto inválido: usá un importe positivo o un porcentaje mayor que 0 y hasta 100.');
 return {unit,amount};
}
