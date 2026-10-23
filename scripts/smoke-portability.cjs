const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');const {trustedFrame,sameInterface}=require('../trusted-interface');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'futura-portability-'));app.setPath('userData',path.join(scratch,'profile'));
let expected,window;const preload=path.join(scratch,'probe-preload.js');fs.writeFileSync(preload,"const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('probe',{check:()=>ipcRenderer.invoke('probe')});");
ipcMain.handle('probe',event=>({ok:trustedFrame(event,expected),main:event.sender===window.webContents,actual:event.senderFrame.url}));
app.whenReady().then(async()=>{window=new BrowserWindow({show:false,webPreferences:{preload,sandbox:true,contextIsolation:true}});let checked=0;
for(const name of ['Usuario','José Pérez',"O'Connor",'Usuario [PC]','Carpeta % #1','名字']){
const folder=path.join(scratch,name);fs.mkdirSync(folder);const file=path.join(folder,'index.html');fs.writeFileSync(file,'<p>Prueba local de portabilidad, sin cuenta ni órdenes.</p>');expected=pathToFileURL(file).href;
await window.loadURL(expected+'#/operation-settings');const result=await window.webContents.executeJavaScript('window.probe.check()');assert.equal(result.ok,true,name);assert.equal(result.main,true);assert.equal(sameInterface(result.actual.toLowerCase(),expected),true);checked++;
}
console.log('PASS: '+checked+' relocated Windows paths, real main-frame IPC, canonical file URLs. No credentials or orders.');app.exit(0);
}).catch(e=>{console.error(e);app.exit(1);});setTimeout(()=>app.exit(2),20000);
