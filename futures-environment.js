// Selected once by Electron at startup. The renderer cannot change environments.
function resolveEnvironment(env = {}) {
  const environment = env.FUTURASIGNALS_ENVIRONMENT || 'DEMO';
  if (!['DEMO', 'REAL'].includes(environment)) throw Error('FUTURASIGNALS_ENVIRONMENT debe ser DEMO o REAL.');
  return Object.freeze({ environment,
    restURL: environment === 'REAL' ? 'https://fapi.binance.com' : 'https://demo-fapi.binance.com',
    journalName: environment === 'REAL' ? 'real-order-journal' : 'demo-order-journal',
    keyVariable: `FUTURASIGNALS_${environment}_API_KEY`,
    secretVariable: `FUTURASIGNALS_${environment}_API_SECRET`
  });
}
module.exports = { resolveEnvironment };
