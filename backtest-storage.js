const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{createReadStream}=require('node:fs');
const pattern=/^([\p{L}\p{N}]+USDT)-(1m|fundingRate)-(\d{4}-(?:0[1-9]|1[0-2]))\.zip$/u;
async function safeDirectory(directory,create=false){
 if(typeof directory!=='string'||!path.isAbsolute(directory)||directory===path.parse(directory).root)throw Error('Elegí una carpeta específica, no la raíz del disco.');
 let current=path.parse(directory).root;
 for(const part of path.relative(current,path.resolve(directory)).split(path.sep)){current=path.join(current,part);let st;try{st=await fs.lstat(current);}catch(e){if(e.code!=='ENOENT')throw e;if(!create)throw e;await fs.mkdir(current);st=await fs.lstat(current);}if(st.isSymbolicLink()||!st.isDirectory())throw Error('No se admiten enlaces, uniones ni rutas que no sean carpetas.');}
 return path.resolve(directory);
}
async function hash(file){const h=crypto.createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');}
async function inventory(directory){
 try{await safeDirectory(directory);}catch(e){if(e.code==='ENOENT')return {directory,files:[],pairs:[],bytes:0,count:0};throw e;}
 const files=[],groups=new Map();
 for(const name of await fs.readdir(directory)){
  const m=name.match(pattern);if(!m)continue;
  const zip=path.join(directory,name),proof=zip+'.sha256';let z,h,digest;
  try{[z,h]=await Promise.all([fs.lstat(zip),fs.lstat(proof)]);if(!z.isFile()||!h.isFile()||z.isSymbolicLink()||h.isSymbolicLink()||h.size>128)continue;digest=(await fs.readFile(proof,'utf8')).trim();if(!/^[a-f0-9]{64}$/.test(digest))continue;}catch(e){if(e.code==='ENOENT')continue;throw e;}
  files.push({name,symbol:m[1],month:m[3],bytes:z.size+h.size,zipBytes:z.size,sha256:digest});
  const group=groups.get(m[1])||{symbol:m[1],months:[],count:0,bytes:0};if(!group.months.includes(m[3]))group.months.push(m[3]);group.count+=2;group.bytes+=z.size+h.size;groups.set(m[1],group);
 }
 return {directory,files,pairs:[...groups.values()].map(g=>({...g,months:g.months.sort()})).sort((a,b)=>a.symbol.localeCompare(b.symbol)),bytes:files.reduce((n,f)=>n+f.bytes,0),count:files.length*2};
}
function createArchiveStorage({directory,store,isRunning=()=>false}){
 let busy=false;const confirmations=new Map();
 const current=()=>store.get('archivesDirectory',path.join(directory,'archives'));
 const exclusive=async fn=>{if(busy||isRunning())throw Error('Esperá a que termine o cancelá el backtesting antes de administrar históricos.');busy=true;try{return await fn();}finally{busy=false;}};
 const describe=async()=>{const {files,...result}=await inventory(current());return {...result,busy:busy||isRunning()};};
 const probe=async target=>{await safeDirectory(target,true);const file=path.join(target,'.futura-probe-'+crypto.randomUUID());try{await fs.writeFile(file,'test',{flag:'wx'});if(await fs.readFile(file,'utf8')!=='test')throw Error('No se pudo verificar la carpeta.');}finally{await fs.unlink(file).catch(()=>{});}};
 return {current,busy:()=>busy,describe,
  change:input=>exclusive(async()=>{
   if(!input||!['keep','copy'].includes(input.mode))throw Error('Elegí conservar el origen o copiar los históricos.');
   const target=path.resolve(await safeDirectory(input.directory,true)),source=current();if(target===path.resolve(source))return describe();await probe(target);
   if(input.mode==='copy'){
    if(input.confirm!==true)throw Error('Confirmá la copia antes de guardar.');
    const info=await inventory(source),space=await fs.statfs(target);if(Number(space.bavail)*Number(space.bsize)<info.bytes+1048576)throw Error('Espacio insuficiente para copiar los históricos.');
    for(const item of info.files){
     await safeDirectory(source);await safeDirectory(target);
     const from=path.join(source,item.name),to=path.join(target,item.name);
     for(const file of [from,from+'.sha256'])if((await fs.lstat(file)).isSymbolicLink())throw Error('El archivo cambió: no se admiten enlaces.');
     if(await hash(from)!==item.sha256)throw Error('Histórico corrupto: '+item.name+'. No se cambió la carpeta.');
     for(const [a,b] of [[from,to],[from+'.sha256',to+'.sha256']]){
      try{const st=await fs.lstat(b);if(!st.isFile()||st.isSymbolicLink()||await hash(a)!==await hash(b))throw Error('Existe un archivo distinto en destino: '+path.basename(b));}
      catch(e){if(e.code!=='ENOENT')throw e;await fs.copyFile(a,b,require('node:fs').constants.COPYFILE_EXCL);}
     }
     if(await hash(to)!==item.sha256)throw Error('No se pudo verificar la copia: '+item.name);
    }
   }
   store.set('archivesDirectory',target);return describe();
  }),
  previewDelete:symbol=>exclusive(async()=>{
   const info=await inventory(current()),files=info.files.filter(f=>!symbol||f.symbol===symbol);if(symbol&&typeof symbol!=='string')throw Error('Par inválido.');
   const token=crypto.randomUUID();confirmations.clear();confirmations.set(token,{directory:current(),files,at:Date.now()});return {token,symbol:symbol||null,count:files.length*2,bytes:files.reduce((n,f)=>n+f.bytes,0)};
  }),
  remove:input=>exclusive(async()=>{
   const selection=confirmations.get(input?.token);confirmations.delete(input?.token);
   if(input?.confirm!==true||!selection||selection.directory!==current()||Date.now()-selection.at>300000)throw Error('La confirmación venció. Revisá de nuevo los archivos.');
   await safeDirectory(current());const now=await inventory(current());
   for(const item of selection.files)if(!now.files.some(f=>f.name===item.name&&f.bytes===item.bytes&&f.sha256===item.sha256))throw Error('La caché cambió; revisá antes de eliminar.');
   for(const item of selection.files)for(const name of [item.name,item.name+'.sha256']){await safeDirectory(current());const file=path.join(current(),name),st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink())throw Error('Archivo no seguro.');await fs.unlink(file);}
   return describe();
  })
 };
}
module.exports={createArchiveStorage,inventory,safeDirectory};
