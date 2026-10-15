// Offline UI fixture only. Never loads the application or any account bridge.
const {app,BrowserWindow,session}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
app.setPath('userData',path.join(root,'.parity-visual-profile'));
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 session.defaultSession.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith('file:')&&!details.url.startsWith('data:')}));
 const win=new BrowserWindow({show:false,width:1780,height:1080,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
 await win.loadFile(path.join(root,'parity-preview.html'));
 await new Promise(resolve=>setTimeout(resolve,600));
 fs.writeFileSync(path.join(root,'parity-preview.png'),(await win.webContents.capturePage()).toPNG());
 console.log('Offline screenshot saved');app.exit(0);
}).catch(e=>{console.error(e.message);app.exit(1);});
setTimeout(()=>app.exit(1),30000);
