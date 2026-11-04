import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Alert,Autocomplete,Box,Button,Chip,Divider,FormControl,InputLabel,LinearProgress,MenuItem,Paper,Select,Stack,Tabs,Tab,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {useMarket} from '../context/MarketContext';
import BacktestCharts from './BacktestCharts';
import BacktestSearch,{defaultSearch,searchPayload,searchFields} from './BacktestSearch';
import BacktestSearchResults from './BacktestSearchResults';
import {definitions,rememberedTab,btcResearchExample} from './backtestGuidance';
const money=n=>Number(n||0).toLocaleString('es-AR',{maximumFractionDigits:2});
const regimeName=r=>({FAST:'Rápido · SHORT (anterior)',SLOW:'Lento · LONG/SHORT (anterior)',COMPARE:'Comparar rápido y lento (anterior)',LONG:'Solo LONG · tras bajada',SHORT:'Solo SHORT · tras subida',BOTH:'LONG y SHORT'})[r]||r;
export function currentDraft(c){return {...c,mode:['LONG','SHORT','BOTH'].includes(c.mode)?c.mode:c.mode==='FAST'?'SHORT':'BOTH',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:c.signalMode==='DIRECTIONAL_WINDOW'?c.windowMinutes:30};}
export function initialBacktestConfig(now=new Date()){
 const last=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)),start=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()-2,1));
 return {symbol:'BTCUSDT',start:start.toISOString().slice(0,10),end:last.toISOString().slice(0,10),mode:'BOTH',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30,capital:1000,budget:50,leverage:10,orders:6,step:2,factor:1.8,tp:8,sl:40,trailing:.65,callback:.02,maxHours:24,fee:.05,slippage:.05,maintenance:.5,minVolume:100000000,minPrice:0,moveMin:4,moveMax:6,fastHours:2,slowHours:5,surge:80,cooldown:0};
}
const storageKey='fs-backtest-draft-v1';
function draft(){try{const saved=JSON.parse(localStorage.getItem(storageKey)||'{}');return currentDraft({...initialBacktestConfig(),...saved,signalMode:saved.signalMode});}catch{return initialBacktestConfig();}}
export default function Backtesting(){
 const market=useMarket();
 const pageRef=useRef(null);const [pageHeight,setPageHeight]=useState(()=>window.innerHeight-100);
 useEffect(()=>{const measure=()=>{if(pageRef.current)setPageHeight(Math.max(320,window.innerHeight-pageRef.current.getBoundingClientRect().top-12));};measure();window.addEventListener('resize',measure);const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;const header=document.querySelector('header');if(header)observer?.observe(header);return()=>{window.removeEventListener('resize',measure);observer?.disconnect();};},[]);
 const api=window.futuraBacktest;const [view,setView]=useState(()=>rememberedTab('fs-backtest-view-v1',[0,1,2,3,4],0));
 useEffect(()=>{try{localStorage.setItem('fs-backtest-view-v1',JSON.stringify(view));}catch{}},[view]);
 const [config,setConfig]=useState(draft),[catalog,setCatalog]=useState(null),[visibleCount,setVisibleCount]=useState(20),[profiles,setProfiles]=useState([]),[profileId,setProfileId]=useState(''),[name,setName]=useState(''),[history,setHistory]=useState([]),[result,setResult]=useState(null),[runIndex,setRunIndex]=useState(0),[selectedTrade,setSelectedTrade]=useState(null),[job,setJob]=useState({status:'IDLE'}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[page,setPage]=useState(0);
 const [search,setSearch]=useState(()=>{try{return JSON.parse(localStorage.getItem('fs-backtest-search-v1'))||defaultSearch(config);}catch{return defaultSearch(config);}});
 useEffect(()=>{try{localStorage.setItem('fs-backtest-search-v1',JSON.stringify(search));}catch{}},[search]);
 const [automaticConfig,setAutomaticConfig]=useState(()=>{try{return {...config,...currentDraft({...config,...JSON.parse(localStorage.getItem('fs-backtest-automatic-v1')||'{}')})};}catch{return {...config};}});
 useEffect(()=>{try{localStorage.setItem('fs-backtest-automatic-v1',JSON.stringify(automaticConfig));}catch{}},[automaticConfig]);
 const autoConfig={...config,...Object.fromEntries(searchFields.map(([key])=>[key,automaticConfig[key]]))};
 const mounted=useRef(true),actionLock=useRef(false),loadedResult=useRef(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(config));}catch{}},[config]);
 useEffect(()=>{
  if(!api)return;let active=true,timer;
  Promise.allSettled([api.catalog(),api.profiles(),api.results()]).then(values=>{if(!active)return;const setters=[setCatalog,setProfiles,setHistory];values.forEach((v,i)=>{if(v.status==='fulfilled')setters[i](v.value);else setError(v.reason.message);});});
  const poll=async()=>{try{const state=await api.state();if(!active)return;setJob(state);
   if(state.status==='DONE'&&loadedResult.current!==state.resultId){loadedResult.current=state.resultId;const r=await api.result(state.resultId);if(!active)return;setResult(r);setRunIndex(0);setSelectedTrade(null);setPage(0);setHistory(await api.results());}
  }catch(e){if(active)setError(e.message);}finally{if(active)timer=setTimeout(poll,1000);}};
  poll();return()=>{active=false;clearTimeout(timer);};
 },[api]);
 const action=async fn=>{if(actionLock.current)return;actionLock.current=true;setBusy(true);setError('');setNotice('');try{await fn();}catch(e){if(mounted.current)setError(e.message);}finally{actionLock.current=false;if(mounted.current)setBusy(false);}};
 const set=(key,value)=>setConfig(c=>({...c,[key]:value}));
 const inactiveReason=key=>key==='slowHours'&&config.mode==='FAST'?'No se usa en régimen Rápido':(['step','factor'].includes(key)&&Number(config.orders)===1)?'Sin reentradas: solo G1':key==='callback'&&Number(config.trailing)===0?'Trailing desactivado':key==='fastHours'&&config.mode==='SLOW'?'Se usa para excluir el régimen Rápido':'';
 const inactive=key=>(key==='slowHours'&&config.mode==='FAST')||(['step','factor'].includes(key)&&Number(config.orders)===1)||(key==='callback'&&Number(config.trailing)===0);
 const field=(key,label,step='any')=><TextField key={key} size="small" title={inactiveReason(key)||definitions[key]||label} type="number" label={({'minVolume':'Vol. 24 h mín. · M USDT','minPrice':'Precio mínimo','moveMin':'Variación por ventana %','moveMax':'Variación 30m máx. %','surge':'Subida acumulada en horas %','windowMinutes':'Ventana · minutos','fastHours':'Rápida h · SHORT','slowHours':'Lenta h · LONG/SHORT','cooldown':'Pausa entradas min','capital':'Capital USDT','budget':'Presupuesto USDT','leverage':'Apalancamiento','orders':'Órdenes (incluye G1)','step':'Separación %','factor':'Factor','tp':'TP % (0 = no)','sl':'Stop loss %','trailing':'Activación trailing %','callback':'Retroceso %','maxHours':'Duración máx. h','fee':'Comisión %','slippage':'Deslizamiento %','maintenance':'Mantenimiento %'})[key]||label} value={key==='minVolume'&&config[key]!==''?Number(config[key])/1000000:config[key]} inputProps={{step,name:key}} onChange={e=>set(key,key==='minVolume'&&e.target.value!==''?Number(e.target.value)*1000000:e.target.value)} disabled={busy||inactive(key)}/>;
 const group=(title,fields)=><Box><Typography variant="subtitle1" sx={{mb:.5,fontWeight:700,fontSize:13}}>{title}</Typography><Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(175px,1fr))',gap:.75}}>{fields}</Box></Box>;
 const run=result?.runs[runIndex],trade=run?.trades.find(t=>t.id===selectedTrade),running=job.status==='RUNNING';
 const candidates=(catalog?.symbols||[]).slice(0,visibleCount);if(config.symbol&&catalog?.symbols.some(s=>s.symbol===config.symbol)&&!candidates.some(s=>s.symbol===config.symbol))candidates.push(catalog.symbols.find(s=>s.symbol===config.symbol));
 const createAlert=c=>action(async()=>{
   if(!result?.search?.passed)throw Error('El candidato no pasó los controles.');
   market.createCandidateAlert(c,result.id);
   setNotice('Alerta exclusiva de '+c.symbol+' guardada apagada en Config. alertas. Revisá sus parámetros y activala allí. Para operar, también deben estar activos Escanear y Automático.');
 });
 const chosen=result?.search?.ranking.find(r=>r.id===result.search.selectedId);
 const created=chosen&&market?.profiles?.some(p=>p.exclusiveSymbol===chosen.config.symbol);
 const promotion=result?.search?.passed&&chosen&&<Box sx={{display:'flex',alignItems:'center',gap:1,flexWrap:'wrap'}}><Button variant="contained" disabled={busy||created||!market?.createCandidateAlert||chosen.config.signalMode!=='DIRECTIONAL_WINDOW'} onClick={()=>createAlert(chosen.config)}>Crear alerta para este par</Button><Typography variant="caption">{created?'Ya existe una alerta exclusiva para '+chosen.config.symbol:chosen.config.symbol+' · presupuesto '+chosen.config.budget+' USDT · '+chosen.config.leverage+'x · CROSS · duración máxima '+chosen.config.maxHours+' h'}</Typography><Button component={Link} to="/settings">Config. alertas</Button></Box>;
 const loadProfile=id=>{setProfileId(id);const p=profiles.find(p=>p.id===id);if(p){setConfig(currentDraft(p.config));setName(p.name);setNotice(p.config.signalMode==='DIRECTIONAL_WINDOW'?'Perfil cargado en Prueba manual. La estrategia automática permanece independiente.':'Perfil anterior adaptado a una ventana de 30 minutos. Revisá la dirección y variación antes de probar: las señales cambian. El perfil guardado y sus resultados no se modificaron.');}};
 return <Box ref={pageRef} sx={{maxWidth:1600,mx:'auto',height:pageHeight,display:'flex',flexDirection:'column',gap:.75,minHeight:0,'& .MuiInputBase-root':{fontSize:13},'& .MuiInputBase-input':{py:.65},'& .MuiInputLabel-root':{fontSize:14},'& .MuiButton-root':{fontSize:11},'& .MuiAlert-root':{py:0},'& .MuiPaper-root':{p:1}}}>
 <Stack direction="row" alignItems="center" spacing={1}><Typography variant="h6">Backtesting</Typography><Chip size="small" color="warning" label="Investigación · simulación"/><Button component={Link} to="/help#backtesting" sx={{ml:'auto'}}>Guía en Ayuda</Button></Stack>
 <Tabs value={view} onChange={(_,value)=>setView(value)} variant="scrollable" sx={{minHeight:30,'& .MuiTab-root':{minHeight:30,py:.5,textTransform:'none'}}}><Tab value={0} label="1. Datos comunes"/><Tab value={4} label="2. Prueba manual"/><Tab value={3} label="3. Búsqueda automática"/><Tab value={1} label={result?'Resultados · disponible':'Resultados'}/><Tab value={2} label="Perfiles"/></Tabs>
 {!api&&<Alert severity="warning">Abrí el portable actualizado para descargar y procesar históricos.</Alert>}
 {error&&<Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}{notice&&<Alert severity="success">{notice}</Alert>}
 {view===0&&<Paper sx={{p:1,display:'grid',gap:1,overflowY:'auto',minHeight:0}}>
 <Typography variant="body2">Datos comunes a ambas pruebas. Cada prueba tiene su estrategia independiente en su propia pestaña. Nueva regla: una ventana en minutos y dirección. Los borradores de rápida/lenta se adaptan a 30 minutos; revisalos antes de iniciar. Los resultados guardados conservan sus reglas originales.</Typography>
 <Button sx={{justifySelf:'start'}} disabled={running||busy} onClick={()=>{const c=btcResearchExample(),settings=defaultSearch(c);settings.ranges.trailing={enabled:true,min:.65,max:.95,step:.15};setConfig(c);setAutomaticConfig(c);setSearch({...settings,autoLimit:true,minTrades:30,maxDrawdown:15});setProfileId('');setNotice('Ejemplo BTC cargado para investigación; no es una estrategia validada como rentable. Reemplazó el borrador y los rangos, no tus perfiles ni operaciones reales.');}}>Cargar ejemplo BTC para investigar</Button>
 <Stack direction={{xs:'column',md:'row'}} spacing={1}>
 <Autocomplete sx={{width:180,flexShrink:0}} options={candidates.map(s=>s.symbol)} value={config.symbol||null} onChange={(_,value)=>{if(value){set('symbol',value);setProfileId('');}}} renderInput={params=><TextField {...params} label="Par a probar" size="small"/>}/>
 <Button variant="outlined" disabled={!catalog||visibleCount>=catalog.symbols.length} onClick={()=>setVisibleCount(n=>Math.min(n+10,catalog.symbols.length))}>Agregar siguientes 10</Button>
 <TextField sx={{width:150}} size="small" type="date" label="Desde (UTC)" InputLabelProps={{shrink:true}} value={config.start} onChange={e=>set('start',e.target.value)}/><TextField size="small" type="date" label="Hasta, inclusive (UTC)" InputLabelProps={{shrink:true}} value={config.end} onChange={e=>set('end',e.target.value)}/>
 <FormControl size="small" sx={{minWidth:195}}><InputLabel>Dirección a evaluar</InputLabel><Select label="Dirección a evaluar" value={config.mode} onChange={e=>set('mode',e.target.value)}>{['BOTH','LONG','SHORT'].map(v=><MenuItem key={v} value={v}>{regimeName(v)}</MenuItem>)}</Select></FormControl>
 </Stack>
 <Typography variant="caption" color="text.secondary">{catalog?.note||'Cargando candidatos…'} Usá meses con archivos publicados; el último mes puede no estar disponible todavía. Máximo 1096 días (tres años).</Typography>
 {group('Capital · presupuesto fijo total',[field('capital','Capital inicial (USDT)'),field('budget','Presupuesto por ciclo (USDT)'),field('leverage','Apalancamiento',1)])}
 {group('Supuestos de ejecución',[
 field('fee','Comisión por ejecución (%)'),field('slippage','Deslizamiento mercado (%)'),field('maintenance','Mantenimiento virtual (%)')])}
 <Typography variant="caption">Pasá el cursor sobre cada campo para ver su definición. SHORT evalúa entradas tras subidas; LONG, tras bajadas. Ambos comparte un único capital por escenario. Ninguna de estas reglas garantiza que el precio vaya a revertir.</Typography>
 <Stack direction="row" spacing={1}><Button onClick={()=>setView(4)}>Ir a prueba manual</Button><Button onClick={()=>setView(3)}>Buscar configuraciones robustas</Button></Stack>
 </Paper>}
 {view===4&&<Paper sx={{display:'grid',gap:1,overflowY:'auto'}}>
 <Typography variant="h6">Prueba manual · una configuración fija</Typography>
 <Typography>Usa estos parámetros fijos y los datos comunes. La variación es el cambio mínimo entre el cierre actual y el de hace los minutos configurados. Por ejemplo, ventana 30 y variación 1%: subida ≥1% propone SHORT; bajada ≥1% propone LONG, según la dirección elegida. Una misma señal continua no se repite.</Typography>
 <Button sx={{justifySelf:'start'}} onClick={()=>setView(0)}>Editar datos comunes</Button>
 {group('Condiciones de entrada · cierre de vela',[
 field('minVolume','Volumen 24 h en millones USDT: 100 = 100.000.000 USDT'),field('moveMin','Variación 30 min mín. (%)'),field('windowMinutes','Ventana · minutos',1)])}
 <Typography variant="caption" color="text.secondary">Ventana inicial: 30 minutos. Ambos evalúa LONG y SHORT en la misma simulación, con una posición a la vez.</Typography>
 <Divider/>
 {group('Grid · estrategia manual',[
 field('orders','Órdenes totales (con G1)',1),field('step','Separación (%)'),field('factor','Factor de importe')])}
 {group('Salidas',[
 field('tp','Take profit (%) · 0 desactiva'),field('sl','Stop loss (%)'),field('trailing','Activación trailing (%) · 0 no'),field('callback','Retroceso trailing (%)'),field('maxHours','Duración máxima (horas)')])}
 <Alert severity="info">Simulación con velas de un minuto y dos recorridos OHLC/OLHC; no reproduce exactamente liquidación CROSS, colas ni ejecuciones parciales.</Alert>
 <Stack direction="row" spacing={1}><Button variant="contained" disabled={!api||running||busy} onClick={()=>action(async()=>setJob(await api.start({...config,minPrice:0,cooldown:0,moveMax:200,thresholdOnly:true,signalMode:'DIRECTIONAL_WINDOW'})))}>Hacer backtesting</Button><Button disabled={!api||!running||busy} color="error" onClick={()=>action(async()=>setJob(await api.cancel()))}>Cancelar prueba</Button></Stack>
 <Typography color={job.status==='ERROR'?'error.main':'text.secondary'}>{job.message||''}</Typography>{running&&<LinearProgress/>}
 </Paper>}
 {view===3&&<BacktestSearch config={autoConfig} onConfigChange={(key,value)=>setAutomaticConfig(c=>({...c,[key]:value}))} search={search} onChange={setSearch} available={!!api?.optimize} running={running} busy={busy} message={job.message} onStart={()=>action(async()=>setJob(await api.optimize(searchPayload(autoConfig,search))))} onCancel={()=>action(async()=>setJob(await api.cancel()))}/>}
 {view===2&&<Paper sx={{p:1,overflowY:'auto'}}><Typography variant="h6">Perfiles de la prueba manual</Typography><Typography variant="body2" color="text.secondary" sx={{mb:1}}>Podés guardar varios perfiles por par. Guardar, cargar o quitar no cambia el automático real. La búsqueda automática está en Búsqueda robusta. El botón Crear alerta para este par está en Búsqueda automática y Resultados cuando un candidato pasa los controles.</Typography>
 <Stack direction={{xs:'column',md:'row'}} spacing={1}>
 <TextField label="Nombre del perfil" size="small" value={name} onChange={e=>setName(e.target.value)} sx={{minWidth:220}}/>
 <Button disabled={!api||busy||!name.trim()} onClick={()=>action(async()=>{const p=await api.saveProfile({name,config,id:profileId});setProfileId(p.id);setProfiles(await api.profiles());setNotice('Perfil de investigación guardado.');})}>Guardar perfil</Button>
 <FormControl size="small" sx={{minWidth:280,flex:1}}><InputLabel>Perfiles guardados</InputLabel><Select label="Perfiles guardados" value={profileId} onChange={e=>loadProfile(e.target.value)}><MenuItem value="">Nuevo perfil</MenuItem>{profiles.map(p=><MenuItem key={p.id} value={p.id}>{p.config.symbol} · {p.name} · {regimeName(p.config.mode)}</MenuItem>)}</Select></FormControl>
 <Button disabled={!profileId||busy} onClick={()=>action(async()=>{await api.deleteProfile(profileId);setProfileId('');setProfiles(await api.profiles());})}>Quitar perfil</Button>
 </Stack></Paper>}
 {view===3&&promotion}
 {view===1&&<Box sx={{minHeight:0,overflowY:'auto',display:'grid',gap:1}}><Paper sx={{p:1}}><Typography variant="h6">Resultados guardados</Typography><FormControl size="small" fullWidth sx={{mt:1}}><InputLabel>Últimas ocho pruebas</InputLabel><Select label="Últimas ocho pruebas" value={history.some(h=>h.id===result?.id)?result.id:''} onChange={e=>action(async()=>{setResult(await api.result(e.target.value));setRunIndex(0);setPage(0);setSelectedTrade(null);})}><MenuItem value="">Elegir resultado</MenuItem>{history.map(r=><MenuItem key={r.id} value={r.id}>{r.kind==='ROBUST_SEARCH'?'Búsqueda · ':''}{r.symbol} · {r.start} a {r.end} · {regimeName(r.mode)} · {new Date(r.createdAt).toLocaleString('es-AR')}</MenuItem>)}</Select></FormControl></Paper>
 {promotion}
 {result?.search&&<BacktestSearchResults search={result.search} onLoad={c=>{setConfig(currentDraft(c));setProfileId('');setView(4);setNotice(c.signalMode==='DIRECTIONAL_WINDOW'?'Candidato cargado en Prueba manual. No modifica la búsqueda automática ni operaciones reales.':'Candidato anterior adaptado a ventana de 30 minutos: revisá los parámetros, las señales cambian. El resultado histórico se conserva.');}}/>}
 {result&&run&&<Paper sx={{p:2,display:'grid',gap:1.5}}>
 <Typography variant="h6">{result.config.symbol} · {result.config.start} a {result.config.end}</Typography>
 <Alert severity="info">Cada régimen y recorrido empieza con el mismo capital, por separado. Sus resultados no se suman como una cartera. {result.sources?.length||0} archivos históricos verificados.</Alert>
 <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Escenario','Operaciones','Resultado neto','Aciertos históricos','Caída máx. capital','Peor operación','Agotamientos de margen virtual'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{result.runs.map((r,i)=><TableRow key={i} selected={runIndex===i} hover onClick={()=>{setRunIndex(i);setPage(0);setSelectedTrade(null);}} sx={{cursor:'pointer'}}><TableCell><Button onClick={()=>{setRunIndex(i);setPage(0);setSelectedTrade(null);}}>{regimeName(r.regime)} · {r.scenario}</Button></TableCell><TableCell>{r.metrics.trades}</TableCell><TableCell sx={{color:r.metrics.net>=0?'success.main':'error.main'}}>{money(r.metrics.net)} USDT</TableCell><TableCell>{r.metrics.winRate===null?'—':money(r.metrics.winRate)+'%'}</TableCell><TableCell>{money(r.metrics.maxDrawdown)} USDT ({money(r.metrics.maxDrawdownPercent)}%)</TableCell><TableCell>{money(r.metrics.worstTrade)} USDT</TableCell><TableCell>{r.metrics.marginExhaustions}</TableCell></TableRow>)}</TableBody></Table></Box>
 <Alert severity={run.metrics.trades<30?'warning':'info'}>{run.metrics.trades<30?'Pocas operaciones: evidencia insuficiente para estimar una tasa de acierto confiable.':result.search?'Prueba final reservada del candidato elegido; los episodios pueden estar correlacionados.':'Resultados históricos exploratorios, sin validación fuera de muestra; los episodios pueden estar correlacionados.'} La tasa mostrada no es una probabilidad garantizada de éxito futuro.</Alert>
 {Math.abs(result.runs.find(r=>r.regime===run.regime&&r.scenario!==run.scenario).metrics.net-run.metrics.net)>.01&&<Alert severity="warning">El resultado cambia al invertir el recorrido dentro de las velas. La resolución de 1 minuto no permite determinar la ejecución exacta de estas operaciones.</Alert>}
 <Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:1}}>{[['Capital final',money(run.metrics.finalCapital)+' USDT'],['Comisiones',money(run.metrics.fees)+' USDT'],['Funding neto',money(run.metrics.funding)+' USDT'],['Duración media',money(run.metrics.meanHours)+' h'],['Peor pérdida flotante',money(run.metrics.worstFloatingLoss)+' USDT'],['Profit factor',run.metrics.profitFactor===null?'Sin pérdidas: no definido':money(run.metrics.profitFactor)]].map(([label,value])=><Box key={label} sx={{bgcolor:'background.default',p:1.5,borderRadius:1}}><Typography variant="caption">{label}</Typography><Typography>{value}</Typography></Box>)}</Box>
 <BacktestCharts result={result} run={run} trade={trade}/>
 <Stack direction="row" alignItems="center" justifyContent="space-between"><Typography variant="subtitle1">Operaciones · seleccioná una para verla en el gráfico</Typography><Box><Button disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anteriores</Button><Typography component="span" variant="caption">{run.trades.length?page*15+1:0}–{Math.min(page*15+15,run.trades.length)} de {run.trades.length}</Typography><Button disabled={(page+1)*15>=run.trades.length} onClick={()=>setPage(p=>p+1)}>Siguientes</Button></Box></Stack>
 <Box sx={{maxHeight:350,overflow:'auto'}}><Table stickyHeader size="small"><TableHead><TableRow>{['Lado','Entrada UTC','Salida UTC','Promedio','Salida','Niveles','Resultado neto','Motivo'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{run.trades.slice(page*15,page*15+15).map(t=><TableRow hover selected={selectedTrade===t.id} key={t.id} onClick={()=>setSelectedTrade(t.id)} sx={{cursor:'pointer'}}><TableCell sx={{color:t.side==='LONG'?'success.main':'error.main'}}>{t.side}</TableCell><TableCell>{new Date(t.openedAt).toISOString().slice(0,19).replace('T',' ')}</TableCell><TableCell>{new Date(t.closedAt).toISOString().slice(0,19).replace('T',' ')}</TableCell><TableCell>{t.average.toPrecision(7)}</TableCell><TableCell>{t.exit.toPrecision(7)}</TableCell><TableCell>{t.levels}</TableCell><TableCell>{money(t.net)} USDT</TableCell><TableCell>{{TP:'TP',SL:'SL',TRAIL:'Trailing',TIME:'Tiempo máximo',END:'Fin del período',MARGIN_MODEL:'Margen virtual'}[t.reason]}</TableCell></TableRow>)}</TableBody></Table></Box>
 {run.dropped>0&&<Alert severity="info">La tabla conserva las primeras 1.500 operaciones; las métricas incluyen todas.</Alert>}
 {trade&&<Typography variant="body2">Ejecuciones simuladas: {trade.fills.map(f=>`G${f.level}: ${f.price.toPrecision(7)} (${new Date(f.time).toISOString().slice(11,19)} UTC)`).join(' · ')}. Los segundos intravela son ilustrativos del escenario, no timestamps de trades reales.</Typography>}
 <Typography variant="subtitle2">Supuestos guardados con esta prueba</Typography><Typography variant="body2">Presupuesto {money(result.config.budget)} USDT · {result.config.leverage}x · {result.config.orders} órdenes · separación {result.config.step}% · factor {result.config.factor} · TP {result.config.tp}% · SL {result.config.sl}% · trailing {result.config.trailing}% / retroceso {result.config.callback}% · comisión {result.config.fee}% · deslizamiento {result.config.slippage}%.</Typography>
 {result.limitations.map(text=><Typography variant="caption" key={text} color="text.secondary">• {text}</Typography>)}
 </Paper>}
 </Box>}
 </Box>;
}
