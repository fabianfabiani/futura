import React, { createContext, useContext } from 'react';
import { Typography } from '@mui/material';
export const RateContext = createContext([]);
export default function CapitalRate({ id, base }) {
  const current = useContext(RateContext).find((r) => r.key === id && r.base === Number(base));
  return current && current.value !== current.base ? (
    <Typography variant="caption" color="primary" component="div">
      Capital aplica {current.value.toLocaleString('es-AR', { maximumFractionDigits: 8 })} % en nuevas entradas
      REAL. Editá el valor actual en Capital → Configuración.
    </Typography>
  ) : null;
}
