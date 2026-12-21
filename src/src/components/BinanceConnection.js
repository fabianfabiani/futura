import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, TextField, Typography } from '@mui/material';
export default function BinanceConnection({ onConnected, symbol = 'BTCUSDT', commitRef, onDirty, discardToken, visible=true }) {
  const [status, setStatus] = useState(null), [apiKey, setKey] = useState(''), [secret, setSecret] = useState('');
  const [replace, setReplace] = useState(false), [diagnosis, setDiagnosis] = useState(null);
  const [isolate,setIsolate]=useState(false);
  const report=status?.recovery;
  const [support,setSupport]=useState(null),[supportBusy,setSupportBusy]=useState(false),[copied,setCopied]=useState(false);
  const supportText=support?JSON.stringify(support,null,2):'';
  const portability=async()=>{setSupportBusy(true);setCopied(false);try{const result=await window.futuraSupport.diagnose();if(!result.ok)throw Error(result.error);setSupport(result.data);}catch(e){setError(e.message);}finally{setSupportBusy(false);}};
  const copyReport=async()=>{try{await navigator.clipboard.writeText(supportText);setCopied(true);}catch{setError('No se pudo copiar. Seleccioná y copiá el informe visible.');}};
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let timer;
    const load=()=>window.binanceDemo?.credentialStatus?.().then(result => {
      if (!active) return;
      if (result.ok) setStatus(result.data); else setError(result.error);
    }).catch(() => { if (active) setError('No se pudo consultar la conexión local.'); });
    load();
    if(visible&&window.binanceDemo?.reviewClosures)timer=setInterval(load,30000);
    return () => { active = false; clearInterval(timer); };
  }, [visible]);
  useEffect(()=>{onDirty?.(!!(apiKey||secret||replace));},[apiKey,secret,replace,onDirty]);
  useEffect(()=>{if(discardToken){setKey('');setSecret('');setReplace(false);setIsolate(false);}},[discardToken]);
  const save = async () => {
    if(commitRef&&!apiKey&&!secret&&!replace)return;
    if(!apiKey.trim()||!secret.trim()||!status?.protectedStorage||status?.environment!=='REAL')throw Error('Completá ambas claves y comprobá que el almacenamiento protegido esté disponible.');
    setBusy(true); setError(''); setMessage(''); setDiagnosis(null);
    try {
      const result = await window.binanceDemo.saveCredentials({ apiKey: apiKey.trim(), secret: secret.trim(), replace, ...(replace&&isolate&&report?.canIsolate?{isolate:true}:{}) });
      if (!result.ok) throw Error(result.error);
      setKey(''); setSecret(''); setStatus(old => ({ ...old, saved: true, recovery:result.data?.recovery }));setIsolate(false);
      setReplace(false); setMessage(result.data?.sameAccount ? 'API renovada en esta PC. Se verificó la misma cuenta y se conservaron los ciclos e historial.' :
        result.data?.isolated ? 'Conexión actualizada. Los cierres anteriores quedaron archivados por separado con resultado desconocido.' :
        result.data?.replaced ? 'Claves reemplazadas. Registros anteriores archivados por separado. Lectura verificada; falta comprobar la operativa.' : 'Lectura de cuenta y órdenes verificada. Claves protegidas guardadas. Esto no confirma todavía el permiso de envío.'); onConnected?.(result.data);
    } catch (e) { setError(e.message); if(commitRef)throw e; }
    finally { setBusy(false); }
  };
  if(commitRef)commitRef.current=save;
  const review=async()=>{
    setBusy(true);setError('');setMessage('');
    try{
      const r=await window.binanceDemo.reviewClosures();
      if(!r.ok)throw Error(r.error);
      setStatus(old=>({...old,recovery:r.data}));
      if(r.data.issues.some(i=>i.status==='CLOSING'))setMessage('Quedan cierres pendientes. La revisión continúa en segundo plano.');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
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
      {status?.saved && <FormControlLabel control={<Checkbox checked={replace} disabled={busy} onChange={e => {setReplace(e.target.checked);setIsolate(false);}} />} label="Reemplazar la clave anterior" />}
      {replace && <Typography variant="caption">Si Binance confirma el mismo UID y el permiso de Futuros, se conservan las operaciones y el historial. Para cambiar de cuenta, detené el automático y verificá que ambas cuentas estén sin posiciones ni órdenes. Los registros se archivan por separado.</Typography>}
      {replace&&report?.canIsolate&&<FormControlLabel control={<Checkbox checked={isolate} disabled={busy} onChange={e=>setIsolate(e.target.checked)}/>}
        label="Si la clave anterior ya no funciona, archivar aparte los cierres antiguos sin confirmar. Verifiqué la cuenta anterior en Binance y no tiene posiciones ni órdenes abiertas."/>}
      <Box sx={{display:'flex',gap:1,flexWrap:'wrap'}}>
      {!commitRef&&<Button variant="contained" disabled={busy || !apiKey.trim() || !secret.trim() || !status?.protectedStorage || status?.environment !== 'REAL'} onClick={save}>{busy ? 'Comprobando cuenta…' : 'Verificar y guardar claves'}</Button>}
      <Button disabled={busy || !status?.saved || status?.environment !== 'REAL'} onClick={diagnose}>Diagnóstico de conexión</Button>
      <Button disabled={busy||!window.binanceDemo?.reconcile} onClick={async()=>{setBusy(true);setError('');setMessage('');try{const r=await window.binanceDemo.reconcile();if(!r.ok)throw Error(r.error||'No se pudo verificar.');setMessage('Verificación terminada. Revisá el estado actualizado de las órdenes.');onConnected?.();}catch(e){setError(e.message);}finally{setBusy(false);}}}>Verificar última orden</Button>
      {window.futuraSupport&&<Button disabled={supportBusy} onClick={portability}>{supportBusy?'Comprobando…':'Diagnóstico del portable'}</Button>}
      </Box>
      {report&&status.environment==='REAL'&&<Box sx={{borderTop:1,borderColor:'divider',pt:1,display:'grid',gap:0.5}}>
        <Box sx={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:1}}>
          <Typography variant="subtitle2">Diagnóstico y recuperación</Typography>
          <Button size="small" disabled={busy||!status.saved||!window.binanceDemo?.reviewClosures} onClick={review}>{busy?'Verificando…':'Revisar cierres'}</Button>
        </Box>
        <Typography variant="caption" color="text.secondary">Cada PC guarda sus propias claves y registros. Para resolver un cierre antiguo, la app comprueba dos veces que el par esté sin posición ni órdenes. No envía ni cancela órdenes al revisar.</Typography>
        <Box sx={{maxHeight:150,overflowY:'auto'}}>
          {!report.issues.length&&<Typography variant="body2" color="success.main">Sin ciclos locales pendientes.</Typography>}
          {report.issues.map((r,i)=><Typography key={i} display="block" variant="body2" color={r.status==='CLOSING'?'warning.main':'text.primary'}>{r.symbol} · {r.kind} · {r.status==='CLOSING'?'Verificando cierre':r.status}</Typography>)}
          {report.recent.map((r,i)=><Typography key={'history'+i} display="block" variant="caption">{new Date(r.at).toLocaleString('es-AR')} · {r.symbol} · {r.outcome==='UNKNOWN'?'Sin exposición al revisar. Resultado histórico desconocido':r.outcome==='FILLED'?'Cierre ejecutado y verificado':'Orden finalizada · '+r.outcome}</Typography>)}
        </Box>
      </Box>}
      {diagnosis && <Box role="status">{diagnosis.checks?.map(c => <Typography key={c.id} variant="caption" display="block" color={c.status === 'error' ? 'error.main' : c.status === 'warning' ? 'warning.main' : 'text.secondary'}>{c.label}: {c.detail}</Typography>)}</Box>}
      {status && !status.protectedStorage && <Alert severity="error">El almacenamiento protegido no está disponible. No se guardarán claves.</Alert>}
    </>}
    {window.futuraSupport&&<Box>{!window.binanceDemo?.saveCredentials&&<Button disabled={supportBusy} onClick={portability}>Diagnóstico del portable</Button>}{support&&<><Button onClick={copyReport}>{copied?'Informe copiado':'Copiar informe'}</Button><Typography variant="caption" display="block">Versión {support.version} · {support.environment} · {support.architecture}. Sin claves, rutas personales ni datos de cuenta.</Typography>{support.checks.map(c=><Typography key={c.name} variant="body2" color={c.ok?'success.main':'warning.main'}>{c.ok?'✓':'!'} {c.name}: {c.detail}</Typography>)}<Box component="pre" sx={{fontSize:11,whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:180,overflow:'auto'}}>{supportText}</Box></>}</Box>}
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
  </Box>;
}
