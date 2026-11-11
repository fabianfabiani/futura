import React, { useEffect, useState } from 'react';
import { TextField, InputAdornment, Box, IconButton } from '@mui/material';

function NumericField({ value, onChange, onBlur, onKeyDown, inputProps = {}, integer = false, allowEmpty = false, helperText, InputProps = {}, ...props }) {
  const [draft, setDraft] = useState(String(value ?? ''));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!editing) setDraft(String(value ?? '')); }, [value, editing]);
  const commit = text => {
    const normalized = text.trim().replace(',', '.');
    if (!normalized && allowEmpty) { onChange?.({ target: { value: '' } }); setError(''); setEditing(false); return true; }
    const number = Number(normalized);
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) || !Number.isFinite(number) || (integer && !Number.isInteger(number)) ||
        (inputProps.min !== undefined && number < inputProps.min) || (inputProps.max !== undefined && number > inputProps.max)) {
      setError(integer ? 'Ingresá un número entero válido.' : 'Ingresá un número válido dentro del rango.'); return false;
    }
    onChange?.({ target: { value: normalized } }); setError(''); setEditing(false); return true;
  };
  const increment = direction => {
    if (props.disabled || InputProps.readOnly) return;
    const current = Number(draft.replace(',', '.'));
    const step = Number(inputProps.step) || (integer ? 1 : 0.01);
    const next = Math.min(inputProps.max ?? Infinity, Math.max(inputProps.min ?? -Infinity,
      Number(((Number.isFinite(current) ? current : 0) + direction * step).toFixed(10))));
    setDraft(String(next)); commit(String(next));
  };
  return <TextField {...props} InputProps={{...InputProps, endAdornment: InputProps.readOnly ? InputProps.endAdornment : <InputAdornment position="end"><Box sx={{display:'flex',flexDirection:'column'}}>{[1,-1].map(n=><IconButton key={n} size="small" disabled={props.disabled} aria-label={(n===1?'Aumentar ':'Disminuir ')+props.label} onMouseDown={e=>e.preventDefault()} onClick={()=>increment(n)} sx={{fontSize:10,p:0,width:20,height:14,borderRadius:.5}}>{n===1?'▲':'▼'}</IconButton>)}</Box></InputAdornment>}} type="text" value={draft} error={!!error} data-numeric-invalid={!!error} helperText={error || helperText}
    inputProps={{ ...inputProps, inputMode: integer ? 'numeric' : 'decimal' }}
    onFocus={() => setEditing(true)} onChange={e => { setDraft(e.target.value); setError(''); }}
    onBlur={e => { if (commit(e.target.value)) onBlur?.(e); }}
    onKeyDown={e => {
      if (e.key === 'Enter') { e.preventDefault(); commit(draft); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault(); increment(e.key === 'ArrowUp' ? 1 : -1);
      }
      onKeyDown?.(e);
    }} />;
}
export default function EditableField(props) {
  return props.type === 'number' ? <NumericField {...props} /> : <TextField {...props} />;
}
