const {warmupMs}=require('./backtest-indicators');
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {unzipSync,strFromU8}=require('fflate');
const {DAY}=require('./backtest-engine');
const ORIGIN='https://data.binance.vision/data/futures/um/';
async function fetchBytes(url,fetchImpl=fetch,maxBytes=16000000){
 const response=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(45000)});
 if(!response.ok)throw Error(response.status===404?'Archivo histórico todavía no disponible o par sin historial en esas fechas.':'Descarga pública falló: HTTP '+response.status+'. Volvé a intentar más tarde.');
 if(Number(response.headers.get('content-length'))>maxBytes)throw Error('Archivo histórico demasiado grande.');
 const chunks=[];let total=0;for await(const chunk of response.body){total+=chunk.length;if(total>maxBytes)throw Error('Archivo histórico demasiado grande.');chunks.push(chunk);}return Buffer.concat(chunks);
}
function extractCsv(buffer,filename){
 let rejected=false;const files=unzipSync(buffer,{filter:file=>{if(file.name!==filename||file.originalSize>32000000){rejected=true;return false;}return true;}});
 if(rejected||!files[filename]||Object.keys(files).length!==1)throw Error('Contenido del archivo histórico inválido.');
 return strFromU8(files[filename]);
}
async function archive(symbol,month,type,cacheDir,report,fetchImpl=fetch){
 const stem=type==='klines'?`${symbol}-1m-${month}`:`${symbol}-fundingRate-${month}`;
 const suffix=type==='klines'?`monthly/klines/${symbol}/1m/${stem}.zip`:`monthly/fundingRate/${symbol}/${stem}.zip`;
 const filename=path.join(cacheDir,stem+'.zip'),hashFile=filename+'.sha256';let zip,checksum;
 for(const file of [filename,hashFile]){try{const st=await fs.lstat(file);if(st.isSymbolicLink()||!st.isFile())throw Error('Archivo de caché no seguro.');}catch(e){if(e.code!=='ENOENT')throw e;}}
 try{[zip,checksum]=await Promise.all([fs.readFile(filename),fs.readFile(hashFile,'utf8')]);if(crypto.createHash('sha256').update(zip).digest('hex')!==checksum)zip=null;}catch{zip=null;}
 if(!zip){report('Descargando '+stem);zip=await fetchBytes(ORIGIN+suffix,fetchImpl);const proof=(await fetchBytes(ORIGIN+suffix+'.CHECKSUM',fetchImpl,2048)).toString('utf8');checksum=proof.trim().split(/\s+/)[0];if(!/^[a-f0-9]{64}$/.test(checksum)||crypto.createHash('sha256').update(zip).digest('hex')!==checksum)throw Error('La descarga no coincide con la huella publicada por Binance.');await fs.mkdir(cacheDir,{recursive:true});await fs.writeFile(filename,zip);await fs.writeFile(hashFile,checksum);}
 else report('Caché verificado: '+stem);
 return {csv:extractCsv(zip,stem+'.csv'),source:{file:stem+'.zip',sha256:checksum}};
}
function parseCandles(csv){
 const rows=[];for(const line of csv.trim().split(/\r?\n/)){const a=line.split(',');if(a[0]==='open_time')continue;if(a.length<8)throw Error('CSV de velas inválido.');const t=Number(a[0]);rows.push({t:t>1e14?t/1000:t,o:Number(a[1]),h:Number(a[2]),l:Number(a[3]),c:Number(a[4]),v:Number(a[7])});}return rows;
}
function parseFunding(csv){
 const rows=[];for(const line of csv.trim().split(/\r?\n/)){const a=line.split(',');if(a[0]==='calc_time')continue;const time=Number(a[0]),interval=Number(a[1]),rate=Number(a[2]);if(a.length!==3||!Number.isSafeInteger(time)||!Number.isFinite(rate)||Math.abs(rate)>1||!(interval>0&&interval<=24))throw Error('CSV de funding inválido.');rows.push({time,rate,interval});}return rows;
}
async function loadData(config,cacheDir,report=()=>{},fetchImpl=fetch){
 await require('./backtest-storage').safeDirectory(cacheDir,true);
 const first=new Date(config.startTime-warmupMs(config)),last=new Date(config.endTime-1),rows=[],funding=[],sources=[];
 for(let date=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),1));date<=last;date.setUTCMonth(date.getUTCMonth()+1)){
  const month=date.toISOString().slice(0,7);
  const candles=await archive(config.symbol,month,'klines',cacheDir,report,fetchImpl);sources.push(candles.source);rows.push(...parseCandles(candles.csv).filter(b=>b.t>=config.startTime-warmupMs(config)&&b.t<config.endTime));
  if(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)>config.startTime){const rates=await archive(config.symbol,month,'fundingRate',cacheDir,report,fetchImpl);sources.push(rates.source);funding.push(...parseFunding(rates.csv).filter(f=>f.time>=config.startTime&&f.time<config.endTime));}
 }
 rows.sort((a,b)=>a.t-b.t);funding.sort((a,b)=>a.time-b.time);
 if(!funding.length||funding[0].time>config.startTime+DAY||funding.at(-1).time<config.endTime-DAY||funding.some((f,i)=>i&&(f.time<=funding[i-1].time||f.time-funding[i-1].time>Math.max(f.interval,funding[i-1].interval)*3600000+60000)))throw Error('Funding incompleto. Elegí un período con archivos históricos publicados.');
 return {rows,funding,sources};
}
module.exports={archive,fetchBytes,extractCsv,parseCandles,parseFunding,loadData};
