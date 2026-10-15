import {AutomaticActivity} from './RealAutomaticButton';
import BinanceConnection from './BinanceConnection';
import { TicketSection } from './TerminalPresentation';
import TextField from './EditableField';
import { migrateSizing } from '../services/tradeSizing';
import { gridBudget } from '../services/simulationAccounting';
import React, { useState } from 'react';
import {
  Alert, Box, Button, Divider, FormControlLabel, MenuItem, Paper, Snackbar, Slider, Switch, Typography
} from '@mui/material';
import { useTrading } from '../context/TradingContext';
import { useRealAccount } from '../context/RealAccountContext';
import { formatUsdt } from '../services/gridMath';


export default function OperationsSettings() {
  const { settings: storedSettings, setSettings, testEntrySound, playCloseSound, availableSimulationMargin, simulationBalance } = useTrading();
  const { account, error: accountError, reset } = useRealAccount();
  const usdt = account?.assets?.find(asset => asset.asset === 'USDT');
  const settings = migrateSizing(storedSettings);
  const [soundMessage, setSoundMessage] = useState('');
  const [saved, setSaved] = useState(0);
  const isReal = settings.mode === 'REAL';
  const accountBalance = isReal ? Number(usdt?.walletBalance || 0) : simulationBalance;
  const availableMargin = isReal ? Math.max(0,Number(usdt?.availableBalance || 0)-(account?.grids||[]).filter(g=>!['FINISHED','CANCELED'].includes(g.status)).reduce((sum,g)=>sum+Number(g.remainingBudget||0),0)) : availableSimulationMargin;
  const budget = gridBudget(settings, accountBalance, availableMargin);
  const required = budget / settings.leverage + budget * settings.simulationFeePercent / 100 * 2;
  const update = (key, value) => { setSettings({ ...settings, [key]: value }); setSaved(Date.now()); };
  const numeric = key => event => update(key, event.target.value);

  return <Paper sx={{ p: 2, maxWidth: 1000, mx: 'auto' }}>
    
    

    <Snackbar key={saved} open={!!saved} autoHideDuration={3000} onClose={(_, reason) => { if (reason !== 'clickaway') setSaved(0); }} message="Guardado" />
    <Box sx={{ display: 'grid', gap: 3 }}>
      <Box>
        <Typography variant="h6">Saldo</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' }, gap: 2, mt: 1 }}>
<TextField label="Saldo (USDT)" helperText={isReal ? accountError ? 'Saldo sin actualizar · ' + accountError : usdt ? 'Cuenta Binance Futures · solo lectura' : 'Esperando saldo de Binance' : undefined} type={isReal ? 'text' : 'number'} value={isReal ? usdt ? Number(Number(usdt.walletBalance).toFixed(2)) : '' : settings.simulatedBalance} InputProps={{ readOnly: isReal }}
            inputProps={{ min: 0.00000001, step: 0.01 }} onChange={isReal ? undefined : numeric('simulatedBalance')} />
          <TextField integer label="Máx. posiciones abiertas" type="number" value={settings.maxOpenPositions}
            onChange={numeric('maxOpenPositions')} inputProps={{ min: 1, max: 50 }} />
        </Box>
      </Box>

      {!isReal && <TextField label="Comisión estimada SIM por ejecución (%)" type="number" value={settings.simulationFeePercent}
        onChange={numeric('simulationFeePercent')} inputProps={{ min: 0, max: 5, step: 0.01 }}
        helperText="Supuesto de simulación aplicado a entradas y salidas; no es la tarifa consultada de tu cuenta Binance. Solo nuevas operaciones." />}
      <Box sx={{ display: 'flex', gap: 2 }}>
        <TextField type="number" label="First price (%)" value={settings.firstPricePercent} inputProps={{ min: -99, max: 1000, step: 0.01 }} onChange={numeric('firstPricePercent')} helperText="Limitada: + arriba y − abajo del precio actual, tanto LONG como SHORT." />
        <TextField type="number" integer label="Vencimiento sin entrada (segundos)" value={settings.entryTimeoutSeconds} inputProps={{ min: 1, max: 86400, step: 1 }} onChange={numeric('entryTimeoutSeconds')} helperText="Cualquier ejecución detiene el vencimiento. Arrastrar no reinicia el plazo." />
      </Box>
      <Divider />

      <Box>
        <Typography variant="h6">Estrategia automática · nuevas entradas</Typography>{isReal&&<Alert severity="info" sx={{mb:1}}>Automático REAL usa entrada a mercado (First price 0), TP y SL activos. El presupuesto incluye la entrada y todas las reentradas, con comisiones. Los niveles del grid deben quedar antes del SL. Para activar: Escanear → Automático.</Alert>}
        {settings.sizingNotice && <Alert severity="info" onClose={() => update('sizingNotice', '')} sx={{ py: 0, mb: 1 }}>{settings.sizingNotice}</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4,1fr)' }, gap: 2 }}>
          <TextField select label="Importe en" value={settings.sizeUnit} onChange={e => update('sizeUnit', e.target.value)}>
            <MenuItem value="MARGIN_USDT">USDT</MenuItem><MenuItem value="BALANCE_MARGIN_PERCENT">{isReal?'% del disponible':'% del saldo'}</MenuItem>
          </TextField>
          {settings.sizeUnit === 'BALANCE_MARGIN_PERCENT' ? <TextField label={isReal?"Disponible por operación (%)":"Saldo por operación (%)"} type="number" value={settings.walletPercent} inputProps={{ min: 0.00000001, max: 100 }} onChange={numeric('walletPercent')} /> : <TextField label="Importe por operación (USDT)" type="number" value={settings.entryMargin} inputProps={{ min: 0.00000001, ...(accountBalance > 0 ? { max: accountBalance } : {}) }} onChange={numeric('entryMargin')} />}          <TextField integer label="Apalancamiento" type="number" value={settings.leverage}
            inputProps={{ min: 1, max: 125, step: 1 }} onChange={numeric('leverage')} helperText={isReal?"Debe coincidir con Binance en cada par; la app no lo modifica automáticamente":"1x a 125x; Binance puede limitar según el contrato"} />
          <TextField select label="Margen" value={settings.marginType} onChange={e => update('marginType', e.target.value)}>
            <MenuItem value="CROSSED">CROSS</MenuItem><MenuItem value="ISOLATED">ISOLATED</MenuItem>
          </TextField>
        </Box>
      </Box>

      <Divider />

      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Typography variant="h6">Grid / DCA</Typography>
          <FormControlLabel control={<Switch checked={settings.gridEnabled}
            onChange={(_, checked) => update('gridEnabled', checked)} />} label="Activado" />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' }, gap: 2, mt: 1 }}>
          <TextField integer label="Órdenes totales (incluye entrada)" type="number" value={settings.gridOrders} disabled={!settings.gridEnabled}
            onChange={numeric('gridOrders')} inputProps={{ min: 1, max: isReal?21:30 }} />
          <TextField label="Separación entre órdenes (%)" type="number" value={settings.gridStepPercent}
            disabled={!settings.gridEnabled} inputProps={{ min: 0.00000001, step: 0.01 }} onChange={numeric('gridStepPercent')} />
          <TextField label="Factor de importe" type="number" value={settings.gridFactor}
            disabled={!settings.gridEnabled} inputProps={{ min: 0.00000001, step: 0.01 }} onChange={numeric('gridFactor')}
            helperText="1.8 = cada DCA es 1.8× la orden anterior" />
        </Box>
        <Typography variant="body2" sx={{ mt: 1 }} color={required > availableMargin ? 'warning.main' : 'text.secondary'}>
          {isReal ? usdt ? `Disponible ${formatUsdt(availableMargin)} USDT${accountError ? ' · sin actualizar' : ''}` : 'Disponible: esperando Binance' : `Requerido con costos ≈ ${formatUsdt(required)} USDT · Disponible ${formatUsdt(availableMargin)} USDT`}
        </Typography>      </Box>

      <Divider />

      <Box>
        <Typography variant="h6">Protección</Typography>
        <Typography variant="body2" color="text.secondary">
          Los ajustes se aplican a nuevas operaciones. Cada posición conserva su configuración; podés modificar
          sus órdenes desde el gráfico. TP fijo y trailing son independientes. Los porcentajes son de precio, no de ROE.
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' }, gap: 2, mt: 1 }}>
          <Box><FormControlLabel control={<Switch checked={settings.tpEnabled}
            onChange={(_, checked) => update('tpEnabled', checked)} />} label="Take Profit" />
            <TextField fullWidth type="number" label="Take Profit fijo (%)" value={settings.tpPercent}
              disabled={!settings.tpEnabled} inputProps={{ min: 0.00000001, step: 0.01 }} onChange={numeric('tpPercent')} /></Box>
          <Box><FormControlLabel control={<Switch checked={settings.trailingEnabled}
            onChange={(_, checked) => update('trailingEnabled', checked)} />} label="Trailing TP" />
            <TextField fullWidth type="number" label="Activación trailing (%)" value={settings.trailingActivationPercent}
              disabled={!settings.trailingEnabled} inputProps={{ min: 0.00000001, step: 0.01 }} onChange={numeric('trailingActivationPercent')} sx={{ mb: 1 }} />
            <TextField fullWidth type="number" label="Callback / retroceso (%)" value={settings.trailingCallbackPercent}
              disabled={!settings.trailingEnabled} inputProps={{ min: 0.00000001, step: 0.01 }} onChange={numeric('trailingCallbackPercent')} helperText="Ej.: 0.02% desde el mejor precio alcanzado" /></Box>
          <Box><FormControlLabel control={<Switch checked={settings.slEnabled}
            onChange={(_, checked) => update('slEnabled', checked)} />} label="Stop Loss" />
            <TextField fullWidth type="number" label="SL (%)" value={settings.slPercent}
              disabled={!settings.slEnabled} inputProps={{ min: 0.00000001, step: 0.01 }} onChange={numeric('slPercent')} /></Box>
        </Box>
      </Box>

      <Divider />

      <Box>
        <Typography variant="h6">Sonido de cierre</Typography>
        <FormControlLabel control={<Switch checked={!!settings.closeSoundEnabled} onChange={(_, checked) => update('closeSoundEnabled', checked)} />} label="Sonido al cerrarse una operación" />
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField select label="Sonido de cierre" value={settings.closeSoundChoice} onChange={e => update('closeSoundChoice', Number(e.target.value))}>
            {['Descenso suave', 'Ascenso suave', 'Toque breve', 'Doble tono', 'Tres notas'].map((name, index) => <MenuItem key={name} value={index + 1}>{index + 1} · {name}</MenuItem>)}
          </TextField>
          <Box sx={{ flex: 1, minWidth: 160 }}><Typography variant="body2">Volumen cierre · {settings.closeSoundVolume}%</Typography><Slider aria-label="Volumen de cierre" value={settings.closeSoundVolume} min={0} max={100} onChange={(_, value) => update('closeSoundVolume', value)} /></Box>
          <Button disabled={!settings.closeSoundEnabled || settings.closeSoundVolume <= 0} onClick={async () => setSoundMessage(await playCloseSound(true) ? 'Sonido de cierre OK.' : 'No se pudo reproducir.')}>Probar cierre</Button>
        </Box>
        <Typography variant="caption">Cierre completo en SIM y REAL. No suena al reducir parcialmente ni al cargar operaciones antiguas.</Typography>
      </Box>
      <Divider />
      <Box>
        <Typography variant="h6">Sonido de ejecución</Typography>
        <FormControlLabel control={<Switch checked={settings.entrySoundEnabled}
          onChange={(_, checked) => update('entrySoundEnabled', checked)} />} label="Sonido corto al ejecutarse una entrada o DCA" />
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="body2">Volumen ejecución · {settings.entrySoundVolume}%</Typography>
            <Slider value={Number(settings.entrySoundVolume)} min={0} max={100} onChange={(_, value) => update('entrySoundVolume', value)} />
          </Box>
          <Button variant="outlined" disabled={!settings.entrySoundEnabled || settings.entrySoundVolume <= 0}
            onClick={async () => setSoundMessage(await testEntrySound() ? 'Sonido de ejecución OK.' : 'No se pudo reproducir.')}>Probar</Button>
        </Box>
        {soundMessage && <Typography variant="caption">{soundMessage}</Typography>}
      </Box>
    </Box>
  {isReal&&<><TicketSection title="Conexión Binance"><BinanceConnection onConnected={reset}/></TicketSection><AutomaticActivity/></>}</Paper>;
}






