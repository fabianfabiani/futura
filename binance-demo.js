const { performance } = require('node:perf_hooks');
const { createHmac } = require('node:crypto');

const { resolveEnvironment } = require('./futures-environment');
function createFuturesClient({ environment = 'DEMO', fetchImpl = globalThis.fetch, credentials, now = Date.now, monotonic = () => performance.now(), onAuthenticated = () => {} }) {
  const runtime = resolveEnvironment({ FUTURASIGNALS_ENVIRONMENT: environment });
  let blockedUntil = 0;
  let pending = null, clock = null, clockRequest = null;
  const observations=require('./futures-account-events').createOrderObservations({now});
  let contracts=null,contractsTask=null;const signedReads=new Map();let mutationEpoch=0;
  async function exchangeInfo(){
    if(contracts&&now()-contracts.at<60000&&now()>=contracts.at)return structuredClone(contracts.data);
    if(!contractsTask)contractsTask=request('/fapi/v1/exchangeInfo').then(data=>{if(!Array.isArray(data.symbols))throw Error('Contratos inválidos.');contracts={data,at:now()};return data;}).finally(()=>{contractsTask=null;});
    return structuredClone(await contractsTask);
  }
  async function syncClock(force=false) {
    if(!force && clock && monotonic()-clock.at<60000)return;
    if(!clockRequest)clockRequest=request('/fapi/v1/time').then(time=>{
      if(!Number.isSafeInteger(time.serverTime))throw Error('Hora de Binance inválida.');
      clock={serverTime:time.serverTime,at:monotonic()};
    }).finally(()=>{clockRequest=null;});
    await clockRequest;
  }
  const serverNow=()=>clock?Math.floor(clock.serverTime+monotonic()-clock.at):now();
  async function request(path, headers = {}, method = 'GET') {
    try { return await requestOnce(path, headers, method); }
    catch (error) {
      // Retry reads once after a transient transport/server failure. Never
      // replay a trade, listen-key mutation or a rate-limited request here.
      if (method !== 'GET' || !(error.code === 'NETWORK' || error.httpStatus >= 500)) throw error;
      return requestOnce(path, headers, method);
    }
  }
  async function requestOnce(path, headers = {}, method = 'GET') {
    if (now() < blockedUntil) throw Object.assign(new Error('Pausa por límite de Binance. Intentá más tarde.'), { code: 'RATE_LIMIT', definitiveRejection: true, notDispatched: true, retryAt: blockedUntil });
    let response;
    try {
      const identityRead=method==='GET'&&environment==='REAL'&&
        (path.startsWith('/api/v3/account?')||path.startsWith('/sapi/v1/account/apiRestrictions?'));
      const transfer=environment==='REAL'&&path.startsWith('/sapi/v1/asset/transfer?')&&['GET','POST'].includes(method);
      response = await fetchImpl((identityRead||transfer?'https://api.binance.com':runtime.restURL) + path, { method, headers,
        redirect: 'error', signal: AbortSignal.timeout(10000) });
    } catch { throw Object.assign(new Error(`No se pudo conectar con Binance ${environment} (red o tiempo agotado).`), { code: 'NETWORK' }); }
    if (response.status === 429 || response.status === 418) {
      const seconds = Number(response.headers.get('retry-after'));
      blockedUntil = now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : 120) * 1000;
    }
    if (!response.ok) {
      let body;
      try { body = await response.json(); } catch { body = {}; }
      const code = Number.isInteger(body.code) ? body.code : null;
      const detail = code === -4028 ? 'Binance rechazó el apalancamiento solicitado para este par. Revisá su límite vigente; no es un error de conexión.' : code === -2027 ? 'El tamaño de la posición y sus órdenes supera el máximo permitido para este apalancamiento. Revisá cantidades y reentradas en Binance.' : response.status === 429 || response.status === 418 ? 'Binance limitó las consultas. Se respeta la pausa indicada por el servidor; no reintentes envíos repetidamente.' : code === -2015 ? 'Binance rechazó la clave, la IP autorizada o los permisos de Futures. El saldo anterior no confirma la conexión actual.' : code === -1021 ? 'La hora de la solicitud quedó fuera de la ventana de Binance; se requiere resincronización.' : code === -1022 ? 'La firma no coincide: revisá que API Key y Secret pertenezcan al mismo par HMAC.' : 'Revisá conexión, permisos y parámetros.';
      const error = new Error(`Binance ${environment} HTTP ${response.status}${code === null ? '' : ' · código ' + code}. ${detail}`);
      error.code = code;
      error.httpStatus = response.status;
      if(response.status===429||response.status===418)error.retryAt=blockedUntil;
      // Only explicit validation/authentication rejections are definitive. Timeouts,
      // generic 5xx, duplicate IDs and "order not found" remain ambiguous.
      error.definitiveRejection = response.status >= 400 && response.status < 500 &&
        [-1003, -1015, -1021, -1022, -1100, -1102, -1111, -1121, -2014, -2015, -2019, -2021, -2027].includes(code);
      throw error;
    }
    try {
      // Binance transaction identifiers can exceed the JS safe-integer range.
      if((path.startsWith('/sapi/v1/asset/transfer?')||path.startsWith('/fapi/v1/income?'))&&response.text)
        return JSON.parse((await response.text()).replace(/("tranId"\s*:\s*)(-?\d+)(?=\s*[,}])/g,'$1"$2"'));
      return await response.json(); }
    catch { throw new Error(`Respuesta inválida de Binance ${environment}.`); }
  }
  function getCredentials() {
    const pair = credentials();
    if (!pair.apiKey || !pair.secret) throw Object.assign(new Error(`Faltan ${runtime.keyVariable} y ${runtime.secretVariable}. Reiniciá Electron después de configurarlas.`), { code: 'MISSING_CREDENTIALS' });
    return pair;
  }
  // A successful write can precede visibility in openAlgoOrders. Keep only
  // identifiers for bounded read-back, never a cached assertion of protection.
  const recentProtections=new Map();
  function signed(path,values={},method='GET') {
    if(path==='/sapi/v1/asset/transfer'&&(environment!=='REAL'||values.type!=='UMFUTURE_MAIN'||
      !['GET','POST'].includes(method)||method==='POST'&&(values.asset!=='USDT'||!/^\d+(\.\d{1,8})?$/.test(values.amount)||!(Number(values.amount)>0)||Object.keys(values).length!==3)))
      throw Error('Solo se permite reservar USDT de Futuros a Spot en REAL.');
    if(path==='/fapi/v1/algoOrder'&&values.clientAlgoId){
      if(method==='DELETE')recentProtections.delete(values.clientAlgoId);
      if(method==='POST'&&['STOP','STOP_MARKET','TAKE_PROFIT','TAKE_PROFIT_MARKET'].includes(values.type)){
        if(recentProtections.size>=64)recentProtections.delete(recentProtections.keys().next().value);
        const {symbol,type,side,triggerPrice,positionSide,clientAlgoId}=values;
        recentProtections.set(clientAlgoId,{symbol,type,side,triggerPrice,positionSide,until:now()+120000});
      }
    }
    if(method!=='GET'){mutationEpoch++;signedReads.clear();return signedRequest(path,values,method);}
    const key=mutationEpoch+':'+path+':'+JSON.stringify(values)+':'+getCredentials().apiKey;
    if(!signedReads.has(key)){const task=signedRequest(path,values,method).finally(()=>{if(signedReads.get(key)===task)signedReads.delete(key);});signedReads.set(key,task);}
    return signedReads.get(key);
  }
  async function signedRequest(path, values = {}, method = 'GET') {
    const { apiKey, secret } = getCredentials();
    await syncClock();
    const send=()=>{
      const params = new URLSearchParams({ ...values, timestamp: String(serverNow()), recvWindow: '10000' });
      const signature = createHmac('sha256', secret).update(params.toString()).digest('hex');
      return request(`${path}?${params}&signature=${signature}`, { 'X-MBX-APIKEY': apiKey }, method);
    };
    try { return await send(); }
    catch(error) {
      // -1021 is an explicit rejection before execution. Never retry network,
      // timeout, duplicate-ID or ambiguous order responses.
      if(path==='/sapi/v1/asset/transfer'||error.code!==-1021||!error.definitiveRejection)throw error;
      await syncClock(true);return send();
    }
  }
  async function load() {
    const [account,positions,configs] = await Promise.all([signed('/fapi/v3/account'),signed('/fapi/v3/positionRisk'),signed('/fapi/v1/symbolConfig')]);
    if (!Array.isArray(positions) || !Array.isArray(account.assets) || positions.some(p =>
      typeof p.symbol !== 'string' || !['BOTH', 'LONG', 'SHORT'].includes(p.positionSide) ||
      typeof p.positionAmt !== 'string' || !Number.isFinite(Number(p.positionAmt)) ||
      (Number(p.positionAmt) !== 0 && !(Number(p.entryPrice) > 0)))) throw new Error('Cuenta o posiciones inválidas.');
    if (!Array.isArray(configs)) throw Error('Configuración de posiciones inválida.');
    onAuthenticated();
    return { environment, receivedAt: now(),
      totalMaintMargin: account.totalMaintMargin, totalMarginBalance: account.totalMarginBalance,
      assets: account.assets.map(a => ({ asset: a.asset, walletBalance: a.walletBalance, crossWalletBalance:a.crossWalletBalance,
        availableBalance: a.availableBalance, unrealizedProfit: a.unrealizedProfit })),
      positions: positions.filter(p => Number(p.positionAmt) !== 0).map(p => ({
        symbol: p.symbol, positionSide: p.positionSide, quantity: p.positionAmt,
        entryPrice: p.entryPrice, markPrice: p.markPrice,
        breakEvenPrice: p.breakEvenPrice, liquidationPrice: p.liquidationPrice, notional: p.notional,
        positionInitialMargin: p.positionInitialMargin, maintMargin: p.maintMargin, isolatedWallet: p.isolatedWallet,
        leverage: configs.find(c => c.symbol === p.symbol)?.leverage,
        marginType: configs.find(c => c.symbol === p.symbol)?.marginType,
        updateTime: p.updateTime, unrealizedProfit: p.unRealizedProfit })) };
  }
  async function verifyMissing(conditional){
    const rows=[...conditional],lookups=[];
    for(const [clientAlgoId,wanted] of recentProtections){
      if(now()>=wanted.until||rows.some(o=>o.symbol===wanted.symbol&&o.clientAlgoId===clientAlgoId)){
        recentProtections.delete(clientAlgoId);continue;
      }
      if(lookups.length>=4)continue;
      lookups.push((async()=>{
        let order;
        try{order=await signed('/fapi/v1/algoOrder',{clientAlgoId});}
        catch{return;} // A missing/late response is not proof of acceptance.
        if(recentProtections.get(clientAlgoId)!==wanted||order?.clientAlgoId!==clientAlgoId||
          order.symbol!==wanted.symbol||order.algoId==null||order.side!==wanted.side||
          order.positionSide!==wanted.positionSide||(order.orderType||order.type)!==wanted.type||
          Number(order.triggerPrice)!==Number(wanted.triggerPrice))return;
        if(order.algoStatus==='NEW')rows.push(order);
        else if(['CANCELED','EXPIRED','TRIGGERED','FINISHED','REJECTED'].includes(order.algoStatus))recentProtections.delete(clientAlgoId);
      })());
    }
    await Promise.all(lookups);
    return rows;
  }
  async function openOrders({verifyRecent=false}={}) {
    const [normal,conditional] = await Promise.all([signed('/fapi/v1/openOrders'),signed('/fapi/v1/openAlgoOrders')]);
    if (!Array.isArray(normal) || !Array.isArray(conditional)) throw Error('Respuesta de órdenes pendientes inválida.');
    const project = (o, algo) => {
      const id = algo ? o.algoId : o.orderId;
      if (id === undefined || typeof o.symbol !== 'string' || !['BUY', 'SELL'].includes(o.side)) throw Error('Orden pendiente inválida.');
      return { id: `${algo ? 'algo' : 'order'}:${id}`, symbol: o.symbol, side: o.side, positionSide: o.positionSide || 'BOTH',
        type: algo ? (o.orderType || o.type) : o.type, status: algo ? o.algoStatus : o.status,
        price: o.price, triggerPrice: o.triggerPrice || o.stopPrice, quantity: algo ? o.quantity : o.origQty,
        ...(algo?{}:{clientOrderId:o.clientOrderId}), clientAlgoId: algo ? o.clientAlgoId : undefined, filled: algo ? null : o.executedQty, closePosition: o.closePosition === true || o.closePosition === 'true', reduceOnly: o.reduceOnly === true || o.reduceOnly === 'true', workingType: o.workingType };
    };
    const algos=verifyRecent?await verifyMissing(conditional):conditional;
    return { receivedAt: now(), orders: [...normal.map(o => project(o, false)), ...algos.map(o => project(o, true))] };
  }
  async function executions(input) {
    const symbol = input?.symbol;
    if (typeof symbol !== 'string' || !/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol)) throw Error('Par USDT inválido.');
    const endTime = now(), startTime = endTime - 7 * 24 * 60 * 60 * 1000;
    let rows=[],limitReached=false,calls=0;
    const windows=[[startTime,endTime]],seen=new Map();
    while(windows.length){
      const [start,end]=windows.pop();if(++calls>16){limitReached=true;break;}
      const page=await signed('/fapi/v1/userTrades',{symbol,startTime:start,endTime:end,limit:1000});
      if(!Array.isArray(page))throw Error('Respuesta de ejecuciones inválida.');
      if(page.length>=1000&&input?.complete===true&&start<end){const middle=Math.floor((start+end)/2);windows.push([start,middle],[middle+1,end]);continue;}
      if(page.length>=1000)limitReached=true;
      for(const row of page)seen.set(String(row.id),row);
    }
    rows=[...seen.values()];
    const numeric = x => (typeof x === 'string' && x.trim() !== '' || typeof x === 'number') && Number.isFinite(Number(x));
    const identifier = x => typeof x === 'string' ? /^\d+$/.test(x) : Number.isSafeInteger(x) && x >= 0;
    if (!Array.isArray(rows) || rows.some(r => r.symbol !== symbol || !identifier(r.id) || !identifier(r.orderId) ||
      !['BUY', 'SELL'].includes(r.side) || !numeric(r.price) || !(Number(r.price) > 0) ||
      !numeric(r.qty) || !(Number(r.qty) > 0) || !numeric(r.commission) || !numeric(r.realizedPnl) ||
      typeof r.commissionAsset !== 'string' || !r.commissionAsset || !Number.isSafeInteger(r.time) || r.time < startTime || r.time > endTime)) {
      throw Error('Respuesta de ejecuciones inválida.');
    }
    return { environment, symbol, receivedAt: now(), startTime, endTime, limitReached,
      executions: rows.map(r => ({ id: String(r.id), orderId: String(r.orderId), symbol, side: r.side,
        price: r.price, quantity: r.qty, commission: r.commission, commissionAsset: r.commissionAsset,
        realizedPnl: r.realizedPnl, positionSide:r.positionSide||'BOTH', time: r.time })).sort((a,b) => b.time - a.time) };
  }
  async function historyPositions(symbol){
    if(typeof symbol!=='string'||!/^[\p{L}\p{N}]{1,40}USDT$/u.test(symbol))throw Error('Par USDT inválido.');
    const rows=await signed('/fapi/v3/positionRisk',{symbol});
    if(!Array.isArray(rows)||rows.some(p=>p.symbol!==symbol||!['BOTH','LONG','SHORT'].includes(p.positionSide)||typeof p.positionAmt!=='string'||!/^[-]?\d+(\.\d+)?$/.test(p.positionAmt)||typeof p.entryPrice!=='string'||!/^\d+(\.\d+)?$/.test(p.entryPrice)||!Number.isFinite(Number(p.positionAmt))||!Number.isFinite(Number(p.entryPrice))||!Number.isSafeInteger(p.updateTime)))throw Error('Posición de historial inválida.');
    return {positions:rows.filter(p=>Number(p.positionAmt)!==0).map(p=>({symbol:p.symbol,positionSide:p.positionSide,quantity:p.positionAmt,entryPrice:p.entryPrice,updateTime:p.updateTime}))};
  }
  return { environment, serverNow, signed, openOrders,
    accountIdentity:async()=>{
      if(environment!=='REAL')throw Error('Identidad disponible únicamente en REAL.');
      const {uid}=await signed('/api/v3/account',{omitZeroBalances:'true'});
      return {uid};
    },
    futuresAllowed:async()=>{
      if(environment!=='REAL')return false;
      const permissions=await signed('/sapi/v1/account/apiRestrictions');
      return permissions?.enableReading===true&&permissions?.enableFutures===true;
    },
    mutationVersion:()=>mutationEpoch,
    resetCredentialState(){recentProtections.clear();signedReads.clear();mutationEpoch++;pending=null;},
    executions, historyPositions, acceptUserEvent:observations.accept, observedOrder:observations.get, userStream: method => { if(!['POST','PUT'].includes(method))throw Error('Operación de flujo inválida.'); const {apiKey}=getCredentials(); return request('/fapi/v1/listenKey',{'X-MBX-APIKEY':apiKey},method); }, validateCredentials: () => { getCredentials(); return true; }, exchangeInfo,
    dayTicker:symbol=>request('/fapi/v1/ticker/24hr?'+new URLSearchParams({symbol})),
    momentumBars:(symbol,limit)=>request('/fapi/v1/klines?'+new URLSearchParams({symbol,interval:'1m',limit})),
    momentumBook:symbol=>request('/fapi/v1/depth?'+new URLSearchParams({symbol,limit:100})),
    contractPrice: symbol => request('/fapi/v2/ticker/price?' + new URLSearchParams({ symbol })),
    markPrice: symbol => request('/fapi/v1/premiumIndex?' + new URLSearchParams({ symbol })), snapshot() {
    if (!pending) pending = load().finally(() => { pending = null; });
    return pending;
  } };
}
const createDemoClient = options => createFuturesClient({ ...options, environment: 'DEMO' });
module.exports = { createDemoClient, createFuturesClient };
