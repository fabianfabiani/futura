import SensitiveAmount from './BalanceVisibility';
import { displayPrice, displayMoney } from '../services/displayNumbers';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import ProtectionChart from './ProtectionChart';
import DcaPlanner from './DcaPlanner';

export default function BinanceDemo({ autoRefresh = false }) {
  const [environment, setEnvironment] = useState(null);
  const [environmentError, setEnvironmentError] = useState('');
  useEffect(() => {
    let canceled = false;
    if (!window.binanceDemo?.config) { setEnvironmentError('Abrí la versión actual de Electron para usar Binance Futures.'); return; }
    window.binanceDemo.config().then(response => {
      if (!response.ok || !['DEMO', 'REAL'].includes(response.data?.environment)) throw Error('No se pudo confirmar el entorno de Binance.');
      if (!canceled) setEnvironment(response.data.environment);
    }).catch(() => { if (!canceled) setEnvironmentError('No se pudo confirmar el entorno. Reabrí esta pantalla para volver a consultar.'); });
    return () => { canceled = true; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [quantity, setQuantity] = useState('');
  const [result, setResult] = useState('');
  const [sync, setSync] = useState(autoRefresh);
  const [pending, setPending] = useState(null);
  const [history, setHistory] = useState([]);
  const [warning, setWarning] = useState('');
  const [protections, setProtections] = useState([]);
  const [useProtection, setUseProtection] = useState(true);
  const [tpPercent, setTpPercent] = useState('0.65');
  const [slPercent, setSlPercent] = useState('3');
  const [tpMode, setTpMode] = useState('PERCENT');
  const [tpPrice, setTpPrice] = useState('');
  const [useTrailing, setUseTrailing] = useState(false);
  const [activationPercent, setActivationPercent] = useState('0.65');
  const [callbackPercent, setCallbackPercent] = useState('0.02');
  const [trailingRows, setTrailingRows] = useState([]);
  const [dcaPlans, setDcaPlans] = useState([]);
  const [priceFeed, setPriceFeed] = useState(null);
  const protectionSettings = { ...(tpMode === 'PRICE' ? { tpMode: 'PRICE', tpPrice } : { tpPercent }), slPercent, ...(useTrailing ? { trailing: true, callbackPercent, activationPercent } : {}) };
  const [preview, setPreview] = useState(null);
  const [diagnostic, setDiagnostic] = useState(null);
  const currentSymbol = useRef(symbol);
  currentSymbol.current = symbol;
  useEffect(() => { setDiagnostic(null); }, [symbol]);
  const formKey = JSON.stringify([symbol, quantity, useProtection, tpPercent, slPercent, useTrailing, callbackPercent, activationPercent, tpMode, tpPrice]);
  const currentForm = useRef(formKey);
  currentForm.current = formKey;
  useEffect(() => { setPreview(null); }, [formKey]);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const refresh = useCallback(async () => {
    if (lock.current || !window.binanceDemo) return;
    lock.current = true;
    setBusy(true);
    try {
      const response = await window.binanceDemo.monitor();
      if (!response.ok) throw Error(response.error);
      if (response.data.account && response.data.account.environment !== environment) throw Error('La cuenta recibida no corresponde al entorno mostrado.');
      if (!mounted.current) return;
      setPending(response.data.pending);
      setHistory(response.data.history);
      setWarning(response.data.warning);
      setProtections(response.data.protections || []);
      setTrailingRows(response.data.trailing || []);
      setDcaPlans(response.data.dcaPlans || []);
      setPriceFeed(response.data.priceFeed || null);
      if (response.data.account) setData(response.data.account);
    } catch (e) { if (mounted.current) setWarning(e.message || 'Sin conexión.'); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }, [environment]);
  useEffect(() => {
    if (!sync || !environment) return;
    let canceled = false;
    let timer;
    const poll = async () => {
      await refresh();
      if (!canceled) timer = setTimeout(poll, 10000);
    };
    poll();
    return () => { canceled = true; clearTimeout(timer); };
  }, [sync, refresh, environment]);
  const execute = async (input, operation = 'submit') => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError(''); setResult(''); if (operation !== 'moveProtection') setData(null); setPreview(null); setDiagnostic(null);
    try {
      const response = input ? await window.binanceDemo[operation](input) : await window.binanceDemo.reconcile();
      if (!response.ok) throw Error(response.error);
      if (!mounted.current) return;
      setResult(response.data ? (response.data.message || `${response.data.symbol} · ${response.data.status} · ejecutado ${response.data.executedQty || '0'}`) : 'No hay órdenes pendientes de verificar.');
      if (response.data?.protectionError) setError(response.data.protectionError);
    } catch (e) { if (mounted.current) setError(e.message); }
    finally { lock.current = false; if (mounted.current) { setBusy(false); await refresh(); } }
  };
  const inspect = async side => {
    if (lock.current) return;
    const key = formKey;
    lock.current = true; setBusy(true); setError(''); setPreview(null);
    try {
      const response = await window.binanceDemo.preview({ symbol, quantity, side, protection: useProtection ? protectionSettings : null });
      if (!response.ok) throw Error(response.error);
      if (mounted.current && currentForm.current === key) setPreview(response.data);
    } catch (e) { if (mounted.current && currentForm.current === key) setError(e.message); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const previewDca = async input => {
    if (lock.current) throw Error('Esperá a que termine la consulta actual.');
    lock.current = true; setBusy(true);
    try {
      const response = await window.binanceDemo.previewDca(input);
      if (!response.ok) throw Error(response.error);
      return response.data;
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const diagnose = async () => {
    if (lock.current) return;
    const selected = symbol;
    lock.current = true; setBusy(true); setError(''); setDiagnostic(null);
    try {
      const response = await window.binanceDemo.diagnose({ symbol: selected });
      if (!response.ok) throw Error(response.error);
      if (mounted.current && currentSymbol.current === selected) setDiagnostic(response.data);
    } catch (e) { if (mounted.current && currentSymbol.current === selected) setError(e.message); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  if (!environment) return <Alert severity={environmentError ? 'error' : 'info'}>{environmentError || 'Confirmando entorno de Binance…'}</Alert>;
  return <Box sx={{ display: 'grid', gap: 2, maxWidth: 1440, mx: 'auto' }}>
    <Typography variant="h5" fontWeight={800}>Binance Futures · {environment}</Typography>
    <Alert severity={environment === 'REAL' ? 'error' : 'warning'}>
      {environment === 'REAL' ? 'REAL: las órdenes operan con dinero de tu cuenta Binance.' : 'DEMO: órdenes con fondos de prueba.'}
      {' '}SL y, si lo elegís, TP fijo enviados a Binance tras confirmar la entrada.
      Hay un intervalo entre la entrada y la confirmación de sus protecciones: verificá ambos estados.
      El DCA automático sigue disponible solo en la simulación local.</Alert>
    <Typography variant="body2">El trailing personalizado requiere Electron abierto y conectado. Sigue el precio de marca recibido cada segundo;
      el cierre MARKET puede ejecutarse a otro precio por latencia o deslizamiento. Al cerrar la aplicación, permanecen el TP fijo y el SL confirmados en Binance.
      Los máximos y mínimos ocurridos durante una desconexión no pueden reconstruirse.</Typography>
    <Typography variant="body2">Los disparadores usan precio de marca y el apalancamiento configurado en la cuenta Binance conectada.
      La limpieza de protecciones continúa mientras Electron esté abierto, aunque cambies de pantalla.
      Con la aplicación cerrada, las órdenes confirmadas siguen en Binance; la limpieza se retoma al abrirla.</Typography>
    <Paper sx={{ p: 2, display: 'grid', gap: 1 }}>
      <Typography variant="h6">Comprobar conexión {environment}</Typography>
      <Typography variant="body2">Consulta claves, acceso a cuenta, modos y pendientes de {symbol}. Esta comprobación no envía ni cancela órdenes.
        No prueba la ejecución de una operación.</Typography>
      <Button variant="outlined" disabled={busy || !window.binanceDemo?.diagnose} onClick={diagnose}>Comprobar conexión y configuración</Button>
      {diagnostic && <>
        <Alert severity={diagnostic.checksPassed ? 'success' : 'warning'}>
          {diagnostic.connectionVerified ? 'Lectura autenticada confirmada.' : 'Lectura autenticada no confirmada.'}
          {' '}{diagnostic.checksPassed ? `Comprobaciones de consulta correctas; la ejecución ${environment} no se probó en esta consulta.` : 'Revisá los pasos indicados abajo.'}
          {' '}Resultado para {diagnostic.symbol} del {new Date(diagnostic.receivedAt).toLocaleString()}; no se actualiza automáticamente.
        </Alert>
        {diagnostic.checks.map(check => <Alert key={check.id} severity={{ ok: 'success', warning: 'warning', error: 'error', skipped: 'info' }[check.status]}>
          <strong>{check.label}</strong>: {check.detail}
        </Alert>)}
      </>}

    </Paper>
    <Paper sx={{ p: 2, display: 'grid', gap: 2 }}>
    <Typography variant="h6">Nueva operación / gestión del par</Typography>
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' } }}>
    <TextField label={`Par ${environment}`} value={symbol} onChange={e => setSymbol(e.target.value.trim().toUpperCase())} />
    <TextField label="Cantidad del activo (no USDT)" value={quantity} onChange={e => setQuantity(e.target.value.replace(',', '.'))} />
    <TextField label={tpMode === 'PRICE' ? `Precio TP fijo ${environment}` : `TP fijo ${environment} (%)`}
      value={tpMode === 'PRICE' ? tpPrice : tpPercent} onChange={e => tpMode === 'PRICE' ? setTpPrice(e.target.value.replace(',', '.')) : setTpPercent(e.target.value.replace(',', '.'))} />
    <TextField label={`SL ${environment} (%)`} value={slPercent} onChange={e => setSlPercent(e.target.value.replace(',', '.'))} />
    <TextField label="Activación trailing (%)" disabled={!useTrailing} value={activationPercent} onChange={e => setActivationPercent(e.target.value.replace(',', '.'))} />
    <TextField label="Callback trailing (%)" disabled={!useTrailing} value={callbackPercent} onChange={e => setCallbackPercent(e.target.value.replace(',', '.'))} />
    <TextField select label="Configurar TP como" SelectProps={{ native: true }} value={tpMode}
      onChange={e => { setTpMode(e.target.value); if (e.target.value === 'PRICE') setUseTrailing(false); }}>
      <option value="PERCENT">Porcentaje desde la entrada</option><option value="PRICE">Precio fijo</option>
    </TextField>
    </Box>
    <FormControlLabel control={<Checkbox checked={useProtection} onChange={e => setUseProtection(e.target.checked)} />} label="Agregar protección al abrir" />
    <FormControlLabel control={<Checkbox disabled={!useProtection || tpMode === 'PRICE'} checked={useTrailing} onChange={e => setUseTrailing(e.target.checked)} />} label="Agregar trailing (conserva TP fijo y SL en Binance)" />
    <Box sx={{ display: 'flex', gap: 1 }}>
      <Button disabled={busy || !quantity || !window.binanceDemo?.preview} onClick={() => inspect('BUY')}>Vista previa LONG</Button>
      <Button disabled={busy || !quantity || !window.binanceDemo?.preview} onClick={() => inspect('SELL')}>Vista previa SHORT</Button>
    </Box>
    {preview && <Alert severity="info">
      Vista previa {preview.symbol} · {preview.side === 'BUY' ? 'LONG' : 'SHORT'} · {preview.leverage}x · {preview.marginType}<br />
      Valor: {preview.notional} USDT · margen: {preview.margin} USDT · comisión de entrada: {preview.fee} USDT<br />
      Requerido estimado: {preview.required} USDT · disponible: {preview.available} USDT<br />
      {preview.levels.map(level => `${level.kind}: ${level.price}`).join(' · ')}<br />
      Estimación al precio de marca, sin deslizamiento, financiación ni comisión de salida. Los niveles finales usan la entrada ejecutada.
      Se volverá a validar al enviar. Consulta: {new Date(preview.receivedAt).toLocaleTimeString()}.
    </Alert>}
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
    <Button variant="contained" color="success" disabled={busy || !data || !quantity || !!pending || !window.binanceDemo} onClick={() => execute({ symbol, quantity, action: 'OPEN', side: 'BUY', protection: useProtection ? protectionSettings : null })}>Abrir LONG {environment}</Button>
    <Button variant="contained" color="error" disabled={busy || !data || !quantity || !!pending || !window.binanceDemo} onClick={() => execute({ symbol, quantity, action: 'OPEN', side: 'SELL', protection: useProtection ? protectionSettings : null })}>Abrir SHORT {environment}</Button>
    <Button variant="outlined" color="error" disabled={busy || !window.binanceDemo} onClick={() => execute({ symbol, action: 'CLOSE' })}>Cerrar posición {environment} del par</Button>
    </Box>
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
    <Button disabled={busy || !window.binanceDemo} onClick={() => execute(null)}>Verificar última orden</Button>
    <Button disabled={busy || !!pending || !window.binanceDemo} onClick={() => execute({ symbol, ...protectionSettings }, 'protect')}>Proteger posición existente</Button>
    <Button disabled={busy || !!pending || !window.binanceDemo} onClick={() => execute({ symbol, resume: true }, 'protect')}>Completar protecciones pendientes</Button>
    </Box>
    </Paper>
    {result && <Alert severity="info">{result}</Alert>}
    {pending && <Alert severity="warning">Orden pendiente: {pending.symbol} · {pending.id}. Los nuevos envíos quedan bloqueados hasta verificarla.</Alert>}
    {warning && <Alert severity="warning">{warning} Los datos visibles pueden estar desactualizados.</Alert>}
    <Button disabled={!window.binanceDemo} onClick={() => setSync(value => !value)}>
      {sync ? 'Pausar actualización' : 'Actualizar automáticamente cada 10 s'}
    </Button>
    <Button disabled={busy || !window.binanceDemo} onClick={refresh}>
      {busy ? 'Consultando…' : `Consultar cuenta ${environment}`}
    </Button>
    {!window.binanceDemo && <Typography>Disponible al abrir la aplicación con Electron, no en el navegador.</Typography>}
    {error && <Alert severity="error">{error}</Alert>}
    {data && <Paper sx={{ p: 2 }}>
      <Typography>Última consulta correcta: {new Date(data.receivedAt).toLocaleString()} · {sync ? 'actualización automática activa' : 'actualización manual'}</Typography>
      {data.assets.map(a => <Typography key={a.asset}>{a.asset}: saldo <SensitiveAmount value={a.walletBalance} integer/> · disponible <SensitiveAmount value={a.availableBalance}/> · PnL {displayMoney(a.unrealizedProfit)}</Typography>)}
      <Typography variant="h6" sx={{ mt: 2 }}>Posiciones abiertas: {data.positions.length}</Typography>
      <TableContainer><Table size="small"><TableHead><TableRow>
        {['Par', 'Lado', 'Cantidad', 'Entrada', 'Precio de marca', 'PnL', ''].map((label, i) => <TableCell key={i}>{label}</TableCell>)}
      </TableRow></TableHead><TableBody>
      {data.positions.map(p => <TableRow key={`${p.symbol}-${p.positionSide}`}>
        <TableCell><Button onClick={() => setSymbol(p.symbol)}>{p.symbol}</Button></TableCell>
        <TableCell>{Number(p.quantity) > 0 ? 'LONG' : 'SHORT'}</TableCell><TableCell>{p.quantity}</TableCell>
        <TableCell>{displayPrice(p.entryPrice)}</TableCell><TableCell>{displayPrice(p.markPrice)}</TableCell><TableCell>{displayMoney(p.unrealizedProfit)}</TableCell>
        <TableCell><Button color="error" disabled={busy} onClick={() => execute({ symbol: p.symbol, action: 'CLOSE' })}>Cerrar {p.symbol}</Button></TableCell>
      </TableRow>)}
      </TableBody></Table></TableContainer>
    </Paper>}
    {data?.positions.filter(p => p.symbol === symbol).map(position => <ProtectionChart key={position.symbol} position={position}
      group={protections.find(g => g.symbol === symbol && !g.closed)} receivedAt={data.receivedAt} busy={busy || !!pending}
      onMove={change => execute({ symbol: position.symbol, ...change }, 'moveProtection')} />)}
    {data?.positions.filter(p => p.symbol === symbol).map(position => <DcaPlanner
      key={`${symbol}-${position.updateTime}-${position.quantity}-${position.entryPrice}`}
      symbol={symbol} busy={busy || !!pending || !window.binanceDemo?.previewDca} onPreview={previewDca} onSave={window.binanceDemo?.saveDca ? input => execute(input, 'saveDca') : undefined} />)}
    {!!dcaPlans.length && <Typography variant="h6">Planes DCA guardados · {environment}</Typography>}
    {dcaPlans.filter(p => p.status !== 'CANCELED').map(plan => <Paper key={plan.id} sx={{ p: 2 }}>
      <Typography fontWeight={700}>{plan.symbol} · {plan.status === 'REVIEW' ? 'Requiere revisión' : 'En observación'}</Typography>
      <Typography>{plan.message}</Typography>
      {plan.status === 'REVIEW' && <Alert severity="warning">Los precios y niveles siguientes pertenecen a la última observación válida del plan anterior.</Alert>}
      <Typography>Última comprobación: {plan.checkedAt ? new Date(plan.checkedAt).toLocaleString() : 'pendiente'} · precio: {plan.lastMarkPrice || '—'}</Typography>
      {plan.levels.map(level => <Typography key={level.index}>Nivel {level.index} · precio {level.price} · cantidad {level.quantity} · {level.status === 'REACHED' ? 'alcanzado en la última consulta (sin orden)' : 'no alcanzado en la última consulta'}{level.firstReachedAt ? ` · primera detección: ${new Date(level.firstReachedAt).toLocaleString()}` : ''}</Typography>)}
      <Button disabled={busy || !!pending} onClick={() => execute({ id: plan.id }, 'cancelDca')}>Cancelar plan {plan.symbol}</Button>
    </Paper>)}
    <Typography variant="h6">Trailing {environment}</Typography>
    {priceFeed && <Typography>Precios (última consulta): {priceFeed.state === 'LIVE' ? 'recibiendo' : priceFeed.state === 'IDLE' ? 'sin trailing que seguir' : 'sin datos recientes'} · {priceFeed.message}
      {priceFeed.lastReceivedAt > 0 && ` · último dato: ${new Date(priceFeed.lastReceivedAt).toLocaleTimeString()}`}</Typography>}
    {trailingRows.map(row => <Paper key={row.id} sx={{ p: 2, borderLeft: '4px solid #b46cff' }}>
      <Typography fontWeight={700}>{row.symbol} · {row.direction} · {({ WAITING: 'Esperando activación', ACTIVE: 'Siguiendo precio', TRIGGERED: 'Cierre pendiente', CLOSING: 'Verificando cierre', FINISHED: 'Finalizado', REVIEW: 'Requiere revisión', STOPPED: 'Detenido' })[row.status] || row.status}</Typography>
      <Typography>Activación: {row.activationPercent ?? row.tpPercent}% · callback: {row.callbackPercent}% · mejor precio: {row.bestPrice || '—'} · nivel de cierre: {row.stopPrice || '—'}</Typography>
      <Typography>{row.message}</Typography>
      {['WAITING', 'ACTIVE', 'TRIGGERED', 'REVIEW'].includes(row.status) && <Button disabled={busy || !!pending} onClick={() => execute({ id: row.id }, 'stopTrailing')}>Detener trailing de {row.symbol}</Button>}
    </Paper>)}
    <Typography variant="h6">Protecciones {environment}</Typography>
    {protections.filter(group => !group.closed).map(group => <Box key={group.id} sx={{ my: 1 }}>
      <Typography fontWeight={700}>{group.symbol} · {group.direction} · {group.message}</Typography>
      {group.legs.map(leg => <Typography key={leg.params.clientAlgoId}>
        {leg.kind} · {leg.params.triggerPrice} · {leg.status}
      </Typography>)}
    </Box>)}
    <Typography variant="h6">Últimos envíos {environment} de esta aplicación</Typography>
    {!history.length && <Typography>Sin envíos registrados.</Typography>}
    {!!history.length && <TableContainer component={Paper}><Table size="small"><TableHead><TableRow>
      {['Par', 'Acción', 'Lado', 'Estado', 'Ejecutado / solicitado', 'Detalle'].map(label => <TableCell key={label}>{label}</TableCell>)}
    </TableRow></TableHead><TableBody>{history.slice(0, 20).map(order => <TableRow key={order.id}>
      <TableCell>{order.symbol}</TableCell><TableCell>{order.action}</TableCell><TableCell>{order.side}</TableCell>
      <TableCell>{order.status}</TableCell><TableCell>{order.executedQty} / {order.quantity}</TableCell>
      <TableCell>{order.protectionError || order.id}</TableCell>
    </TableRow>)}</TableBody></Table></TableContainer>}
  </Box>;
}

