import { displayPrice, displayMoney } from '../services/displayNumbers';
import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import useContractRules from '../context/useContractRules';
import { reviewContractGrid } from '../services/contractRules';
import { buildGridPlan } from '../services/gridMath';

export default function ContractReview({ symbol, settings, price, budget }) {
  const rules = useContractRules(symbol);
  const [expanded, setExpanded] = useState(false);
  const reviews = ['LONG', 'SHORT'].map(side => ({ side, ...reviewContractGrid(rules.contract, buildGridPlan({
    side, entryPrice: price, entryNotional: budget, leverage: settings.leverage,
    gridOrders: settings.gridEnabled ? settings.gridOrders : 1, factor: settings.gridFactor, stepPercent: settings.gridStepPercent, initialStepPercent:settings.gridInitialStepPercent, distanceMultiplier:settings.gridDistanceMultiplier
  }), side, settings.entryType) }));
  return <Box sx={{ mt: 1, p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
    <Typography variant="subtitle2">Revisión de mínimos Binance</Typography>
    {rules.loading ? <Typography variant="caption">Consultando reglas del par…</Typography> : rules.error ?
      <Typography variant="caption" color="warning.main">{rules.error}</Typography> : <>
        {reviews.map(r => <Typography key={r.side} variant="caption" display="block" color={r.valid ? 'text.secondary' : 'warning.main'}>
          {r.side}: {!r.available ? r.error : r.valid ? 'Cumple los filtros revisados' : `${r.rows.filter(row => row.issues.length).length} órdenes requieren ajuste`}
        </Typography>)}
        <Button size="small" onClick={() => setExpanded(!expanded)}>{expanded ? 'Ocultar revisión' : 'Ver revisión por orden'}</Button>
        {expanded && reviews.map(r => <Box key={r.side} sx={{ my: 1 }}>
          <Typography variant="caption" fontWeight={700}>{r.side} · paso precio {r.tickSize} · paso cantidad {r.stepSize}</Typography>
          {r.rows.map(row => <Typography key={row.index} variant="caption" display="block" sx={{ mb: .5 }}>
            {row.label}: {row.quantity} a {displayPrice(row.price)} · {displayMoney(row.notional)} USDT
            {row.issues.length ? ` — ${row.issues.join('; ')}` : ' · Correcta'}
          </Typography>)}
        </Box>)}
      </>}
    <Typography variant="caption" color="text.secondary" display="block">Las nuevas operaciones SIM aplican estos pasos y mínimos. Cantidades hacia abajo; no se aumenta la cantidad para alcanzar mínimos. Esta revisión no garantiza aceptación real ni valida límites dinámicos de Binance.</Typography>
  </Box>;
}
