const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{execFile}=require('node:child_process');
const SOURCES=[{id:'crypto',name:'CriptoNoticias',language:'es',url:'https://www.criptonoticias.com/feed/'},{id:'fed',name:'Reserva Federal',language:'en',url:'https://www.federalreserve.gov/feeds/press_monetary.xml'}];
function allowedLink(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['www.criptonoticias.com','www.federalreserve.gov'].includes(u.hostname);}catch{return false;}}
function createNewsService(fetcher=fetch,voiceFactory=()=>{const {MsEdgeTTS}=require('msedge-tts');return new MsEdgeTTS({connectionTimeoutMs:10000,synthesisTimeoutMs:20000});},translateText=(text,options)=>require('@vitalets/google-translate-api').translate(text,options)){let cache=[],last=0,pending,speaking=false;const translations=new Map();let translationBusy=false;
 return {async translate(text,language='en'){
  if(typeof text!=='string'||!text.trim()||text.length>2000||!['en','es'].includes(language))throw Error('Texto de traducción inválido.');
  if(language==='es')return text;if(translations.has(text))return translations.get(text);
  if(translationBusy)throw Error('Hay una traducción en curso.');translationBusy=true;
  try{const result=await translateText(text,{from:language,to:'es',fetchOptions:{signal:AbortSignal.timeout(15000)}});
   if(!result.text?.trim())throw Error('Traducción vacía');translations.set(text,result.text);if(translations.size>150)translations.delete(translations.keys().next().value);return result.text;
  }catch{throw Error('No se pudo traducir la noticia al español. Se omitió su lectura; revisá Internet.');}finally{translationBusy=false;}
 },async article(url){
 if(!allowedLink(url))throw Error('Enlace no autorizado.');
 const response=await fetcher(url,{signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!response.ok)throw Error('No se pudo obtener el artículo: HTTP '+response.status);
 if(!(response.headers.get('content-type')||'').includes('text/html'))throw Error('Formato de artículo no compatible.');
 let size=0;const chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>2000000)throw Error('Artículo demasiado grande');chunks.push(Buffer.from(chunk));}
 return Buffer.concat(chunks).toString('utf8');
 },async read(){if(pending)return pending;if(Date.now()-last<60000&&cache.length)return cache;
 pending=Promise.all(SOURCES.map(async source=>{try{const response=await fetcher(source.url,{signal:AbortSignal.timeout(8000),redirect:'error'});if(!response.ok)throw Error('HTTP '+response.status);let size=0,chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>1000000)throw Error('RSS demasiado grande');chunks.push(Buffer.from(chunk));}return {...source,xml:Buffer.concat(chunks).toString('utf8'),fetchedAt:Date.now()};}catch(e){return {...source,...cache.find(x=>x.id===source.id),error:String(e.message).slice(0,180)};}})).then(rows=>{cache=rows;last=Date.now();return rows;}).finally(()=>{pending=null;});return pending;},
 async synthesize(text,voice='dalia'){if(!['dalia','windows'].includes(voice))throw Error('Voz no disponible.');if(typeof text!=='string'||!text.trim()||text.length>2000)throw Error('Texto de noticia inválido.');if(speaking)throw Error('La voz está preparando otra noticia.');speaking=true;let dir;
 try{if(voice==='dalia'){
  const tts=voiceFactory();let timer;
  try{return await Promise.race([(async()=>{
    await tts.setMetadata('es-MX-DaliaNeural',require('msedge-tts').OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const escaped=text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
    const {audioStream}=tts.toStream(escaped,{rate:.9});const chunks=[];let size=0;
    for await(const chunk of audioStream){size+=chunk.length;if(size>10000000)throw Error('Audio demasiado grande');chunks.push(Buffer.from(chunk));}
    if(!size)throw Error('Audio vacío');return new Uint8Array(Buffer.concat(chunks));
  })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tiempo de voz agotado')),45000);})]);}
  catch{throw Error('No se pudo generar Dalia. Revisá Internet o elegí Voz de Windows en Noticias y voz.');}
  finally{clearTimeout(timer);tts.close();}
 }
 dir=await fs.mkdtemp(path.join(os.tmpdir(),'futura-news-'));const output=path.join(dir,'voice.wav');
 const script=await fs.readFile(path.join(__dirname,'news-voice.ps1'),'utf8');
 await new Promise((resolve,reject)=>{const child=execFile('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:45000,maxBuffer:16384},error=>error?reject(Error('No se pudo generar la voz de Windows.')):resolve());child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({text,output}));});
 const stat=await fs.stat(output);if(stat.size>10000000)throw Error('Audio demasiado grande');return new Uint8Array(await fs.readFile(output));
 }finally{speaking=false;if(dir){await fs.unlink(path.join(dir,'voice.wav')).catch(()=>{});await fs.rmdir(dir).catch(()=>{});}}}
 };}
module.exports={createNewsService,allowedLink,SOURCES};
