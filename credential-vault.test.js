const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCredentialVault } = require('./credential-vault');
function fixture(available = true) {
  const data = new Map();
  const safeStorage = { isEncryptionAvailable: () => available,
    encryptString: s => Buffer.from(s).map(b => b ^ 37), decryptString: b => Buffer.from(b).map(b => b ^ 37).toString() };
  const store = { get: (k, fallback) => data.get(k) ?? fallback, set: (k, v) => typeof k === 'object' ? Object.entries(k).forEach(([a,b]) => data.set(a,b)) : data.set(k, v) };
  return { data, vault: createCredentialVault({ safeStorage, store, environment: 'REAL' }) };
}
const pair = { apiKey: 'k'.repeat(64), secret: 's'.repeat(64) };
test('vault persists only encrypted data and status never returns secrets', () => {
  const { data, vault } = fixture(); vault.save(pair);
  assert.deepEqual(vault.read(), pair);
  assert.ok(!JSON.stringify([...data]).includes(pair.secret));
  assert.deepEqual(vault.status(), { saved: true, protectedStorage: true, environment: 'REAL' });
});
test('unavailable encryption and account changes fail without overwriting', () => {
  assert.throws(() => fixture(false).vault.save(pair), /no está disponible/);
  const { data, vault } = fixture(); data.set('keyFingerprint', 'different');
  assert.throws(() => vault.save(pair), /otra clave/);
  assert.equal(vault.status().saved, false);
});
test('corrupted encrypted data fails closed', () => {
  const { data, vault } = fixture(); data.set('encryptedCredentials', 'broken');
  assert.throws(() => vault.read(), /No se pudieron leer/);
});

const nextPair = { apiKey: 'n'.repeat(64), secret: 't'.repeat(64), replace: true };
test('explicit verified replacement archives records and persists no plaintext secrets', async () => {
 const {data,vault} = fixture();
 await vault.verifyAndSave(pair, async () => ({positions:[],orders:[]}));
 data.set('history',[{id:'old-order'}]);
 await assert.rejects(vault.verifyAndSave({...nextPair,replace:false},async()=>({positions:[],orders:[]})),/otra clave/);
 const result = await vault.verifyAndSave(nextPair,async()=>({positions:[],orders:[]}));
 assert.equal(result.replaced,true); assert.equal(vault.read().apiKey,nextPair.apiKey);
 assert.equal(data.get('credentialArchives')[0].history[0].id,'old-order'); assert.deepEqual(data.get('history'),[]);
 assert.equal(data.get('credentialRevision'),2);
 assert.ok(!JSON.stringify([...data]).includes(nextPair.secret));
});
test('failed authentication, open account and local cycles preserve previous credentials', async () => {
 for (const state of ['auth','position','orders','pending','protections','trailing','dcaPlans','gridExecutions']) {
  const {data,vault}=fixture(); await vault.verifyAndSave(pair,async()=>({positions:[],orders:[]}));
  if (['pending','protections','trailing','dcaPlans','gridExecutions'].includes(state)) data.set(state,state==='pending'?{id:1}:[{status:'REVIEW',closed:false}]);
  await assert.rejects(vault.verifyAndSave(nextPair,async()=>{if(state==='auth')throw Error('authentication');return {positions:state==='position'?[{}]:[],orders:state==='orders'?[{}]:[]};}));
  assert.equal(vault.read().apiKey,pair.apiKey); assert.equal(data.get('credentialArchives'),undefined);
 }
});
test('credential gate excludes background operations and releases after failure', async () => {
 const gate=require('./credential-vault').createCredentialGate(); let finish;
 const active=gate.run(()=>new Promise(resolve=>{finish=resolve;}));
 await assert.rejects(gate.replace(async()=>{}),/en curso/); finish(); await active;
 let release; const changing=gate.replace(()=>new Promise(resolve=>{release=resolve;}));
 await assert.rejects(gate.run(async()=>{}),/verificando/); release(); await changing;
 await assert.rejects(gate.replace(async()=>{throw Error('failed');}),/failed/);
 assert.equal(await gate.run(async()=>42),42);
});


test('verifying the same key preserves revision and outstanding reconciliation state',async()=>{
 const {data,vault}=fixture();await vault.verifyAndSave(pair,async()=>({positions:[],orders:[]}));
 const pending={id:'pending',credentialRevision:data.get('credentialRevision')};data.set('pending',pending);
 await vault.verifyAndSave(pair,async()=>({positions:[{}],orders:[{}]}));
 assert.equal(data.get('credentialRevision'),pending.credentialRevision);assert.deepEqual(data.get('pending'),pending);
});


test('linking a key after an unbound pending journal cannot prove legacy account ownership',async()=>{
 const {data,vault}=fixture();data.set('pending',{id:'legacy-close',action:'CLOSE'});
 await vault.verifyAndSave(pair,async()=>({positions:[],orders:[]}));
 assert.equal(data.get('legacyBindingUncertain'),true);
 await vault.verifyAndSave(pair,async()=>({positions:[],orders:[]}));
 assert.equal(data.get('legacyBindingUncertain'),true);assert.equal(data.get('pending').id,'legacy-close');
});
