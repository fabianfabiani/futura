const path=require('node:path'),fs=require('node:fs/promises'),{randomUUID}=require('node:crypto'),{pathToFileURL}=require('node:url');
function createCelebrations({store,directory,choose,now=Date.now}){
 let config=store.get('config',{enabled:true,volume:50,files:{}});const pending=new Map();
 const safeFile=id=>typeof id==='string'&&/^[a-f0-9-]+\.(mp4|webm)$/i.test(id);
 const state=()=>({...config,files:{...config.files}});
 async function pick(){const file=await choose();if(!file)return null;const ext=path.extname(file).toLowerCase();if(!['.mp4','.webm'].includes(ext))throw Error('Usá un video MP4 o WebM.');const stat=await fs.stat(file);if(!stat.isFile()||stat.size>100*1024*1024)throw Error('El video debe ocupar como máximo 100 MB.');await fs.mkdir(directory,{recursive:true});const id=randomUUID()+ext;await fs.copyFile(file,path.join(directory,id));pending.set(id,now());return {id,name:path.basename(file)};}
 async function save(input){if(typeof input?.enabled!=='boolean'||!Number.isFinite(Number(input.volume))||input.volume<0||input.volume>100)throw Error('Opciones de celebración inválidas.');const files={};for(let n=3;n<=8;n++){const row=input.files?.[n];if(!row)continue;if(!safeFile(row.id)||(!pending.has(row.id)&&!Object.values(config.files).some(f=>f.id===row.id)))throw Error('Video no autorizado. Volvé a seleccionarlo.');await fs.access(path.join(directory,row.id));files[n]={id:row.id,name:String(row.name||'Video').slice(0,180)};}const next={enabled:input.enabled,volume:Number(input.volume),files};store.set('config',next);config=next;return state();}
 async function url(id){if(!safeFile(id)||(!pending.has(id)&&!Object.values(config.files).some(f=>f.id===id)))throw Error('Video no autorizado.');await fs.access(path.join(directory,id));return pathToFileURL(path.join(directory,id)).href;}
 async function clip(level){if(!config.enabled||!(level>=3))return null;const row=config.files[Math.min(8,Math.floor(level))];return row?{url:await url(row.id),volume:config.volume,name:row.name}:null;}
 async function cleanup(){try{const keep=new Set(Object.values(config.files).map(f=>f.id));for(const name of await fs.readdir(directory))if(safeFile(name)&&!keep.has(name))await fs.unlink(path.join(directory,name));}catch{}}
 return {state,pick,save,url,clip,cleanup};
}
module.exports={createCelebrations};
