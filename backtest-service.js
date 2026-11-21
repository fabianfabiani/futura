const {createArchiveStorage}=require('./backtest-storage');
const {progressSnapshot}=require('./backtest-progress');
const {Worker}=require('node:worker_threads'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {validateConfig}=require('./backtest-engine');
const {validateComparison}=require('./backtest-comparator');
const {validateSearch}=require('./backtest-search');
const {validateFilters}=require('./backtest-indicators');
const CANDIDATES=['BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT','XRPUSDT','ADAUSDT','TRXUSDT','LINKUSDT','LTCUSDT','BCHUSDT','AVAXUSDT','DOTUSDT','AAVEUSDT','UNIUSDT','ATOMUSDT','ETCUSDT','XLMUSDT','NEARUSDT','DOGEUSDT','SUIUSDT'];
function createBacktestService({directory,store,fetchImpl=fetch,WorkerImpl=Worker,maxRunMs=2*60*60*1000}){
 let canceling=false,terminating=0;const terminate=w=>{terminating++;return Promise.resolve(w.terminate()).finally(()=>{terminating--;});};
 let savePartial=null,deadline=null,worker=null,state={status:'IDLE'},catalogCache=null,catalogTask=null;
 const archives=createArchiveStorage({directory,store,isRunning:()=>!!worker||terminating>0});
 async function catalog(){
  if(catalogCache&&Date.now()-catalogCache.at<1800000)return catalogCache;
  if(catalogTask)return catalogTask;
  catalogTask=(async()=>{
   const load=async endpoint=>{const r=await fetchImpl('https://fapi.binance.com/fapi/v1/'+endpoint,{redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('No se pudo consultar el catálogo de Binance (HTTP '+r.status+').');return r.json();};
   const [info,tickers]=await Promise.all([load('exchangeInfo'),load('ticker/24hr')]);if(!Array.isArray(info.symbols)||!Array.isArray(tickers))throw Error('Catálogo inválido.');
   const volume=new Map(tickers.map(t=>[t.symbol,Number(t.quoteVolume)||0]));
   const available=info.symbols.filter(s=>s.status==='TRADING'&&s.contractType==='PERPETUAL'&&s.quoteAsset==='USDT'&&s.marginAsset==='USDT'&&/^[\p{L}\p{N}]+USDT$/u.test(s.symbol)).map(s=>({symbol:s.symbol,onboardDate:s.onboardDate,volume24h:volume.get(s.symbol)||0}));
   const seed=available.filter(s=>CANDIDATES.includes(s.symbol)).sort((a,b)=>CANDIDATES.indexOf(a.symbol)-CANDIDATES.indexOf(b.symbol));
   const extra=available.filter(s=>!CANDIDATES.includes(s.symbol)).sort((a,b)=>b.volume24h-a.volume24h);
   return catalogCache={at:Date.now(),symbols:[...seed,...extra],note:'Lista inicial de candidatos; siguientes por volumen actual de 24 h. No es un ranking de estabilidad histórica.'};
  })().finally(()=>{catalogTask=null;});return catalogTask;
 }
 function start(input,searchInput=null,comparison=null){
  if(worker||canceling||archives.busy())throw Error('Ya hay un backtest o administración de históricos en curso.');const config=validateConfig(input),search=searchInput?validateSearch(config,searchInput):null;const id=randomUUID();state={id,status:'RUNNING',message:'Preparando históricos…',startedAt:Date.now()};
  try{worker=new WorkerImpl(path.join(__dirname,'backtest-worker.js'),{workerData:{config,search,comparison,cacheDir:archives.current()},env:{},resourceLimits:{maxOldGenerationSizeMb:768}});}catch(error){state={...state,status:'ERROR',message:error.message};throw error;}
  const current=worker;
  let checkpoint=null;
  const partial=reason=>{if(!comparison)return;const result={...(checkpoint||{config,runs:[],createdAt:Date.now(),kind:"STRATEGY_COMPARISON",comparison:{ranking:[],tested:0,completed:0,total:comparison.variants.length}}),id};result.comparison={...result.comparison,status:"INCOMPLETE",passed:false,selectedVariantId:null,reason};try{store.set("results",[result,...store.get("results",[]).filter(r=>r.id!==id)].slice(0,8));state={...state,resultId:id};}catch{state={...state,message:"No se pudo guardar el resultado parcial."};}};
  savePartial=partial;
  deadline=setTimeout(()=>{if(worker===current){partial("Tiempo agotado: comparación incompleta, sin ganador definitivo.");worker=null;state={...state,status:'ERROR',message:'Límite técnico de 2 horas alcanzado. Reducí combinaciones o período; caché conservado.'};void terminate(current);}},maxRunMs);deadline.unref?.();
  const currentDeadline=deadline;current.once('exit',()=>clearTimeout(currentDeadline));
  current.on('message',message=>{
   if(worker!==current)return;
   if(message.type==='checkpoint')checkpoint=message.result;
   if(message.type==='progress')state={...state,message:message.message,progress:progressSnapshot(message.progress)};
   if(message.type==='error'){partial(message.message);clearTimeout(deadline);state={...state,status:'ERROR',message:message.message};worker=null;void terminate(current);}
   if(message.type==='result'){clearTimeout(deadline);
    const result={...message.result,id};
    try{store.set('results',[result,...store.get('results',[])].slice(0,8));state={...state,status:'DONE',kind:result.kind,candidatePassed:result.kind==='ROBUST_SEARCH'?!!result.search.passed:result.kind==='STRATEGY_COMPARISON'?!!result.comparison.passed:undefined,message:result.kind==='STRATEGY_COMPARISON'?result.comparison.reason:result.kind==='ROBUST_SEARCH'?(result.search.passed?'Búsqueda finalizada: candidato pasó los controles exploratorios.':'Búsqueda finalizada: ningún candidato seleccionado superó todos los controles.'):'Prueba completada.',resultId:id};}catch{state={...state,status:'ERROR',message:'No se pudo guardar el resultado local.'};}
    worker=null;void terminate(current);
   }
  });
  current.on('error',()=>{if(worker===current){partial('Falló el worker: comparación incompleta.');clearTimeout(deadline);worker=null;state={...state,status:'ERROR',message:'Falló el proceso de backtesting. Los datos ya descargados se conservan.'};}});
  current.on('exit',code=>{if(worker===current){partial('Worker terminado: comparación incompleta.');worker=null;state={...state,status:'ERROR',message:'La prueba terminó sin resultado (código '+code+').'};}});
  return {...state};
 }
 async function cancel(){clearTimeout(deadline);const current=worker;worker=null;if(current){canceling=true;savePartial?.('Cancelada: comparación incompleta, sin ganador definitivo.');state={...state,status:'CANCELED',message:'Prueba cancelada. Caché conservado.'};try{await terminate(current);}finally{canceling=false;}}return {...state};}
 let lastActivity=null;
 function activity(input){
  if(worker||canceling||archives.busy())throw Error('Ya hay una investigación o administración de históricos en curso.');
  const config=require('./market-activity').validateActivity(input);state={id:randomUUID(),kind:'MARKET_ACTIVITY',status:'RUNNING',message:'Preparando actividad histórica…'};savePartial=null;
  try{worker=new WorkerImpl(path.join(__dirname,'market-activity-worker.js'),{workerData:{activity:config,cacheDir:archives.current()},env:{},resourceLimits:{maxOldGenerationSizeMb:512}});}catch(e){state={...state,status:'ERROR',message:e.message};throw e;}
  const current=worker;deadline=setTimeout(()=>{if(worker===current){worker=null;state={...state,status:'ERROR',message:'Límite de tiempo del análisis alcanzado.'};void terminate(current);}},20*60000);deadline.unref?.();const timer=deadline;
  current.on('message',m=>{if(worker!==current)return;if(m.type==='progress')state={...state,message:m.message};else if(m.type==='result'||m.type==='error'){clearTimeout(timer);if(m.type==='result')lastActivity=m.result;state={...state,status:m.type==='result'?'DONE':'ERROR',message:m.message||'Actividad histórica analizada.'};worker=null;void terminate(current);}});
  current.on('error',()=>{if(worker===current){worker=null;clearTimeout(timer);state={...state,status:'ERROR',message:'Falló el análisis histórico.'};}});current.on('exit',()=>{clearTimeout(timer);if(worker===current){worker=null;state={...state,status:'ERROR',message:'El análisis terminó sin resultado.'};}});return {...state};
 }
 function results(){return store.get('results',[]).map(r=>({id:r.id,symbol:r.config.symbol,start:r.config.start,end:r.config.end,mode:r.config.mode,signalMode:r.config.signalMode,entryStrategy:r.config.entryStrategy,strategyVersion:r.config.strategyVersion,kind:r.kind,candidatePassed:r.kind==='ROBUST_SEARCH'?!!r.search?.passed:r.kind==='STRATEGY_COMPARISON'?r.comparison?.status!=='INCOMPLETE'&&!!r.comparison?.passed:undefined,createdAt:r.createdAt}));}
 function result(id){if(typeof id!=='string')throw Error('Resultado inválido.');const found=store.get('results',[]).find(r=>r.id===id);if(!found)throw Error('Resultado no disponible: se conservan las últimas ocho pruebas.');return found;}
 function deleteResult(id){
  if(typeof id!=='string'||!id)throw Error('Resultado inválido.');
  const saved=store.get('results',[]);if(!saved.some(r=>r.id===id))throw Error('Resultado no disponible.');
  store.set('results',saved.filter(r=>r.id!==id));
  if(state.status==='DONE'&&state.resultId===id)state={status:'IDLE',message:'Resultado eliminado.'};
  return true;
 }
 function saveProfile(input){
  const config=validateConfig(input.config),name=String(input.name||'').trim();if(!name||name.length>80)throw Error('Nombre de perfil inválido (1 a 80 caracteres).');
  const previous=store.get('profiles',[]);if(!input.id&&previous.length>=100)throw Error('Máximo 100 perfiles de investigación.');
  const profile={id:input.id&&previous.some(p=>p.id===input.id)?input.id:randomUUID(),name,config,updatedAt:Date.now()};store.set('profiles',[profile,...previous.filter(p=>p.id!==profile.id)]);return profile;
 }
 // Presets are isolated from full profiles and immutable result snapshots.
 const clone=value=>JSON.parse(JSON.stringify(value));
 function presetFilters(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Configuración de indicadores inválida.');
  const filters=validateFilters({signalMode:'DIRECTIONAL_WINDOW',technicalFilters:input});
  for(const key of ['ema','rsi','stochastic','atr','bollinger'])if(input[key]){
   // Preserve valid dormant settings too, without accepting non-technical fields.
   const source=input[key];
   if(Object.keys(source).some(k=>k!=='enabled')){
    const checked=validateFilters({signalMode:'DIRECTIONAL_WINDOW',technicalFilters:{version:filters.version,timeframe:filters.timeframe,[key]:{...source,enabled:true}}});
    filters[key]={...checked[key],enabled:source.enabled};
   }
  }
  return filters;
 }
 function indicatorPresets(){return clone(store.get('indicatorPresets',[]));}
 function indicatorPreset(id){
  if(typeof id!=='string')throw Error('Combinación inválida.');
  const found=store.get('indicatorPresets',[]).find(p=>p.id===id);if(!found)throw Error('La combinación ya no está disponible.');
  return {...clone(found),filters:presetFilters(found.filters)};
 }
 function saveIndicatorPreset(input){
  const name=typeof input?.name==='string'?input.name.trim():'';
  if(!name||name.length>80)throw Error('Nombre de combinación inválido (1 a 80 caracteres).');
  const filters=presetFilters(input.filters),saved=store.get('indicatorPresets',[]);
  if(saved.length>=100)throw Error('Máximo 100 combinaciones de indicadores.');
  if(saved.some(p=>p.name.toLocaleLowerCase('es')===name.toLocaleLowerCase('es')))throw Error('Ya existe una combinación con ese nombre. Elegí otro nombre; no se sobrescribió.');
  const preset={id:randomUUID(),name,filters,createdAt:Date.now(),version:1};
  store.set('indicatorPresets',[...saved,clone(preset)]);return clone(preset);
 }
 function deleteIndicatorPreset(id){
  if(typeof id!=='string')throw Error('Combinación inválida.');const saved=store.get('indicatorPresets',[]);
  if(!saved.some(p=>p.id===id))throw Error('La combinación ya no está disponible.');
  store.set('indicatorPresets',saved.filter(p=>p.id!==id));return true;
 }
 return {activity,activityResult:()=>lastActivity,storage:archives.describe,changeStorage:archives.change,previewCacheDelete:archives.previewDelete,deleteCache:archives.remove,archiveDirectory:archives.current,compare:input=>{if(worker)throw Error("Ya hay un backtest en curso.");const snapshot=JSON.parse(JSON.stringify(input));validateComparison(snapshot);return start(snapshot.config,null,snapshot);},indicatorPresets,indicatorPreset,saveIndicatorPreset,deleteIndicatorPreset,catalog,start,optimize:input=>{const config=validateConfig(input?.config);return start(config,validateSearch(config,input?.search));},cancel,state:()=>({...state}),results,result,deleteResult,profiles:()=>store.get('profiles',[]),saveProfile,deleteProfile:id=>{if(typeof id!=='string')throw Error('Perfil inválido.');store.set('profiles',store.get('profiles',[]).filter(p=>p.id!==id));return true;}};
}
function registerBacktesting(ipcMain,allowedURL,app){
 let service;const api=()=>service||(service=createBacktestService({directory:path.join(require('electron').app.getPath('userData'),'backtesting'),store:new(require('electron-store'))({name:'backtesting-research'})}));
 for(const method of ['catalog','start','compare','optimize','cancel','state','results','result','deleteResult','profiles','saveProfile','deleteProfile','indicatorPresets','indicatorPreset','saveIndicatorPreset','deleteIndicatorPreset','storage','changeStorage','previewCacheDelete','deleteCache','chooseStorage','openStorage','activity','activityResult'])ipcMain.handle('futura-backtest:'+method,async(event,input)=>{
  if(!require('./trusted-interface').trustedFrame(event,allowedURL))throw Error('Origen no autorizado.');
  if(method==='chooseStorage'){const chosen=await require('electron').dialog.showOpenDialog({title:'Carpeta para históricos de Backtesting',properties:['openDirectory','createDirectory']});return chosen.canceled?null:chosen.filePaths[0];}
  if(method==='openStorage'){const dir=api().archiveDirectory();await require('./backtest-storage').safeDirectory(dir,true);const error=await require('electron').shell.openPath(dir);if(error)throw Error(error);return true;}
  return api()[method](input);
 });
 app.on('before-quit',()=>{if(service)void service.cancel();});
}
module.exports={createBacktestService,registerBacktesting,CANDIDATES};
