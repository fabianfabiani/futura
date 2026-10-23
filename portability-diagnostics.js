const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {sameInterface}=require('./trusted-interface');
async function diagnose({app,safeStorage,allowedURL,actualURL,environment,fetcher=fetch}){
 const checks=[{name:'Comunicación interna',ok:true,detail:'La ventana principal responde.'},{name:'Ruta de la interfaz',ok:sameInterface(actualURL,allowedURL),detail:sameInterface(actualURL,allowedURL)?'Archivo de la aplicación reconocido.':'La ruta recibida difiere de la esperada.'}];
 let file;
 try{file=path.join(app.getPath('userData'),'.portability-'+crypto.randomUUID());await fs.writeFile(file,'test',{flag:'wx'});checks.push({name:'Almacenamiento local',ok:(await fs.readFile(file,'utf8'))==='test',detail:'Lectura y escritura verificadas.'});}catch{checks.push({name:'Almacenamiento local',ok:false,detail:'No se pudo escribir o leer en la carpeta de datos.'});}finally{if(file)await fs.unlink(file).catch(()=>{});}
 checks.push({name:'Protección de claves',ok:!!safeStorage?.isEncryptionAvailable?.(),detail:safeStorage?.isEncryptionAvailable?.()?'Cifrado del usuario disponible.':'Cifrado no disponible; no se guardarán claves.'});
 try{const res=await fetcher(environment==='REAL'?'https://fapi.binance.com/fapi/v1/time':'https://demo-fapi.binance.com/fapi/v1/time',{signal:AbortSignal.timeout(5000),redirect:'error'});if(!res.ok)throw Error('HTTP '+res.status);const body=await res.json();if(!Number.isFinite(body.serverTime))throw Error('Respuesta inesperada');checks.push({name:'Red pública Binance',ok:true,detail:'Servidor de hora accesible. No valida permisos de la API.'});const offset=Math.round((Date.now()-body.serverTime)/1000);checks.push({name:'Reloj del equipo',ok:Math.abs(offset)<10,detail:Math.abs(offset)<10?'Sin desfase importante.':'Desfase aproximado: '+offset+' segundos. Revisá fecha y hora de Windows.'});}catch{checks.push({name:'Red pública Binance',ok:false,detail:'No se pudo consultar la hora pública. Revisá red, acceso regional o firewall.'});}
 let build='no disponible';try{const hash=crypto.createHash('sha256');hash.update(await fs.readFile(path.join(__dirname,'main.js')));hash.update(await fs.readFile(path.join(__dirname,'src/build/index.html')));build=hash.digest('hex').slice(0,12);}catch{}
 return {build,version:app.getVersion(),platform:process.platform,architecture:process.arch,environment,portable:!!app.isPackaged,at:new Date().toISOString(),checks};
}
function registerDiagnostics(options){options.ipcMain.handle('futura-support:diagnose',async event=>{
 const win=options.getWindow();if(!win||event.sender!==win.webContents||!event.senderFrame||event.senderFrame!==event.sender.mainFrame)return {ok:false,error:'Origen no autorizado.'};
 // This main-window-only report reveals no paths, credentials or account data,
 // and remains available if the normal file-origin check fails after relocation.
 try{return {ok:true,data:await diagnose({...options,actualURL:event.senderFrame.url})};}catch{return {ok:false,error:'No se pudo completar el diagnóstico local.'};}
 });}
module.exports={diagnose,registerDiagnostics};
