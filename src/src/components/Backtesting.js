import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Alert,Autocomplete,Box,Button,Chip,Divider,FormControl,InputLabel,LinearProgress,MenuItem,Paper,Select,Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import BacktestCharts from './BacktestCharts';
const money=n=>Number(n||0).toLocaleString('es-AR',{maximumFractionDigits:2});
const regimeName=r=>r==='FAST'?'Rápido':r==='SLOW'?'Lento':'Comparar rápido y lento';
export function initialBacktestConfig(now=new Date()){
 const last=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0)),start=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()-2,1));
 return {symbol:'BTCUSDT',start:start.toISOString().slice(0,10),end:last.toISOString().slice(0,10),mode:'COMPARE',capital:1000,budget:50,leverage:10,orders:6,step:2,factor:1.8,tp:8,sl:40,trailing:.65,callback:.02,maxHours:24,fee:.05,slippage:.05,maintenance:.5,minVolume:100000000,minPrice:0,moveMin:4,moveMax:6,fastHours:2,slowHours:5,surge:80,cooldown:60};
}
const storageKey='fs-backtest-draft-v1';
function draft(){try{return {...initialBacktestConfig(),...JSON.parse(localStorage.getItem(storageKey)||'{}')};}catch{return initialBacktestConfig();}}
export default function Backtesting(){
 const api=window.futuraBacktest;
 const [config,setConfig]=useState(draft),[catalog,setCatalog]=useState(null),[visibleCount,setVisibleCount]=useState(20),[profiles,setProfiles]=useState([]),[profileId,setProfileId]=useState(''),[name,setName]=useState(''),[history,setHistory]=useState([]),[result,setResult]=useState(null),[runIndex,setRunIndex]=useState(0),[selectedTrade,setSelectedTrade]=useState(null),[job,setJob]=useState({status:'IDLE'}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[page,setPage]=useState(0);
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
 const field=(key,label,step='any')=><TextField key={key} size="small" title={label} type="number" label={label} value={config[key]} inputProps={{step}} onChange={e=>set(key,e.target.value)} disabled={busy}/>;
 const group=(title,fields)=><Box><Typography variant="subtitle1" sx={{mb:1,fontWeight:700}}>{title}</Typography><Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(215px,1fr))',gap:1.5}}>{fields}</Box></Box>;
 const run=result?.runs[runIndex],trade=run?.trades.find(t=>t.id===selectedTrade),running=job.status==='RUNNING';
 const candidates=(catalog?.symbols||[]).slice(0,visibleCount);if(config.symbol&&catalog?.symbols.some(s=>s.symbol===config.symbol)&&!candidates.some(s=>s.symbol===config.symbol))candidates.push(catalog.symbols.find(s=>s.symbol===config.symbol));
 const loadProfile=id=>{setProfileId(id);const p=profiles.find(p=>p.id===id);if(p){setConfig(p.config);setName(p.name);setNotice('Perfil de investigación cargado. No modifica alertas ni operaciones reales.');}};
 return <Box sx={{maxWidth:1600,mx:'auto',display:'grid',gap:1.5}}>
 <Stack direction="row" alignItems="center" spacing={1}><Typography variant="h5">Backtesting</Typography><Chip size="small" color="warning" label="Investigación · primera etapa"/><Button component={Link} to="/help#backtesting" sx={{ml:'auto'}}>Guía en Ayuda</Button></Stack>
 <Alert severity="info">Prueba una configuración fija con históricos de Binance. No envía órdenes ni genera alertas reales. Rápido/lento describen el movimiento del precio; no equivalen a scalping/swing ni detectan lateralización.</Alert>
 {!api&&<Alert severity="warning">Abrí el portable actualizado para descargar y procesar históricos.</Alert>}
 {error&&<Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}{notice&&<Alert severity="success">{notice}</Alert>}
 <Paper sx={{p:2,display:'grid',gap:2}}>
 <Stack direction={{xs:'column',md:'row'}} spacing={1.5}>
 <Autocomplete sx={{minWidth:210,flex:1}} options={candidates.map(s=>s.symbol)} value={config.symbol||null} onChange={(_,value)=>{if(value){set('symbol',value);setProfileId('');}}} renderInput={params=><TextField {...params} label="Par a probar" size="small"/>}/>
 <Button variant="outlined" disabled={!catalog||visibleCount>=catalog.symbols.length} onClick={()=>setVisibleCount(n=>Math.min(n+10,catalog.symbols.length))}>Agregar siguientes 10</Button>
 <TextField size="small" type="date" label="Desde (UTC)" InputLabelProps={{shrink:true}} value={config.start} onChange={e=>set('start',e.target.value)}/><TextField size="small" type="date" label="Hasta, inclusive (UTC)" InputLabelProps={{shrink:true}} value={config.end} onChange={e=>set('end',e.target.value)}/>
 <FormControl size="small" sx={{minWidth:220}}><InputLabel>Régimen</InputLabel><Select label="Régimen" value={config.mode} onChange={e=>set('mode',e.target.value)}>{['COMPARE','FAST','SLOW'].map(v=><MenuItem key={v} value={v}>{regimeName(v)}</MenuItem>)}<MenuItem disabled value="RANGE">Lateral · reglas por definir</MenuItem></Select></FormControl>
 </Stack>
 <Typography variant="caption" color="text.secondary">{catalog?.note||'Cargando candidatos…'} Usá meses con archivos publicados; el último mes puede no estar disponible todavía. Máximo 366 días.</Typography>
 {group('Condiciones de entrada · cierre de vela',[
 field('minVolume','Volumen 24 h mín. (USDT)'),field('minPrice','Precio mínimo (USDT)'),field('moveMin','Variación 30 min mín. (%)'),field('moveMax','Variación 30 min máx. (%)'),field('surge','Subida de régimen mín. (%)'),field('fastHours','Ventana rápida (horas)',.5),field('slowHours','Ventana lenta (horas)',.5),field('cooldown','Pausa entre entradas (min)',1)])}
 <Typography variant="caption">Rápido: alcanza la subida en la ventana corta y la variación de 30 min es positiva → SHORT. Lento: cumple la ventana larga y no la rápida; variación positiva → SHORT, negativa → LONG. Se entra en la apertura del minuto siguiente, al comenzar un nuevo episodio de señal; una sola posición por escenario.</Typography>
 <Divider/>
 {group('Capital y grid · presupuesto fijo total',[
 field('capital','Capital inicial (USDT)'),field('budget','Presupuesto por ciclo (USDT)'),field('leverage','Apalancamiento',1),field('orders','Órdenes totales (con G1)',1),field('step','Separación (%)'),field('factor','Factor de importe')])}
 {group('Salidas',[
 field('tp','Take profit (%) · 0 desactiva'),field('sl','Stop loss (%)'),field('trailing','Activación trailing (%) · 0 no'),field('callback','Retroceso trailing (%)'),field('maxHours','Duración máxima (horas)')])}
 {group('Supuestos de ejecución',[
 field('fee','Comisión por ejecución (%)'),field('slippage','Deslizamiento mercado (%)'),field('maintenance','Mantenimiento virtual (%)')])}
 <Alert severity="warning">Modelo exploratorio: cantidades teóricas sin mínimos/ticks históricos. El presupuesto completo actúa como colateral virtual; no reproduce liquidación de Binance ni margen CROSS. Funding histórico con nocional aproximado. Compará ambos recorridos intravela antes de interpretar resultados.</Alert>
 <Stack direction="row" spacing={1} flexWrap="wrap"><Button variant="contained" disabled={!api||running||busy} onClick={()=>action(async()=>{setJob(await api.start(config));})}>Hacer backtesting</Button><Button color="error" disabled={!api||!running||busy} onClick={()=>action(async()=>setJob(await api.cancel()))}>Cancelar prueba</Button><Typography sx={{alignSelf:'center'}} color={job.status==='ERROR'?'error.main':'text.secondary'}>{job.message||''}</Typography></Stack>
 {running&&<LinearProgress/>}
 </Paper>
 <Paper sx={{p:2}}><Typography variant="h6">Perfiles de investigación</Typography><Typography variant="body2" color="text.secondary" sx={{mb:1}}>Podés guardar varios perfiles por par. Guardar, cargar o quitar no cambia el automático real. La búsqueda automática y «Alertas generadas» se incorporarán después de validar el simulador.</Typography>
 <Stack direction={{xs:'column',md:'row'}} spacing={1}>
 <TextField label="Nombre del perfil" size="small" value={name} onChange={e=>setName(e.target.value)} sx={{minWidth:220}}/>
 <Button disabled={!api||busy||!name.trim()} onClick={()=>action(async()=>{const p=await api.saveProfile({name,config,id:profileId});setProfileId(p.id);setProfiles(await api.profiles());setNotice('Perfil de investigación guardado.');})}>Guardar perfil</Button>
 <FormControl size="small" sx={{minWidth:280,flex:1}}><InputLabel>Perfiles guardados</InputLabel><Select label="Perfiles guardados" value={profileId} onChange={e=>loadProfile(e.target.value)}><MenuItem value="">Nuevo perfil</MenuItem>{profiles.map(p=><MenuItem key={p.id} value={p.id}>{p.config.symbol} · {p.name} · {regimeName(p.config.mode)}</MenuItem>)}</Select></FormControl>
 <Button disabled={!profileId||busy} onClick={()=>action(async()=>{await api.deleteProfile(profileId);setProfileId('');setProfiles(await api.profiles());})}>Quitar perfil</Button>
 </Stack></Paper>
 <Paper sx={{p:2}}><Typography variant="h6">Resultados guardados</Typography><FormControl size="small" fullWidth sx={{mt:1}}><InputLabel>Últimas ocho pruebas</InputLabel><Select label="Últimas ocho pruebas" value={history.some(h=>h.id===result?.id)?result.id:''} onChange={e=>action(async()=>{setResult(await api.result(e.target.value));setRunIndex(0);setPage(0);setSelectedTrade(null);})}><MenuItem value="">Elegir resultado</MenuItem>{history.map(r=><MenuItem key={r.id} value={r.id}>{r.symbol} · {r.start} a {r.end} · {regimeName(r.mode)} · {new Date(r.createdAt).toLocaleString('es-AR')}</MenuItem>)}</Select></FormControl></Paper>
 {result&&run&&<Paper sx={{p:2,display:'grid',gap:1.5}}>
 <Typography variant="h6">{result.config.symbol} · {result.config.start} a {result.config.end}</Typography>
 <Alert severity="info">Cada régimen y recorrido empieza con el mismo capital, por separado. Sus resultados no se suman como una cartera. {result.sources?.length||0} archivos históricos verificados.</Alert>
 <Box sx={{overflowX:'auto'}}><Table size="small"><TableHead><TableRow>{['Escenario','Operaciones','Resultado neto','Aciertos históricos','Caída máx. capital','Peor operación','Agotamientos de margen virtual'].map(h=><TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{result.runs.map((r,i)=><TableRow key={i} selected={runIndex===i} hover onClick={()=>{setRunIndex(i);setPage(0);setSelectedTrade(null);}} sx={{cursor:'pointer'}}><TableCell><Button onClick={()=>{setRunIndex(i);setPage(0);setSelectedTrade(null);}}>{regimeName(r.regime)} · {r.scenario}</Button></TableCell><TableCell>{r.metrics.trades}</TableCell><TableCell sx={{color:r.metrics.net>=0?'success.main':'error.main'}}>{money(r.metrics.net)} USDT</TableCell><TableCell>{r.metrics.winRate===null?'—':money(r.metrics.winRate)+'%'}</TableCell><TableCell>{money(r.metrics.maxDrawdown)} USDT ({money(r.metrics.maxDrawdownPercent)}%)</TableCell><TableCell>{money(r.metrics.worstTrade)} USDT</TableCell><TableCell>{r.metrics.marginExhaustions}</TableCell></TableRow>)}</TableBody></Table></Box>
 <Alert severity={run.metrics.trades<30?'warning':'info'}>{run.metrics.trades<30?'Pocas operaciones: evidencia insuficiente para estimar una tasa de acierto confiable.':'Resultados históricos exploratorios, sin validación fuera de muestra; los episodios pueden estar correlacionados.'} La tasa mostrada no es una probabilidad garantizada de éxito futuro.</Alert>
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
 </Box>;
}
