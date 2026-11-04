function registerNews(ipcMain,allowedURL){let service;const api=()=>service||(service=require('./news-service').createNewsService());
 const check=event=>{if(!require('./trusted-interface').trustedFrame(event,allowedURL))throw Error('Origen no autorizado.');};
 ipcMain.handle('futura-news:translate',async(event,text,language)=>{check(event);return api().translate(text,language);});
 ipcMain.handle('futura-news:read',async event=>{check(event);return api().read();});
 ipcMain.handle('futura-news:article',async (event,url)=>{check(event);return api().article(url);});
 ipcMain.handle('futura-news:speak',async (event,text,voice)=>{check(event);return api().synthesize(text,voice);});
 ipcMain.handle('futura-news:open',async (event,url)=>{check(event);if(!require('./news-service').allowedLink(url))throw Error('Enlace no autorizado.');return require('electron').shell.openExternal(url);});
}
module.exports={registerNews};
