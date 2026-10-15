import React, { useEffect, useState } from 'react';
import { TextField } from '@mui/material';

function NumericField({ value, onChange, onBlur, onKeyDown, inputProps = {}, integer = false, allowEmpty = false, helperText, ...props }) {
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
  return <TextField {...props} type="text" value={draft} error={!!error} helperText={error || helperText}
    inputProps={{ ...inputProps, inputMode: integer ? 'numeric' : 'decimal' }}
    onFocus={() => setEditing(true)} onChange={e => { setDraft(e.target.value); setError(''); }}
    onBlur={e => { if (commit(e.target.value)) onBlur?.(e); }}
    onKeyDown={e => {
      if (e.key === 'Enter') { e.preventDefault(); commit(draft); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault(); const current = Number(draft.replace(',', '.'));
        if (Number.isFinite(current)) {
          const step = Number(inputProps.step) || (integer ? 1 : 0.01);
          const next = String(Number((current + (e.key === 'ArrowUp' ? step : -step)).toFixed(10)));
          setDraft(next); commit(next);
        }
      }
      onKeyDown?.(e);
    }} />;
}
export default function EditableField(props) {
  return props.type === 'number' ? <NumericField {...props} /> : <TextField {...props} />;
}
