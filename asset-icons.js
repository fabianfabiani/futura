const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const DAY=86400000;
const SOURCES={assets:'https://www.binance.com/bapi/asset/v2/public/asset/asset/get-all-asset',contracts:'https://fapi.binance.com/fapi/v1/exchangeInfo'};
// Explicit identities, never strip arbitrary numeric prefixes or guess by ticker.
const ALIASES={'1000SHIB':'SHIB','1000PEPE':'PEPE','1000BONK':'BONK','1000FLOKI':'FLOKI','1000LUNC':'LUNC','1000SATS':'SATS','1000XEC':'XEC','1000RATS':'RATS','1000CAT':'CAT','1000CHEEMS':'CHEEMS'};
const GECKO={BTC:'bitcoin',ETH:'ethereum',BNB:'binancecoin',SOL:'solana',ADA:'cardano',XRP:'ripple',DOGE:'dogecoin',SHIB:'shiba-inu',PEPE:'pepe',BONK:'bonk',FLOKI:'floki',LTC:'litecoin'};
function imageURL(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&['bin.bnbstatic.com','ex.bnbstatic.com','public.bnbstatic.com','assets.coingecko.com','coin-images.coingecko.com'].includes(u.hostname)?u.href:null;}catch{return null;}}
function parseAssets(data){if(!Array.isArray(data?.data))throw Error('Catálogo de iconos inválido');const rows=Object.create(null);for(const r of data.data){if(typeof r.assetCode!=='string'||!imageURL(r.logoUrl))continue;const key=r.assetCode.toUpperCase();(rows[key]||=new Set()).add(imageURL(r.logoUrl));}return Object.fromEntries(Object.entries(rows).filter(([,urls])=>urls.size===1).map(([k,v])=>[k,[...v][0]]));}
function parseContracts(data){if(!Array.isArray(data?.symbols))throw Error('Metadatos de contratos inválidos');return Object.fromEntries(data.symbols.filter(r=>r.quoteAsset==='USDT'&&typeof r.symbol==='string'&&typeof r.baseAsset==='string').map(r=>[r.symbol,r.baseAsset]));}
function mime(bytes){if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';return null;}
function createAssetIcons({directory,fetchImpl=fetch,now=Date.now,canRead=()=>true,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 let catalog={assets:{},contracts:{},at:0,attemptAt:0,contractsAt:0},loaded,refreshing,active=0;const queue=[],pending=new Map(),memory=new Map(),negative=new Map();
 const filename=key=>path.join(directory,createHash('sha256').update(key).digest('hex')+'.img');
 const initialize=()=>loaded||(loaded=(async()=>{await fs.mkdir(directory,{recursive:true});try{const saved=JSON.parse(await fs.readFile(path.join(directory,'catalog.json'),'utf8'));if(saved.version===1&&saved.assets&&saved.contracts)catalog=saved;}catch{} })());
 async function persist(){const file=path.join(directory,'catalog.json');await fs.writeFile(file+'.tmp',JSON.stringify({...catalog,version:1}));await fs.rename(file+'.tmp',file);}
 async function read(url,max=8000000){while(!canRead())await sleep(500);for(let attempt=0;;attempt++){try{const r=await fetchImpl(url,{signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);if(Number(r.headers.get('content-length'))>max)throw Error('Respuesta demasiado grande');const chunks=[];let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>max)throw Error('Respuesta demasiado grande');chunks.push(chunk);}return Buffer.concat(chunks);}catch(e){if(attempt||/HTTP (?:4|5)|grande/.test(e.message))throw e;await sleep(500);}}}
 const json=async url=>JSON.parse((await read(url)).toString('utf8'));
 async function refresh(missing){await initialize();if(refreshing)return refreshing;const time=now(),daily=!catalog.at||time-catalog.at>=DAY,extra=missing&&!catalog.contracts[missing]&&time-(catalog.contractsAt||0)>=900000;if(!daily&&!extra)return;if(daily&&catalog.attemptAt&&time-catalog.attemptAt<DAY&&!extra)return;
 refreshing=(async()=>{if(daily&&(!catalog.attemptAt||time-catalog.attemptAt>=DAY)){catalog.attemptAt=time;await persist();try{catalog.assets=parseAssets(await json(SOURCES.assets));catalog.at=time;}catch{}}
 if(daily||extra){catalog.contractsAt=time;try{catalog.contracts={...catalog.contracts,...parseContracts(await json(SOURCES.contracts))};}catch{}}
 await persist();})().finally(()=>{refreshing=null;});return refreshing;
 }
 async function resolve(symbol){await initialize();const disk=filename(symbol);try{const b=await fs.readFile(disk);const type=mime(b);if(type){void refresh(symbol).catch(()=>{});return {src:'data:'+type+';base64,'+b.toString('base64'),baseAsset:catalog.contracts[symbol]||symbol.replace(/USDT$/,'')};}}catch{}
 await refresh(symbol);const base=catalog.contracts[symbol];if(!base)return null;const asset=Object.hasOwn(ALIASES,base)?ALIASES[base]:base;let url=imageURL(catalog.assets[asset]);
 if(!url&&Object.hasOwn(GECKO,asset)){try{const rows=await json('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids='+encodeURIComponent(GECKO[asset]));const exact=Array.isArray(rows)&&rows.find(r=>r.id===GECKO[asset]);url=imageURL(exact?.image);}catch{}}
 if(!url)return null;const bytes=await read(url,524288),type=mime(bytes);if(!type)return null;await fs.writeFile(disk+'.tmp',bytes);await fs.rename(disk+'.tmp',disk);return {src:'data:'+type+';base64,'+bytes.toString('base64'),baseAsset:base};
 }
 function pump(){while(active<2&&queue.length){const task=queue.shift();active++;task().finally(()=>{active--;pump();});}}
 function get(symbol){if(typeof symbol!=='string'||! /^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))return Promise.resolve(null);if(memory.has(symbol))return Promise.resolve(memory.get(symbol));if(negative.get(symbol)>now())return Promise.resolve(null);if(pending.has(symbol))return pending.get(symbol);const task=new Promise(resolve=>{queue.push(async()=>{let result=null;try{result=await resolveIcon(symbol);}catch{}if(result)memory.set(symbol,result);else negative.set(symbol,now()+900000);pending.delete(symbol);resolve(result);await sleep(100);});});const resolveIcon=resolve;pending.set(symbol,task);pump();return task;}
 return {get};
}
function registerAssetIcons({ipcMain,app,allowedURL,canRead}){let service;ipcMain.handle('futura-icons:get',async(event,symbol)=>{if(!require('./trusted-interface').trustedFrame(event,allowedURL))throw Error('Origen no autorizado');service||=createAssetIcons({directory:path.join(app.getPath('userData'),'asset-icons-v1'),canRead});return service.get(symbol);});}
module.exports={createAssetIcons,registerAssetIcons,parseAssets,parseContracts,imageURL,ALIASES,GECKO};
