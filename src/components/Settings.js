import React, { useState, useEffect } from 'react';
import {
  Paper,
  Typography,
  TextField,
  Button,
  Box,
  Slider,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from '@mui/material';
const { ipcRenderer } = window.require('electron');

function Settings() {
  const [settings, setSettings] = useState({
    percentageChange: 5,
    timeInterval: 5,
    minVolume: 1000000,
    selectedPairs: ['BTCUSDT', 'ETHUSDT'],
  });

  useEffect(() => {
    // Cargar configuración guardada
    const loadSettings = async () => {
      const savedSettings = await ipcRenderer.invoke('get-store-value', 'settings');
      if (savedSettings) {
        setSettings(savedSettings);
      }
    };
    loadSettings();
  }, []);

  const handleSave = async () => {
    await ipcRenderer.invoke('set-store-value', 'settings', settings);
  };

  const handleChange = (field) => (event) => {
    setSettings({
      ...settings,
      [field]: event.target.value,
    });
  };

  return (
    <Paper elevation={3} sx={{ p: 4 }}>
      <Typography variant="h5" gutterBottom>
        Configuración de Alertas
      </Typography>
      
      <Box sx={{ mt: 3 }}>
        <Typography gutterBottom>
          Porcentaje de Cambio (%)
        </Typography>
        <Slider
          value={settings.percentageChange}
          onChange={(_, value) => setSettings({ ...settings, percentageChange: value })}
          min={1}
          max={20}
          marks
          valueLabelDisplay="auto"
        />
        <Typography variant="body2" color="text.secondary">
          {settings.percentageChange}%
        </Typography>
      </Box>

      <Box sx={{ mt: 3 }}>
        <Typography gutterBottom>
          Intervalo de Tiempo (minutos)
        </Typography>
        <Slider
          value={settings.timeInterval}
          onChange={(_, value) => setSettings({ ...settings, timeInterval: value })}
          min={1}
          max={60}
          marks
          valueLabelDisplay="auto"
        />
        <Typography variant="body2" color="text.secondary">
          {settings.timeInterval} minutos
        </Typography>
      </Box>

      <Box sx={{ mt: 3 }}>
        <Typography gutterBottom>
          Volumen Mínimo (USDT)
        </Typography>
        <TextField
          fullWidth
          type="number"
          value={settings.minVolume}
          onChange={handleChange('minVolume')}
          InputProps={{
            inputProps: { min: 0 }
          }}
        />
      </Box>

      <Box sx={{ mt: 3 }}>
        <FormControl fullWidth>
          <InputLabel>Pares de Trading</InputLabel>
          <Select
            multiple
            value={settings.selectedPairs}
            onChange={handleChange('selectedPairs')}
            label="Pares de Trading"
          >
            <MenuItem value="BTCUSDT">BTC/USDT</MenuItem>
            <MenuItem value="ETHUSDT">ETH/USDT</MenuItem>
            <MenuItem value="BNBUSDT">BNB/USDT</MenuItem>
            <MenuItem value="ADAUSDT">ADA/USDT</MenuItem>
            <MenuItem value="DOGEUSDT">DOGE/USDT</MenuItem>
          </Select>
        </FormControl>
      </Box>

      <Box sx={{ mt: 4 }}>
        <Button
          variant="contained"
          color="primary"
          onClick={handleSave}
        >
          Guardar Configuración
        </Button>
      </Box>
    </Paper>
  );
}

export default Settings; 