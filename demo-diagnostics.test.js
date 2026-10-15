const { test } = require('node:test');
const assert = require('node:assert/strict');
const { diagnoseDemo, diagnosticError } = require('./demo-diagnostics');
const { createDemoOrders } = require('./demo-orders');
function fixture({ config = { canTrade: true, dualSidePosition: false, multiAssetsMargin: false }, balance = '500', pending = null, active = null, normal = [] } = {}) {
  const calls = [];
  return { calls, symbol: 'BTCUSDT', now: () => 1000,
    journal: { get: () => pending, set: () => assert.fail('diagnostic must not mutate journal') },
    protection: { active: () => active, monitor: () => assert.fail('diagnostic must not reconcile protections') },
    client: {
      validateCredentials: () => true,
      snapshot: async () => { calls.push('snapshot'); return { assets: [{ asset: 'USDT', availableBalance: balance }], positions: [] }; },
      signed: async (path, params, method = 'GET') => {
        assert.equal(method, 'GET'); calls.push(path);
        if (path.endsWith('/accountConfig')) return config;
        if (path.endsWith('/openOrders')) return normal;
        if (path.endsWith('/openAlgoOrders')) return [];
        assert.fail('unexpected endpoint');
      }
    }
  };
}
test('successful diagnostic reads only and never claims order execution was tested', async () => {
  const f = fixture();
  const result = await diagnoseDemo(f);
  assert.equal(result.connectionVerified, true); assert.equal(result.checksPassed, true);
  assert.equal(result.receivedAt, 1000);
  assert.match(result.checks.find(c => c.id === 'trading').detail, /no prueba el permiso/);
  assert.deepEqual(f.calls, ['snapshot', '/fapi/v1/accountConfig', '/fapi/v1/openOrders', '/fapi/v1/openAlgoOrders']);
});
test('missing credentials skips network and excludes arbitrary error content', async () => {
  const f = fixture();
  f.client.validateCredentials = () => { throw Object.assign(Error('SECRET'), { code: 'MISSING_CREDENTIALS' }); };
  const result = await diagnoseDemo(f);
  assert.equal(result.connectionVerified, false); assert.equal(result.checksPassed, false);
  assert.equal(f.calls.length, 0); assert.ok(!JSON.stringify(result).includes('SECRET'));
  assert.equal(result.checks.find(c => c.id === 'account').status, 'skipped');
});
test('authentication failure skips dependent calls and preserves pending order', async () => {
  const pending = { id: 'keep-this-order' };
  const f = fixture({ pending });
  f.client.snapshot = async () => { throw Object.assign(Error('signed-url-with-secret'), { code: -2015 }); };
  const result = await createDemoOrders(f).diagnose({ symbol: f.symbol });
  assert.equal(result.checksPassed, false); assert.equal(result.connectionVerified, false);
  assert.equal(f.calls.length, 0); assert.equal(f.journal.get(), pending);
  assert.match(result.checks.find(c => c.id === 'account').detail, /IP o sus permisos/);
  assert.ok(!JSON.stringify(result).includes('signed-url'));
});
test('incompatible or incomplete config cannot pass despite successful authentication', async () => {
  for (const config of [{}, { canTrade: false, dualSidePosition: true, multiAssetsMargin: true }]) {
    const result = await diagnoseDemo(fixture({ config }));
    assert.equal(result.connectionVerified, true); assert.equal(result.checksPassed, false);
    assert.notEqual(result.checks.find(c => c.id === 'trading').status, 'ok');
    assert.notEqual(result.checks.find(c => c.id === 'positionMode').status, 'ok');
  }
});
test('zero funds, pending orders, invalid lists and existing cycles need review', async () => {
  for (const options of [{ balance: '0' }, { balance: 'NaN' }, { pending: {} }, { active: {} }, { normal: [{}] }, { normal: {} }]) {
    const result = await diagnoseDemo(fixture(options));
    assert.equal(result.checksPassed, false);
  }
});
test('diagnostic never forwards server messages and offers targeted error guidance', () => {
  for (const code of ['NETWORK', 'RATE_LIMIT', 'ACCOUNT_CHANGED', -1021, -1022, -2014]) {
    const message = diagnosticError({ code, message: 'SECRET' });
    assert.ok(!message.includes('SECRET'));
    assert.notEqual(message, diagnosticError({}));
  }
  assert.match(diagnosticError({ httpStatus: 451 }), /ubicación/);
  assert.match(diagnosticError({ httpStatus: 429 }), /limitó/);
  assert.ok(!diagnosticError({ message: 'SECRET' }).includes('SECRET'));
});
test('invalid symbol is rejected before reading credentials or making requests', async () => {
  const f = fixture();
  f.client.validateCredentials = () => assert.fail();
  await assert.rejects(diagnoseDemo({ ...f, symbol: '../order' }), /inválido/);
  assert.equal(f.calls.length, 0);
});
test('diagnostic shares engine lock with orders and releases it after failure', async () => {
  const f = fixture(); let finish;
  f.client.snapshot = () => new Promise(resolve => { finish = resolve; });
  const engine = createDemoOrders(f);
  const diagnostic = engine.diagnose({ symbol: f.symbol });
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(engine.submit({}), /en curso/);
  finish({ assets: [], positions: [] }); await diagnostic;
  await assert.rejects(engine.diagnose({ symbol: 'invalid' }), /inválido/);
  await assert.rejects(engine.submit({}), /Operación inválida/);
});
