import { candidateAlert } from '../services/candidateAlert';
import { downloadAlerts } from '../services/portableAlerts';
import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
export default function CandidatePromotion({ config, created, disabled, onCreate }) {
  const [error, setError] = React.useState('');
  const budget = { unit: config.budgetMode || 'USDT', amount: String(config.budget) };
  return (
    <Box sx={{ display: 'grid', gap: 1 }}>
      <Typography variant="caption">
        Prueba original: capital {config.capital} USDT · presupuesto {config.budget}
        {config.budgetMode === 'PERCENT' ? '% del capital por ciclo' : ' USDT'}. Los parámetros y resultados del
        candidato no cambian.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <Button variant="contained" disabled={disabled || created} onClick={() => onCreate(budget)}>
          Crear alerta para este par
        </Button>
        <Typography variant="caption">
          {created
            ? 'Ya existe una alerta exclusiva para ' + config.symbol
            : config.symbol + ' · ' + config.leverage + 'x · CROSS'}
          {disabled && !created
            ? ' · Solo investigación: la alerta especial de Continuación queda para una etapa posterior.'
            : ''}
        </Typography>
        <Button
          disabled={disabled}
          onClick={() => {
            try {
              downloadAlerts([candidateAlert(config, 'candidate', budget)]);
              setError('');
            } catch (e) {
              setError(e.message);
            }
          }}
        >
          Exportar candidato
        </Button>
        {error && <Typography color="error">{error}</Typography>}
        <Button component={Link} to="/settings">
          Config. alertas
        </Button>
      </Box>
    </Box>
  );
}
