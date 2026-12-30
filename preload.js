const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('binanceDemo', Object.freeze({
  spotState: () => ipcRenderer.invoke('binance-demo:spotState'),
  spotSave: input => ipcRenderer.invoke('binance-demo:spotSave', input),
  spotSearch: input => ipcRenderer.invoke('binance-demo:spotSearch', input),
  capitalPulse: input => ipcRenderer.invoke('binance-demo:capitalPulse', input),
  capitalState: () => ipcRenderer.invoke('binance-demo:capitalState'),
  capitalSave: input => ipcRenderer.invoke('binance-demo:capitalSave', input),
  userStreamState: () => ipcRenderer.invoke('binance-demo:userStreamState'),
  onMarkPrice: callback => { if(typeof callback!=='function')throw Error('Callback inválido.');const listener=(_event,data)=>callback({symbol:data.symbol,price:data.price,eventTime:data.eventTime,environment:data.environment});ipcRenderer.on('binance-demo:markPrice',listener);return ()=>ipcRenderer.removeListener('binance-demo:markPrice',listener); },
  onOrderPlan: callback => { if(typeof callback!=='function')throw Error('Callback inválido.');const listener=(_event,data)=>callback(data);ipcRenderer.on('binance-demo:orderPlan',listener);return ()=>ipcRenderer.removeListener('binance-demo:orderPlan',listener); },
  onGridChanged: callback => { if(typeof callback!=='function')throw Error('Callback inválido.');const listener=(_event,data)=>callback(data);ipcRenderer.on('binance-demo:gridChanged',listener);return ()=>ipcRenderer.removeListener('binance-demo:gridChanged',listener); },
  onAccountChanged: callback => { if(typeof callback!=='function')throw Error('Callback inválido.');const listener=(_event,data)=>callback({environment:data.environment,historyUpdated:data.historyUpdated,state:data.state,sequence:data.sequence,lastEventAt:data.lastEventAt,symbol:data.symbol,eventType:data.eventType,delta:data.delta});ipcRenderer.on('binance-demo:accountChanged',listener);return ()=>ipcRenderer.removeListener('binance-demo:accountChanged',listener); },
  closedHistory: input => ipcRenderer.invoke('binance-demo:closedHistory', input),
  executeManual: input => ipcRenderer.invoke('binance-demo:executeManual', input),
  symbolSettings: input => ipcRenderer.invoke('binance-demo:symbolSettings', input),
  strategyState: input => ipcRenderer.invoke('binance-demo:strategyState', input),
  releasePair: input => ipcRenderer.invoke('binance-demo:releasePair', input),
  defenseState: input => ipcRenderer.invoke('binance-demo:defenseState', input),
  configureDefense: input => ipcRenderer.invoke('binance-demo:configureDefense', input),
  simulationRisk: input => ipcRenderer.invoke('binance-demo:simulationRisk', input),
  previewStrategy: input => ipcRenderer.invoke('binance-demo:previewStrategy', input),
  submitStrategy: input => ipcRenderer.invoke('binance-demo:submitStrategy', input),
  automaticUpdate: input => ipcRenderer.invoke('binance-demo:automaticUpdate', input),
  automaticArm: input => ipcRenderer.invoke('binance-demo:automaticArm', input),
  automaticStop: () => ipcRenderer.invoke('binance-demo:automaticStop'),
  automaticState: () => ipcRenderer.invoke('binance-demo:automaticState'),
  automaticPulse: input => ipcRenderer.invoke('binance-demo:automaticPulse', input),
  automaticSignal: input => ipcRenderer.invoke('binance-demo:automaticSignal', input),
  gridState: () => ipcRenderer.invoke('binance-demo:gridState'),
  previewGrid: input => ipcRenderer.invoke('binance-demo:previewGrid', input),
  activateGrid: input => ipcRenderer.invoke('binance-demo:activateGrid', input),
  controlGrid: input => ipcRenderer.invoke('binance-demo:controlGrid', input),
  reviewClosures: () => ipcRenderer.invoke('binance-demo:reviewClosures'),
  credentialStatus: () => ipcRenderer.invoke('binance-demo:credentialStatus'),
  saveCredentials: input => ipcRenderer.invoke('binance-demo:saveCredentials', input),
  config: () => ipcRenderer.invoke('binance-demo:config'),
  moveProtection: input => ipcRenderer.invoke('binance-demo:moveProtection', input),
  stopTrailing: input => ipcRenderer.invoke('binance-demo:stopTrailing', input),
  executions: input => ipcRenderer.invoke('binance-demo:executions', input),
  openOrders: () => ipcRenderer.invoke('binance-demo:openOrders'),
  snapshot: () => ipcRenderer.invoke('binance-demo:snapshot'),
  monitor: () => ipcRenderer.invoke('binance-demo:monitor'),
  saveDca: input => ipcRenderer.invoke('binance-demo:saveDca', input),
  cancelChartOrder: input => ipcRenderer.invoke('binance-demo:cancelChartOrder', input),
  cancelDca: input => ipcRenderer.invoke('binance-demo:cancelDca', input),
  previewDca: input => ipcRenderer.invoke('binance-demo:previewDca', input),
  preview: input => ipcRenderer.invoke('binance-demo:preview', input),
  diagnose: input => ipcRenderer.invoke('binance-demo:diagnose', input),
  protect: input => ipcRenderer.invoke('binance-demo:protect', input),
  submit: input => ipcRenderer.invoke('binance-demo:submit', input),
  reconcile: () => ipcRenderer.invoke('binance-demo:reconcile')
}));

contextBridge.exposeInMainWorld('futuraNews',Object.freeze({read:()=>ipcRenderer.invoke('futura-news:read'),article:url=>ipcRenderer.invoke('futura-news:article',url),translate:(text,language)=>ipcRenderer.invoke('futura-news:translate',text,language),
 speak:(text,voice)=>ipcRenderer.invoke('futura-news:speak',text,voice),open:url=>ipcRenderer.invoke('futura-news:open',url)}));

contextBridge.exposeInMainWorld('futuraSupport',Object.freeze({diagnose:()=>ipcRenderer.invoke('futura-support:diagnose')}));

contextBridge.exposeInMainWorld('futuraBacktest',Object.freeze(Object.fromEntries(['catalog','start','compare','optimize','cancel','state','results','result','deleteResult','profiles','saveProfile','deleteProfile','indicatorPresets','indicatorPreset','saveIndicatorPreset','deleteIndicatorPreset','storage','changeStorage','previewCacheDelete','deleteCache','chooseStorage','openStorage','activity','activityResult'].map(method=>[method,input=>ipcRenderer.invoke('futura-backtest:'+method,input)]))));

contextBridge.exposeInMainWorld('futuraInformation',Object.freeze({...Object.fromEntries(['state','configure','seen','open','theme'].map(method=>[method,input=>ipcRenderer.invoke('futura-information:'+method,input)])),onAnnouncement:callback=>{if(typeof callback!=='function')throw Error('Callback inválido');const listener=(_,event)=>callback(event);ipcRenderer.on('futura-information:announcement',listener);return()=>ipcRenderer.removeListener('futura-information:announcement',listener);}}));

contextBridge.exposeInMainWorld('futuraTelegram',Object.freeze(Object.fromEntries(['state','save','verify','test','discover','publish'].map(method=>[method,input=>ipcRenderer.invoke('futura-telegram:'+method,input)]))));

contextBridge.exposeInMainWorld('futuraEmail',Object.freeze(Object.fromEntries(['state','save','verify','publish'].map(method=>[method,input=>ipcRenderer.invoke('futura-email:'+method,input)]))));

contextBridge.exposeInMainWorld('futuraCelebrations',Object.freeze({...Object.fromEntries(['state','pick','save','url','clip'].map(method=>[method,input=>ipcRenderer.invoke('futura-celebrations:'+method,input)])),onClosed:callback=>{const listen=(_,e)=>callback(e);ipcRenderer.on('futura-celebrations:closed',listen);return()=>ipcRenderer.removeListener('futura-celebrations:closed',listen);}}));

contextBridge.exposeInMainWorld('futuraIcons',Object.freeze({get:symbol=>ipcRenderer.invoke('futura-icons:get',symbol)}));
contextBridge.exposeInMainWorld('futuraRadar',Object.freeze({
 control:(type,value)=>ipcRenderer.invoke('futura-information:radar',type,value),
 listen:fn=>{const listener=(_,event)=>fn(event);ipcRenderer.on('radar:event',listener);return()=>ipcRenderer.removeListener('radar:event',listener);}
}));
