const {trustedFrame,sameInterface}=require('./trusted-interface');
function registerInformation({ipcMain,allowedURL,credentials,Socket,store,getWindow,app,email}){
 const radar=require('./radar-ipc').registerRadar({ipcMain,app,allowedURL,getWindow,email});
 let service;const api=()=>{if(!service){service=require('./binance-announcements').createAnnouncements({credentials,Socket,store,fetchImpl:globalThis.fetch});service.subscribe(event=>{radar.receive(event);const w=getWindow();if(w&&!w.isDestroyed()&&sameInterface(w.webContents.getURL(),allowedURL))w.webContents.send('futura-information:announcement',event);});}return service;};
 for(const method of ['state','configure','seen','open','theme'])ipcMain.handle('futura-information:'+method,async(event,input)=>{if(!trustedFrame(event,allowedURL))throw Error('Origen no autorizado.');
  if(method==='open'){let url;try{url=new URL(input);}catch{throw Error('Enlace inválido.');}if(url.origin!=='https://www.binance.com'||!/^\/[a-z-]+\/support\/announcement(?:\/detail\/[a-f0-9]+)?$/.test(url.pathname)||url.search||url.hash)throw Error('Solo se permiten anuncios oficiales.');return require('electron').shell.openExternal(url.href);}
  if(method==='theme'){const colors={classic:'#151b23',night:'#10213A',emerald:'#11251D',obsidian:'#20100f',terminal:'#101010'};if(!colors[input])throw Error('Tema inválido.');getWindow()?.setTitleBarOverlay?.({color:colors[input],symbolColor:'#eef3f8',height:30});return true;}
  if(method==='configure'&&(!input||typeof input.visible!=='boolean'||typeof input.voice!=='boolean'))throw Error('Preferencias de anuncios inválidas.');
  if(method==='configure'&&input.categories!=null&&(typeof input.categories!=='object'||Array.isArray(input.categories)||Object.entries(input.categories).some(([id,v])=>!/^\d{1,10}$/.test(id)||!v||typeof v!=='object'||Object.entries(v).some(([key,value])=>!['show','voice'].includes(key)||typeof value!=='boolean'))))throw Error('Categorías inválidas.');
  if(method==='seen'&&(typeof input!=='string'||!/^[a-f0-9]{64}$/.test(input)))throw Error('Identificador de anuncio inválido.');
  const result=api()[method](input);
  if(method==='configure')radar.configure(input.radar,result.items);
  return result;
 });app.on('before-quit',()=>service?.dispose());
}
module.exports={registerInformation};
