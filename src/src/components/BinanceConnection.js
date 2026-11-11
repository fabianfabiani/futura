import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, TextField, Typography } from '@mui/material';
export default function BinanceConnection({ onConnected, symbol = 'BTCUSDT', commitRef, onDirty, discardToken }) {
  const [status, setStatus] = useState(null), [apiKey, setKey] = useState(''), [secret, setSecret] = useState('');
  const [replace, setReplace] = useState(false), [diagnosis, setDiagnosis] = useState(null);
  const [support,setSupport]=useState(null),[supportBusy,setSupportBusy]=useState(false),[copied,setCopied]=useState(false);
  const supportText=support?JSON.stringify(support,null,2):'';
  const portability=async()=>{setSupportBusy(true);setCopied(false);try{const result=await window.futuraSupport.diagnose();if(!result.ok)throw Error(result.error);setSupport(result.data);}catch(e){setError(e.message);}finally{setSupportBusy(false);}};
  const copyReport=async()=>{try{await navigator.clipboard.writeText(supportText);setCopied(true);}catch{setError('No se pudo copiar. Seleccioná y copiá el informe visible.');}};
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    window.binanceDemo?.credentialStatus?.().then(result => {
      if (!active) return;
      if (result.ok) setStatus(result.data); else setError(result.error);
    }).catch(() => { if (active) setError('No se pudo consultar la conexión local.'); });
    return () => { active = false; };
  }, []);
  useEffect(()=>{onDirty?.(!!(apiKey||secret||replace));},[apiKey,secret,replace,onDirty]);
  useEffect(()=>{if(discardToken){setKey('');setSecret('');setReplace(false);}},[discardToken]);
  const save = async () => {
    if(commitRef&&!apiKey&&!secret&&!replace)return;
    if(!apiKey.trim()||!secret.trim()||!status?.protectedStorage||status?.environment!=='REAL')throw Error('Completá ambas claves y comprobá que el almacenamiento protegido esté disponible.');
    setBusy(true); setError(''); setMessage(''); setDiagnosis(null);
    try {
      const result = await window.binanceDemo.saveCredentials({ apiKey: apiKey.trim(), secret: secret.trim(), replace });
      if (!result.ok) throw Error(result.error);
      setKey(''); setSecret(''); setStatus(old => ({ ...old, saved: true }));
      setReplace(false); setMessage(result.data?.replaced ? 'Claves reemplazadas. Registros anteriores archivados por separado. Lectura verificada; falta comprobar la operativa.' : 'Lectura de cuenta y órdenes verificada. Claves protegidas guardadas. Esto no confirma todavía el permiso de envío.'); onConnected?.();
    } catch (e) { setError(e.message); if(commitRef)throw e; }
    finally { setBusy(false); }
  };
  if(commitRef)commitRef.current=save;
  const diagnose = async () => {
    setBusy(true); setError(''); setDiagnosis(null);
    try {
      const result = await window.binanceDemo.diagnose({ symbol });
      if (!result.ok) throw Error(result.error);
      setDiagnosis(result.data);
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  };
  return <Box sx={{ display: 'grid', gap: 1, maxWidth: '100%', mb: 0 }}>
    {!window.binanceDemo?.saveCredentials ? <Alert severity="info">Abrí FuturaSignals.exe para conectar tu cuenta. Las claves no se ingresan en la vista del navegador.</Alert> : <>
      <Typography variant="caption">{status?.saved ? 'Hay claves protegidas guardadas para este usuario de Windows.' : 'Conectá tu cuenta. La comprobación solo consulta datos; no abre operaciones.'}</Typography>
      {status?.environment !== 'REAL' && status && <Alert severity="info">Esta sesión usa el entorno de pruebas. Cerrala y abrí el nuevo portable directamente para configurar REAL.</Alert>}
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,380px))'},gap:1}}>
      <TextField size="small" label="API Key" type="password" value={apiKey} onChange={e => setKey(e.target.value)} autoComplete="off" />
      <TextField size="small" label="API Secret" type="password" value={secret} onChange={e => setSecret(e.target.value)} autoComplete="new-password" />
      </Box>
      {status?.saved && <FormControlLabel control={<Checkbox checked={replace} disabled={busy} onChange={e => setReplace(e.target.checked)} />} label="Reemplazar la clave anterior" />}
      {replace && <Typography variant="caption">Se verificará la nueva clave. Requiere no tener ciclos locales activos ni posiciones u órdenes en la cuenta consultada. Los registros anteriores se archivan por separado; no se cierran ni cancelan operaciones.</Typography>}
      <Box sx={{display:'flex',gap:1,flexWrap:'wrap'}}>
      {!commitRef&&<Button variant="contained" disabled={busy || !apiKey.trim() || !secret.trim() || !status?.protectedStorage || status?.environment !== 'REAL'} onClick={save}>{busy ? 'Comprobando cuenta…' : 'Verificar y guardar claves'}</Button>}
      <Button disabled={busy || !status?.saved || status?.environment !== 'REAL'} onClick={diagnose}>Diagnóstico de conexión</Button>
      <Button disabled={busy||!window.binanceDemo?.reconcile} onClick={async()=>{setBusy(true);setError('');setMessage('');try{const r=await window.binanceDemo.reconcile();if(!r.ok)throw Error(r.error||'No se pudo verificar.');setMessage('Verificación terminada. Revisá el estado actualizado de las órdenes.');onConnected?.();}catch(e){setError(e.message);}finally{setBusy(false);}}}>Verificar última orden</Button>
      {window.futuraSupport&&<Button disabled={supportBusy} onClick={portability}>{supportBusy?'Comprobando…':'Diagnóstico del portable'}</Button>}
      </Box>
      {diagnosis && <Box role="status">{diagnosis.checks?.map(c => <Typography key={c.id} variant="caption" display="block" color={c.status === 'error' ? 'error.main' : c.status === 'warning' ? 'warning.main' : 'text.secondary'}>{c.label}: {c.detail}</Typography>)}</Box>}
      {status && !status.protectedStorage && <Alert severity="error">El almacenamiento protegido no está disponible. No se guardarán claves.</Alert>}
    </>}
    {window.futuraSupport&&<Box>{!window.binanceDemo?.saveCredentials&&<Button disabled={supportBusy} onClick={portability}>Diagnóstico del portable</Button>}{support&&<><Button onClick={copyReport}>{copied?'Informe copiado':'Copiar informe'}</Button><Typography variant="caption" display="block">Versión {support.version} · {support.environment} · {support.architecture}. Sin claves, rutas personales ni datos de cuenta.</Typography>{support.checks.map(c=><Typography key={c.name} variant="body2" color={c.ok?'success.main':'warning.main'}>{c.ok?'✓':'!'} {c.name}: {c.detail}</Typography>)}<Box component="pre" sx={{fontSize:11,whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:180,overflow:'auto'}}>{supportText}</Box></>}</Box>}
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
  </Box>;
}
