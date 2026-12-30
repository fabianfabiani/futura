'use strict';
const { randomBytes } = require('node:crypto');
const { identify } = require('./account-recovery');
const { money, fmt } = require('./capital');
const { symbolOf } = require('./spot-client');
const { interval, defaults, filters, scan, orderPlan, supported } = require('./spot-market');
const min = (...args) => args.reduce((a, b) => (a < b ? a : b));
const positive = (n) => (n > 0n ? n : 0n);
const initial = () => ({
  enabled: false,
  config: {
    source: 'reserve',
    filters: defaults,
    pairs: [],
    amount: '',
    limit: '',
    keep: '0',
    cooldown: 24,
    tolerance: 0.5,
  },
  pending: null,
  spent: { reserve: '0', spot: '0' },
  limits: { reserve: '', spot: '' },
  history: [],
  lastBar: 0,
  revision: 0,
});
function configOf(c) {
  if (
    !Array.isArray(c?.pairs) ||
    !c.pairs.length ||
    c.pairs.length > 12 ||
    new Set(c.pairs).size !== c.pairs.length
  )
    throw Error('Elegí de 1 a 12 pares distintos.');
  if (!['reserve', 'spot'].includes(c.source)) throw Error('Elegí la fuente de USDT.');
  const { amount, limit, keep, cooldown, tolerance } = c;
  if (
    ![amount, limit, keep].every((v) => typeof v === 'string' && /^\d{1,12}(\.\d{1,8})?$/.test(v)) ||
    money(amount) <= 0n ||
    money(limit) < money(amount)
  )
    throw Error('Revisá los importes y el tope acumulado.');
  if (
    !Number.isInteger(cooldown) ||
    cooldown < 1 ||
    cooldown > 8760 ||
    !Number.isFinite(tolerance) ||
    tolerance < 0.01 ||
    tolerance > 5 ||
    Math.round(tolerance * 100) / 100 !== tolerance
  )
    throw Error('Revisá la espera o el desvío.');
  return {
    source: c.source,
    filters: filters(c.filters),
    pairs: c.pairs.map(symbolOf),
    amount,
    limit,
    keep,
    cooldown,
    tolerance,
  };
}
function remaining(s, total, free) {
  const spent = money(s.spent[s.config.source]);
  return positive(
    min(
      s.config.source === 'spot' ? money(free) : money(total) - spent,
      money(s.config.limit || '0') - spent,
      money(free) - money(s.config.keep),
    ),
  );
}
function finish(s, r) {
  const p = s.pending;
  if (
    !p ||
    r?.symbol !== p.symbol ||
    r.clientOrderId !== p.clientId ||
    r.side !== 'BUY' ||
    r.type !== 'LIMIT' ||
    r.timeInForce !== 'IOC' ||
    !/^\d+$/.test(String(r.orderId)) ||
    money(r.price) !== money(p.price) ||
    money(r.origQty) !== money(p.quantity)
  )
    throw Error('La respuesta no coincide con la compra pendiente.');
  if (!['FILLED', 'EXPIRED', 'CANCELED', 'EXPIRED_IN_MATCH', 'REJECTED'].includes(r.status))
    throw Error('Esperando el estado final de la compra.');
  if (!['reserve', 'spot'].includes(p.source) || p.source !== s.config.source)
    throw Error('Fuente de la orden sin verificar.');
  const qty = money(r.executedQty),
    cost = money(r.cummulativeQuoteQty);
  if (
    qty < 0n ||
    qty > money(p.quantity) ||
    cost < 0n ||
    cost > money(p.amount) ||
    (r.status === 'REJECTED' && qty > 0n) ||
    (qty === 0n) !== (cost === 0n) ||
    cost * 100000000n > qty * money(p.price) ||
    (r.status === 'FILLED' && qty !== money(p.quantity))
  )
    throw Error('Ejecución Spot sin conciliar.');
  if (s.history.some((h) => h.clientId === p.clientId)) throw Error('Compra ya registrada.');
  const event = { ...p, orderId: String(r.orderId), status: r.status, executed: fmt(qty), cost: fmt(cost) };
  return {
    ...s,
    pending: null,
    spent: { ...s.spent, [p.source]: fmt(money(s.spent[p.source]) + cost) },
    history: [event, ...s.history],
    enabled: s.enabled && r.status !== 'REJECTED',
    revision: s.revision + 1,
  };
}
function createSpot({ real, client, store, journal, capital, gate, now = Date.now, search = scan }) {
  let owner,
    s,
    until = 0,
    version = 0,
    busy = false,
    next = 0,
    status = '',
    balance = null,
    lastSearch = 0,
    searching = false;
  const scope = () => real && journal.get('accountIdentity', null);
  function bind() {
    const uid = scope();
    if (owner !== uid) {
      owner = uid;
      s = uid ? store.get(uid, initial()) : null;
      version++;
      next = 0;
      balance = null;
      status = '';
      lastSearch = 0;
    }
    return owner;
  }
  function ready() {
    if (!bind() || now() >= until) throw Error('Spot necesita una cuenta activa en REAL.');
  }
  function write(data) {
    if (!owner || scope() !== owner) throw Error('Cambió la cuenta de Binance.');
    store.set(owner, data);
    s = data;
  }
  function reserve() {
    const c = capital.snapshot();
    if (c.unavailable || c.account !== owner.slice(-8)) throw Error('Cuenta de Capital sin verificar.');
    return c;
  }
  function snapshot() {
    ready();
    const c = reserve();
    return {
      ...s,
      account: owner.slice(-8),
      total: c.total,
      free: balance,
      busy,
      status,
      available: balance === null ? null : fmt(remaining(s, c.total, balance)),
    };
  }
  function ticket() {
    const v = version,
      uid = owner;
    return () => {
      ready();
      if (v !== version || uid !== owner) throw Error('Cambió la autorización de Spot.');
    };
  }
  async function account(verify, permission) {
    await client.sync();
    const a = await client.account();
    if ((await identify({ accountIdentity: async () => a })) !== owner)
      throw Error('No coincide la cuenta Spot.');
    verify();
    if (permission) {
      const rights = await client.permissions();
      if (a.canTrade !== true || rights?.enableSpotAndMarginTrading !== true)
        throw Error('Falta el permiso de trading Spot de Binance.');
    }
    verify();
    if (!Array.isArray(a.balances)) throw Error('Saldo Spot sin verificar.');
    balance = fmt(money(a.balances.find((b) => b.asset === 'USDT')?.free ?? '0'));
  }
  async function explore(input) {
    ready();
    if (searching || now() - lastSearch < 15000) throw Error('Esperá 15 segundos entre búsquedas.');
    const f = filters(input?.filters);
    if (!Array.isArray(input.pairs) || input.pairs.length > 12) throw Error('Hasta 12 pares.');
    const pairs = [...new Set(input.pairs.map(symbolOf))];
    const verify = ticket();
    searching = true;
    lastSearch = now();
    try {
      const result = await search(client, f, pairs);
      verify();
      return result;
    } finally {
      searching = false;
    }
  }
  async function save(input) {
    ready();
    if (input?.account !== owner.slice(-8)) throw Error('Actualizá la cuenta de Spot.');
    if (input.pause === true) {
      version++;
      write({ ...s, enabled: false, revision: s.revision + 1 });
      status = 'Compras pausadas.';
      return snapshot();
    }
    if (busy || s.pending || input.revision !== s.revision) throw Error('Esperá la actualización de Spot.');
    const verify = ticket();
    busy = true;
    try {
      if (input.refresh) {
        await account(verify, false);
      } else {
        if (s.enabled || input.confirm !== true)
          throw Error('Pausá y confirmá la compra automática antes de continuar.');
        const c = configOf(input.config);
        if (money(c.limit) - money(s.spent[c.source]) < money(c.amount))
          throw Error('El tope debe cubrir lo ya usado más una compra.');
        const info = await client.info();
        const valid = new Set(info.symbols.filter(supported).map((r) => r.symbol));
        if (!c.pairs.every((p) => valid.has(p)))
          throw Error('Revisá los pares. Deben estar activos en Binance Spot USDT.');
        await account(verify, true);
        verify();
        write({
          ...s,
          config: c,
          limits: { ...s.limits, [c.source]: c.limit },
          enabled: true,
          armedAt: client.serverNow(),
          revision: s.revision + 1,
        });
        version++;
        next = 0;
        status = 'Esperando una nueva vela cerrada de 15 minutos.';
      }
    } finally {
      busy = false;
    }
    return snapshot();
  }
  function reconcile(result) {
    const closed = finish(s, result);
    write(closed);
    balance = null;
    status = money(s.history[0].cost) > 0n ? 'Compra confirmada.' : 'Orden finalizada sin ejecución.';
  }
  async function run() {
    const verify = ticket();
    if (s.pending) {
      await account(verify, false);
      const r = await client.lookup(s.pending);
      verify();
      reconcile(r);
      return;
    }
    const c = s.config,
      total = reserve();
    if (c.source === 'reserve' && (total.hold || total.pending || total.expectedDebit)) {
      status = 'Esperando conciliación de Capital.';
      return;
    }
    if (money(c.limit) - money(s.spent[c.source]) < money(c.amount)) {
      write({ ...s, enabled: false, revision: s.revision + 1 });
      status = 'Se alcanzó el tope de compras.';
      return;
    }
    if (c.source === 'reserve' && money(total.total) - money(s.spent[c.source]) < money(c.amount)) {
      status = 'Esperando reservas confirmadas de Capital.';
      return;
    }
    const at = await client.sync(),
      age = at % interval,
      end = at - age - 1;
    verify();
    if (age < 5000 || age > 150000 || s.lastBar >= end || end <= s.armedAt) {
      status = 'Esperando el próximo cierre de 15 minutos.';
      return;
    }
    const report = await search(client, c.filters, c.pairs, true);
    verify();
    const rows = report.rows.filter(
      (r) =>
        c.pairs.includes(r.symbol) &&
        r.end === end &&
        !r.missing.length &&
        !s.history.some(
          (h) => h.symbol === r.symbol && money(h.cost) > 0n && at - h.at < c.cooldown * 3600000,
        ),
    );
    if (!rows.length) {
      status = report.skipped.length
        ? 'Datos insuficientes para algunos pares.'
        : 'Sin señal habilitada en el último cierre.';
      if (!report.skipped.length) write({ ...s, lastBar: end });
      return;
    }
    await account(verify, true);
    const available = remaining(s, reserve().total, balance);
    if (available < money(c.amount)) {
      status = 'Saldo libre o presupuesto insuficiente.';
      return;
    }
    const row = rows[0];
    const [info, book] = await Promise.all([client.info(row.symbol), client.book(row.symbol)]);
    const plan = orderPlan(
      row,
      info.symbols.find((r) => r.symbol === row.symbol),
      book,
      money(c.amount),
      c.tolerance,
    );
    verify();
    const t = client.serverNow(),
      fresh = reserve();
    if (
      !s.enabled ||
      s.pending ||
      s.lastBar >= end ||
      t <= end ||
      t - end > 150000 ||
      t < report.at ||
      t - report.at > 30000 ||
      (c.source === 'reserve' && (fresh.hold || fresh.pending || fresh.expectedDebit)) ||
      remaining(s, fresh.total, balance) < money(c.amount)
    )
      throw Error('Se pospuso la compra por cambios en la cuenta o en la señal.');
    const pending = {
      ...plan,
      clientId: 'fsSpot' + randomBytes(12).toString('hex'),
      at: t,
      end,
      source: c.source,
      amount: c.amount,
      mode: c.filters.mode,
      close: row.close,
    };
    write({ ...s, lastBar: end, pending, revision: s.revision + 1 });
    status = 'Verificando la orden de Binance.';
    let result;
    try {
      result = await client.buy(pending);
    } catch (e) {
      if (e.rejected) write({ ...s, pending: null, enabled: false, revision: s.revision + 1 });
      throw e;
    }
    verify();
    reconcile(result);
  }
  function pulse(active) {
    if (!real || !active) {
      until = 0;
      version++;
      return;
    }
    until = now() + 45000;
    if (!bind() || busy || (!s.enabled && !s.pending) || now() < next) return;
    busy = true;
    next = now() + 30000;
    return gate
      .run(run)
      .catch((e) => {
        status = s?.pending ? 'Compra pendiente. Se consultará sin repetir el envío.' : e.message;
      })
      .finally(() => {
        busy = false;
      });
  }
  return {
    pulse,
    snapshot,
    save,
    explore,
    flag: () => bind() && (s.pending ? 'Pendiente' : s.enabled ? 'Activas' : 'Pausadas'),
  };
}
module.exports = { createSpot, configOf, remaining, finish, initial };
