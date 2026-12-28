import CapitalRate from './CapitalRate';
import {useMarket} from '../context/MarketContext';
import {initialStrategy,ownStrategy,strategyFields,validatedStrategies} from '../services/strategyProfiles';
import CelebrationSettings from './CelebrationSettings';
import EmailSettings from './EmailSettings';
import TelegramSettings from './TelegramSettings';
import {RadarSettings} from './RadarBridge';
import AnnouncementSettings from './AnnouncementSettings';
import BacktestStorage from './BacktestStorage';
import {THEMES} from '../services/appearance';
import SectionNavigation from './SectionNavigation';
import {useDefense} from './DefenseSettings';
import React, {useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,Dialog,DialogTitle,DialogContent,DialogActions,Divider,FormControlLabel,MenuItem,Paper,Snackbar,Slider,Switch,Typography} from '@mui/material';
import {BalanceEye,useBalanceVisibility} from './BalanceVisibility';
import EditableField from './EditableField';
import GridDistanceFields from './GridDistanceFields';
import BinanceConnection from './BinanceConnection';
import {NewsSettings} from './News';
import {useTrading} from '../context/TradingContext';
import {useRealAccount} from '../context/RealAccountContext';
import {useNews} from '../context/NewsContext';
import {migrateSizing} from '../services/tradeSizing';
import {validateConfiguration} from '../services/configurationValidation';
import useConfigurationGuard from './useConfigurationGuard';
const TextField=props=><EditableField size="small" InputLabelProps={{shrink:true}} {...props}/>;
const cells={display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',md:'repeat(3,minmax(0,1fr))'},gap:1.5,mt:1.5};
const card={p:2,border:'1px solid',borderColor:'primary.dark',borderRadius:2,minWidth:0,bgcolor:'background.paper'};
export default function OperationsSettings({active=true}){
 const {settings:storedSettings,setSettings,testEntrySound,playCloseSound}=useTrading();
 const {account,error:accountError,reset,refresh}=useRealAccount();const news=useNews();
 const [draft,setDraft]=useState(()=>migrateSizing(storedSettings)),[newsDraft,setNewsDraft]=useState(()=>news?.settings);
 const base=useRef({settings:migrateSizing(storedSettings),news:news?.settings});
 const [section,setSection]=useState('Estrategia'),[saved,setSaved]=useState(0),[error,setError]=useState(''),[saving,setSaving]=useState(false),[soundMessage,setSoundMessage]=useState('');
 const [credentialsDirty,setCredentialsDirty]=useState(false),[discardToken,setDiscardToken]=useState(0),[rawDirty,setRawDirty]=useState(false);
 const [celebrationDirty,setCelebrationDirty]=useState(false);const celebrationSave=useRef();
 const [emailDirty,setEmailDirty]=useState(false);const emailSave=useRef();
 const [telegramDirty,setTelegramDirty]=useState(false);const telegramSave=useRef();
 const [storageDirty,setStorageDirty]=useState(false);const storageSave=useRef();
 const credentialSave=useRef(),form=useRef();
 useEffect(()=>{window.dispatchEvent(new CustomEvent('futura-theme-preview',{detail:active&&section==='Apariencia'?draft.appearanceTheme||'classic':null}));return()=>window.dispatchEvent(new CustomEvent('futura-theme-preview',{detail:null}));},[active,section,draft.appearanceTheme]);
 const market=useMarket();
 const [strategyId,setStrategyId]=useState('');
 const available=(market?.profiles||[]).filter(p=>!p.exclusiveSymbol);
 const chosen=section==='Estrategia'&&storedSettings.mode==='REAL'?available.find(p=>p.id===strategyId):null;
 const custom=chosen&&ownStrategy(draft,chosen);
 const momentum=chosen?.entryLogic==='MOMENTUM';
 function setOwn(enabled){
   setDraft(old=>{
     const strategyOverrides={...old.strategyOverrides};
     if(enabled)strategyOverrides[chosen.id]={...initialStrategy(chosen,old),kind:momentum?'MOMENTUM':'REVERSAL'};
     else delete strategyOverrides[chosen.id];
     return {...old,strategyOverrides};
   });
 }
 const defense=useDefense(active&&storedSettings.mode==='REAL');
 const dirty=defense.dirty||celebrationDirty||emailDirty||telegramDirty||storageDirty||rawDirty||credentialsDirty||JSON.stringify(draft)!==JSON.stringify(base.current.settings)||JSON.stringify(newsDraft)!==JSON.stringify(base.current.news);
 useEffect(()=>{if(!dirty){const s=migrateSizing(storedSettings);base.current={settings:s,news:news?.settings};setDraft(s);setNewsDraft(news?.settings);}},[storedSettings,news?.settings,dirty]);
 const guard=useConfigurationGuard(dirty,active);
 const settings={...draft,...(custom||{}),mode:storedSettings.mode},isReal=settings.mode==='REAL';
 const {hidden:balanceHidden}=useBalanceVisibility();
 const usdt=account?.assets?.find(a=>a.asset==='USDT');
 const update=(key,value)=>setDraft(old=>{
  if(chosen&&!custom)return old;
  if(chosen&&custom&&key in strategyFields({...settings,[key]:value})){
    const next={...old.strategyOverrides[chosen.id],[key]:value};
    if(key==='sizeUnit'&&value==='RISK_USDT')Object.assign(next,{gridEnabled:false,slEnabled:true});
    return {...old,strategyOverrides:{...old.strategyOverrides,[chosen.id]:next}};
  }
  return {...old,[key]:value};
 });const numeric=key=>e=>update(key,e.target.value);
 const discard=()=>{defense.discard();setDraft(migrateSizing(storedSettings));setNewsDraft(news?.settings);base.current={settings:migrateSizing(storedSettings),news:news?.settings};setCelebrationDirty(false);setEmailDirty(false);setTelegramDirty(false);setStorageDirty(false);setRawDirty(false);setCredentialsDirty(false);setDiscardToken(n=>n+1);setError('');};
 const save=async()=>{
  setError('');setSaving(true);
  try{
   if(form.current?.querySelector('[data-numeric-invalid="true"]'))throw Error('Revisá los campos numéricos marcados antes de guardar.');
   const changes=Object.fromEntries(Object.entries(draft).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(base.current.settings[key])));
   const next=validateConfiguration({...migrateSizing(storedSettings),...changes,mode:storedSettings.mode});
   if(next.strategyOverrides)next.strategyOverrides=validatedStrategies(next,available);
   for(const p of available)if(p.enabled&&p.entryLogic==='MOMENTUM'&&!ownStrategy(next,p))throw Error('Activá una estrategia propia para '+p.name+'.');
   if(newsDraft&&(![2,5,15].includes(Number(newsDraft.minutes))||!(Number(newsDraft.volume)>=0&&Number(newsDraft.volume)<=100)))throw Error('Revisá frecuencia y volumen de noticias.');
   if(newsDraft&&(!Number.isFinite(Number(newsDraft.speechPauseSeconds??6))||Number(newsDraft.speechPauseSeconds??6)<0||Number(newsDraft.speechPauseSeconds??6)>120))throw Error('La pausa entre noticias debe estar entre 0 y 120 segundos.');
   // Check storage before credential verification; secrets never enter localStorage.
   localStorage.setItem('fs-config-write-check','1');localStorage.removeItem('fs-config-write-check');
   if(celebrationDirty)await celebrationSave.current?.();
   if(emailDirty)await emailSave.current?.();
   if(telegramDirty)await telegramSave.current?.();
   if(storageDirty)await storageSave.current?.();
   if(credentialsDirty)await credentialSave.current?.();
   if(defense.dirty)await defense.save();
   if(newsDraft)news?.setSettings(newsDraft);
   try{await setSettings(next);}catch(e){if(news?.settings)news.setSettings(news.settings);throw e;}
   base.current={settings:next,news:newsDraft};setDraft(next);setRawDirty(false);setCredentialsDirty(false);setSaved(Date.now());return true;
  }catch(e){setError(e.message||'No se pudo guardar. Tus cambios siguen pendientes.');return false;}finally{setSaving(false);}
 };
 const field=(key,label,min,max,step=.01,integer=false,disabled=false)=><TextField key={key} type="number" label={label} value={settings[key]} onChange={numeric(key)} inputProps={{min,max,step}} integer={integer} disabled={disabled}/>;
 const toggle=(key,label)=><FormControlLabel label={label} control={<Switch size="small" checked={!!settings[key]} onChange={(_,v)=>update(key,v)}/>}/>;
 return <Box ref={form} onChangeCapture={()=>setRawDirty(true)} sx={{maxWidth:1800,mx:'auto',p:2,'& .MuiInputBase-inputSizeSmall':{py:.9},'& .MuiInputBase-root':{fontSize:14},'& .MuiFormControl-root':{minWidth:0,width:'100%'},'& .MuiFormControlLabel-label':{fontSize:13}}}>
 <Typography variant="h5" sx={{mb:2,fontWeight:700}}>Configuración</Typography>
 <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'210px minmax(0,1fr)'},gap:3}}>
 <SectionNavigation label="Secciones de configuración" value={section} onChange={setSection} items={['Estrategia','Sonidos','Noticias y anuncios','Telegram','Email','Fuentes','Conexión y diagnóstico','Almacenamiento','Apariencia'].map(name=>({id:name,label:name}))}/>
 <Box key={discardToken} sx={{minWidth:0,'@keyframes configEnter':{from:{opacity:0,transform:'translateX(8px)'},to:{opacity:1,transform:'translateX(0)'}},'& .config-section':{animation:'configEnter 190ms ease-out'},'@media(prefers-reduced-motion: reduce)':{'& .config-section':{animation:'none'}}}}>
 <Box className="config-section" hidden={section!=='Estrategia'}>
 {isReal&&available.length>0&&<Paper sx={{...card,mb:2,display:'flex',alignItems:'center',gap:2,flexWrap:'wrap'}}>
 <Box sx={{width:300}}><TextField select label="Configurar estrategia para" value={chosen?.id||'general'} onChange={e=>{setStrategyId(e.target.value);setError('');}}>
 <MenuItem value="general">Configuración general</MenuItem>
 {available.map(p=><MenuItem key={p.id} value={p.id}>{p.name}{p.entryLogic==='MOMENTUM'?' · Momentum LONG':''}</MenuItem>)}
 </TextField></Box>
 {chosen&&<FormControlLabel control={<Switch checked={!!custom} onChange={(_,v)=>setOwn(v)}/>} label="Estrategia propia"/>}
 {chosen&&!custom&&<Typography variant="caption">{momentum?'Activá la estrategia propia y elegí el importe para Momentum.':'Usa la configuración general.'}</Typography>}
 </Paper>}
 <Box component="fieldset" key={chosen?.id||'general'} disabled={!!chosen&&!custom} sx={{border:0,p:0,m:0,minWidth:0,display:'grid',gridTemplateColumns:{xs:'1fr',lg:'repeat(2,minmax(0,1fr))'},gap:2}}>
 <Paper sx={card}><Typography variant="h6">Entrada y presupuesto</Typography><Box sx={cells}>
 <TextField label="Saldo (USDT)" type={isReal?'text':'number'} value={isReal?balanceHidden?'••••':usdt?Number(usdt.walletBalance).toLocaleString('es-AR',{maximumFractionDigits:0}):'':settings.simulatedBalance} InputProps={{readOnly:isReal,endAdornment:isReal?<BalanceEye/>:undefined}} inputProps={{min:.00000001,step:.01}} onChange={isReal?undefined:numeric('simulatedBalance')} helperText={isReal?(accountError?'Saldo sin actualizar':!usdt?'Esperando saldo de Binance':undefined):undefined}/>
 <TextField select label="Importe en" value={settings.sizeUnit} onChange={numeric('sizeUnit')}><MenuItem value="MARGIN_USDT">USDT</MenuItem><MenuItem value="BALANCE_MARGIN_PERCENT">% del disponible</MenuItem>{custom&&<MenuItem value="RISK_USDT">Riesgo por operación (USDT)</MenuItem>}</TextField>
 {settings.sizeUnit==='RISK_USDT'?field('riskUSDT','Riesgo previsto (USDT)',.00000001):settings.sizeUnit==='BALANCE_MARGIN_PERCENT'?<Box>{field('walletPercent','Disponible / operación (%)',.00000001,100)}{isReal&&<CapitalRate id={custom?chosen.id:'general'} base={settings.walletPercent}/>}</Box>:field('entryMargin','Importe por operación (USDT)',.00000001)}
 {field('maxOpenPositions',chosen?'Máx. de esta alerta':'Máx. posiciones abiertas',1,50,1,true)}{field('leverage','Apalancamiento máximo',1,125,1,true)}
 <TextField select label="Margen" value={settings.marginType} onChange={numeric('marginType')}><MenuItem value="CROSSED">CROSS</MenuItem><MenuItem value="ISOLATED">ISOLATED</MenuItem></TextField>
 {!isReal&&field('simulationFeePercent','Comisión SIM (%)',0,5)}
 </Box></Paper>
 {chosen?<Paper sx={card}><Typography variant="h6">Automático REAL</Typography>
 <Typography display="block" variant="caption">Mercado · Máximo global de {draft.maxOpenPositions} posiciones</Typography>
 <Box>{toggle('blockAfterClose','No automático al cerrar')}</Box>
 <FormControlLabel label="Heredar reducción defensiva global" control={<Switch size="small" checked={settings.defensePolicy!=='off'} onChange={(_,v)=>update('defensePolicy',v?'inherit':'off')}/>}/>
 {settings.sizeUnit==='RISK_USDT'&&<Typography variant="caption" display="block">Con SL y sin grid. La pérdida efectiva puede superar el importe previsto.</Typography>}
 </Paper>:<Paper sx={card}><Typography variant="h6">Entrada limitada</Typography><Box sx={{...cells,gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>{field('firstPricePercent','Primera entrada (%)',-99,1000)}{field('entryTimeoutSeconds','Vencimiento sin entrada (s)',1,86400,1,true)}</Box></Paper>}
 <Paper sx={card}><Box sx={{display:'flex',justifyContent:'space-between'}}><Typography variant="h6">Grid / DCA</Typography>{toggle('gridEnabled','Activado')}</Box><Box sx={cells}>
 {field('gridOrders','Órdenes totales',1,isReal?21:30,1,true,!settings.gridEnabled)}
 <GridDistanceFields compact fixedDraft step={settings.gridStepPercent} initial={settings.gridInitialStepPercent} multiplier={settings.gridDistanceMultiplier} onStep={v=>update('gridStepPercent',v)} onInitial={v=>update('gridInitialStepPercent',v)} onMultiplier={v=>update('gridDistanceMultiplier',v)} disabled={!settings.gridEnabled}/>
 {field('gridFactor','Factor de importe',.00000001,undefined,.01,false,!settings.gridEnabled)}
 </Box></Paper>
 <Paper sx={card}><Typography variant="h6">Protección y salidas</Typography><Box sx={cells}>
 <Box>{toggle('tpEnabled','Take Profit')}<Box sx={{mt:1}}>{field('tpPercent','TP (%)',.00000001,undefined,.01,false,!settings.tpEnabled)}</Box></Box>
 <Box>{toggle('trailingEnabled','Trailing TP')}<Box sx={{mt:1}}>{field('trailingActivationPercent','Activación (%)',.00000001,undefined,.01,false,!settings.trailingEnabled)}<Box sx={{mt:1.5}}>{field('trailingCallbackPercent','Callback / retroceso (%)',.00000001,undefined,.01,false,!settings.trailingEnabled)}</Box></Box></Box>
 <Box>{toggle('slEnabled','Stop Loss')}<Box sx={{mt:1}}>{field('slPercent','SL (%)',.00000001,undefined,.01,false,!settings.slEnabled)}</Box></Box>
 </Box>{isReal&&!chosen&&defense.control}</Paper></Box></Box>
 <Box className="config-section" hidden={section!=='Sonidos'}><Paper sx={card}><Box sx={{display:'grid',gap:2}}>
      <Box>
        <Typography variant="h6">Volumen general de alertas</Typography><Typography variant="caption">Al guardar se aplica el mismo volumen a todos los perfiles y avisos de alta volatilidad.</Typography><Slider aria-label="Volumen general de alertas" value={Number(settings.alertVolume??70)} valueLabelDisplay="auto" min={0} max={100} onChange={(_,v)=>update('alertVolume',v)}/><Divider sx={{my:2}}/><Typography variant="h6">Sonido de cierre</Typography>
        <TextField select label="Aviso de cierre" value={!settings.closeSoundEnabled?'OFF':settings.closeVoiceEnabled?'VOICE':'SOUND'} onChange={e=>{const mode=e.target.value;setDraft({...settings,closeSoundEnabled:mode!=='OFF',closeVoiceEnabled:mode==='VOICE'});}}>
          <MenuItem value="OFF">Silencio</MenuItem><MenuItem value="VOICE">Dalia: par cerrado</MenuItem><MenuItem value="SOUND">Sonido</MenuItem>
        </TextField>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField select disabled={!settings.closeSoundEnabled||!!settings.closeVoiceEnabled} sx={{width:{xs:'100%',sm:190}}} label="Sonido de cierre" value={settings.closeSoundChoice} onChange={e => update('closeSoundChoice', Number(e.target.value))}>
            {['Descenso suave', 'Ascenso suave', 'Toque breve', 'Doble tono', 'Tres notas'].map((name, index) => <MenuItem key={name} value={index + 1}>{index + 1} · {name}</MenuItem>)}
          </TextField>
          <Box sx={{ flex: 1, minWidth: 160 }}><Typography variant="body2">Volumen cierre · {settings.closeSoundVolume}%</Typography><Slider aria-label="Volumen de cierre" value={settings.closeSoundVolume} min={0} max={100} onChange={(_, value) => update('closeSoundVolume', value)} /></Box>
          <Button disabled={!settings.closeSoundEnabled || settings.closeSoundVolume <= 0} onClick={async () => setSoundMessage(await playCloseSound(true,'BTCUSDT',settings) ? 'Sonido de cierre OK.' : 'No se pudo reproducir.')}>Probar cierre</Button>
        </Box>
      </Box>
      <Divider />
      <Box>
        <Typography variant="h6">Sonido de ejecución</Typography>
        <FormControlLabel control={<Switch checked={settings.entrySoundEnabled}
          onChange={(_, checked) => update('entrySoundEnabled', checked)} />} label="Sonido corto al ejecutarse una entrada o DCA" />
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="body2">Volumen ejecución · {settings.entrySoundVolume}%</Typography>
            <Slider aria-label="Volumen de ejecución" value={Number(settings.entrySoundVolume)} min={0} max={100} onChange={(_, value) => update('entrySoundVolume', value)} />
          </Box>
          <Button variant="outlined" disabled={!settings.entrySoundEnabled || settings.entrySoundVolume <= 0}
            onClick={async () => setSoundMessage(await testEntrySound(settings) ? 'Sonido de ejecución OK.' : 'No se pudo reproducir.')}>Probar</Button>
        </Box>
        {soundMessage && <Typography variant="caption">{soundMessage}</Typography>}
      </Box>

 </Box></Paper></Box><Box className="config-section" hidden={section!=='Noticias y anuncios'}><Paper sx={card}><NewsSettings draft={newsDraft} onDraft={setNewsDraft}/><AnnouncementSettings draft={newsDraft} onDraft={setNewsDraft}/><RadarSettings draft={newsDraft} onDraft={setNewsDraft}/></Paper></Box>
 <Box className="config-section" hidden={section!=='Fuentes'}><Paper sx={card}><CelebrationSettings commitRef={celebrationSave} onDirty={setCelebrationDirty}/></Paper></Box>
 <Box className="config-section" hidden={section!=='Email'}><Paper sx={card}><EmailSettings commitRef={emailSave} onDirty={setEmailDirty} active={active&&section==='Email'}/></Paper></Box>
 <Box className="config-section" hidden={section!=='Telegram'}><Paper sx={card}><TelegramSettings commitRef={telegramSave} onDirty={setTelegramDirty} active={active&&section==='Telegram'}/></Paper></Box>
 <Box className="config-section" hidden={section!=='Conexión y diagnóstico'}><Paper sx={card}><Typography variant="h6">Conexión Binance</Typography><BinanceConnection visible={active&&section==='Conexión y diagnóstico'} onConnected={result=>result?.sameAccount?refresh?.():reset?.()} commitRef={credentialSave} onDirty={setCredentialsDirty} discardToken={discardToken}/></Paper></Box>
 <Box className="config-section" hidden={section!=='Almacenamiento'}><Paper sx={card}><BacktestStorage commitRef={storageSave} onDirty={setStorageDirty} active={active&&section==='Almacenamiento'}/></Paper></Box>
 <Box className="config-section" hidden={section!=='Apariencia'}><Paper sx={card}><Typography variant="h6">Apariencia</Typography><TextField select label="Tema" value={settings.appearanceTheme||'classic'} onChange={numeric('appearanceTheme')}>{Object.entries(THEMES).map(([key,t])=><MenuItem key={key} value={key}>{t.name}</MenuItem>)}</TextField><Typography variant="caption">Vista previa. GUARDAR conserva el tema.</Typography><Button onClick={()=>{if(window.confirm('¿Restablecer la distribución de Operar? No cambia órdenes ni estrategias.')){localStorage.removeItem('fs-workspace-layout');window.dispatchEvent(new Event('futura-reset-layout'));}}}>Restablecer distribución de Operar</Button><Typography variant="body2" color="text.secondary">Las transiciones respetan la preferencia de movimiento reducido de Windows.</Typography></Paper></Box>
 {error&&<Alert severity="error" sx={{mt:2}}>{error}</Alert>}
 <Box sx={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:2,mt:2}}><Typography variant="caption" color="text.secondary">{dirty?'Cambios sin guardar':''}</Typography><Button variant="contained" disabled={saving} onClick={save}>GUARDAR</Button></Box>
 </Box></Box>
 <Snackbar key={saved} open={!!saved} autoHideDuration={3000} onClose={(_,reason)=>{if(reason!=='clickaway')setSaved(0);}} message="Configuración guardada"/>
 <Dialog open={!!guard.pending} onClose={guard.cancel}><DialogTitle>Cambios sin guardar</DialogTitle><DialogContent>¿Querés guardar la configuración antes de salir?{error&&<Alert severity="error">{error}</Alert>}</DialogContent><DialogActions><Button disabled={saving} onClick={guard.cancel}>Cancelar</Button><Button disabled={saving} onClick={()=>{discard();guard.leave();}}>Descartar</Button><Button disabled={saving} onClick={async()=>{if(await save())guard.leave();}}>Guardar</Button></DialogActions></Dialog>
 </Box>;
}
