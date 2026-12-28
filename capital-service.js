'use strict';
const {
  blank,
  verifyConfig,
  view,
  adjusted,
  settle,
  prepare,
  complete,
  income,
  money,
  fmt,
  amounts,
  sample,
} = require('./capital');
const { inventory, identify } = require('./account-recovery');
const transferPath = '/sapi/v1/asset/transfer',
  type = 'UMFUTURE_MAIN';
const waiting = 'Esperando que se cierren las posiciones y las órdenes pendientes.';
function catalog(list) {
  if (!Array.isArray(list) || list.length > 1000 || new Set(list.map((r) => r.key)).size !== list.length)
    throw Error('Estrategias inválidas.');
  return list.map(({ key, name, base }) => {
    if (
      !key ||
      typeof key !== 'string' ||
      key.length > 240 ||
      typeof name !== 'string' ||
      !Number.isFinite(base) ||
      base <= 0 ||
      base > 100
    )
      throw Error('Presupuesto porcentual inválido.');
    return { key, name: name.slice(0, 150), base };
  });
}
async function funds(client) {
  const rows = await client.signed('/fapi/v3/balance');
  const cash = Array.isArray(rows) && rows.find((r) => r.asset === 'USDT');
  if (!cash) throw Error('No se encontró el saldo de Futuros USDT.');
  return { wallet: money(cash.balance), limit: money(cash.maxWithdrawAmount), free: money(cash.availableBalance) };
}
async function receipt(client, p) {
  const rows = await client.signed(transferPath, {
    type,
    startTime: p.at - 2000,
    endTime: Math.min(client.serverNow(), p.at + 120000),
    size: 100,
  });
  if (!Array.isArray(rows?.rows) || Number(rows.total) > rows.rows.length)
    throw Error('Historial de transferencias incompleto.');
  const matches = rows.rows.filter(
    (r) =>
      r.type === type &&
      r.asset === 'USDT' &&
      money(r.amount) === money(p.amount) &&
      r.timestamp >= p.at - 2000 &&
      r.timestamp <= p.at + 120000 &&
      (!p.tranId || String(r.tranId) === p.tranId),
  );
  return matches.length === 1 ? matches[0] : null;
}
function createCapital({ client, orders, journal, store, gate, real, now = Date.now }) {
  let list = [],
    liveUntil = 0,
    busy = false,
    owner = null,
    state = null,
    status = '',
    next = 0,
    version = 0;
  const scope = () => real && journal.get('accountIdentity', null);
  function bind() {
    const uid = scope();
    if (uid !== owner) {
      owner = uid;
      state = owner ? store.get(owner, blank()) : null;
      next = 0;
      version++;
      status = '';
    }
    return owner;
  }
  function write(s) {
    if (!owner || owner !== scope()) throw Error('Cambió la cuenta.');
    store.set(owner, s);
    state = s;
  }
  function snapshot() {
    if (!bind())
      return {
        unavailable: real
          ? 'Esperando la identidad de la cuenta REAL. Revisá Conexión Binance.'
          : 'Capital requiere la versión REAL.',
      };
    return { ...view(state, list, status), busy, version, account: owner.slice(-8) };
  }
  const active = () => real && liveUntil > now();
  async function flat() {
    if (orders.isPriorityBusy() || inventory(journal).length) return false;
    const [a, b] = await Promise.all([client.snapshot(), client.openOrders({ verifyRecent: true })]);
    return !a.positions.length && !b.orders.length && !orders.isPriorityBusy() && !inventory(journal).length;
  }
  async function run() {
    const startVersion = version,
      uid = owner;
    const verify = () => {
      if (!active() || uid !== scope() || version !== startVersion)
        throw Error('Se pospuso la revisión de Capital.');
    };
    verify();
    if ((await identify(client)) !== uid) throw Error('Identidad de Binance sin verificar.');
    verify();
    if (state.pending) {
      const p = state.pending;
      const match = await receipt(client, p);
      if (match?.status === 'FAILED') {
        write({
          ...state,
          pending: null,
          hold: 'Binance informó que la transferencia falló. Revisá el historial antes de reanudar.',
        });
        version++;
        return;
      }
      if (!match || match.status !== 'CONFIRMED')
        throw Error('Transferencia sin confirmar. Revisá Binance. No se repetirá el envío.');
      const result = complete(state, match);
      write(sample(result));
      version++;
      status = 'Transferencia confirmada. Esperando el débito en Futuros.';
      return;
    }
    if (!state.config.enabled || state.hold) return;
    const cash = await funds(client);
    const end = client.serverNow();
    if (!state.started) {
      if (!(await flat())) {
        status = waiting + ' La medición comenzará con la cuenta libre.';
        return;
      }
      const last = await funds(client);
      verify();
      if (last.wallet <= 0n || last.wallet !== cash.wallet)
        throw Error('Esperando saldo USDT positivo y estable.');
      const at = client.serverNow();
      const permissions = await client.signed('/sapi/v1/account/apiRestrictions');
      verify();
      if (permissions?.permitsUniversalTransfer !== true)
        throw Error('Falta el permiso de transferencia universal en Binance.');
      write(sample({ ...state, started: at, base: fmt(last.wallet), wallet: fmt(last.wallet), cursor: at }));
      status = 'Base inicial registrada.';
      return;
    }
    const until = end - 30000;
    if (until <= state.cursor) return;
    const rows = await income(client, state.cursor + 1, until);
    verify();
    const calculated = sample(settle(state, rows, cash.wallet, until));
    write(calculated);
    if (state.hold) {
      version++;
      return;
    }
    const { ready, share } = amounts(state);
    if (!ready) {
      status = 'Saldo y resultados conciliados.';
      return;
    }
    if (!(await flat())) {
      status = waiting;
      return;
    }
    const permission = await client.signed('/sapi/v1/account/apiRestrictions');
    if (permission?.permitsUniversalTransfer !== true)
      throw Error('Falta el permiso de transferencia universal en Binance.');
    const since = client.mutationVersion();
    const check = await funds(client);
    if (check.wallet !== cash.wallet || check.limit < share || check.free < share)
      throw Error('Saldo transferible insuficiente o en revisión.');
    if (!(await flat())) {
      status = waiting;
      return;
    }
    verify();
    if (client.mutationVersion() !== since || inventory(journal).length || client.serverNow() - until > 60000)
      return;
    const sent = await orders.capitalTransfer(async () => {
      // The same maintenance lock queues local entries until dispatch completes.
      verify();
      const prepared = prepare(state, list, client.serverNow());
      write(prepared);
      status = 'Esperando confirmación de Binance.';
      try {
        const result = await client.signed(
          transferPath,
          { type, asset: 'USDT', amount: prepared.pending.amount },
          'POST',
        );
        const id = String(result?.tranId);
        if (!/^\d+$/.test(id)) throw Error('Respuesta incompleta.');
        write({ ...state, pending: { ...state.pending, tranId: id } });
      } catch (error) {
        if (error.notDispatched || error.definitiveRejection) {
          write({ ...state, pending: null, hold: 'Envío rechazado. Revisá permisos y saldo antes de reanudar.' });
        }
        throw Error('Transferencia pendiente de revisión. No se repetirá el envío.');
      }
      return true;
    });
    if (!sent) {
      status = 'El motor está ocupado. Se volverá a revisar.';
      return;
    }
    const match = await receipt(client, state.pending);
    if (match?.status === 'CONFIRMED') {
      write(sample(complete(state, match)));
      version++;
      status = 'Transferencia confirmada.';
    }
  }
  function check() {
    if (
      !bind() ||
      !active() ||
      busy ||
      (!state.config.enabled && !state.pending) ||
      state.hold ||
      orders.isPriorityBusy() ||
      now() < next
    )
      return;
    next = now() + 60000;
    busy = true;
    return gate
      .run(run)
      .catch((e) => {
        status = e.message;
        next = Math.max(next, e.retryAt || 0);
      })
      .finally(() => {
        busy = false;
      });
  }
  function pulse(input) {
    if (!real || input?.real !== true) {
      liveUntil = 0;
      return [];
    }
    const incoming = catalog(input.strategies);
    if (JSON.stringify(incoming) !== JSON.stringify(list)) {
      version++;
      list = incoming;
    }
    liveUntil = now() + 45000;
    void check();
    return state?.rates || [];
  }
  async function rebase(input) {
    if (
      !bind() ||
      !active() ||
      input.account !== owner.slice(-8) ||
      input.version !== version ||
      input.ack !== true ||
      state.config.enabled ||
      !state.started ||
      state.pending ||
      state.expectedDebit ||
      busy
    )
      throw Error('Pausá Capital y esperá la conciliación antes de cambiar la base.');
    busy = true;
    try {
      const uid = owner;
      if ((await identify(client)) !== uid || !(await flat())) throw Error(waiting);
      const cash = await funds(client);
      if (!active() || uid !== scope() || input.version !== version || cash.wallet <= 0n)
        throw Error('Cuenta o saldo sin verificar.');
      const loss = money(state.net) < 0n ? money(state.net) : 0n;
      const at = client.serverNow();
      write(
        sample({
          ...state,
          started: at,
          cursor: at,
          base: fmt(cash.wallet - loss),
          net: fmt(loss),
          wallet: fmt(cash.wallet),
          hold: null,
        }),
      );
      version++;
      status = 'Se actualizó la base. Capital sigue pausado.';
    } finally {
      busy = false;
    }
    return snapshot();
  }
  function save(input) {
    if (input?.rebase === true) return rebase(input);
    if (!bind() || !active() || input?.account !== owner.slice(-8) || input.version !== version)
      throw Error('Actualizá la vista de Capital antes de guardar.');
    if (input.pause === true) {
      write({ ...state, config: { ...state.config, enabled: false } });
      version++;
      status = 'Gestión pausada.';
      return snapshot();
    }
    if (busy || state.pending) throw Error('Hay una comprobación en curso. Esperá su confirmación.');
    const config = verifyConfig(input.config);
    if (config.enabled && input.confirm !== true) throw Error('Confirmá el destino y la gestión automática.');
    const rates = [];
    for (const key of config.strategies) {
      const row = list.find((r) => r.key === key);
      const value = input.rates?.find((r) => r.key === key)?.value;
      if (!row || !Number.isFinite(value) || value <= 0 || value > 100 || !/^\d+(\.\d{1,8})?$/.test(String(value)))
        throw Error('Revisá el porcentaje de cada estrategia.');
      rates.push({ ...row, value });
    }
    if (state.hold && input.reviewed !== true) throw Error('Revisá la salida externa antes de reanudar.');
    let revised = state;
    if (state.hold && input.reviewed) {
      // Do not distribute a gain a second time if the user moved it on another PC.
      const external = state.hold.includes('externa');
      if (external && money(state.net) > 0n) revised = { ...state, base: state.wallet, net: '0' };
    }
    write({ ...revised, config, rates, hold: null });
    version++;
    status = '';
    next = 0;
    void check();
    return snapshot();
  }
  return {
    pulse,
    snapshot,
    save,
    check,
    adjust(config, signal) {
      if (!bind()) return config;
      return adjusted(state, signal.capitalKey, config);
    },
  };
}
module.exports = { createCapital, receipt, catalog };
