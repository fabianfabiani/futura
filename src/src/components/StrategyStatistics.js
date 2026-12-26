import React, { useEffect, useState } from 'react';
import { Box, Paper, Typography, Table, TableBody, TableRow, TableCell, TableHead } from '@mui/material';
import { aggregateReal, readObserved } from '../services/observedMoves';
import { displayMoney } from '../services/displayNumbers';
export default function StrategyStatistics({ cycles, bounds, symbol }) {
  const [links, setLinks] = useState([]),
    [observations, setObservations] = useState(readObserved);
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      setObservations(readObserved());
      try {
        const result = await window.binanceDemo?.strategyState?.({ details: true });
        if (live) setLinks(result?.data?.links || []);
      } catch {
        if (live) setLinks([]);
      }
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const { groups, moves } = aggregateReal(cycles, links, observations, bounds, symbol);
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2 }}>
      <Paper sx={{ p: 2, overflowX: 'auto' }}>
        <Typography fontWeight={700}>Resultados por alerta · REAL</Typography>
        {groups.length ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                {['Alerta', 'Cierres', 'Positivos', 'Neto USDT'].map((k) => (
                  <TableCell key={k}>{k}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {groups.map((g) => (
                <TableRow key={g.id}>
                  <TableCell>{g.name}</TableCell>
                  <TableCell>{g.total}</TableCell>
                  <TableCell>{g.wins}</TableCell>
                  <TableCell sx={{ color: g.net < 0 ? 'error.main' : 'success.main' }}>
                    {displayMoney(g.net)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Sin cierres confirmados vinculados a alertas en este período.
          </Typography>
        )}
      </Paper>
      <Paper sx={{ p: 2, overflowX: 'auto' }}>
        <Typography fontWeight={700}>Continuación de subidas · mercado en vivo</Typography>
        <Typography variant="caption" color="text.secondary">
          Desde el mínimo de 5 min. Después del cruce se mide qué ocurre primero en una hora. Se excluyen
          seguimientos interrumpidos.
        </Typography>
        {moves.length ? (
          moves.map((r) => {
            const count = r.up + r.down + r.timeout;
            return (
              <Box key={r.threshold} sx={{ my: 1 }}>
                <Box sx={{ display: 'flex', gap: 1, fontSize: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b>
                    +{r.threshold}% · {count} casos
                  </b>
                  <Box sx={{ color: 'success.main' }}>+10% primero · {r.up}</Box>
                  <Box sx={{ color: 'error.main' }}>−5% primero · {r.down}</Box>
                  <span>Sin cruce · {r.timeout}</span>
                </Box>
                <Box sx={{ display: 'flex', height: 6, borderRadius: 2, overflow: 'hidden', mt: 0.5 }}>
                  {['up', 'down', 'timeout'].map((k, i) => (
                    <Box
                      key={k}
                      sx={{
                        width: (100 * r[k]) / count + '%',
                        bgcolor: ['success.main', 'error.main', 'action.disabled'][i],
                      }}
                    />
                  ))}
                </Box>
              </Box>
            );
          })
        ) : (
          <Typography variant="body2" color="text.secondary">
            Sin observaciones completas en este período.
          </Typography>
        )}
      </Paper>
    </Box>
  );
}
