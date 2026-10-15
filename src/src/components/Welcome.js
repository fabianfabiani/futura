import React from 'react';
import { Typography, Paper, Box, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';

function Welcome() {
  const navigate = useNavigate();

  return (
    <Paper elevation={3} sx={{ p: 4, textAlign: 'center' }}>
      <Typography variant="h4" component="h1" gutterBottom>
        Bienvenido a Trading Alerts
      </Typography>
      <Typography variant="body1" paragraph>
        Tu asistente personal para monitorear y recibir alertas de trading en tiempo real.
      </Typography>
      <Box sx={{ mt: 4 }}>
        <Typography variant="h6" gutterBottom>
          Características principales:
        </Typography>
        <Typography variant="body2" paragraph>
          • Monitoreo en tiempo real de criptomonedas
        </Typography>
        <Typography variant="body2" paragraph>
          • Alertas personalizables por porcentaje de cambio
        </Typography>
        <Typography variant="body2" paragraph>
          • Historial de alertas y tendencias
        </Typography>
        <Typography variant="body2" paragraph>
          • Configuración flexible de parámetros
        </Typography>
      </Box>
      <Box sx={{ mt: 4 }}>
        <Button
          variant="contained"
          color="primary"
          onClick={() => navigate('/settings')}
          sx={{ mr: 2 }}
        >
          Configurar Alertas
        </Button>
        <Button
          variant="outlined"
          color="primary"
          onClick={() => navigate('/alerts')}
        >
          Ver Alertas
        </Button>
      </Box>
    </Paper>
  );
}

export default Welcome; 