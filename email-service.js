const DEFAULTS={enabled:false,sender:'',recipient:'',levels:[true,true,true]};
function configuration(value={}){const c={...DEFAULTS,...value};if(typeof c.enabled!=='boolean'||!Array.isArray(c.levels)||c.levels.length!==3||c.levels.some(v=>typeof v!=='boolean'))throw Error('Opciones de email inválidas.');for(const key of ['sender','recipient']){c[key]=String(c[key]||'').trim();if(c[key]&&!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(c[key]))throw Error('Dirección de email inválida.');}if(c.enabled&&(!c.sender||!c.recipient))throw Error('Completá remitente Gmail y destinatario.');return Object.fromEntries(Object.keys(DEFAULTS).map(k=>[k,c[k]]));}
function createEmail({store,safeStorage,transport=options=>require('nodemailer').createTransport(options),now=Date.now}){
 let saved=store.get('state',{}),config=configuration(saved.config),history=(saved.history||[]).map(r=>r.status==='ENVIANDO'?{...r,status:'SIN CONFIRMACIÓN'}:r),queue=[],running=false,generation=0;const born=now();
 const state=()=>({config,hasPassword:!!saved.password,history:history.slice(0,30),pending:queue.length});
 const persist=()=>store.set('state',{...saved,config,history});
 const password=()=>{try{return safeStorage.decryptString(Buffer.from(saved.password,'base64'));}catch{throw Error('Volvé a ingresar la contraseña de aplicación Gmail en esta PC.');}};
 const client=(c,secret)=>transport({host:'smtp.gmail.com',port:465,secure:true,auth:{user:c.sender,pass:secret},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});
 const credential=(input)=>{const secret=input.password?String(input.password).replace(/\s/g,''):saved.password?password():'';if(secret&&!/^[a-zA-Z0-9]{16}$/.test(secret))throw Error('Usá la contraseña de aplicación de Gmail de 16 caracteres, no tu contraseña habitual.');return secret;};
 async function verify(input={}){const c=configuration(input.config||config),secret=credential(input);if(!c.sender||!secret)throw Error('Completá remitente y contraseña de aplicación.');const mail=client(c,secret);try{await mail.verify();return {ok:true};}catch{throw Error('Gmail no pudo verificar la conexión. Revisá Internet, remitente y contraseña de aplicación.');}finally{mail.close?.();}}
 function save(input){const c=configuration(input.config),secret=credential(input);if(c.enabled&&!secret)throw Error('Falta la contraseña de aplicación Gmail.');if(secret&&!safeStorage.isEncryptionAvailable())throw Error('No se puede proteger la contraseña en Windows.');const next={...saved,config:c,history,...(secret?{password:safeStorage.encryptString(secret).toString('base64')}:{})};store.set('state',next);saved=next;config=c;generation++;queue=[];return state();}
 function record(e,status){history=[{id:e.id,symbol:e.symbol,time:now(),eventAt:e.time,delayMs:now()-e.time,status},...history.filter(r=>r.id!==e.id)].slice(0,2000);persist();}
 async function drain(){if(running)return;running=true;try{while(queue.length){const e=queue.shift(),epoch=generation;if(!config.enabled||!config.levels[e.level-1]||now()-e.time>120000){record(e,'OMITIDO: aviso vencido o desactivado');continue;}record(e,'ENVIANDO');let mail;try{mail=client(config,password());await mail.sendMail({from:config.sender,to:config.recipient,subject:`FuturaSignals · ${e.symbol} · Volatilidad nivel ${e.level}`,text:`Alta volatilidad · Nivel ${e.level}\nPar: ${e.symbol}\nVariación: ${Number(e.change).toFixed(2)}%\nVentana: ${e.windowMinutes} minutos\n${new Date(e.time).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}\nAviso informativo; no confirma una orden.`});record(e,'ACEPTADO POR GMAIL');}catch{record(e,'SIN CONFIRMACIÓN: revisá Gmail; no se reenvía automáticamente');}finally{mail?.close?.();}if(epoch!==generation)break;}}catch{queue=[];}finally{running=false;}}
 function publish(e){if(!config.enabled||!e||e.kind!=='VOLATILITY'||!Number.isFinite(e.time)||e.time<born||e.time>now()+5000||now()-e.time>120000||typeof e.id!=='string'||e.id.length>220||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(e.symbol)||!Number.isFinite(e.change)||!(e.windowMinutes>0)||![1,2,3].includes(e.level)||!config.levels[e.level-1]||history.some(r=>r.id===e.id)||queue.some(r=>r.id===e.id))return false;if(queue.length>=100){record(e,'OMITIDO: cola de email llena');return false;}queue.push({...e});setImmediate(()=>void drain());return true;}
 async function radar(e){
  if(!config.enabled||!saved.password)return 'Gmail desactivado';
  if(history.some(r=>r.id===e.id))return 'Ya procesado';
  if(now()-e.time>120000)return 'Aviso vencido';
  const format=t=>new Date(t).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'});
  const text=[e.title,e.at?'Fecha prevista (Argentina) · '+format(e.at):'',e.restricted?'Restricciones desde '+format(e.restricted):'',e.leverage?'Apalancamiento anunciado · '+e.leverage+'x':'',e.url||''].filter(Boolean).join('\n');
  const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  record(e,'ENVIANDO');
  let mail;
  try{
   mail=client(config,password());
   await mail.sendMail({from:config.sender,to:config.recipient,subject:'FuturaSignals · RADAR · '+e.title,text,html:'<div style="background:#10213a;color:#eef3f8;padding:24px;font:16px Arial"><b style="color:#4abaff">FuturaSignals · RADAR</b><p>'+escaped.replaceAll('\n','<br>')+'</p></div>'});
   record(e,'ACEPTADO POR GMAIL');return 'Aceptado por Gmail';
  }catch{record(e,'SIN CONFIRMACIÓN');return 'Sin confirmación de Gmail';}finally{mail?.close?.();}
 }
 return {state,save,verify,publish,radar,dispose(){generation++;queue=[];}};
}
module.exports={configuration,createEmail};
