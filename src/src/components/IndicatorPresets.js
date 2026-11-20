import React,{useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,Dialog,DialogActions,DialogContent,DialogTitle,MenuItem,Stack,TextField,Typography} from '@mui/material';
export default function IndicatorPresets({filters,onLoad,disabled,uiDraft}){
 const api=window.futuraBacktest,available=!!api?.indicatorPresets;
 const [items,setItems]=useState([]),[selected,setSelected]=useState(()=>uiDraft?.current?.selected||''),[name,setName]=useState(()=>uiDraft?.current?.name||''),[busy,setBusy]=useState(available),[notice,setNotice]=useState(null),[removing,setRemoving]=useState(null);
 useEffect(()=>{if(uiDraft)uiDraft.current={name,selected};},[name,selected,uiDraft]);
 const alive=useRef(false),lock=useRef(false);
 useEffect(()=>{alive.current=true;if(available)api.indicatorPresets().then(x=>{if(alive.current)setItems(x);}).catch(e=>{if(alive.current)setNotice({severity:'error',text:e.message});}).finally(()=>{if(alive.current)setBusy(false);});return()=>{alive.current=false;};},[api,available]);
 const run=async task=>{
  if(disabled||lock.current||!available)return;
  lock.current=true;setBusy(true);setNotice(null);
  try{await task();}catch(e){if(alive.current)setNotice({severity:'error',text:e.message||'No se pudo completar la operación.'});}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 };
 const save=e=>{
  if(e.currentTarget.closest('[data-technical-filters]')?.querySelector('[data-numeric-invalid="true"]')){setNotice({severity:'error',text:'Corregí los campos de indicadores antes de guardar.'});return;}
  run(async()=>{const p=await api.saveIndicatorPreset({name,filters});if(!alive.current)return;setItems(old=>[...old,p]);setSelected(p.id);setName('');setNotice({severity:'success',text:'Combinación guardada. Los cambios posteriores no la sobrescriben.'});});
 };
 return <Box sx={{display:'grid',gap:.5}}>
  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
   <TextField size="small" label="Nombre de combinación" value={name} disabled={disabled||busy||!available} inputProps={{maxLength:80}} onChange={e=>setName(e.target.value)} sx={{width:220}}/>
   <Button size="small" disabled={disabled||busy||!available||!name.trim()} onClick={save}>Guardar combinación</Button>
   <TextField select size="small" label="Combinaciones guardadas" value={selected} disabled={disabled||busy||!available||!items.length} onChange={e=>setSelected(e.target.value)} sx={{width:240}} SelectProps={{MenuProps:{PaperProps:{sx:{maxHeight:280}}}}}>
    <MenuItem value="">Seleccionar</MenuItem>{items.map(p=><MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
   </TextField>
   <Button size="small" disabled={disabled||busy||!selected} onClick={()=>run(async()=>{const p=await api.indicatorPreset(selected);if(!alive.current)return;onLoad(p.filters);setNotice({severity:'success',text:`Cargada: ${p.name}. Solo se cambiaron los indicadores.`});})}>Cargar combinación</Button>
   <Button size="small" color="error" disabled={disabled||busy||!selected} onClick={()=>setRemoving(items.find(p=>p.id===selected))}>Eliminar combinación</Button>
  </Stack>
  <Typography variant="caption" color="text.secondary">Solo indicadores y temporalidad. Guardar crea una combinación nueva; cargarla no ejecuta ninguna prueba.</Typography>
  {!available&&<Typography variant="caption">Los presets requieren la versión actual de la aplicación de escritorio.</Typography>}
  {busy&&<Typography role="status" variant="caption">Procesando combinación…</Typography>}
  {notice&&<Alert severity={notice.severity} sx={{py:0}} onClose={()=>setNotice(null)}>{notice.text}</Alert>}
  <Dialog open={!!removing} onClose={()=>{if(!busy)setRemoving(null);}}>
   <DialogTitle>Eliminar combinación</DialogTitle><DialogContent>¿Eliminar «{removing?.name}»? Los resultados, perfiles y valores del formulario se conservarán.</DialogContent>
   <DialogActions><Button disabled={busy} onClick={()=>setRemoving(null)}>Cancelar</Button><Button color="error" disabled={busy||disabled} onClick={()=>run(async()=>{const id=removing.id;await api.deleteIndicatorPreset(id);if(!alive.current)return;setItems(old=>old.filter(p=>p.id!==id));setSelected('');setRemoving(null);setNotice({severity:'success',text:'Combinación eliminada.'});})}>Eliminar</Button></DialogActions>
  </Dialog>
 </Box>;
}
