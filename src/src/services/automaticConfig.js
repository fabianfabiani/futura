import {migrateSizing} from './tradeSizing';
export function automaticConfig(settings,profiles,noAutomatic=''){
 const s=migrateSizing(settings);
 return {entryType:s.entryType,firstPricePercent:s.firstPricePercent,maxOpenPositions:s.maxOpenPositions,leverage:s.leverage,marginType:s.marginType,
  budget:{unit:s.sizeUnit==='BALANCE_MARGIN_PERCENT'?'PERCENT':'USDT',amount:String(s.sizeUnit==='BALANCE_MARGIN_PERCENT'?s.walletPercent:s.entryMargin)},
  protection:{tpEnabled:s.tpEnabled,slEnabled:s.slEnabled!==false&&String(s.slPercent??'').trim()!==''&&Number(s.slPercent)!==0,tpPercent:String(s.tpPercent),slPercent:String(s.slPercent),...(s.trailingEnabled?{trailing:true,activationPercent:String(s.trailingActivationPercent),callbackPercent:String(s.trailingCallbackPercent)}:{})},
  grid:s.gridEnabled&&s.gridOrders>1?{count:s.gridOrders-1,stepPercent:String(s.gridStepPercent),factor:String(s.gridFactor),...(s.gridDistanceMultiplier!==undefined&&s.gridDistanceMultiplier!==null&&String(s.gridDistanceMultiplier).trim()!==''?{distanceMultiplier:String(s.gridDistanceMultiplier),initialStepPercent:String(s.gridInitialStepPercent)}:{})}:null,
  noAutomatic:String(noAutomatic).toUpperCase().split(/[\s,;]+/).filter(Boolean),
  reservedSymbols:(profiles||[]).filter(p=>p.exclusiveSymbol).map(p=>p.exclusiveSymbol),
  profiles:(profiles||[]).filter(p=>p.enabled).map(p=>({id:p.id,name:p.name,enabled:true,threshold:p.threshold,windowMinutes:p.windowMinutes,minPrice:p.minPrice,minVolume:p.minVolume,whitelist:p.whitelist,onlyLong:p.onlyLong||'',onlyShort:p.onlyShort||'',direction:p.direction||'BOTH',...(p.exclusiveSymbol?{exclusiveSymbol:p.exclusiveSymbol,signalMode:p.signalMode,strategy:p.strategy}:{})}))};
}
