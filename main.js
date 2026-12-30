const {sameInterface,trustedFrame}=require('./trusted-interface');
const { app, BrowserWindow, ipcMain, dialog, safeStorage } = require('electron');
const { pathToFileURL } = require('url');
const { createHash } = require('node:crypto');
const { createFuturesClient } = require('./binance-demo');
const { resolveEnvironment } = require('./futures-environment');
const { createAutomaticTrading } = require('./automatic-trading');
const { createDemoOrders } = require('./demo-orders');
const { createDemoProtection } = require('./demo-protection');
const { createDcaState } = require('./dca-state');
const { createTrailing } = require('./futures-trailing');
const { createUserStream } = require('./futures-user-stream');
const { createPriceFeed } = require('./futures-price-feed');
const WebSocket = require('ws');
const Store = require('electron-store');
const hasInstance = app.requestSingleInstanceLock();
if (!hasInstance) app.quit();
const runtime = resolveEnvironment({ ...process.env, FUTURASIGNALS_ENVIRONMENT: process.env.FUTURASIGNALS_ENVIRONMENT || (app.isPackaged ? 'REAL' : 'DEMO') });
const orderStore = hasInstance ? require('./operational-store').createOperationalStore({
 journal: new Store({ name: runtime.journalName }),
 history: new Store({ name: runtime.journalName + '-closed-history' })
}) : {get:(_key,fallback)=>fallback,set:()=>{}};
const path = require('path');
const { createCredentialVault, createCredentialGate } = require('./credential-vault');
const vault = createCredentialVault({ safeStorage, store: orderStore, environment: runtime.environment });
const credentialGate = createCredentialGate();
function credentials() {
 const apiKey = process.env[runtime.keyVariable], secret = process.env[runtime.secretVariable];
 return apiKey && secret ? { apiKey, secret } : app.isReady?.() ? vault.read() : {};
}

// REAL always loads bundled local assets, never an unauthenticated dev server.
const isDev = !app.isPackaged && runtime.environment !== 'REAL' && process.env.FUTURASIGNALS_UI_MODE !== 'BUILT';
function boundCredentials() {
 const { apiKey, secret } = credentials();
 if (apiKey && secret) {
  const fingerprint = createHash('sha256').update(apiKey).digest('hex');
  const previous = orderStore.get('keyFingerprint', null);
  if (previous && previous !== fingerprint) {
   throw Object.assign(Error(`La clave ${runtime.environment} cambió. Revisá la cuenta y los ciclos guardados antes de migrar el registro; no se enviarán órdenes con esta clave.`), { code: 'ACCOUNT_CHANGED' });
  }
 }
 return { apiKey, secret };
}
const demo = createFuturesClient({ environment: runtime.environment, credentials: boundCredentials, onAuthenticated: () => {
 if (!orderStore.get('keyFingerprint', null)) {
  if(orderStore.get('pending',null))orderStore.set('legacyBindingUncertain',true);
  orderStore.set('keyFingerprint', createHash('sha256').update(credentials().apiKey).digest('hex'));
 }
} });
const allowedURL = isDev ? 'http://localhost:3000/' : pathToFileURL(path.join(__dirname,'src','build','index.html')).href;
require('./news-ipc').registerNews(ipcMain,allowedURL);
require('./backtest-service').registerBacktesting(ipcMain,allowedURL,app);
const protection = createDemoProtection({ client: demo, store: {
 get: () => orderStore.get('protections', []), set: value => orderStore.set('protections', value)
} });
const trailing = createTrailing({ now: () => demo.serverNow(), store: {
 get: () => orderStore.get('trailing', []), set: value => orderStore.set('trailing', value)
} });
const dca = createDcaState({ store: { get: () => orderStore.get('dcaPlans', []), set: value => orderStore.set('dcaPlans', value) } });
let mainWindow;
const email=require('./email-service').createEmail({store:new Store({name:'email-notifications'}),safeStorage});
for(const method of ['state','save','verify','publish'])ipcMain.handle('futura-email:'+method,async(event,input)=>{if(!trustedFrame(event,allowedURL))throw Error('Origen no autorizado.');return email[method](input);});
app.on('before-quit',()=>email.dispose());
const telegram=require('./telegram-ipc').registerTelegram({ipcMain,allowedURL,store:new Store({name:'telegram-notifications'}),safeStorage,app});
const celebrations=require('./celebration-service').createCelebrations({store:new Store({name:'celebration-settings'}),directory:require('node:path').join(app.getPath('userData'),'celebration-videos'),choose:async()=>{const r=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Videos',extensions:['mp4','webm']}]});return r.canceled?null:r.filePaths[0];}});
void celebrations.cleanup();
for(const method of ['state','pick','save','url','clip'])ipcMain.handle('futura-celebrations:'+method,async(event,input)=>{if(!trustedFrame(event,allowedURL))throw Error('Origen no autorizado.');return celebrations[method](input);});
const cycleNotifications=require('./cycle-notifications').createCycleNotifications({store:new Store({name:'cycle-notifications'}),publish:e=>telegram.publish(e),celebrate:e=>{const win=mainWindow;if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('futura-celebrations:closed',e);}});
const notifyCycles=(key,value)=>setImmediate(()=>{try{cycleNotifications.observe(value?.data?.cycles,runtime.environment,key,orders.gridState());}catch{/* Notifications never block history or trading. */}});
const telegramExecutions=require('./telegram-executions').createTelegramExecutions({publish:e=>telegram.publish(e),environment:runtime.environment});
require('./information-ipc').registerInformation({ipcMain,allowedURL,email,credentials,Socket:WebSocket,store:new Store({name:'market-information'}),getWindow:()=>mainWindow,app});
require('./portability-diagnostics').registerDiagnostics({ipcMain,app,safeStorage,allowedURL,getWindow:()=>mainWindow,environment:runtime.environment});
if(!orderStore.get('requestedLeverage10Migrated',false)){
 const previous=orderStore.get('symbolLeveragePreferences',{});
 orderStore.set('symbolLeveragePreferences',Object.fromEntries(Object.entries(previous).map(([symbol,p])=>[symbol,{...p,requestedLeverage:Number(p.requestedLeverage)>10?10:p.requestedLeverage}])));
 orderStore.set('requestedLeverage10Migrated',true);
}
const strategyTracker=require('./strategy-tracker').createStrategyTracker({store:orderStore,scope:()=>orderStore.get('accountBinding',null)||orderStore.get('keyFingerprint',null)});
const orders = createDemoOrders({ adjustCapital:(config,signal)=>capital.adjust(config,signal), strategyTracker, defenseStore:{get:()=>orderStore.get('defensiveReduction',null),set:value=>orderStore.set('defensiveReduction',value)}, symbolSettingsStore:{get:()=>orderStore.get('symbolLeveragePreferences',{}),set:v=>orderStore.set('symbolLeveragePreferences',v)}, leverageDiagnosticStore:{get:()=>orderStore.get('leverageDiagnostics',[]),set:v=>orderStore.set('leverageDiagnostics',v)}, credentialBinding:()=>{
 const pair=credentials(),fingerprint=pair.apiKey&&createHash('sha256').update(pair.apiKey).digest('hex');
 const revision=orderStore.get('credentialRevision',0);
 return fingerprint&&fingerprint===orderStore.get('keyFingerprint',null)?{fingerprint:orderStore.get('accountBinding',null)||fingerprint,revision,initialBinding:revision<=1&&!orderStore.get('legacyBindingUncertain',false)&&orderStore.get('credentialArchives',[]).length===0}:null;
}, externalEditStore:{get:()=>orderStore.get('externalOrderEdits',[]),set:r=>orderStore.set('externalOrderEdits',r)}, onOrderPlan: data=>{const win=mainWindow;if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:orderPlan',data);}, client: demo, protection, trailing, dca, credentialRevision:()=>orderStore.get('credentialRevision',0), gridStore: { get: () => orderStore.get('gridExecutions', []), active:()=>orderStore.select('gridExecutions',r=>!['CANCELED','FINISHED'].includes(r.status)), set: value => { orderStore.set('gridExecutions', value); const win=mainWindow; if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:gridChanged',value); } }, journal: {
 get: () => orderStore.get('pending', null), set: value => orderStore.set('pending', value),
 history: () => orderStore.get('history', []),
 record: record => {strategyTracker.record(record);orderStore.set('history', [record, ...orderStore.get('history', []).filter(item => item.id !== record.id && (item.workingLimit||item.reconciliationPending)), ...orderStore.get('history', []).filter(item => item.id !== record.id&&!item.workingLimit&&!item.reconciliationPending).slice(0,200)]);}
} });
const capital=require('./capital-service').createCapital({client:demo,orders,journal:orderStore,store:new Store({name:'capital-reserves'}),gate:credentialGate,real:hasInstance&&runtime.environment==='REAL'&&!isDev});
const spotReal=hasInstance&&runtime.environment==='REAL'&&!isDev;
const spotClient=require('./spot-client').createSpotClient({real:spotReal,credentials:boundCredentials});
const spot=require('./spot-service').createSpot({real:spotReal,client:spotClient,store:new Store({name:'capital-spot'}),journal:orderStore,capital,gate:credentialGate});
const historyCache=require('./real-history').createHistoryCache({anchors:symbol=>orderStore.get('history',[]).filter(r=>r.symbol===symbol),canRead:()=>!orders.isPriorityBusy(),read:input=>require('./real-history').readClosedHistory(demo,orderStore.get('history',[]),input,orders.gridState()),scope:()=>String(orderStore.get('credentialRevision',0))+':'+(orderStore.get('accountBinding',null)||orderStore.get('keyFingerprint','unlinked')),store:{get:()=>orderStore.get('closedHistoryCache',{}),keys:()=>orderStore.closedHistoryKeys(),getEntry:key=>orderStore.getClosedHistoryEntry(key),getMeta:key=>orderStore.getClosedHistoryMeta(key),page:(prefix,input)=>orderStore.closedHistoryPage(prefix,input),setEntry:(key,value)=>{orderStore.setClosedHistoryEntry(key,value);notifyCycles(key,value);const win=mainWindow;if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:accountChanged',{environment:runtime.environment,historyUpdated:true});},set:value=>{orderStore.set('closedHistoryCache',value);const win=mainWindow;if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:accountChanged',{environment:runtime.environment,historyUpdated:true});}}});
const automatic = createAutomaticTrading({tracker:strategyTracker,onStop:event=>orderStore.set('automaticSessionEvents',[event,...orderStore.get('automaticSessionEvents',[]).filter(r=>Date.now()-r.at<10*86400000)].slice(0,100)),client:demo,orders,credentialRevision:()=>orderStore.get('credentialRevision',0),store:{get:()=>orderStore.get('automaticHistory',[]),set:value=>orderStore.set('automaticHistory',value)}});
let accountSymbols=[];
let historyTimer,historyRunning=false,lastHistoryPoll=0,historyRetryUntil=0;
const discoverHistory=require('./history-discovery').createHistoryDiscovery({read:input=>credentialGate.run(()=>demo.signed('/fapi/v1/income',input)),canRead:()=>!orders.isPriorityBusy(),scope:()=>String(orderStore.get('credentialRevision',0))+':'+(orderStore.get('accountBinding',null)||orderStore.get('keyFingerprint','unlinked'))});
async function refreshHistory(){
 if(historyRunning||orders.isPriorityBusy()){if(Date.now()<historyRetryUntil)scheduleHistory(1000);return;}historyRunning=true;
 try{
  const symbols=new Set([...accountSymbols,...orderStore.get('history',[]).filter(r=>Date.now()-r.createdAt<300000).map(r=>r.symbol)]);
  try{for(const symbol of await discoverHistory()){symbols.add(symbol);historyCache.invalidate([symbol]);}}catch{/* Retain cached history; discovery resumes at the same page. */}
  await credentialGate.run(()=>historyCache.refresh([...symbols]));
 }finally{historyRunning=false;if(historyCache.needsRefresh()&&Date.now()<historyRetryUntil)scheduleHistory(1500);}
}
function scheduleHistory(delay=250){if(delay===250)historyRetryUntil=Date.now()+15000;if(historyTimer)return;historyTimer=setTimeout(()=>{historyTimer=null;void refreshHistory().catch(()=>{});},delay);}

let gridMonitorInFlight=null;
function runGridMonitor() {
 if(gridMonitorInFlight)return gridMonitorInFlight;
 const previous=orders.gridState();
 const before=JSON.stringify(previous);
 gridMonitorInFlight=credentialGate.run(()=>orders.runGrid()).then(()=>{
   if(before!==JSON.stringify(orders.gridState())) {
     historyCache.invalidate(orders.gridState().filter(g=>JSON.stringify(g)!==JSON.stringify(previous.find(p=>p.id===g.id))).map(g=>g.symbol));scheduleHistory();
     const win=mainWindow;
     if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:accountChanged',{environment:runtime.environment});
   }
 }).catch(()=>{}).finally(()=>{gridMonitorInFlight=null;});
 return gridMonitorInFlight;
}
let trailingWake=null;
function wakeTrailing(){
 if(trailingWake||!trailing.triggered().length)return;
 trailingWake=credentialGate.run(()=>orders.runTrailing()).catch(()=>{}).finally(()=>{trailingWake=null;});
}
const priceFeed = createPriceFeed({ environment: runtime.environment, now:()=>demo.serverNow(), WebSocketImpl: WebSocket, onPrice: tick => { credentialGate.run(() => orders.priceTick(tick)).then(hit=>{wakeTrailing();if(hit)void runGridMonitor();}).catch(() => {}); const win=mainWindow; if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:markPrice',{...tick,environment:runtime.environment}); } });
let eventMonitorTimer,lastEventMonitorAt=0;
const chartExecutions=require('./chart-executions').createChartExecutions({store:new Store({name:runtime.journalName+'-chart-executions'}),scope:()=>String(orderStore.get('credentialRevision',0))+':'+(orderStore.get('accountBinding',null)||orderStore.get('keyFingerprint','unlinked')),environment:runtime.environment,read:input=>demo.executions(input),canRead:()=>!orders.isPriorityBusy()});
const userStream=createUserStream({environment:runtime.environment,now:()=>demo.serverNow(),client:{userStream:method=>credentialGate.run(()=>demo.userStream(method))},WebSocketImpl:WebSocket,revision:()=>orderStore.get('credentialRevision',0),onChange:state=>{
 demo.acceptUserEvent(state);
 try{telegramExecutions.observe(state);}catch{/* Informative delivery never blocks trading. */}
 chartExecutions.observe(state.delta);
 historyCache.observe(state.delta?.fill);
 // A pending order or heartbeat is not a new closed trade.
 if(state.delta?.positions?.length||Number(state.delta?.order?.filled)>0||state.state==='LIVE'&&!state.eventType){historyCache.invalidate(state.symbols);scheduleHistory();}
 if(state.eventType||state.state==='LIVE'){
  if(!eventMonitorTimer)eventMonitorTimer=setTimeout(()=>{eventMonitorTimer=null;lastEventMonitorAt=Date.now();void monitorDemo().catch(()=>{});},Math.max(250,5000-(Date.now()-lastEventMonitorAt)));
 }
 const win=mainWindow;
 if(win&&!win.isDestroyed()&&sameInterface(win.webContents.getURL?.(),allowedURL))win.webContents.send('binance-demo:accountChanged',state);
}});
require('./asset-icons').registerAssetIcons({ipcMain,app,allowedURL,canRead:()=>!orders.isPriorityBusy()});
// Retain a bounded local diagnostic when a configuration stops before
// a protection journal entry exists. Do not log keys, URLs or payloads.
function noteConfigFailure(channel,input,error){
 if(!['protect','moveProtection','cancelChartOrder'].includes(channel)||!input?.expectedPosition)return;
 try{
  const category=[
   [/paso|rango|decimal/i,'PRICE_FILTER'],[/alcanz/i,'TRIGGER_PRICE'],
   [/posición cambió|posición se está actualizando/i,'POSITION_CHANGED'],
   [/en curso/i,'BUSY'],[/pendiente/i,'PENDING'],[/ya existe/i,'EXISTING_ORDER'],
   [/grid|reentrada/i,'GRID'],[/trailing/i,'TRAILING']
  ].find(([test])=>test.test(error.message))?.[1]||'OTHER';
  const store=new Store({name:runtime.journalName+'-configuration-status'});
  const record={at:Date.now(),channel,category,kind:['SL','TP','ALGO'].includes(input.kind)?input.kind:'OTHER',
   code:Number.isInteger(error.code)?error.code:null,httpStatus:Number.isInteger(error.httpStatus)?error.httpStatus:null};
  store.set('failures',[record,...store.get('failures',[]).slice(0,19)]);
 }catch{} // Diagnostics cannot affect command execution.
}
let chartContracts=null;
let monitorInFlight = null;
function monitorDemo() {
 if (!monitorInFlight) monitorInFlight = credentialGate.run(() => orders.monitor()).then(result => {if(result?.account)accountSymbols=result.account.positions.map(p=>p.symbol);return { ...result, priceFeed: priceFeed.status() };}).finally(() => { monitorInFlight = null; });
 return monitorInFlight;
}
const {createRecovery,recoveryStatus,identify}=require('./account-recovery');
const recovery=createRecovery({store:orderStore,client:demo});
let savingKey=false,identityNext=0,recoveryNext=0;
function currentIdentity(){
 const pair=credentials();
 const expected=orderStore.get('keyFingerprint',null);
 if(!pair.apiKey||createHash('sha256').update(pair.apiKey).digest('hex')!==expected)throw Error('Clave no vinculada.');
 return identify(createFuturesClient({environment:runtime.environment,credentials:()=>pair}));
}
async function backgroundRecovery(){
 if(runtime.environment!=='REAL'||orders.isPriorityBusy()||Date.now()<recoveryNext)return;
 recoveryNext=Date.now()+30000;
 const previous=orderStore.get('keyFingerprint',null);
 if(!previous)return;
 if(!orderStore.get('accountIdentity',null)&&Date.now()>=identityNext){
  identityNext=Date.now()+3600000;
  try{
   const id=await currentIdentity();
   if(orderStore.get('keyFingerprint',null)===previous)orderStore.set('accountIdentity',id);
  }catch{/* A missing UID never authorizes sharing a journal between keys. */}
 }
 if(!orders.isPriorityBusy())await recovery.run();
}
async function reviewClosures(){
 if(runtime.environment!=='REAL'||isDev)throw Error('La recuperación corresponde al entorno REAL.');
 if(await recovery.run()){
  await new Promise(resolve=>setTimeout(resolve,5100));
  await recovery.run();
 }
 return recoveryStatus(orderStore);
}
async function verifyCandidate(pair,{previous,replacing}){
 const candidate=createFuturesClient({environment:runtime.environment,credentials:()=>pair});
 const identity=await identify(candidate).catch(()=>null);
 let previousIdentity=orderStore.get('accountIdentity',null),oldExposure=false,previousUnavailable=false;
 if(replacing&&!previousIdentity&&identity){
  try{previousIdentity=await currentIdentity();}catch{/* No proof of continuity. */}
 }
 const same=replacing&&!!identity&&identity===previousIdentity;
 let futuresAllowed=false;
 const oldVersion=demo.mutationVersion();
 if(same){
  futuresAllowed=await candidate.futuresAllowed();
 }else if(replacing){
  // A different/unknown account must never take over an old order.
  try{
   const old=await demo.snapshot();
   oldExposure=old.positions.length>0;
   const open=await demo.openOrders();
   oldExposure=!!(old.positions.length||open.orders.length);
  }catch(error){
   if(![-2014,-2015,-1022,'MISSING_CREDENTIALS'].includes(error.code)&&
      !/leer las claves protegidas|descifrar las claves/.test(error.message))throw error;
   previousUnavailable=true;
  }
  if(!oldExposure&&!previousUnavailable&&recoveryStatus(orderStore).canIsolate)await reviewClosures();
 }
 const account=await candidate.snapshot();
 const pending=await candidate.openOrders();
 return {identity,previousIdentity,previousUnavailable,oldExposure,futuresAllowed,
  oldChanged:()=>oldVersion!==demo.mutationVersion(),
  automaticActive:()=>automatic.state().enabled,positions:account.positions,orders:pending.orders};
}
async function saveCredentials(input){
 if(runtime.environment!=='REAL'||isDev)throw Error('Abrí la versión portable para configurar tu cuenta REAL.');
 if(process.env[runtime.keyVariable]||process.env[runtime.secretVariable])throw Error('Esta sesión usa claves de variables de entorno. Quitalas y reiniciá para usar las claves guardadas.');
 if(savingKey)throw Error('Ya hay un cambio de clave en curso.');
 savingKey=true;
 try{
  return await vault.verifyAndSave(input,verifyCandidate,fn=>credentialGate.commit(()=>{
   const result=fn();
   if(result.replaced){
    userStream.stop();
    if(!result.sameAccount){demo.resetCredentialState();accountSymbols=[];}
    identityNext=0;recoveryNext=0;
    userStream.ensure();
   }
   return {...result,recovery:recoveryStatus(orderStore)};
  }));
 }finally{savingKey=false;}
}
for (const [channel, handler] of [['spotState',()=>spot.snapshot()],['spotSave',input=>spot.save(input)],['spotSearch',input=>spot.explore(input)],['capitalPulse',input=>{void spot.pulse(input?.real===true);return capital.pulse(input);}],['capitalState',()=>({...capital.snapshot(),spotStatus:spot.flag()})],['capitalSave',input=>capital.save(input)],['credentialStatus', () => ({...vault.status(),recovery:recoveryStatus(orderStore)})], ['reviewClosures',reviewClosures], ['saveCredentials',saveCredentials], ['cancelChartOrder',input=>orders.cancelChartOrder(input)], ['closedHistory',async input=>{const data=input?.symbol?await historyCache.get(input):historyCache.getAll({limit:input?.limit,offset:input?.offset,view:input?.view,symbols:[...accountSymbols,...orderStore.get('history',[]).filter(r=>Date.now()-r.createdAt<300000).map(r=>r.symbol)],force:input?.force===true,environment:runtime.environment});return require('./real-history').historyPage(data,input); }], ['executeManual',input=>orders.executeManual(input)], ['symbolSettings',input=>orders.symbolSettings(input)], ['userStreamState',()=>userStream.status()], ['strategyState',input=>strategyTracker.view(input)], ['releasePair',input=>strategyTracker.release(input)], ['defenseState',input=>orders.defenseState(input)], ['configureDefense',input=>orders.configureDefense(input)], ['simulationRisk',input=>orders.simulationRisk(input)], ['previewStrategy',input=>orders.previewStrategy(input)], ['submitStrategy',input=>orders.submitStrategy(input)], ['automaticUpdate',input=>automatic.update(input)], ['automaticArm',input=>automatic.arm(input)], ['automaticStop',()=>automatic.stop()], ['automaticState',()=>automatic.state()], ['automaticPulse',input=>automatic.pulse(input)], ['automaticSignal',input=>automatic.signal(input)], ['gridState', () => orders.gridState()], ['previewGrid', input => orders.previewGrid(input)], ['activateGrid', input => orders.activateGrid(input)], ['controlGrid', input => orders.controlGrid(input)], ['executions', input => chartExecutions.read(input)], ['openOrders', async () => {
 const result = await demo.openOrders({verifyRecent:true});
 if(!chartContracts||Date.now()-chartContracts.at>60000){
  const data=await demo.exchangeInfo();
  const priceTicks=Object.fromEntries(data.symbols.map(c=>[c.symbol,c.filters?.find(f=>f.filterType==='PRICE_FILTER')?.tickSize]));
  chartContracts={at:Date.now(),data,priceTicks};
 }
 const contracts=chartContracts.data;
 return { ...result, priceTicks:chartContracts.priceTicks, orders: result.orders.map(order => {
  const group = protection.active(order.symbol);
  const kind=order.type==='TAKE_PROFIT_MARKET'?'TP':order.type==='STOP_MARKET'?'SL':null;
  const gridOwned=orders.gridState().some(g=>!['CANCELED','FINISHED'].includes(g.status)&&g.levels.some(l=>l.clientOrderId===order.clientOrderId));
  const owned=group?.legs.some(l=>l.params?.clientAlgoId===order.clientAlgoId);
  const editableProtection = !gridOwned&&order.type==='LIMIT'&&order.positionSide==='BOTH'&&['NEW','PARTIALLY_FILLED'].includes(order.status)?'LIMIT':order.status === 'NEW' && order.closePosition && order.positionSide==='BOTH' && kind && owned && (!group?.change || ['CONFIRMED','FAILED'].includes(group.change.phase)) ? kind : !owned&&order.status==='NEW'&&order.positionSide==='BOTH'&&['STOP','TAKE_PROFIT','STOP_MARKET','TAKE_PROFIT_MARKET'].includes(order.type)?'ALGO':null;
  return { ...order, editableProtection, priceTick: editableProtection ? (group?.tickSize || contracts.symbols.find(c=>c.symbol===order.symbol)?.filters.find(f=>f.filterType==='PRICE_FILTER')?.tickSize) : null };
 }) };
}], ['saveDca', input => orders.saveDca(input)], ['cancelDca', input => orders.cancelDca(input)], ['previewDca', input => orders.previewDca(input)], ['moveProtection', input => orders.moveProtection(input)], ['stopTrailing', input => orders.stopTrailing(input)], ['config', () => ({ environment: runtime.environment })], ['diagnose', input => orders.diagnose(input)], ['preview', async input => ({ ...await orders.preview(input), credentialRevision: orderStore.get('credentialRevision', 0) })], ['submit', input => {
 if (input?.expectedCredentialRevision !== undefined && input.expectedCredentialRevision !== orderStore.get('credentialRevision', 0)) throw Error('Las claves cambiaron; revisá nuevamente la operación.');
 return orders.submit(input);
}], ['reconcile', () => orders.reconcile()], ['monitor', monitorDemo], ['protect', input => orders.protect(input)]]) {
 ipcMain.handle('binance-demo:' + channel, async (event, input) => {
  if (!trustedFrame(event,allowedURL)) {
   return { ok: false, error: 'Origen no autorizado.' };
  }
  try { const data=await (['saveCredentials','monitor'].includes(channel) ? handler(input) : credentialGate.run(() => handler(input)));if(['submit','executeManual','cancelChartOrder','reconcile'].includes(channel)){historyCache.invalidate(input?.symbol?[input.symbol]:undefined);scheduleHistory();}return {ok:true,data}; }
  catch (error) { noteConfigFailure(channel,input,error);return { ok: false, error: error.message, code: error.code, httpStatus: error.httpStatus }; }
 });
}
ipcMain.handle('binance-demo:snapshot', async event => {
 const frame = event.senderFrame;
 if (!trustedFrame(event,allowedURL)) {
  return { ok: false, error: 'Origen no autorizado.' };
 }
 try { const data=await credentialGate.run(() => demo.snapshot());const owner=String(orderStore.get('credentialRevision',0))+':'+(orderStore.get('accountBinding',null)||orderStore.get('keyFingerprint','unlinked'));data.positions=data.positions.map(p=>({...p,...require('./real-history').openCosts(p,orderStore.get('history',[]),orderStore.getClosedHistoryEntry(owner+':'+p.symbol)?.data)}));data.trailing=trailing.list();data.entryRecords=orderStore.get('history',[]).filter(r=>['OPEN','ADD'].includes(r.action)).map(r=>({id:r.id,symbol:r.symbol,action:r.action,entryType:r.entryType,createdAt:r.createdAt,side:r.side,quantity:r.quantity,executedQty:r.executedQty,avgPrice:r.avgPrice,status:r.status}));accountSymbols=data.positions.map(p=>p.symbol);try{telegramExecutions.seed(data.positions,owner);}catch{}userStream.ensure();void userStream.tick();return { ok: true, data }; }
 catch (error) { return { ok: false, error: error.message, code: error.code, httpStatus: error.httpStatus }; }
});

function createWindow(){
 const win=new BrowserWindow({titleBarStyle:'hidden',titleBarOverlay:{color:'#151b23',symbolColor:'#eef3f8',height:30},autoHideMenuBar:true,width:1280,height:820,minWidth:1000,minHeight:650,webPreferences:{preload:path.join(__dirname,'preload.js'),nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});
 mainWindow = win;
 let recovered = false;
 let recovering = false;
 const logFailure = (event, details) => {
  try {
   require('node:fs').appendFileSync(path.join(app.getPath('userData'), 'interface-errors.log'), JSON.stringify({ time: new Date().toISOString(), event, ...details }) + '\n');
  } catch { /* Logging must not prevent recovery. */ }
 };
 const loadInterface = () => win.loadURL(allowedURL).catch(() => {});
 const recover = async () => {
  if (quitting || win.isDestroyed() || recovering) return;
  recovering = true;
  try {
   if (!recovered) {
    recovered = true;
    await loadInterface();
   } else {
    const result = await dialog.showMessageBox(win, { type: 'error', title: 'FuturaSignals', message: 'La interfaz dejó de responder.', detail: 'Podés volver a cargarla. El diagnóstico se guardó en interface-errors.log. Revisá el estado de tus posiciones al volver.', buttons: ['Volver a cargar', 'Cerrar aplicación'], defaultId: 0, cancelId: 1 });
    if (win.isDestroyed() || quitting) return;
    if (result.response === 0) await loadInterface();
    else app.quit();
   }
  } finally { recovering = false; }
 };
 win.on('closed', () => { automatic.stop(); if (mainWindow === win) mainWindow = null; });
 win.webContents.on('render-process-gone', (_event, details) => {
  automatic.stop();
  logFailure('render-process-gone', { reason: details.reason, exitCode: details.exitCode });
  void recover();
 });
 win.webContents.on('did-fail-load', (_event, errorCode, _description, _url, isMainFrame) => {
  if (isMainFrame && errorCode !== -3) {
   logFailure('did-fail-load', { errorCode });
   void dialog.showMessageBox(win, { type: 'error', title: 'FuturaSignals', message: 'No se pudo cargar la aplicación.', detail: 'Cerrá y abrí FuturaSignals con Abrir-PRUEBAS.cmd. El diagnóstico quedó guardado en interface-errors.log.' });
  }
 });
 win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
 win.webContents.on('will-navigate', (event, url) => { if(!sameInterface(url,allowedURL)) event.preventDefault(); });
 void loadInterface();
}
let monitorTimer;
let priceTimer;
let lastGridPoll=0;
let quitting = false;
app.whenReady().then(() => {
 if (!hasInstance) return;
 createWindow();
 async function tick() {
  try { if (credentials().apiKey && credentials().secret) {
   // Account polling reconciles existing orders. The price loop can execute explicitly activated grids.
   // Reconciliation may finish the TP/SL
   // already requested with a filled entry and clean up owned conditional orders.
   try { await monitorDemo(); void credentialGate.run(backgroundRecovery).catch(()=>{}); } catch { /* UI reports the next explicit refresh result. */ }
  }
  } catch { /* Report protected-storage failures through the connection UI. */ }
  if (!quitting) monitorTimer = setTimeout(tick, 10000);
 }
 tick();
 async function prices() {
  void userStream.tick();
  try {
   if (credentials().apiKey && credentials().secret) {
    if(Date.now()-lastHistoryPoll>60000){lastHistoryPoll=Date.now();void refreshHistory().catch(()=>{});}
    priceFeed.setSymbols([...accountSymbols,...orders.trailingSymbols()]);
    await credentialGate.run(() => orders.runTrailing());
    void credentialGate.run(() => orders.refreshDefense()).catch(()=>{});
    await credentialGate.run(() => orders.runDefense());
    if(Date.now()-lastGridPoll>=5000){lastGridPoll=Date.now();void runGridMonitor();}
   }
  } catch { /* Persistent order/trailing state is available in the UI. */ }
  if (!quitting) priceTimer = setTimeout(prices, 1000);
 }
 prices();
});
app.on('before-quit', () => { try{chartExecutions.flush();historyCache.flush();}catch{} userStream.stop(); automatic.stop(); quitting = true; clearTimeout(monitorTimer); clearTimeout(priceTimer);clearTimeout(historyTimer); priceFeed.stop(); });
app.on('second-instance', () => {
 const win = BrowserWindow.getAllWindows()[0];
 if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
app.on('activate',()=>{if(hasInstance && BrowserWindow.getAllWindows().length===0)createWindow();});
