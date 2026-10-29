import GridDistanceFields from './GridDistanceFields';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, Switch, MenuItem, TextField, Typography } from '@mui/material';
import { TicketFrame, TicketGrid, TicketSection } from './TerminalPresentation';
import RealGridControls from './RealGridControls';
import RealProtectionControls from './RealProtectionControls';
import { displayMoney } from '../services/displayNumbers';
function loadPresets() { try { return JSON.parse(localStorage.getItem('fs-real-manual-presets-v1')) || []; } catch { return []; } }
function useDraft(key, initial) {
  const storageKey='fs-real-ticket-v1:'+key;
  const [value,setValue]=useState(()=>{try {const saved=JSON.parse(localStorage.getItem(storageKey));return typeof saved===typeof initial?saved:initial;} catch {return initial;}});
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(value));}catch{}},[storageKey,value]);
  return [value,setValue];
}
export default function RealManualTicket({ engine }) {
  const [withGrid,setWithGrid]=useDraft('withGrid',false),[gridCount,setGridCount]=useDraft('gridCount','4'),[gridStep,setGridStep]=useDraft('gridStep','0.5'),[gridFactor,setGridFactor]=useDraft('gridFactor','1.8'),[maxPositions,setMaxPositions]=useDraft('maxPositions','5');
  const [gridInitial,setGridInitial]=useDraft('gridInitial','1.8'),[gridMultiplier,setGridMultiplier]=useDraft('gridMultiplier','');
  const spacing=gridMultiplier!==''?{initialStepPercent:gridInitial,distanceMultiplier:gridMultiplier}:{};
  const [entryType,setEntryType]=useDraft('entryType','MARKET'),[limitPrice,setLimitPrice]=useDraft(engine.selectedSymbol+':limitPrice','');
  const [reducePercent,setReducePercent]=useDraft('reducePercent','25');
  const [unit, setUnit] = useDraft('unit','USDT'), [amount, setAmount] = useDraft('amount','5');
  const [tpEnabled,setTpEnabled]=useDraft('tpEnabled',true),[slEnabled,setSlEnabled]=useDraft('slEnabled',true);
  const [tp, setTp] = useDraft('tp','0.65'), [sl, setSl] = useDraft('sl','3');
  const [trailing, setTrailing] = useDraft('trailing',false), [activation, setActivation] = useDraft('activation','0.65'), [callback, setCallback] = useDraft('callback','0.02');
  const [leverage,setLeverage]=useDraft(engine.selectedSymbol+':leverage',''),[marginType,setMarginType]=useDraft(engine.selectedSymbol+':margin','');
  const [settingsError,setSettingsError]=useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [presets,setPresets]=useState(loadPresets),[selected,setSelected]=useState(''),[name,setName]=useState('');
  const mounted = useRef(true), lock = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const readSymbolSettings=engine.queries.symbolSettings;
  useEffect(()=>{
    let live=true;
    if(engine.capabilities.create&&readSymbolSettings)readSymbolSettings({symbol:engine.selectedSymbol}).then(data=>{
      if(live){setLeverage(previous=>previous||String(data.leverage));setMarginType(previous=>previous||data.marginType);}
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
    lock.current = true; setBusy(true); setError(''); setMessage('');
    const warning=setTimeout(()=>{if(mounted.current)setError('Binance todavía no confirmó el envío. Se está verificando su estado; no se repetirá la orden.');},15000);
    try { await fn(); if(mounted.current)setError(previous=>previous.startsWith('Binance todavía')?'':previous); } catch(e) { if (mounted.current) setError(e.message); }
    finally { clearTimeout(warning); lock.current = false; if (mounted.current) setBusy(false); }
  }
  function receipt(result) {
    if(result?.entry){receipt(result.entry);return;}
    if (!mounted.current) return;
    setMessage(result ? '' : 'No hay envíos pendientes de verificar.');
    if (result?.protectionError) setError(result.protectionError);
  }
  const send = side => run(async () => {
    
    if(entryType==='LIMIT'&&(!Number.isFinite(Number(limitPrice))||Number(limitPrice)<=0))throw Error('Ingresá el precio de la entrada límite.');
    if(position&&withGrid&&entryType==='LIMIT')throw Error('Para reentradas Grid elegí Mercado; Límite está disponible con Orden única.');
    if(position){receipt(await engine.actions.adjustPosition({...position,availableForAdjustment:engine.account?.available},side,{unit,amount},{entryType,limitPrice,...(withGrid?{grid:{count:Number(gridCount),stepPercent:gridStep,factor:gridFactor,...spacing}}:{})}));return;}
    const result = await engine.actions.executeManual({ symbol: engine.selectedSymbol, side, entryType, ...(entryType==='LIMIT'?{limitPrice}:{}), ...(leverage&&marginType?{settings:{leverage:Number(leverage),marginType}}:{}), budget: { unit, amount }, ...(withGrid?{grid:{count:Number(gridCount)-1,stepPercent:gridStep,factor:gridFactor,...spacing},maxOpenPositions:Number(maxPositions)}:{}),
      protection: { tpEnabled,slEnabled,tpPercent: tp, slPercent: sl, ...(trailing ? { trailing: true, activationPercent: activation, callbackPercent: callback } : {}) } });
    receipt(result);
  });
  const ready = engine.capabilities.create && !busy;
  const input = (label,value,setter) => <TextField size="small" label={label} value={value} onChange={change(setter)} disabled={busy} inputProps={{ inputMode:'decimal' }} />;
  const savePreset = () => {
    if(!name.trim()){setMessage('Dale un nombre a la plantilla.');return;}
    const next=[...presets.filter(p=>p.name!==name.trim()),{name:name.trim(),values:{entryType,limitPrice,withGrid,gridCount,gridStep,gridFactor,gridInitial,gridMultiplier,maxPositions,unit,amount,tpEnabled,slEnabled,tp,sl,trailing,activation,callback,leverage,marginType}}];
    try { localStorage.setItem('fs-real-manual-presets-v1',JSON.stringify(next));setPresets(next);setSelected(name.trim());setMessage('Plantilla guardada.'); } catch { setError('No se pudo guardar la plantilla.'); }
  };
  const choosePreset = name => {
    const preset=presets.find(p=>p.name===name);if(!preset)return;
    const v=preset.values;
    setEntryType(v.entryType||'MARKET');setLimitPrice(v.limitPrice||'');
    if(v.leverage)setLeverage(v.leverage);if(v.marginType)setMarginType(v.marginType);setWithGrid(v.withGrid);setGridCount(v.gridCount);setGridStep(v.gridStep);setGridFactor(v.gridFactor);setGridInitial(v.gridInitial??'1.8');setGridMultiplier(v.gridMultiplier??'');setMaxPositions(v.maxPositions);setUnit(v.unit);setAmount(v.amount);setTp(v.tp);setSl(v.sl);setTpEnabled(v.tpEnabled!==false);setSlEnabled(v.slEnabled!==false);setTrailing(v.trailing);setActivation(v.activation);setCallback(v.callback);setSelected(name);setName(name);
  };
  return <TicketFrame symbol={engine.selectedSymbol}>
    <TextField select size="small" label="Plantilla" value={selected} disabled={busy} onChange={e=>choosePreset(e.target.value)}><MenuItem value="">Personalizada</MenuItem>{presets.map(p=><MenuItem key={p.name} value={p.name}>{p.name}</MenuItem>)}</TextField>
    <TicketGrid>
      <TextField select size="small" label="Estrategia" value={withGrid?'GRID':'SINGLE'} disabled={busy} onChange={e=>{setWithGrid(e.target.value==='GRID');}}><MenuItem value="SINGLE">Orden única</MenuItem><MenuItem value="GRID">Grid</MenuItem></TextField>
      <TextField select size="small" label={withGrid?'Entrada inicial':'Entrada'} value={entryType} disabled={busy} onChange={e=>setEntryType(e.target.value)}><MenuItem value="MARKET">Mercado</MenuItem><MenuItem value="LIMIT">Límite</MenuItem></TextField>
      {entryType==='LIMIT'&&input(withGrid?'Precio de G1':'Precio límite',limitPrice,setLimitPrice)}
      <TextField select size="small" label="Importe en" value={unit} disabled={busy} onChange={e=>{setUnit(e.target.value);}}><MenuItem value="USDT">USDT</MenuItem><MenuItem value="PERCENT">% disponible</MenuItem></TextField>
      {input(unit==='PERCENT'?'Porcentaje':'Importe USDT',amount,setAmount)}
      <TextField size="small" label="Apalancamiento" value={position?.leverage??leverage} placeholder="Cargando…" disabled={busy||!!position} onChange={change(setLeverage)} inputProps={{inputMode:'numeric'}} title={settingsError||"Se aplica en Binance al pulsar LONG o SHORT"}/>
      <TextField select size="small" label="Margen" value={position?.marginType??marginType} disabled={busy||!!position} onChange={e=>setMarginType(e.target.value)} title={settingsError||"Se aplica en Binance al pulsar LONG o SHORT"}><MenuItem value="">Cargando…</MenuItem><MenuItem value="CROSSED">CROSS</MenuItem><MenuItem value="ISOLATED">ISOLATED</MenuItem></TextField>
    </TicketGrid>
    {!position&&<>
      <TicketSection title="Grid y entrada" defaultExpanded={withGrid}>
        <TicketGrid>
          {withGrid&&<>{input('Órdenes',gridCount,setGridCount)}<GridDistanceFields step={gridStep} initial={gridInitial} multiplier={gridMultiplier} onStep={setGridStep} onInitial={setGridInitial} onMultiplier={setGridMultiplier} disabled={busy}/>{input('Factor de importe',gridFactor,setGridFactor)}{input('Máx. posiciones',maxPositions,setMaxPositions)}</>}
          
          
        </TicketGrid>
        
      </TicketSection>
      <TicketSection title="TP · Trailing · SL">
        <TicketGrid><FormControlLabel label="TP fijo" control={<Switch size="small" checked={tpEnabled} disabled={busy} onChange={e=>setTpEnabled(e.target.checked)}/>}/>{input('TP %',tp,setTp)}</TicketGrid>
        <FormControlLabel label="Trailing" control={<Switch size="small" checked={trailing} disabled={busy} onChange={e=>{setTrailing(e.target.checked);}}/>}/>
        {trailing&&<TicketGrid>{input('Activación %',activation,setActivation)}{input('Retroceso %',callback,setCallback)}</TicketGrid>}
        <TicketGrid><FormControlLabel label="Stop Loss" control={<Switch size="small" checked={slEnabled} disabled={busy} onChange={e=>setSlEnabled(e.target.checked)}/>}/>{input('SL %',sl,setSl)}</TicketGrid>
      </TicketSection>
    </>}
    <Typography variant="caption" title="Incluye margen y comisiones estimadas">Disponible {displayMoney(engine.account?.available)} USDT</Typography>
    <TicketGrid><Button fullWidth variant="contained" disabled={!ready} color="success" onClick={()=>send('BUY')}>{busy?'Enviando…':'LONG'}</Button><Button fullWidth variant="contained" disabled={!ready} color="error" onClick={()=>send('SELL')}>{busy?'Enviando…':'SHORT'}</Button></TicketGrid>
    {position && <Box sx={{display:'flex',gap:.5,flexWrap:'wrap'}}>{[25,50,75,100].map(n=><Button key={n} size="small" variant={Number(reducePercent)===n?'contained':'outlined'} disabled={busy} onClick={()=>setReducePercent(String(n))}>{n}%</Button>)}<Button color="error" disabled={!ready} onClick={()=>run(async()=>receipt(await engine.actions.reducePosition(position,reducePercent)))}>Cerrar</Button></Box>}
    {message && <Alert severity="info">{message}</Alert>}{error && <Alert severity="error">{error}</Alert>}
    {position && withGrid && <TicketSection title="Reentradas" defaultExpanded><TicketGrid>{input('Órdenes',gridCount,setGridCount)}<GridDistanceFields step={gridStep} initial={gridInitial} multiplier={gridMultiplier} onStep={setGridStep} onInitial={setGridInitial} onMultiplier={setGridMultiplier} disabled={busy}/>{input('Factor de importe',gridFactor,setGridFactor)}</TicketGrid></TicketSection>}
    {position && <TicketSection title="Grid y entrada"><RealGridControls key={`grid-${position.id}`} engine={engine} position={position} /></TicketSection>}
    {position && <TicketSection title="TP · Trailing · SL"><RealProtectionControls key={position.id} engine={engine} position={position} /></TicketSection>}
    <TicketSection title="Revisión de órdenes"><Typography variant="caption" display="block">LONG/SHORT valida fondos y límites y envía la orden. Verificar última orden consulta un envío anterior sin repetirlo.</Typography><Button disabled={busy} onClick={()=>run(async()=>{receipt(await engine.actions.reconcile());})}>Verificar última orden</Button></TicketSection>
    <TicketSection title="Guardar plantilla"><TextField fullWidth size="small" label="Nombre" value={name} disabled={busy} onChange={e=>setName(e.target.value)}/><Button disabled={busy} onClick={savePreset}>Guardar cambios</Button><Typography variant="caption">Guarda el formulario REAL; no modifica posiciones ni el automático. Apalancamiento y margen se aplican al enviar una nueva entrada.</Typography></TicketSection>
  </TicketFrame>;
}
