import {migrateSizing} from './tradeSizing';
export function automaticConfig(settings,profiles){
 const s=migrateSizing(settings);
 if(!s.tpEnabled||!s.slEnabled)throw Error('Activá TP y SL para el automático REAL.');
 return {entryType:s.entryType,firstPricePercent:s.firstPricePercent,maxOpenPositions:s.maxOpenPositions,leverage:s.leverage,marginType:s.marginType,
  budget:{unit:s.sizeUnit==='BALANCE_MARGIN_PERCENT'?'PERCENT':'USDT',amount:String(s.sizeUnit==='BALANCE_MARGIN_PERCENT'?s.walletPercent:s.entryMargin)},
  protection:{tpPercent:String(s.tpPercent),slPercent:String(s.slPercent),...(s.trailingEnabled?{trailing:true,activationPercent:String(s.trailingActivationPercent),callbackPercent:String(s.trailingCallbackPercent)}:{})},
  grid:s.gridEnabled&&s.gridOrders>1?{count:s.gridOrders-1,stepPercent:String(s.gridStepPercent),factor:String(s.gridFactor)}:null,
  profiles:(profiles||[]).filter(p=>p.enabled).map(p=>({id:p.id,name:p.name,enabled:true,threshold:p.threshold,windowMinutes:p.windowMinutes,minPrice:p.minPrice,minVolume:p.minVolume,whitelist:p.whitelist,direction:p.direction||'BOTH'}))};
}
