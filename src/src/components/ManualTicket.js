import {useVisualTicket} from './VisualGrid';
import GridPresetList from './GridPresetList';
import {ticketStyle,ticketCard,ticketTabs} from './OrderTicketStyle';
import GridDistanceFields from './GridDistanceFields';
import React, { useEffect, useState, useRef } from 'react';
import { Alert, Box, Button, FormControlLabel, MenuItem, Checkbox, Tabs, Tab, ToggleButton, ToggleButtonGroup, Dialog, DialogTitle, DialogContent, DialogActions, Typography } from '@mui/material';
import Field from './EditableField';
import { TicketGrid } from './TerminalPresentation';
import ContractReview from './ContractReview';
import PositionControls from './PositionControls';
import { DEFAULT_TRADING_SETTINGS, normalizeTradingSettings, formatUsdt } from '../services/gridMath';
import useTradingEngine from '../context/useTradingEngine';
import { percentageTradeBudget } from '../services/simulationAccounting';
function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }
export default function ManualTicket({ symbol, price, position, engine: suppliedEngine }) {
  const engine = useTradingEngine(suppliedEngine);
  const trading = engine.source;
  const [draft, setDraft] = useState(() => load('fs-manual-ticket-v1', { settings: { ...DEFAULT_TRADING_SETTINGS, gridEnabled: false }, amount: 5, amountUnit: 'NOMINAL' }));
  const amountUnit=draft.amountUnit==='PERCENT'?'PERCENT':'NOMINAL';
  const settings = normalizeTradingSettings(draft.settings);
  const [presets, setPresets] = useState(() => load('fs-manual-presets-v1', []));
  const [panel,setPanel]=useState(()=>draft.settings.gridEnabled?'GRID':'SINGLE'),[review,setReview]=useState(false);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { if (message !== 'Plantilla guardada.') return undefined; const timer = setTimeout(() => setMessage(''), 4000); return () => clearTimeout(timer); }, [message]);
  const [limit, setLimit] = useState('');
  useEffect(() => setLimit(''), [symbol]);
  useEffect(() => { try { localStorage.setItem('fs-manual-ticket-v1', JSON.stringify(draft)); } catch { setMessage('No se pudo guardar el borrador.'); } }, [draft]);
  const update = (key, value) => setDraft(old => ({ ...old, settings: { ...old.settings, [key]: value } }));
  const nominal = draft.amountUnit === 'PERCENT' ? percentageTradeBudget(trading.availableSimulationMargin, draft.amount, settings.leverage, trading.settings.simulationFeePercent) : Number(draft.amount);
  const required = nominal / settings.leverage + nominal * trading.settings.simulationFeePercent / 100 * 2;
  const numeric = (key, label, integer = false, min = 0.00000001, max) => <Field key={key} size="small" fullWidth type="number" integer={integer} label={label} value={settings[key]} inputProps={{ min, max }} onChange={e => update(key, Number(e.target.value))} />;
  const save = () => {
    if(!settings.gridEnabled){setMessage('Las plantillas se guardan únicamente para Grid.');return;}
    const title = name.trim(); if (!title) { setMessage('Dale un nombre a la plantilla.'); return; }
    const next = [...presets.filter(p => p.name !== title), { name: title, draft: { ...draft, settings }, limit }];
    try { localStorage.setItem('fs-manual-presets-v1', JSON.stringify(next)); setPresets(next); setSelected(title); setMessage('Plantilla guardada.'); } catch { setMessage('No se pudo guardar la plantilla.'); }
  };
  const visual=useVisualTicket({entryType:settings.entryType,limitPrice:limit,unit:amountUnit,amount:draft.amount,
    leverage:settings.leverage,marginType:settings.marginType,gridOrders:settings.gridOrders,factor:settings.gridFactor,
    stepPercent:settings.gridStepPercent,initialStepPercent:settings.gridInitialStepPercent,distanceMultiplier:settings.gridDistanceMultiplier,
    slEnabled:settings.slEnabled,sl:settings.slPercent},settings.gridEnabled,false);
  const send = async side => {try{if(!visual.allowed(side))return;if(settings.entryType==='LIMIT'&&!(Number(limit)>0))throw Error('Ingresá el precio de entrada.');const ok=await engine.actions.createOrder(side, symbol, 'MANUAL', { manualSettings: {...settings,maxOpenPositions:trading.settings.maxOpenPositions}, amount: draft.amount, amountUnit, ...(visual.active?{visualOrders:visual.plan.orders}:{}),
    ...(limit && settings.entryType === 'LIMIT' ? { limitPrice: Number(visual.active?visual.plan.limitPrice:limit) } : {}) });if(ok&&visual.active)visual.exit();}catch(e){setMessage(e.message);}};
  const gridDraft=useRef(load('fs-manual-grid-draft-v1',null)),singleDraft=useRef(null);
  const selectPanel=v=>{if(v==='SINGLE'){if(settings.gridEnabled){gridDraft.current=draft;localStorage.setItem('fs-manual-grid-draft-v1',JSON.stringify(draft));}setDraft({...singleDraft.current||draft,amountUnit:'NOMINAL',settings:{...(singleDraft.current||draft).settings,entryType:'MARKET',gridEnabled:false}});}else if(v==='GRID'){if(!settings.gridEnabled)singleDraft.current=draft;setDraft({...gridDraft.current||draft,settings:{...(gridDraft.current||draft).settings,gridEnabled:true}});}setPanel(v);};
  const initialized=useRef(false);useEffect(()=>{if(initialized.current)return;initialized.current=true;if(!draft.settings.gridEnabled)setDraft(old=>({...old,amountUnit:'NOMINAL',settings:{...old.settings,entryType:'MARKET'}}));},[draft.settings.gridEnabled]);
  const limitField=settings.entryType==='LIMIT'&&<Field fullWidth size="small" type="number" allowEmpty label="Precio de entrada" value={limit} inputProps={{min:.00000001}} onChange={e=>setLimit(e.target.value)}/>;
  const saveFields=<Box sx={{mt:.75,pt:.75,borderTop:1,borderColor:'divider',display:'flex',alignItems:'flex-end',gap:1}}><Field fullWidth size="small" label="Nombre de plantilla" value={name} onChange={e=>setName(e.target.value)}/><Button sx={{borderRadius:5,minWidth:85}} color="success" variant="contained" disabled={!settings.gridEnabled} onClick={save}>Guardar</Button></Box>;
  return <Box sx={ticketStyle}>
    <Box sx={{...ticketCard,flexShrink:0,maxHeight:'48%',overflowY:'auto'}}><Box sx={{display:'flex',justifyContent:'space-between',alignItems:'center',mb:.5}}><Typography variant="caption" color="primary">ENTRADA</Typography><Typography variant="caption" sx={{alignSelf:'flex-end',color:'success.main',bgcolor:'#12372c',px:1,borderRadius:4}}>{symbol}</Typography></Box>
    <TicketGrid compact>
      <Field select size="small" label="Tipo" value={settings.entryType} onChange={e => update('entryType', e.target.value)}><MenuItem value="MARKET">Mercado</MenuItem><MenuItem value="LIMIT">Limitada</MenuItem></Field>
      <Field select size="small" label="Importe en" value={amountUnit} onChange={e => setDraft({ ...draft, amountUnit: e.target.value })}><MenuItem value="NOMINAL">USDT</MenuItem><MenuItem value="PERCENT">% disponible</MenuItem></Field>
      {(settings.gridEnabled||draft.amountUnit==='PERCENT')&&<Field size="small" type="number" label={draft.amountUnit === 'PERCENT' ? 'Porcentaje' : 'Importe USDT'} value={draft.amount} inputProps={{ min: .00000001, ...(draft.amountUnit === 'PERCENT' ? { max: 100 } : {}) }} onChange={e => setDraft({ ...draft, amount: Number(e.target.value) })} />}
      {numeric('leverage', 'Apalancamiento', true, 1, 125)}
    </TicketGrid>
    <Typography variant="caption" sx={{display:'block',mt:.5}}>Margen</Typography><ToggleButtonGroup exclusive fullWidth size="small" value={settings.marginType} onChange={(_,v)=>{if(v)update('marginType',v);}} sx={{'& .MuiToggleButton-root':{border:0,borderRadius:6,py:.25}}}><ToggleButton value="CROSSED">CROSS</ToggleButton><ToggleButton value="ISOLATED">ISOLATED</ToggleButton></ToggleButtonGroup>
    </Box>
    <Tabs value={panel} onChange={(_,v)=>selectPanel(v)} variant="fullWidth" sx={ticketTabs}><Tab value="SINGLE" label="Orden única"/><Tab value="GRID" label="Grid"/><Tab value="PROTECTION" label="TP · Trailing · SL"/><Tab value="PRESETS" label="Plantillas"/></Tabs>
    <Box sx={{...ticketCard,flex:1,minHeight:0,overflowY:'auto'}}>
    {message&&<Alert onClose={()=>setMessage('')}>{message}</Alert>}
    <Box role="tabpanel" hidden={panel!=='SINGLE'}>{limitField}{draft.amountUnit!=='PERCENT'&&<Field fullWidth size="small" type="number" label="Cantidad USDT" value={draft.amount} onChange={e=>setDraft({...draft,amount:Number(e.target.value)})}/>}</Box>
    <Box role="tabpanel" hidden={panel!=='GRID'}>{limitField}    <Box>
      <TicketGrid compact>
        {settings.gridEnabled && <>{numeric('gridOrders', 'Órdenes', true, 1, 30)}<GridDistanceFields compact step={settings.gridStepPercent} initial={settings.gridInitialStepPercent} multiplier={settings.gridDistanceMultiplier} onStep={v=>update('gridStepPercent',v)} onInitial={v=>update('gridInitialStepPercent',v)} onMultiplier={v=>update('gridDistanceMultiplier',v)}/>{numeric('gridFactor', 'Factor de importe')}{visual.controls}</>}
        {numeric('firstPricePercent', 'First price %', false, -99, 1000)}{numeric('entryTimeoutSeconds', 'Vencimiento s', true, 1, 86400)}
      </TicketGrid>
    </Box>
{saveFields}<Button size="small" onClick={()=>setReview(true)}>Diagnóstico de simulación</Button></Box>
    <Box role="tabpanel" hidden={panel!=='PROTECTION'}>    <Box>
      <TicketGrid compact>
        <Field size="small" type="number" label="Take Profit (%)" value={settings.tpEnabled?settings.tpPercent:0} inputProps={{min:0}} onChange={e=>{update('tpPercent',Number(e.target.value));update('tpEnabled',Number(e.target.value)!==0);}} title="TP fijo. 0 lo desactiva."/>
        <Field size="small" type="number" label="Stop Loss (%)" value={settings.slEnabled?settings.slPercent:0} inputProps={{min:0}} onChange={e=>{update('slPercent',Number(e.target.value));update('slEnabled',Number(e.target.value)!==0);}} title="0 desactiva el Stop Loss."/>
      </TicketGrid>
      <FormControlLabel sx={{my:.5}} label="Trailing TP" title={'Activación conservada: '+settings.trailingActivationPercent+'%'} control={<Checkbox size="small" checked={settings.trailingEnabled} onChange={(_,value)=>update('trailingEnabled',value)}/>}/>
      <Field fullWidth size="small" type="number" label="Back (%)" disabled={!settings.trailingEnabled} value={settings.trailingCallbackPercent} onChange={e=>update('trailingCallbackPercent',Number(e.target.value))}/>

    </Box>
</Box>
    <Box role="tabpanel" hidden={panel!=='PRESETS'}><GridPresetList presets={presets.filter(p=>p.draft?.settings.gridEnabled)} selected={selected} onSelect={title=>{const p=presets.find(p=>p.name===title);if(p){setDraft(p.draft);setSelected(p.name);setName(p.name);setLimit(p.limit||'');setPanel('GRID');}}} onDelete={title=>{
      const next=presets.filter(p=>p.name!==title);
      try{localStorage.setItem('fs-manual-presets-v1',JSON.stringify(next));setPresets(next);if(selected===title)setSelected('');if(name===title)setName('');}catch{setMessage('No se pudo eliminar la plantilla.');}
    }}/>

</Box>
    </Box><Box sx={{...ticketCard,flexShrink:0,maxHeight:'35%',overflowY:'auto'}}>
    <Typography variant="caption" title="Importe operado = margen × apalancamiento. Incluye todas las entradas del grid.">Margen {formatUsdt(nominal / settings.leverage)} · Importe operado {formatUsdt(nominal)} USDT</Typography>
    <Typography variant="caption" color={required > trading.availableSimulationMargin ? 'warning.main' : 'text.secondary'}>Margen + comisiones ≈ {formatUsdt(required)} USDT</Typography>
    {position ? <PositionControls engine={engine} position={position}/> : <Box sx={{ display: 'flex', gap: 1 }}>
      <Button fullWidth variant="contained" color="success" disabled={!visual.allowed('LONG')||(!visual.active&&required > trading.availableSimulationMargin)} onClick={() => send('LONG')}>{visual.label('LONG')}</Button><Button fullWidth variant="contained" color="error" disabled={!visual.allowed('SHORT')||(!visual.active&&required > trading.availableSimulationMargin)} onClick={() => send('SHORT')}>{visual.label('SHORT')}</Button>
    </Box>}
    </Box>
    <Dialog open={review} onClose={()=>setReview(false)}><DialogTitle>Diagnóstico de simulación</DialogTitle><DialogContent><ContractReview symbol={symbol} settings={settings} price={settings.entryType==='LIMIT'?Number(limit||price*(1+settings.firstPricePercent/100)):price} budget={nominal}/></DialogContent><DialogActions><Button onClick={()=>setReview(false)}>Cerrar</Button></DialogActions></Dialog>
  </Box>;
}
