import {alertIssues,numericLimits} from '../services/strategyProfiles';
import CapitalRate from './CapitalRate';
import PortableAlerts from './PortableAlerts';
import MomentumFields from './MomentumFields';
import ExclusiveBudget from './ExclusiveBudget';
import TextField from './EditableField';
import {VolatilityWatchSettings} from './VolatilityWatch';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, Switch, Typography, Paper } from '@mui/material';
import { useMarket } from '../context/MarketContext';
import { SOUND_OPTIONS } from '../services/alertSound';
import { alpha } from '@mui/material/styles';

export default function Settings() {
  const { importAlerts, postBlocks,updatePair,exclusiveError, settings, profiles, saveProfile, toggleProfile, deleteProfile, audioStatus, audioError, testSound } = useMarket();
  const [editing, setEditing] = useState(profiles?.[0]?.id || null);
  const [draft, setDraft] = useState({ ...settings, ...profiles?.[0], direction: profiles?.[0]?.direction || 'BOTH' });
  const form=useRef(null);
  const [error, setError] = useState('');
  const [attempted,setAttempted]=useState(false);
  const [formVersion,resetFields]=React.useReducer(n=>n+1,0);
  const issues=alertIssues(draft);
  const feedback=key=>attempted&&issues[key]?{error:true,helperText:issues[key]}:{};
  const resetEditor=()=>{resetFields();setAttempted(false);setError('');setSaved(false);};
  const signal = key => event => setDraft(old => ({ ...old, [key]: event.target.value }));
  const save = () => {
    setAttempted(true);setSaved(false);setError('');
    if(Object.keys(issues).length||form.current?.querySelector('[data-numeric-invalid="true"]')){
      requestAnimationFrame(()=>{
        const input=form.current?.querySelector('[aria-invalid="true"]');
        input?.scrollIntoView?.({block:'center'});
        input?.focus({preventScroll:true});
      });
      return;
    }
    try { const id = saveProfile(draft, editing); if (id) setEditing(id); setAttempted(false); setError(''); setSaved(true); clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => setSaved(false), 3000); }
    catch (e) { setError(e.message); }
  };

  const [saved, setSaved] = useState(false);
  const saveTimer = useRef();
  useEffect(() => () => clearTimeout(saveTimer.current), []);
  const update = (key, value) => setDraft(old => ({ ...old, [key]: value }));
  const set = key => event => update(key, event.target.value);
  const test = type => testSound(type, draft);
  return <><Paper ref={form} sx={{ p: 2, maxWidth: 1040, mx: 'auto' }}>
    <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, mb: 1 }}>
      
      <Typography role="status" aria-live="polite" variant="caption" color="text.secondary"
        sx={{ minHeight: '1.5em' }}>{saved ? 'Guardado' : ''}</Typography>
    </Box>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(250px, 310px) minmax(300px, 1fr)' }, gap: 3, alignItems: 'start' }}>
    <Box sx={{ display: 'grid', gap: 1.5, '& .MuiTextField-root': { width: '100%' } }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography variant="subtitle1">{profiles?.find(p => p.id === editing)?.name || 'Nueva alerta'}</Typography><Button onClick={() => {resetEditor();setEditing(null);setDraft({...settings,direction:'BOTH'});}}>Nueva alerta</Button></Box>
      {draft.exclusiveSymbol&&<Alert severity="info">Exclusiva: {draft.exclusiveSymbol}. Compara cierres de velas de 1 minuto. Conserva la estrategia del candidato; apagada también reserva el par. Eliminála para volver a las alertas generales.</Alert>}
      <Box key={formVersion} component="fieldset" disabled={!!draft.exclusiveSymbol} sx={{border:0,p:0,m:0,display:'grid',gap:1.5}}>
      {!draft.exclusiveSymbol&&<MomentumFields draft={draft} setDraft={setDraft} feedback={feedback}/>}
      <TextField disabled={!!draft.exclusiveSymbol} size="small" label="Movimiento para alerta (%)" type="number" validateOnChange {...feedback('threshold')} inputProps={{ min: .000001 }} value={draft.threshold} onChange={signal('threshold')} />
      <TextField key={draft.entryLogic} size="small" label="Ventana de tiempo (minutos)" type="number" validateOnChange {...(draft.entryLogic==='MOMENTUM'?numericLimits('windowMinutes'):{inputProps:{min:.000001,step:1}})} {...feedback('windowMinutes')} value={draft.windowMinutes} onChange={signal('windowMinutes')} />
      <TextField size="small" disabled={draft.entryLogic==='MOMENTUM'} select label="Movimiento que detecta" SelectProps={{ native: true }} value={draft.direction} onChange={signal('direction')}>
        <option value="UP">Alcista</option><option value="DOWN">Bajista</option><option value="BOTH">Ambas</option>
      </TextField>
      <TextField size="small" label="Precio mínimo (USDT)" type="number" validateOnChange {...feedback('minPrice')} inputProps={{ min: 0, step: .000001 }} value={draft.minPrice} onChange={signal('minPrice')} />
      <TextField size="small" label="Volumen mínimo 24 h (millones USDT)" type="number" validateOnChange {...feedback('minVolume')} inputProps={{ min: 0, step: 1 }} value={Number(draft.minVolume || 0) / 1000000} onChange={e => setDraft(old => ({ ...old, minVolume: Number(e.target.value) * 1000000 }))} />
      <TextField size="small" label="Lista blanca" value={draft.whitelist} onChange={signal('whitelist')}
        placeholder="BTCUSDT, ETHUSDT, SOLUSDT" helperText="Estos pares omiten precio y volumen mínimos. Los demás pares siguen usando esos filtros. Todos deben cumplir la señal." {...feedback("whitelist")} multiline minRows={2} />
      </Box>
      <TextField size="small" label="Solo LONG" {...feedback('onlyLong')} value={draft.onlyLong||''} onChange={signal('onlyLong')} placeholder="BTCUSDT, ETHUSDT" multiline minRows={2}/>
      <TextField size="small" label={draft.entryLogic==='MOMENTUM'?'Excluir de Momentum':'Solo SHORT'} {...feedback('onlyShort')} value={draft.onlyShort||''} onChange={signal('onlyShort')} placeholder="BTCUSDT, ETHUSDT" multiline minRows={2}/>
      <TextField size="small" label="No automático" {...feedback('noAutomatic')} value={draft.noAutomatic??settings.noAutomatic??''} onChange={signal('noAutomatic')} placeholder="BTCUSDT, ETHUSDT" multiline minRows={2}/>
      {!!Object.keys(postBlocks||{}).length&&<Box><Typography variant="caption">No automático por cierre · tocá para habilitar</Typography>{Object.keys(postBlocks).map(s=><Button key={s} size="small" onClick={()=>updatePair(s,'','AUTO').catch(e=>setError(e.message))}>{s} ×</Button>)}</Box>}
      {draft.strategy&&<ExclusiveBudget feedback={feedback('budget')} value={draft.strategy.budget} onChange={budget=>setDraft(old=>({...old,strategy:{...old.strategy,budget}}))} research={draft.research?.config}/>}
      {draft.strategy?.budget?.unit==='PERCENT'&&<CapitalRate id={editing} base={draft.strategy.budget.amount}/>}
      {draft.strategy&&<Typography variant="body2">{draft.strategy.leverage}x · CROSS. Órdenes {(draft.strategy.grid?.count||0)+1}, separación {draft.strategy.grid?.stepPercent||'—'}%, factor {draft.strategy.grid?.factor||'—'}. TP {draft.strategy.protection.tpEnabled?draft.strategy.protection.tpPercent+'%':'apagado'} · SL {draft.strategy.protection.slPercent}% · trailing {draft.strategy.protection.activationPercent||'apagado'} / {draft.strategy.protection.callbackPercent||'—'}%{draft.strategy.protection.maxHours!==undefined?` · duración máxima ${draft.strategy.protection.maxHours} h (requiere la app abierta)`:''}. El presupuesto se aplica solo a posiciones nuevas; los demás parámetros conservan la estrategia del candidato.</Typography>}
    </Box>
    <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0 }}>
      <Typography variant="subtitle1">Sonidos de alerta</Typography>
      <TextField size="small" select label="Tipo de aviso" SelectProps={{native:true}} value={draft.voiceEnabled!==false?(draft.voiceStyle==='dalia'?'DALIA':draft.voiceStyle==='female'?'FEMALE':'VOICE'):'SOUND'} onChange={e=>setDraft(old=>({...old,voiceEnabled:e.target.value!=='SOUND',voiceStyle:e.target.value==='DALIA'?'dalia':e.target.value==='FEMALE'?'female':'male'}))}>
        <option value="DALIA">Dalia · México · femenina natural</option><option value="VOICE">Voz masculina · Androide digital</option><option value="FEMALE">Voz femenina · Androide digital</option><option value="SOUND">Sonido elegido para LONG / SHORT</option>
      </TextField>
      {draft.voiceEnabled!==false&&<Typography variant="caption">Dice solamente long o short y el par deletreado. Voz local, sin conexión adicional.</Typography>}
      <FormControlLabel label="Activar sonidos de alertas" control={<Switch
        checked={draft.soundEnabled !== false}
        onChange={(_, checked) => update('soundEnabled', checked)} />} />
      <Typography variant="caption">Volumen general en Configuración → Sonidos. Se aplica a todas las alertas al guardar.</Typography>
      {['LONG', 'SHORT'].map(type => <Box key={type} sx={theme => ({
        display: 'flex', gap: 1, alignItems: 'center', p: 1.5, borderRadius: 1,
        borderLeft: '3px solid', borderLeftColor: type === 'LONG' ? 'success.main' : 'error.main',
        backgroundColor: alpha(theme.palette[type === 'LONG' ? 'success' : 'error'].main, 0.06)
      })}>
        <TextField disabled={draft.voiceEnabled!==false} size="small" select fullWidth label={'Sonido alternativo para ' + type} SelectProps={{ native: true }}
          color={type === 'LONG' ? 'success' : 'error'}
          value={type === 'LONG' ? draft.longSound || 'ascenso' : draft.shortSound || 'descenso'}
          onChange={set(type === 'LONG' ? 'longSound' : 'shortSound')}>
          {SOUND_OPTIONS.map(sound => <option key={sound.id} value={sound.id}>{sound.name}</option>)}
        </TextField>
        <Button variant="outlined" color={type === 'LONG' ? 'success' : 'error'} sx={{ minWidth: 100 }} onClick={() => test(type)}
          disabled={audioStatus === 'testing' || draft.soundEnabled === false || Number(draft.soundVolume ?? 70) === 0}>
          Probar {type}
        </Button>
      </Box>)}
      {audioStatus === 'error' && <Alert severity="warning">{audioError}</Alert>}
    </Box>
    </Box>
    <Box sx={{ display: 'grid', gap: 1, mt: 2 }}>
      <Button variant="contained" onClick={save}>{editing ? 'Guardar cambios' : 'Guardar alerta'}</Button>
      {draft.entryLogic==='MOMENTUM'&&<Typography variant="caption">Las nuevas alertas Momentum quedan apagadas. Guardá una estrategia propia en Configuración → Estrategia antes de activarlas.</Typography>}
      {exclusiveError&&<Alert severity="warning">Alertas exclusivas: {exclusiveError}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {importAlerts&&<PortableAlerts profiles={profiles||[]} onImport={importAlerts}/>}
      {(profiles || []).map(profile => <Box key={profile.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid', borderColor: 'divider', pb: .5 }}>
        <Button onClick={() => { resetEditor(); setEditing(profile.id); setDraft({ ...settings, ...profile }); setError(''); }}>{profile.name}{profile.entryLogic==='MOMENTUM'?' · Momentum LONG':''}</Button>
        <Typography variant="caption">{profile.threshold}% · {profile.windowMinutes} min · {{ UP: 'Alcista', DOWN: 'Bajista', BOTH: 'Ambas' }[profile.direction]}</Typography>
        <FormControlLabel sx={{ ml: 'auto' }} label={profile.enabled ? 'ON' : 'OFF'} control={<Switch inputProps={{ 'aria-label': 'Activar ' + profile.name }} checked={profile.enabled} onChange={() => toggleProfile(profile.id)} />} />
        <Button color="error" size="small" onClick={() => { deleteProfile(profile.id); if (editing === profile.id) setEditing(null); }}>Eliminar</Button>
      </Box>)}
    </Box>
  </Paper><VolatilityWatchSettings/></>;
}



