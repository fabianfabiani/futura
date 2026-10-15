const { app, safeStorage } = require('electron');
const { createCredentialVault } = require('../credential-vault');
app.whenReady().then(() => {
  try {
    const values = new Map();
    const vault = createCredentialVault({ safeStorage, environment: 'REAL', store: { get: (k,v) => values.get(k) ?? v, set: (k,v) => values.set(k,v) } });
    const dummy = { apiKey: 'test'.repeat(16), secret: 'testsecret'.repeat(8) };
    vault.save(dummy);
    if (vault.read().secret !== dummy.secret) throw Error('Roundtrip failed');
    console.log('WINDOWS_PROTECTED_STORAGE_OK'); app.exit(0);
  } catch (error) { console.error(error.message); app.exit(1); }
});
