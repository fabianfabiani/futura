const {fileURLToPath}=require('node:url');
const path=require('node:path');
function sameInterface(actual,expected){
 try{const a=new URL(actual),b=new URL(expected);a.hash='';b.hash='';
 if(a.protocol!==b.protocol||a.search||a.username||a.password)return false;
 if(b.protocol==='file:'){
  if(a.hostname!==b.hostname)return false;
  const normalize=u=>{const value=fileURLToPath(u);return process.platform==='win32'?path.resolve(value).toLowerCase():path.resolve(value);};
  return normalize(a)===normalize(b);
 }
 return a.href===b.href;
 }catch{return false;}
}
function trustedFrame(event,expected){return !!event?.senderFrame&&event.senderFrame===event.sender?.mainFrame&&sameInterface(event.senderFrame.url,expected);}
module.exports={sameInterface,trustedFrame};
