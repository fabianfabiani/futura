import {useVisualTicket} from './VisualGrid';
import {manualProtectionSettings} from '../services/manualProtection';
import GridPresetList from './GridPresetList';
import {ticketStyle,ticketCard,ticketTabs} from './OrderTicketStyle';
import GridDistanceFields from './GridDistanceFields';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, Checkbox, Tabs, Tab, ToggleButton, ToggleButtonGroup, MenuItem, TextField, Typography } from '@mui/material';
import { TicketGrid } from './TerminalPresentation';

function loadPresets() { try { return JSON.parse(localStorage.getItem('fs-real-manual-presets-v1')) || []; } catch { return []; } }
function useDraft(key, initial) {
  const storageKey='fs-real-ticket-v1:'+key;
  const read=useCallback(()=>{try {const saved=JSON.parse(localStorage.getItem(storageKey));return typeof saved===typeof initial?saved:initial;}catch{return initial;}},[storageKey,initial]);
  const [drafts,setDrafts]=useState({});
  const value=Object.prototype.hasOwnProperty.call(drafts,storageKey)?drafts[storageKey]:read();
  const setValue=useCallback(next=>setDrafts(previous=>{const old=Object.prototype.hasOwnProperty.call(previous,storageKey)?previous[storageKey]:read();return {...previous,[storageKey]:typeof next==='function'?next(old):next};}),[storageKey,read]);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(value));}catch{}},[storageKey,value]);
  return [value,setValue];
}

export default function RealManualTicket({ engine, maxOpenPositions = 5 }) {
  const [panel,setPanel]=useDraft('panel','SINGLE');
  const [withGrid,setWithGrid]=useDraft('withGrid',false),[gridCount,setGridCount]=useDraft('gridCount','4'),[gridStep,setGridStep]=useDraft('gridStep','0.5'),[gridFactor,setGridFactor]=useDraft('gridFactor','1.8');
  const [gridInitial,setGridInitial]=useDraft('gridInitial','1.8'),[gridMultiplier,setGridMultiplier]=useDraft('gridMultiplier','');
  useEffect(()=>{if(panel==='SINGLE'&&withGrid)setPanel('GRID');else if(panel==='GRID'&&!withGrid)setPanel('SINGLE');},[panel,withGrid,setPanel]);
  const selectPanel=v=>{if(busy)return;setPanel(v);if(v==='GRID'||v==='SINGLE')setWithGrid(v==='GRID');};
  const spacing=gridMultiplier!==''?{initialStepPercent:gridInitial,distanceMultiplier:gridMultiplier}:{};
  const [entryType,setEntryType]=useDraft(withGrid?'entryType':'singleEntryType','MARKET'),[limitPrice,setLimitPrice]=useDraft(engine.selectedSymbol+':limitPrice','');
  const [reducePercent,setReducePercent]=useDraft('reducePercent','25');
  const [unit, setUnit] = useDraft(withGrid?'unit':'singleUnit','USDT'), [amount, setAmount] = useDraft(withGrid?'amount':'singleAmount','5');
  const [tpEnabled,setTpEnabled]=useDraft('tpEnabled',true),[slEnabled,setSlEnabled]=useDraft('slEnabled',true);
  const [tp, setTp] = useDraft('tp','0.65'), [sl, setSl] = useDraft('sl','3');
  const [trailing, setTrailing] = useDraft('trailing',false), [activation, setActivation] = useDraft('activation','0.65'), [callback, setCallback] = useDraft('callback','0.02');
  const [leverage,setLeverage]=useDraft(engine.selectedSymbol+':requestedLeverage',''),[marginType,setMarginType]=useDraft(engine.selectedSymbol+':margin','');
  const previousPanel=useRef(null);
  useEffect(()=>{if(panel==='SINGLE'&&!withGrid&&previousPanel.current!=='SINGLE'){setEntryType('MARKET');setUnit('USDT');}previousPanel.current=panel;},[panel,withGrid,setEntryType,setUnit]);
  const [settingsError,setSettingsError]=useState('');
  const [effectiveLeverage,setEffectiveLeverage]=useState(null);
  const [fieldIssue,setFieldIssue]=useState(null);const protectionFields=useRef({});
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [presets,setPresets]=useState(loadPresets),[selected,setSelected]=useState(''),[name,setName]=useState('');
  useEffect(()=>{if(fieldIssue&&panel==='PROTECTION'&&!busy)protectionFields.current[fieldIssue.field]?.focus();},[fieldIssue,panel,busy]);
  const checkedProtection=()=>{try{return manualProtectionSettings({tpEnabled,slEnabled,tp,sl,trailing,activation,callback});}catch(e){setFieldIssue({field:e.field,message:e.message});setPanel('PROTECTION');throw e;}};
  useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(''),3000);return()=>clearTimeout(timer);},[message]);
  const mounted = useRef(true), lock = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const readSymbolSettings=engine.queries.symbolSettings;
  useEffect(()=>{
    let live=true;setEffectiveLeverage(null);
    if(engine.capabilities.create&&readSymbolSettings)readSymbolSettings({symbol:engine.selectedSymbol}).then(data=>{
      if(live){setEffectiveLeverage(data.effectiveLeverage??data.leverage);setLeverage(previous=>previous||String(data.requestedLeverage??10));setMarginType(previous=>previous||data.marginType);}
    }).catch(e=>{if(live)setSettingsError(e.message);});
    return ()=>{live=false;};
  },[engine.selectedSymbol,engine.capabilities.create,readSymbolSettings,setLeverage,setMarginType]);
  const recoveredGrid=(engine.grids||[]).some(g=>g.symbol===engine.selectedSymbol&&g.status==='ACTIVE');
  useEffect(()=>{
    if(recoveredGrid)setError(previous=>/^Entrada (confirmada; grid pendiente:|ejecutada; grid no activado)/.test(previous)?'':previous);
  },[recoveredGrid,error]);
  const position = engine.positions.find(p => p.symbol === engine.selectedSymbol);
  const change = setter => event => { setter(event.target.value.replace(',', '.'));  };
  async function run(fn) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setFieldIssue(null); setError(''); setMessage('');
    try { await fn(); } catch(e) { if (mounted.current) setError(e.message); }
    finally { visual.freeze?.(null);lock.current = false; if (mounted.current) setBusy(false); }
  }
  function receipt(result) {
    if(result?.appliedSettings){setEffectiveLeverage(result.appliedSettings.effectiveLeverage??result.appliedSettings.leverage);setLeverage(String(result.appliedSettings.requestedLeverage??result.appliedSettings.leverage));setMarginType(result.appliedSettings.marginType);}
    if(result?.entry){receipt(result.entry);return;}
    if (!mounted.current) return;
    setMessage(result ? (result.status==='FILLED'?'Entrada ejecutada.':result.status==='NEW'?'Orden aceptada por Binance.':'Solicitud verificada.') : 'No hay envíos pendientes de verificar.');
    if (result?.protectionError) setError(result.protectionError);
  }
  const visual=useVisualTicket({entryType,limitPrice,unit,amount,leverage:Number(leverage||10),marginType,
    gridOrders:Number(gridCount),factor:gridFactor,stepPercent:gridStep,...spacing,slEnabled,sl},withGrid,busy);
  const send = side => run(async () => {
    const budget={unit:unit==='USDT'?'NOTIONAL':unit,amount};
    if(visual.active&&(position||!visual.allowed(side==='BUY'?'LONG':'SHORT')))return;
    const drawing=visual.active?visual.plan:null;
    
    if(entryType==='LIMIT'&&(!Number.isFinite(Number(limitPrice))||Number(limitPrice)<=0))throw Error('Ingresá el precio de la entrada límite.');
    if(position&&withGrid&&entryType==='LIMIT')throw Error('Para reentradas Grid elegí Mercado; Límite está disponible con Orden única.');
    if(position){receipt(await engine.actions.adjustPosition({...position,availableForAdjustment:engine.account?.available},side,budget,{entryType,limitPrice,...(withGrid?{grid:{count:Number(gridCount),stepPercent:gridStep,factor:gridFactor,...spacing}}:{})}));return;}
    const protection=checkedProtection();
    let requestedMargin=marginType;if(!requestedMargin&&readSymbolSettings)requestedMargin=(await readSymbolSettings({symbol:engine.selectedSymbol})).marginType;
    if(drawing)visual.freeze(drawing);
    const result = await engine.actions.executeManual({ symbol: engine.selectedSymbol, side, entryType, ...(entryType==='LIMIT'?{limitPrice:drawing?.limitPrice||limitPrice}:{}), ...(drawing?{visual:drawing.payload}:{}), ...(requestedMargin?{settings:{leverage:Number(leverage||10),marginType:requestedMargin}}:{}), budget, ...(withGrid?{grid:{count:Number(gridCount)-1,stepPercent:gridStep,factor:gridFactor,...spacing},maxOpenPositions:Number(maxOpenPositions)}:{}),
      protection });
    if(drawing&&result&&!result.protectionError&&!result.entry?.protectionError){visual.exit();return;}
    receipt(result);
  });
  const ready = engine.capabilities.create && !busy;
  const input = (label,value,setter) => <TextField size="small" label={label} value={value} onChange={change(setter)} disabled={busy} inputProps={{ inputMode:'decimal' }} />;
  const savePreset = () => {
    if(!withGrid){setMessage('Las plantillas se guardan únicamente para Grid.');return;}
    if(!name.trim()){setMessage('Dale un nombre a la plantilla.');return;}
    try{checkedProtection();setFieldIssue(null);}catch(e){setError(e.message);return;}
    const next=[...presets.filter(p=>p.name!==name.trim()),{name:name.trim(),values:{entryType,limitPrice,withGrid,gridCount,gridStep,gridFactor,gridInitial,gridMultiplier,unit,amount,tpEnabled,slEnabled,tp,sl,trailing,activation,callback,leverage,marginType}}];
    try { localStorage.setItem('fs-real-manual-presets-v1',JSON.stringify(next));setPresets(next);setSelected(name.trim());setMessage('Plantilla guardada.'); } catch { setError('No se pudo guardar la plantilla.'); }
  };
  const choosePreset = name => {
    const preset=presets.find(p=>p.name===name);if(!preset||!preset.values.withGrid)return;
    const v=preset.values;
    setEntryType(v.entryType||'MARKET');setLimitPrice(v.limitPrice||'');
    if(v.leverage)setLeverage(v.leverage);if(v.marginType)setMarginType(v.marginType);setWithGrid(v.withGrid);setGridCount(v.gridCount);setGridStep(v.gridStep);setGridFactor(v.gridFactor);setGridInitial(v.gridInitial??'1.8');setGridMultiplier(v.gridMultiplier??'');setUnit(v.unit);setAmount(v.amount);setTp(v.tp);setSl(v.sl);setTpEnabled(v.tpEnabled!==false);setSlEnabled(v.slEnabled!==false);setTrailing(v.trailing);setActivation(v.activation);setCallback(v.callback);setSelected(name);setName(name);setPanel('GRID');
  };
  const gridFields=<TicketGrid compact>{input('Órdenes',gridCount,setGridCount)}<GridDistanceFields compact step={gridStep} initial={gridInitial} multiplier={gridMultiplier} onStep={setGridStep} onInitial={setGridInitial} onMultiplier={setGridMultiplier} disabled={busy}/>{input('Factor de importe',gridFactor,setGridFactor)}{visual.controls}</TicketGrid>;
  const saveFields=<Box sx={{mt:.75,pt:.75,borderTop:1,borderColor:'divider',display:'flex',alignItems:'flex-end',gap:1}}><TextField fullWidth size="small" label="Nombre de plantilla" value={name} disabled={busy||!withGrid} onChange={e=>setName(e.target.value)}/><Button sx={{borderRadius:5,minWidth:85}} variant="contained" color="success" disabled={busy||!withGrid} onClick={savePreset}>Guardar</Button></Box>;
  return <Box data-testid="real-ticket" sx={ticketStyle}>
    <Box sx={{...ticketCard,flexShrink:0,maxHeight:'48%',overflowY:'auto'}}>
    <Box sx={{display:'flex',justifyContent:'space-between',alignItems:'center',mb:.5}}><Typography variant="caption" color="primary">ENTRADA</Typography><Typography variant="caption" sx={{alignSelf:'flex-end',color:'success.main',bgcolor:'#12372c',px:1,borderRadius:4}}>{engine.selectedSymbol}</Typography></Box>
    <TicketGrid compact>
      <TextField select size="small" label="Tipo" value={entryType} disabled={busy} onChange={e=>setEntryType(e.target.value)}><MenuItem value="MARKET">Mercado</MenuItem><MenuItem value="LIMIT">Límite</MenuItem></TextField>
      <TextField select size="small" label="Importe en" value={unit} disabled={busy} onChange={e=>setUnit(e.target.value)}><MenuItem value="USDT">USDT</MenuItem><MenuItem value="PERCENT">% disponible</MenuItem></TextField>
      {(withGrid||unit==='PERCENT')&&input(unit==='PERCENT'?'Porcentaje':'Importe USDT',amount,setAmount)}
      <TextField size="small" label="Apalancamiento máximo" helperText={effectiveLeverage?`Binance: ${position?.leverage??effectiveLeverage}x`:null} value={position?.leverage??leverage} placeholder="Cargando…" disabled={busy||!!position} onChange={change(setLeverage)} inputProps={{inputMode:'numeric'}} title={settingsError||'Se aplica al enviar una entrada'}/>
    </TicketGrid>
    <Typography variant="caption" sx={{display:'block',mt:.5}}>Margen</Typography><ToggleButtonGroup exclusive fullWidth size="small" value={position?.marginType??marginType} disabled={busy||!!position} onChange={(_,v)=>{if(v)setMarginType(v);}} sx={{'& .MuiToggleButton-root':{border:0,borderRadius:6,py:.25}}}><ToggleButton value="CROSSED">CROSS</ToggleButton><ToggleButton value="ISOLATED">ISOLATED</ToggleButton></ToggleButtonGroup>
    </Box>
    <Tabs value={panel} onChange={(_,v)=>selectPanel(v)} variant="fullWidth" sx={ticketTabs}><Tab value="SINGLE" label="Orden única"/><Tab value="GRID" label="Grid"/><Tab value="PROTECTION" label="TP · Trailing · SL"/><Tab value="PRESETS" label="Plantillas"/></Tabs>
    <Box sx={{...ticketCard,flex:1,minHeight:0,overflowY:'auto',overflowX:'hidden'}}>
      {!engine.capabilities.create&&<Alert severity="warning">{engine.error||'Esperando la cuenta REAL para habilitar el envío.'}<Button onClick={()=>engine.refresh?.()}>Actualizar cuenta</Button></Alert>}
      {message&&<Alert severity="info" onClose={()=>setMessage('')}>{message}</Alert>}{error&&<Alert severity="error">{error}{/verific|pendiente|confirm/i.test(error)&&<Button href="#/operation-settings">Ir a diagnóstico</Button>}</Alert>}
      <Box role="tabpanel" hidden={panel!=='SINGLE'}>{entryType==='LIMIT'&&input('Precio de entrada',limitPrice,setLimitPrice)}{unit==='USDT'&&input('Cantidad USDT',amount,setAmount)}</Box>
      <Box role="tabpanel" hidden={panel!=='GRID'}>
        {entryType==='LIMIT'&&input('Precio de G1',limitPrice,setLimitPrice)}{gridFields}{saveFields}
      </Box>
      <Box role="tabpanel" hidden={panel!=='PROTECTION'}>
        <TicketGrid compact>
          <TextField size="small" label="Take Profit (%)" inputRef={el=>{protectionFields.current.tp=el;}} error={fieldIssue?.field==='tp'} helperText={fieldIssue?.field==='tp'?fieldIssue.message:undefined} value={tpEnabled?tp:'0'} disabled={busy} onChange={e=>{const v=e.target.value.replace(',','.');setTp(v);setTpEnabled(v!=='0');if(fieldIssue?.field==='tp'){setFieldIssue(null);setError('');}}} inputProps={{inputMode:'decimal'}} title="TP fijo. 0 lo desactiva."/>
          <TextField size="small" label="Stop Loss (%)" inputRef={el=>{protectionFields.current.sl=el;}} error={fieldIssue?.field==='sl'} helperText={fieldIssue?.field==='sl'?fieldIssue.message:undefined} value={slEnabled?sl:'0'} disabled={busy} onChange={e=>{const v=e.target.value.replace(',','.');setSl(v);setSlEnabled(v!=='0');if(fieldIssue?.field==='sl'){setFieldIssue(null);setError('');}}} inputProps={{inputMode:'decimal'}} title="0 desactiva el Stop Loss."/>
        </TicketGrid>
        <FormControlLabel sx={{my:.5}} label="Trailing TP" control={<Checkbox size="small" checked={trailing} disabled={busy} onChange={e=>setTrailing(e.target.checked)}/>}/>
        <TicketGrid compact>
        <TextField size="small" label="Activación trailing (%)" value={activation} disabled={busy||!trailing} onChange={change(setActivation)} inputProps={{inputMode:'decimal'}}/>
        <TextField size="small" label="Back (%)" inputRef={el=>{protectionFields.current.callback=el;}} error={fieldIssue?.field==='callback'} helperText={fieldIssue?.field==='callback'?fieldIssue.message:undefined} value={callback} disabled={busy||!trailing} onChange={change(setCallback)} inputProps={{inputMode:'decimal'}}/>
        </TicketGrid>

      </Box>
      <Box role="tabpanel" hidden={panel!=='PRESETS'} sx={{'& > *':{mb:1}}}>
        <GridPresetList presets={presets.filter(p=>p.values?.withGrid)} selected={selected} disabled={busy} onSelect={choosePreset} onDelete={title=>{
          const next=presets.filter(p=>p.name!==title);
          try{localStorage.setItem('fs-real-manual-presets-v1',JSON.stringify(next));setPresets(next);if(selected===title)setSelected('');if(name===title)setName('');}catch{setError('No se pudo eliminar la plantilla.');}
        }}/>
        <Typography variant="caption" display="block">Seleccioná una plantilla para cargar su entrada, grid, TP, trailing y SL. Se guarda desde la pestaña Grid.</Typography>
      </Box>
    </Box>
    <Box sx={{...ticketCard,flexShrink:0,maxHeight:'35%',overflowY:'auto',display:'grid',gap:.75}}>
      <TicketGrid compact><Button fullWidth variant="contained" disabled={!ready||!visual.allowed('LONG')||(visual.active&&!!position)} color="success" onClick={()=>send('BUY')}>{busy?'Enviando…':visual.label('LONG')}</Button><Button fullWidth variant="contained" disabled={!ready||!visual.allowed('SHORT')||(visual.active&&!!position)} color="error" onClick={()=>send('SELL')}>{busy?'Enviando…':visual.label('SHORT')}</Button></TicketGrid>
      <Box sx={{display:'grid',gridTemplateColumns:'repeat(5,minmax(0,1fr))',gap:.4}}>{[25,50,75,100].map(n=><Button key={n} size="small" sx={{minWidth:0}} variant={Number(reducePercent)===n?'contained':'outlined'} disabled={busy||!position} onClick={()=>setReducePercent(String(n))}>{n}%</Button>)}<Button sx={{minWidth:0}} color="error" disabled={!ready||!position} onClick={()=>run(async()=>receipt(await engine.actions.reducePosition(position,reducePercent)))}>Cerrar</Button></Box>
    </Box>
  </Box>;
}
