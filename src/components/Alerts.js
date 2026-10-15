import React, { useState, useEffect } from 'react';
import {
  Paper,
  Typography,
  Box,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Divider,
  Chip,
  CircularProgress,
} from '@mui/material';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import useSound from 'use-sound';
import binanceService from '../services/binanceService';
const { ipcRenderer } = window.require('electron');

function AlertItem({ alert }) {
  const [play] = useSound(alert.type === 'short' ? '/short-alert.mp3' : '/long-alert.mp3');

  useEffect(() => {
    play();
  }, [play]);

  return (
    <ListItem
      sx={{
        backgroundColor: alert.type === 'short' ? 'rgba(0, 255, 0, 0.1)' : 'rgba(255, 0, 0, 0.1)',
        borderRadius: 1,
        mb: 1,
      }}
    >
      <ListItemIcon>
        {alert.type === 'short' ? (
          <TrendingDownIcon color="success" />
        ) : (
          <TrendingUpIcon color="error" />
        )}
      </ListItemIcon>
      <ListItemText
        primary={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography variant="h6">
              {alert.type === 'short' ? 'Alerta Long' : 'Alerta Short'}
            </Typography>
            <Chip
              label={alert.symbol}
              color={alert.type === 'short' ? 'success' : 'error'}
              size="small"
            />
          </Box>
        }
        secondary={
          <Box>
            <Typography variant="body2">
              Precio: ${alert.price.toFixed(2)}
            </Typography>
            <Typography variant="body2">
              Cambio: {alert.priceChange.toFixed(2)}%
            </Typography>
            <Typography variant="body2">
              Volumen: ${alert.volume.toLocaleString()}
            </Typography>
            <Typography variant="body2">
              ATH: ${alert.ath.toFixed(2)} ({alert.distanceToAth.toFixed(2)}%)
            </Typography>
          </Box>
        }
      />
    </ListItem>
  );
}

function Alerts() {
  const [alerts, setAlerts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadSettings = async () => {
      const savedSettings = await ipcRenderer.invoke('get-store-value', 'settings');
      if (savedSettings) {
        setSettings(savedSettings);
      }
    };
    loadSettings();
  }, []);

  useEffect(() => {
    if (!settings) return;

    const handlePriceUpdate = (data) => {
      const { symbol, price, volume, priceChange, ath, distanceToAth } = data;

      // Verificar si el volumen cumple con el mínimo configurado
      if (volume < settings.minVolume) return;

      // Verificar si el cambio de precio supera el porcentaje configurado
      if (Math.abs(priceChange) >= settings.percentageChange) {
        const newAlert = {
          type: priceChange > 0 ? 'short' : 'long',
          symbol,
          price,
          volume,
          priceChange,
          ath,
          distanceToAth,
          timestamp: new Date(),
        };

        setAlerts(prevAlerts => {
          // Mantener solo las últimas 50 alertas
          const updatedAlerts = [newAlert, ...prevAlerts].slice(0, 50);
          return updatedAlerts;
        });
      }
    };

    // Iniciar el monitoreo de precios
    binanceService.startWebSocket(settings.selectedPairs, handlePriceUpdate);

    setLoading(false);

    // Limpiar al desmontar
    return () => {
      binanceService.stopWebSocket();
    };
  }, [settings]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Paper elevation={3} sx={{ p: 4 }}>
      <Typography variant="h5" gutterBottom>
        Alertas en Tiempo Real
      </Typography>
      
      <List>
        {alerts.map((alert, index) => (
          <React.Fragment key={index}>
            <AlertItem alert={alert} />
            {index < alerts.length - 1 && <Divider />}
          </React.Fragment>
        ))}
      </List>

      {alerts.length === 0 && (
        <Box sx={{ textAlign: 'center', py: 4 }}>
          <Typography variant="body1" color="text.secondary">
            No hay alertas activas en este momento
          </Typography>
        </Box>
      )}
    </Paper>
  );
}

export default Alerts; 