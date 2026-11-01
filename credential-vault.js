const { createHash } = require('node:crypto');
function createCredentialVault({ safeStorage, store, environment }) {
  const key = 'encryptedCredentials';
  function available() { return !!safeStorage?.isEncryptionAvailable(); }
  function read() {
    const encrypted = store.get(key, null);
    if (!encrypted) return {};
    if (!available()) throw Error('Windows no permite descifrar las claves en esta sesión.');
    try {
      const value = JSON.parse(safeStorage.decryptString(Buffer.from(encrypted, 'base64')));
      if (value.environment !== environment || !value.apiKey || !value.secret) throw Error();
      return { apiKey: value.apiKey, secret: value.secret };
    } catch { throw Error('No se pudieron leer las claves protegidas de este usuario de Windows.'); }
  }
  function validate(input, replace = false) {
    if (typeof input?.apiKey !== 'string' || typeof input?.secret !== 'string' ||
        !/^[A-Za-z0-9]{16,256}$/.test(input.apiKey) || !/^[A-Za-z0-9]{16,256}$/.test(input.secret)) throw Error('Revisá API Key y API Secret.');
    const fingerprint = createHash('sha256').update(input.apiKey).digest('hex');
    const previous = store.get('keyFingerprint', null);
    if (previous && previous !== fingerprint && !replace) throw Error('Esta instalación está vinculada a otra clave. No se mezclaron sus órdenes ni sus registros.');
    return { apiKey: input.apiKey, secret: input.secret };
  }
  return {
    read, validate,
    async verifyAndSave(input, verify) {
      const pair = validate(input, input?.replace === true);
      const fingerprint = createHash('sha256').update(pair.apiKey).digest('hex');
      const previous = store.get('keyFingerprint', null);
      const replacing = !!previous && previous !== fingerprint;
      if (!available()) throw Error('El almacenamiento protegido de Windows no está disponible.');
      const assertIdle = () => {
        if (store.get('pending', null) || store.get('protections', []).some(p => p.closed !== true) ||
            store.get('trailing', []).some(p => !['FINISHED','STOPPED'].includes(p.status)) ||
            store.get('gridExecutions', []).some(p => !['FINISHED','CANCELED'].includes(p.status)) || store.get('dcaPlans', []).some(p => p.status !== 'CANCELED')) {
          throw Error('Hay envíos o ciclos locales pendientes. Resolvelos con la cuenta anterior antes de reemplazar la clave.');
        }
      };
      if (replacing) assertIdle();
      const checked = await verify(pair);
      if (!Array.isArray(checked?.positions) || !Array.isArray(checked?.orders)) throw Error('No se pudo verificar la cuenta y sus órdenes.');
      if (replacing && (checked.positions.length || checked.orders.length)) throw Error('Para reemplazar la clave, la cuenta consultada debe estar sin posiciones ni órdenes pendientes. No se modificó ninguna orden.');
      if (replacing) assertIdle();
      const changes = { encryptedCredentials: safeStorage.encryptString(JSON.stringify({ ...pair, environment })).toString('base64'),
        legacyBindingUncertain: replacing?false:store.get('legacyBindingUncertain',false)||(!previous&&!!store.get('pending',null)),
        keyFingerprint: fingerprint, credentialRevision: previous===fingerprint ? store.get('credentialRevision', 0) : store.get('credentialRevision', 0) + 1 };
      if (replacing) {
        const records = Object.fromEntries(['history','protections','trailing','dcaPlans','gridExecutions','automaticHistory'].map(k => [k,store.get(k,[])]));
        changes.credentialArchives = [...store.get('credentialArchives', []), { fingerprint: previous, archivedAt: Date.now(), ...records }];
        Object.assign(changes, { history: [], protections: [], trailing: [], dcaPlans: [], gridExecutions: [], automaticHistory: [], pending: null });
      }
      // electron-store writes the entire object in one atomic persistence operation.
      store.set(changes);
      return { saved: true, replaced: replacing, environment };
    },
    status: () => ({ saved: !!store.get(key, null), protectedStorage: available(), environment }),
    save(input) {
      if (!available()) throw Error('El almacenamiento protegido de Windows no está disponible. No se guardaron claves.');
      const pair = validate(input);
      store.set(key, safeStorage.encryptString(JSON.stringify({ ...pair, environment })).toString('base64'));
      return { saved: true, environment };
    }
  };
}
module.exports = { createCredentialVault };

// Covers whole multi-request operations, including background monitors.
function createCredentialGate() {
  let active = 0, changing = false;
  return {
    async run(fn) {
      if (changing) throw Error('Se están verificando las claves; esperá a que termine.');
      active++;
      try { return await fn(); } finally { active--; }
    },
    async replace(fn) {
      if (changing || active) throw Error('Hay una consulta u operación en curso. Esperá unos segundos y volvé a guardar.');
      changing = true;
      try { return await fn(); } finally { changing = false; }
    }
  };
}
module.exports.createCredentialGate = createCredentialGate;
