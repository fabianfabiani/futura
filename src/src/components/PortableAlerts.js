import React, { useRef, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Typography,
} from '@mui/material';
import { decodeAlerts, downloadAlerts, maxFileSize } from '../services/portableAlerts';

export default function PortableAlerts({ profiles, onImport }) {
  const file = useRef(null);
  const [dialog, setDialog] = useState(null),
    [selected, setSelected] = useState([]),
    [message, report] = useState('');
  const saved = profiles.filter((p) => p.exclusiveSymbol && p.research?.config);
  const existing = new Set(profiles.map((p) => p.exclusiveSymbol));
  const available = (p) => !dialog?.text || !existing.has(p.exclusiveSymbol);
  const choices = dialog?.rows.filter(available).map((p) => p.exclusiveSymbol) || [];
  function open(rows, text) {
    report('');
    setSelected(rows.filter((p) => !text || !existing.has(p.exclusiveSymbol)).map((p) => p.exclusiveSymbol));
    setDialog({ rows, text });
  }
  async function read(e) {
    const input = e.target.files?.[0];
    e.target.value = '';
    if (!input) return;
    try {
      if (input.size > maxFileSize) throw Error('El archivo supera los 2 MB.');
      const text = await input.text();
      open(decodeAlerts(text), text);
    } catch (error) {
      report(error.message);
    }
  }
  function confirm() {
    try {
      if (dialog.text) {
        const count = onImport(dialog.text, selected);
        report('Alertas importadas y apagadas · ' + count);
      } else {
        downloadAlerts(dialog.rows.filter((p) => selected.includes(p.exclusiveSymbol)));
        report('');
      }
      setDialog(null);
    } catch (error) {
      report(error.message);
    }
  }
  const action = dialog?.text ? 'Importar' : 'Exportar';
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle2">Alertas de backtesting</Typography>
        <Button size="small" disabled={!saved.length} onClick={() => open(saved)}>
          Exportar alertas
        </Button>
        <Button size="small" onClick={() => file.current.click()}>
          Importar alertas
        </Button>
        <input type="file" hidden ref={file} accept=".json,application/json" onChange={read} />
      </Box>
      {!dialog && message && (
        <Typography variant="body2" role="status">
          {message}
        </Typography>
      )}
      <Dialog open={!!dialog} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
        <DialogTitle>{action} alertas de backtesting</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2">
            {dialog?.text
              ? 'Se guardan apagadas. Cada par queda reservado y deja de recibir entradas de alertas generales. Se conservan las alertas existentes.'
              : 'Elegí los pares que querés llevar a otra PC. El archivo incluye la estrategia y el presupuesto guardado. Las claves API y el historial quedan en esta PC.'}
          </Typography>
          {choices.length > 1 && (
            <FormControlLabel
              label="Todos los pares disponibles"
              control={
                <Checkbox
                  checked={selected.length === choices.length}
                  indeterminate={!!selected.length && selected.length < choices.length}
                  onChange={(_, v) => setSelected(v ? choices : [])}
                />
              }
            />
          )}
          {dialog?.rows.map((p) => {
            const s = p.exclusiveSymbol,
              { budget, leverage, grid, protection: q } = p.strategy;
            return (
              <Box key={s} sx={{ borderTop: 1, borderColor: 'divider', py: 1 }}>
                <FormControlLabel
                  disabled={!available(p)}
                  control={
                    <Checkbox
                      checked={selected.includes(s)}
                      onChange={(_, v) => setSelected(v ? [...selected, s] : selected.filter((x) => x !== s))}
                    />
                  }
                  label={s + ' · ' + p.research.config.mode + (!available(p) ? ' · Ya existe' : '')}
                />
                <Typography variant="body2">
                  {p.threshold}% en {p.windowMinutes} min · {budget.amount}
                  {budget.unit === 'PERCENT' ? '% del disponible' : ' USDT'} · {leverage}x CROSS ·{' '}
                  {(grid?.count || 0) + 1} órdenes · SL {q.slPercent}%{' '}
                  {q.tpEnabled ? '· TP ' + q.tpPercent + '%' : ''}{' '}
                  {q.trailing ? '· Trailing ' + q.activationPercent + '% / ' + q.callbackPercent + '%' : ''}
                </Typography>
              </Box>
            );
          })}
          {message && <Typography color="error">{message}</Typography>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(null)}>Cancelar</Button>
          <Button variant="contained" disabled={!selected.length} onClick={confirm}>
            {action} ({selected.length})
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
