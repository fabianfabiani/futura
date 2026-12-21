const crypto=require('node:crypto');
// Categories verified against Binance's public announcement directory, 2026-11-19.
const CATEGORIES=[['48','Nuevos listados'],['49','Noticias de Binance'],['93','Actividades y promociones'],['51','Actualizaciones API'],['157','Mantenimiento'],['128','Airdrops'],['161','Retiro de pares']].map(([id,name])=>({id,name}));
const OFFICIAL='https://www.binance.com/en/support/announcement';
function parseAnnouncement(message){
 if(Buffer.byteLength(String(message))>1024*1024)throw Error('Anuncio demasiado grande.');const outer=JSON.parse(String(message));if(outer.type!=='DATA'||outer.topic!=='com_announcement_en')return null;const p=typeof outer.data==='string'?JSON.parse(outer.data):outer.data;
 if(!p||typeof p.title!=='string'||typeof p.body!=='string'||!Number.isSafeInteger(p.publishDate)||p.publishDate<=0)return null;
 if(!Number.isSafeInteger(p.catalogId)||p.catalogId<0||typeof p.catalogName!=='string')return null;
 const body=p.body.slice(0,30000),title=p.title.slice(0,500),identity=[p.catalogId,p.publishDate,title].join('|');
 const id=crypto.createHash('sha256').update(identity).digest('hex'),revision=crypto.createHash('sha256').update(body).digest('hex');
 const match=body.match(/https:\/\/www\.binance\.com\/[a-z-]+\/support\/announcement\/detail\/[a-f0-9]+/i);
 return {id,revision,title,body,catalogId:p.catalogId,source:'Binance Futures',language:'en',date:p.publishDate,publishDate:p.publishDate,effectiveDate:null,type:String(p.catalogName||'Futures').slice(0,100),symbols:[...new Set((title+' '+body).match(/\b[A-Z0-9]{2,30}USDT\b/g)||[])].slice(0,100),url:match?.[0]||OFFICIAL,directLink:!!match};
}
function createAnnouncements({credentials,Socket,store,now=Date.now}){
 let socket=null,timer=null,ping=null,renew=null,enabled=false,generation=0,status='Desactivado',lastUpdate=0;
 const diagnostics={received:0,duplicates:0,invalid:0,lastReceived:0};let preferences={visible:false,voice:false,categories:{}};let items=store.get('announcements',[]),reference=store.get('announcementReference',0);const listeners=new Set();
 const state=()=>({status,lastUpdate,items,diagnostics:{...diagnostics,hidden:items.filter(r=>preferences.categories?.[r.catalogId]?.show===false).length},categories:[...new Map([...items.map(r=>[String(r.catalogId),{id:String(r.catalogId),name:r.type}]),...CATEGORIES.map(c=>[c.id,c])]).values()].filter(r=>r.id!=='undefined'),limitation:'Fuente oficial en vivo. No recupera anuncios perdidos durante desconexiones. La fecha efectiva se consulta en el original.'});
 function stop(){generation++;clearTimeout(timer);clearTimeout(renew);clearInterval(ping);const old=socket;socket=null;old?.close();}
 function connect(){if(!enabled)return;stop();const epoch=generation;try{const {apiKey,secret}=credentials();if(!apiKey||!secret)throw Error('No hay conexión autenticada disponible para anuncios.');reference=now();store.set('announcementReference',reference);
  const params={random:crypto.randomBytes(12).toString('hex'),topic:'com_announcement_en',recvWindow:30000,timestamp:now()};const query=Object.keys(params).sort().map(k=>k+'='+encodeURIComponent(params[k])).join('&'),signature=crypto.createHmac('sha256',secret).update(query).digest('hex');
  status='Conectando a anuncios oficiales';socket=new Socket('wss://api.binance.com/sapi/wss?'+query+'&signature='+signature,{headers:{'X-MBX-APIKEY':apiKey},maxPayload:1024*1024,handshakeTimeout:15000});const current=socket;
  current.on('open',()=>{if(epoch!==generation)return;status='Conectado · anuncios oficiales';ping=setInterval(()=>{if(current.readyState===1)current.ping();},30000);renew=setTimeout(connect,23*3600000);});
  current.on('message',raw=>{if(epoch!==generation)return;try{const packet=JSON.parse(String(raw));if(packet.type!=='DATA'){if(packet.type==='ERROR'||packet.code&&packet.code!=='00000000')status='El servidor rechazó la suscripción de anuncios';return;}diagnostics.received++;diagnostics.lastReceived=now();const item=parseAnnouncement(raw);if(!item){diagnostics.invalid++;return;}lastUpdate=now();const previous=items.find(r=>r.id===item.id);if(previous?.revision===item.revision){diagnostics.duplicates++;return;}const fresh=!previous&&item.date>reference;const next={...item,seen:previous?.seen||false,updated:!!previous,receivedAt:now()};items=[next,...items.filter(r=>r.id!==item.id)].slice(0,200);store.set('announcements',items);for(const listener of listeners)listener({item:next,fresh});}catch{diagnostics.invalid++;status='No se pudo verificar un anuncio recibido';}});
  current.on('error',()=>{if(epoch===generation)status='Anuncios sin conexión. Revisá conectividad y acceso API; las operaciones son independientes.';});
  current.on('close',()=>{if(epoch!==generation)return;clearInterval(ping);clearTimeout(renew);status='Reconectando anuncios';timer=setTimeout(connect,30000);});
 }catch{status='Anuncios no disponibles: falta acceso autenticado. Podés abrir la página oficial.';timer=setTimeout(connect,60000);}}
 return {state,configure(input){preferences=input||{};const next=!!(input?.visible||input?.voice||input?.radar?.enabled);if(next!==enabled){enabled=next;if(enabled)connect();else{stop();status='Desactivado';}}return state();},seen(id){items=items.map(r=>r.id===id?{...r,seen:true}:r);store.set('announcements',items);return state();},subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},dispose(){enabled=false;stop();}};
}
module.exports={OFFICIAL,parseAnnouncement,createAnnouncements};
