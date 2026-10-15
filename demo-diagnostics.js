// Read-only checks. Never reconcile, place, cancel or retry an order here.
function diagnosticError(error) {
  if (error.code === 'MISSING_CREDENTIALS') return 'Faltan las claves DEMO. Configurá las variables de entorno y reiniciá Electron; no pegues claves en esta pantalla.';
  if (error.code === 'ACCOUNT_CHANGED') return 'La clave cambió respecto del registro guardado. Revisá los ciclos de la cuenta anterior antes de migrar el registro.';
  if (error.code === 'NETWORK') return 'No hubo respuesta de Binance DEMO. Revisá la conexión y volvé a comprobar.';
  if (error.code === 'RATE_LIMIT' || [418, 429].includes(error.httpStatus)) return 'Binance limitó las consultas. Esperá antes de volver a comprobar.';
  if (error.httpStatus === 451) return 'Binance no permite esta solicitud desde la ubicación de conexión. Consultá la disponibilidad oficial del servicio.';
  if (error.code === -1021) return 'Binance rechazó la hora de la solicitud. Revisá latencia y sincronización del equipo y repetí la comprobación.';
  if (error.code === -1022) return 'Firma rechazada. Revisá que API Key y Secret pertenezcan al mismo par de claves HMAC DEMO.';
  if ([-2014, -2015].includes(error.code)) return 'Binance rechazó la clave, la IP o sus permisos. Revisá las claves DEMO y la configuración de acceso en Binance.';
  // Do not forward arbitrary exception messages, API bodies, URLs or credentials.
  return 'No se pudo verificar este paso. Revisá la conexión y repetí la comprobación.';
}
async function diagnoseDemo({ client, journal, protection, symbol, now = Date.now }) {
  if (typeof symbol !== 'string' || !/^[A-Z0-9]{2,30}USDT$/.test(symbol)) throw Error('Par inválido.');
  const environment = client.environment || 'DEMO';
  const checks = [];
  let account = null;
  const add = (id, label, status, detail) => checks.push({ id, label: label.replaceAll('DEMO', environment), status, detail: detail.replaceAll('DEMO', environment) });
  async function read(id, label, fn) {
    try { return { value: await fn() }; }
    catch (error) { add(id, label, 'error', diagnosticError(error)); return null; }
  }
  const local = journal.get();
  const active = protection?.active(symbol);
  add('journal', 'Registro de la aplicación', local || active ? 'warning' : 'ok', local ?
    'Hay un envío pendiente de verificar. Esta comprobación no cambia su estado.' : active ?
    'Hay un ciclo de protecciones para este par. Revisalo antes de abrir otra entrada.' : 'Sin envíos pendientes ni ciclos abiertos para este par.');
  const credentials = await read('credentials', 'Claves DEMO', () => client.validateCredentials());
  if (credentials) {
    add('credentials', 'Claves DEMO', 'ok', 'Claves presentes en Electron. Se comprobará su autenticación al consultar la cuenta.');
    const result = await read('account', 'Acceso a cuenta y posiciones', () => client.snapshot());
    if (result) {
      account = result.value;
      add('account', 'Acceso a cuenta y posiciones', 'ok', 'Lectura autenticada confirmada.');
      const balance = account.assets.find(a => a.asset === 'USDT')?.availableBalance;
      const validBalance = typeof balance === 'string' && /^-?\d+(\.\d+)?$/.test(balance) && Number.isFinite(Number(balance));
      add('balance', environment === 'REAL' ? 'Fondos reales USDT' : 'Fondos de prueba USDT', validBalance && Number(balance) > 0 ? 'ok' : 'warning',
        validBalance ? `Disponible: ${balance} USDT. La vista previa comprobará si alcanza para la cantidad elegida.` : 'No se pudo verificar saldo USDT disponible.');
      add('position', 'Posición del par', account.positions.some(p => p.symbol === symbol) ? 'warning' : 'ok',
        account.positions.some(p => p.symbol === symbol) ? 'Ya hay una posición: la aplicación impedirá duplicarla o revertirla.' : 'Sin posición abierta en este par.');
      const config = await read('config', 'Configuración de cuenta', () => client.signed('/fapi/v1/accountConfig'));
      if (config) {
        const value = config.value || {};
        for (const [id, label, key, expected, yes, no] of [
          ['trading', 'Estado de trading de la cuenta', 'canTrade', true, 'La cuenta informa trading habilitado. Esto no prueba el permiso de envío de esta clave.', 'La cuenta no informa trading habilitado. Revisá su configuración en Binance DEMO.'],
          ['positionMode', 'Modo de posición', 'dualSidePosition', false, 'One-way, compatible con esta versión.', 'Se requiere One-way. La comprobación no modifica el modo.'],
          ['marginMode', 'Modo de margen', 'multiAssetsMargin', false, 'Single-Asset, compatible con las entradas.', 'Se requiere Single-Asset para abrir entradas. La comprobación no modifica el modo.']
        ]) add(id, label, typeof value[key] !== 'boolean' ? 'error' : value[key] === expected ? 'ok' : 'warning',
          typeof value[key] !== 'boolean' ? 'Binance no devolvió un valor verificable.' : value[key] === expected ? yes : no);
      }
      const orders = await read('orders', 'Órdenes pendientes del par', async () => {
        const normal = await client.signed('/fapi/v1/openOrders', { symbol });
        const algo = await client.signed('/fapi/v1/openAlgoOrders', { symbol });
        if (!Array.isArray(normal) || !Array.isArray(algo)) throw Error('Invalid orders');
        return normal.length + algo.length;
      });
      if (orders) add('orders', 'Órdenes pendientes del par', orders.value ? 'warning' : 'ok',
        orders.value ? `${orders.value} órdenes pendientes. Revisalas antes de abrir otra entrada.` : 'Sin órdenes pendientes en este par.');
    } else add('config', 'Configuración y órdenes', 'skipped', 'No se consultan hasta confirmar el acceso a la cuenta.');
  } else add('account', 'Acceso a cuenta y posiciones', 'skipped', 'No se consulta hasta configurar las claves.');
  return { environment, symbol, receivedAt: now(), connectionVerified: !!account,
    checksPassed: checks.every(check => check.status === 'ok'), checks };
}
module.exports = { diagnoseDemo, diagnosticError };
