import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, TextField, Typography } from '@mui/material';
export default function BinanceConnection({ onConnected, symbol = 'BTCUSDT' }) {
  const [status, setStatus] = useState(null), [apiKey, setKey] = useState(''), [secret, setSecret] = useState('');
  const [replace, setReplace] = useState(false), [diagnosis, setDiagnosis] = useState(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    window.binanceDemo?.credentialStatus?.().then(result => {
      if (!active) return;
      if (result.ok) setStatus(result.data); else setError(result.error);
    }).catch(() => { if (active) setError('No se pudo consultar la conexión local.'); });
    return () => { active = false; };
  }, []);
  const save = async () => {
    setBusy(true); setError(''); setMessage(''); setDiagnosis(null);
    try {
      const result = await window.binanceDemo.saveCredentials({ apiKey: apiKey.trim(), secret: secret.trim(), replace });
      if (!result.ok) throw Error(result.error);
      setKey(''); setSecret(''); setStatus(old => ({ ...old, saved: true }));
      setReplace(false); setMessage(result.data?.replaced ? 'Claves reemplazadas. Registros anteriores archivados por separado. Lectura verificada; falta comprobar la operativa.' : 'Lectura de cuenta y órdenes verificada. Claves protegidas guardadas. Esto no confirma todavía el permiso de envío.'); onConnected?.();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const diagnose = async () => {
    setBusy(true); setError(''); setDiagnosis(null);
    try {
      const result = await window.binanceDemo.diagnose({ symbol });
      if (!result.ok) throw Error(result.error);
      setDiagnosis(result.data);
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  };
  return <Box sx={{ display: 'grid', gap: 1, maxWidth: 650, mb: 2 }}>
    <Typography variant="subtitle1">Cuenta Binance · USDⓈ-M Futures</Typography>
    {!window.binanceDemo?.saveCredentials ? <Alert severity="info">Abrí FuturaSignals.exe para conectar tu cuenta. Las claves no se ingresan en la vista del navegador.</Alert> : <>
      <Typography variant="caption">{status?.saved ? 'Hay claves protegidas guardadas para este usuario de Windows.' : 'Conectá tu cuenta. La comprobación solo consulta datos; no abre operaciones.'}</Typography>
      {status?.environment !== 'REAL' && status && <Alert severity="info">Esta sesión usa el entorno de pruebas. Cerrala y abrí el nuevo portable directamente para configurar REAL.</Alert>}
      <TextField size="small" label="API Key" type="password" value={apiKey} onChange={e => setKey(e.target.value)} autoComplete="off" />
      <TextField size="small" label="API Secret" type="password" value={secret} onChange={e => setSecret(e.target.value)} autoComplete="new-password" />
      {status?.saved && <FormControlLabel control={<Checkbox checked={replace} disabled={busy} onChange={e => setReplace(e.target.checked)} />} label="Reemplazar la clave anterior" />}
      {replace && <Typography variant="caption">Se verificará la nueva clave. Requiere no tener ciclos locales activos ni posiciones u órdenes en la cuenta consultada. Los registros anteriores se archivan por separado; no se cierran ni cancelan operaciones.</Typography>}
      <Button variant="contained" disabled={busy || !apiKey.trim() || !secret.trim() || !status?.protectedStorage || status?.environment !== 'REAL'} onClick={save}>{busy ? 'Comprobando cuenta…' : 'Verificar y guardar claves'}</Button>
      <Button disabled={busy || !status?.saved || status?.environment !== 'REAL'} onClick={diagnose}>Diagnóstico de conexión</Button>
      {diagnosis && <Box role="status">{diagnosis.checks?.map(c => <Typography key={c.id} variant="caption" display="block" color={c.status === 'error' ? 'error.main' : c.status === 'warning' ? 'warning.main' : 'text.secondary'}>{c.label}: {c.detail}</Typography>)}</Box>}
      {status && !status.protectedStorage && <Alert severity="error">El almacenamiento protegido no está disponible. No se guardarán claves.</Alert>}
    </>}
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
  </Box>;
}
