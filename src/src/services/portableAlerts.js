import { candidateAlert, exclusiveBudget } from './candidateAlert';
import { soundSettings } from './alertProfiles';
import { directions } from './pairRules';
import { canCreateLiveAlert } from './backtestStrategies';

const format = 'FuturaSignals.backtest-alerts';
export const maxFileSize = 2 * 1024 * 1024;
const limits = {
  windowMinutes: [1, 1440],
  moveMin: [0.01, 100],
  minPrice: [0, 1e6],
  minVolume: [0, 1e12],
  capital: [1, 1e8],
  budget: [0.01, 1e7],
  leverage: [1, 50],
  orders: [1, 12],
  step: [0.1, 20],
  factor: [1, 3],
  tp: [0, 100],
  sl: [0.1, 90],
  trailing: [0, 30],
  callback: [0.01, 10],
  maxHours: [0.1, 720],
};
function config(c) {
  if (!canCreateLiveAlert(c) || typeof c.symbol !== 'string' || typeof c.mode !== 'string')
    throw Error('Estrategia incompatible con alertas exclusivas.');
  const out = {
    symbol: c.symbol,
    mode: c.mode,
    signalMode: c.signalMode,
    budgetMode: c.budgetMode ?? 'USDT',
    entryStrategy: c.entryStrategy,
    strategyVersion: c.strategyVersion,
  };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (c[key] === undefined && (key === 'maxHours' || key === 'capital')) continue;
    const raw = c[key];
    const n = Number(raw);
    if (
      !['number', 'string'].includes(typeof raw) ||
      !String(raw).trim() ||
      !Number.isFinite(n) ||
      n < min ||
      n > max ||
      (['windowMinutes', 'leverage', 'orders'].includes(key) && !Number.isInteger(n))
    )
      throw Error('Parámetro inválido en el archivo · ' + key);
    out[key] = n;
  }
  exclusiveBudget({ unit: out.budgetMode, amount: out.budget });
  if (out.step * (out.orders - 1) >= out.sl || (out.trailing > 0 && out.callback >= out.trailing))
    throw Error('Revisá el grid, el SL y el trailing del archivo.');
  return out;
}
function restore(row) {
  const c = config(row?.config);
  if (!row.budget || typeof row.budget.amount !== 'string') throw Error('Falta el presupuesto de la alerta.');
  const rule = candidateAlert(c, 'import', row.budget);
  return { ...rule, ...soundSettings(row.sound || {}), ...directions(row.sides || {}), enabled: false };
}
export function encodeAlerts(profiles) {
  const alerts = profiles.map((p) => {
    const c = config(p.research?.config);
    if (c.symbol !== p.exclusiveSymbol) throw Error('El par no coincide con la prueba.');
    return {
      config: c,
      budget: exclusiveBudget(p.strategy.budget),
      sound: soundSettings(p),
      sides: directions(p),
    };
  });
  const text = JSON.stringify({ format, version: 1, alerts }, null, 2);
  if (new Blob([text]).size > maxFileSize) throw Error('Exportá menos pares por archivo.');
  decodeAlerts(text);
  return text;
}
export function decodeAlerts(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw Error('Archivo JSON inválido.');
  }
  if (
    file?.format !== format ||
    file.version !== 1 ||
    !Array.isArray(file.alerts) ||
    !file.alerts.length ||
    file.alerts.length > 1000
  )
    throw Error('Elegí un archivo de alertas de backtesting de FuturaSignals (1 a 1000 pares).');
  const rows = file.alerts.map(restore);
  if (new Set(rows.map((p) => p.exclusiveSymbol)).size !== rows.length)
    throw Error('Hay pares repetidos en el archivo.');
  return rows;
}
export function mergeAlerts(previous, text, symbols) {
  const reserved = new Set(previous.map((p) => p.exclusiveSymbol));
  const additions = decodeAlerts(text).filter(
    (p) => symbols.includes(p.exclusiveSymbol) && !reserved.has(p.exclusiveSymbol),
  );
  if (!additions.length) throw Error('Los pares seleccionados ya tienen una alerta exclusiva.');
  return [
    ...previous,
    ...additions.map((p) => ({
      ...p,
      id: 'backtest-' + Date.now() + '-' + p.exclusiveSymbol + '-' + Math.random(),
    })),
  ];
}
export function downloadAlerts(rows) {
  const url = URL.createObjectURL(new Blob([encodeAlerts(rows)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download =
    'FuturaSignals-Backtesting-' +
    (rows.length === 1 ? rows[0].exclusiveSymbol : rows.length + '-pares') +
    '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
