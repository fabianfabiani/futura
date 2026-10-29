import GridDistanceFields from './GridDistanceFields';
import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, MenuItem, Switch, Typography } from '@mui/material';
import Field from './EditableField';
import { TicketFrame, TicketGrid, TicketSection } from './TerminalPresentation';
import ContractReview from './ContractReview';
import { DEFAULT_TRADING_SETTINGS, normalizeTradingSettings, formatUsdt } from '../services/gridMath';
import useTradingEngine from '../context/useTradingEngine';
import { percentageTradeBudget } from '../services/simulationAccounting';
function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }
export default function ManualTicket({ symbol, price, position, engine: suppliedEngine }) {
  const engine = useTradingEngine(suppliedEngine);
  const trading = engine.source;
  const [draft, setDraft] = useState(() => load('fs-manual-ticket-v1', { settings: { ...DEFAULT_TRADING_SETTINGS, gridEnabled: false }, amount: 5, amountUnit: 'MARGIN' }));
  const settings = normalizeTradingSettings(draft.settings);
  const [presets, setPresets] = useState(() => load('fs-manual-presets-v1', []));
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { if (message !== 'Plantilla guardada.') return undefined; const timer = setTimeout(() => setMessage(''), 4000); return () => clearTimeout(timer); }, [message]);
  const [limit, setLimit] = useState('');
  useEffect(() => setLimit(''), [symbol]);
  useEffect(() => { try { localStorage.setItem('fs-manual-ticket-v1', JSON.stringify(draft)); } catch { setMessage('No se pudo guardar el borrador.'); } }, [draft]);
  const update = (key, value) => setDraft(old => ({ ...old, settings: { ...old.settings, [key]: value } }));
  const nominal = draft.amountUnit === 'PERCENT' ? percentageTradeBudget(trading.availableSimulationMargin, draft.amount, settings.leverage, trading.settings.simulationFeePercent) : draft.amountUnit === 'NOMINAL' ? Number(draft.amount) : Number(draft.amount) * settings.leverage;
  const required = nominal / settings.leverage + nominal * trading.settings.simulationFeePercent / 100 * 2;
  const numeric = (key, label, integer = false, min = 0.00000001, max) => <Field key={key} size="small" fullWidth type="number" integer={integer} label={label} value={settings[key]} inputProps={{ min, max }} onChange={e => update(key, Number(e.target.value))} />;
  const save = () => {
    const title = name.trim(); if (!title) { setMessage('Dale un nombre a la plantilla.'); return; }
    const next = [...presets.filter(p => p.name !== title), { name: title, draft: { ...draft, settings } }];
    try { localStorage.setItem('fs-manual-presets-v1', JSON.stringify(next)); setPresets(next); setSelected(title); setMessage('Plantilla guardada.'); } catch { setMessage('No se pudo guardar la plantilla.'); }
  };
  const send = side => engine.actions.createOrder(side, symbol, 'MANUAL', { manualSettings: settings, amount: draft.amount, amountUnit: draft.amountUnit,
    ...(limit && settings.entryType === 'LIMIT' ? { limitPrice: Number(limit) } : {}) });
  return <TicketFrame symbol={symbol}>
    <Field select size="small" label="Plantilla" value={selected} onChange={e => { const p = presets.find(p => p.name === e.target.value); if (p) { setDraft(p.draft); setSelected(p.name); setName(p.name); setLimit(''); } }}>
      <MenuItem value="">Personalizada</MenuItem>{presets.map(p => <MenuItem key={p.name} value={p.name}>{p.name}</MenuItem>)}
    </Field>
    <TicketGrid>
      <Field select size="small" label="Estrategia" value={settings.gridEnabled ? 'GRID' : 'SINGLE'} onChange={e => update('gridEnabled', e.target.value === 'GRID')}><MenuItem value="SINGLE">Orden única</MenuItem><MenuItem value="GRID">Grid</MenuItem></Field>
      <Field select size="small" label="Entrada" value={settings.entryType} onChange={e => update('entryType', e.target.value)}><MenuItem value="MARKET">Mercado</MenuItem><MenuItem value="LIMIT">Limitada</MenuItem></Field>
      <Field select size="small" label="Importe en" value={draft.amountUnit} onChange={e => setDraft({ ...draft, amountUnit: e.target.value })}><MenuItem value="MARGIN">Margen USDT</MenuItem><MenuItem value="NOMINAL">Nominal USDT</MenuItem><MenuItem value="PERCENT">% disponible</MenuItem></Field>
      <Field size="small" type="number" label={draft.amountUnit === 'PERCENT' ? 'Porcentaje' : 'Importe USDT'} value={draft.amount} inputProps={{ min: .00000001, ...(draft.amountUnit === 'PERCENT' ? { max: 100 } : {}) }} onChange={e => setDraft({ ...draft, amount: Number(e.target.value) })} />
      {numeric('leverage', 'Apalancamiento', true, 1, 125)}
      <Field select size="small" label="Margen" value={settings.marginType} onChange={e => update('marginType', e.target.value)}><MenuItem value="CROSSED">CROSS</MenuItem><MenuItem value="ISOLATED">ISOLATED</MenuItem></Field>
    </TicketGrid>
    {settings.entryType === 'LIMIT' && <Field size="small" type="number" allowEmpty label="Precio límite (opcional)" value={limit} inputProps={{ min: .00000001 }} onChange={e => setLimit(e.target.value)} />}
    <TicketSection title="Grid y entrada" defaultExpanded={settings.gridEnabled}>
      <TicketGrid>
        {settings.gridEnabled && <>{numeric('gridOrders', 'Órdenes', true, 1, 30)}<GridDistanceFields step={settings.gridStepPercent} initial={settings.gridInitialStepPercent} multiplier={settings.gridDistanceMultiplier} onStep={v=>update('gridStepPercent',v)} onInitial={v=>update('gridInitialStepPercent',v)} onMultiplier={v=>update('gridDistanceMultiplier',v)}/>{numeric('gridFactor', 'Factor de importe')}</>}
        {numeric('firstPricePercent', 'First price %', false, -99, 1000)}{numeric('entryTimeoutSeconds', 'Vencimiento s', true, 1, 86400)}
      </TicketGrid>
    </TicketSection>
    <TicketSection title="TP · Trailing · SL">
      {[['tpEnabled', 'TP fijo', [['tpPercent', 'TP %']]], ['trailingEnabled', 'Trailing', [['trailingActivationPercent', 'Activación %'], ['trailingCallbackPercent', 'Retroceso %']]], ['slEnabled', 'Stop Loss', [['slPercent', 'SL %']]]].map(([key, label, fields]) => <Box key={key}>
        <FormControlLabel label={label} control={<Switch size="small" checked={settings[key]} onChange={(_, value) => update(key, value)} />} />
        {settings[key] && <Box sx={{ display: 'flex', gap: 1 }}>{fields.map(([k,l]) => numeric(k,l))}</Box>}
      </Box>)}
    </TicketSection>
    <Typography variant="caption" title="Importe operado = margen × apalancamiento. Incluye todas las entradas del grid.">Margen {formatUsdt(nominal / settings.leverage)} · Importe operado {formatUsdt(nominal)} USDT</Typography>
    <Typography variant="caption" color={required > trading.availableSimulationMargin ? 'warning.main' : 'text.secondary'}>Margen + comisiones ≈ {formatUsdt(required)} · Disponible {formatUsdt(trading.availableSimulationMargin)} USDT</Typography>
    {position ? <Typography variant="caption">Este par ya tiene una operación. Usá sus controles para sumar, reducir o cerrar.</Typography> : <Box sx={{ display: 'flex', gap: 1 }}>
      <Button fullWidth variant="contained" color="success" disabled={required > trading.availableSimulationMargin} onClick={() => send('LONG')}>LONG</Button><Button fullWidth variant="contained" color="error" disabled={required > trading.availableSimulationMargin} onClick={() => send('SHORT')}>SHORT</Button>
    </Box>}
    <TicketSection title="Revisión de órdenes"><ContractReview symbol={symbol} settings={settings} price={settings.entryType === 'LIMIT' ? Number(limit || price * (1 + settings.firstPricePercent / 100)) : price} budget={nominal} /></TicketSection>
    <TicketSection title="Guardar plantilla"><Field fullWidth size="small" label="Nombre" value={name} onChange={e => setName(e.target.value)} /><Button onClick={save}>Guardar cambios</Button><Typography variant="caption">Guarda el formulario; no modifica posiciones ni el automático.</Typography></TicketSection>
    {message && <Alert sx={{ py: 0, fontSize: 12 }} onClose={() => setMessage('')}>{message}</Alert>}
  </TicketFrame>;
}
