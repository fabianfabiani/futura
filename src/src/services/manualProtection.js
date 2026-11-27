// Validate only settings used for a new manual entry. Existing-position additions
// keep their own protections and must not depend on an unrelated ticket draft.
export function manualProtectionSettings({tpEnabled,slEnabled,tp,sl,trailing,activation,callback}){
 const fail=(field,message)=>{throw Object.assign(Error(message),{field});};
 const percent=(value,field,label,digits=36)=>{
  let text=String(value??'').trim().replace(',','.');
  if(!text)fail(field,`Completá ${label}${field==='tp'||field==='sl'?' o escribí 0 para desactivarlo':''}. No se envió ninguna orden.`);
  if(text.startsWith('.'))text='0'+text;if(/^\d+\.$/.test(text))text=text.slice(0,-1);
  if(!new RegExp('^\\d+(\\.\\d{1,'+digits+'})?$').test(text)||!(Number(text)>0&&Number(text)<100))fail(field,`${label} debe ser un porcentaje mayor que 0 y menor que 100.`);
  return text;
 };
 slEnabled=!!slEnabled&&String(sl??'').trim()!==''&&Number(String(sl).replace(',','.'))!==0;
 const protection={tpEnabled,slEnabled,tpPercent:tpEnabled?percent(tp,'tp','Take Profit (%)'):'0',slPercent:slEnabled?percent(sl,'sl','Stop Loss (%)'):'0'};
 if(trailing)Object.assign(protection,{trailing:true,activationPercent:activation,callbackPercent:callback});
 return protection;
}
