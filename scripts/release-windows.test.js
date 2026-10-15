const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { releaseEnvironment, validateSources, validateExecutable } = require('./release-windows');
test('release excludes exchange session and credentials without changing caller environment', () => {
  const source = { PATH: 'tools', FUTURASIGNALS_REAL_API_KEY: 'test', FUTURASIGNALS_DEMO_API_SECRET: 'test-secret', FUTURASIGNALS_ENVIRONMENT: 'REAL', futurasignals_custom: 'value' };
  const env = releaseEnvironment(source);
  assert.deepEqual(env, { PATH: 'tools', CI: 'true', CSC_IDENTITY_AUTO_DISCOVERY: 'false' });
  assert.equal(source.FUTURASIGNALS_ENVIRONMENT, 'REAL');
});
test('release contains runtime modules, launchers and a matching executable name', () => {
  assert.equal(validateSources().build.win.artifactName, 'FuturaSignals.exe');
});
test('release rejects non-executables and corrupted PE offsets', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-release-test-'));
  const file = path.join(directory, 'test.bin');
  try {
    fs.writeFileSync(file, 'not an executable');
    assert.throws(() => validateExecutable(file), /ejecutable/);
    const bytes = Buffer.alloc(100); bytes.write('MZ'); bytes.writeUInt32LE(80, 60);
    fs.writeFileSync(file, bytes); assert.throws(() => validateExecutable(file), /PE/);
    bytes.set([80, 69, 0, 0], 80); fs.writeFileSync(file, bytes); validateExecutable(file);
    bytes.writeUInt32LE(1000, 60); fs.writeFileSync(file, bytes); assert.throws(() => validateExecutable(file), /PE/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('cleanup accepts only its direct staging directory and refuses parent or release paths', () => {
 const { cleanupStaging } = require('./release-windows');
 const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-cleanup-test-'));
 try {
  const staging = fs.mkdtempSync(path.join(base,'dist-build-'));
  fs.writeFileSync(path.join(staging,'temporary.txt'),'test');
  assert.throws(() => cleanupStaging(base,base), /no válida/);
  const release = path.join(base,'releases');fs.mkdirSync(release);
  assert.throws(() => cleanupStaging(release,base), /no válida/);
  cleanupStaging(staging,base);
  assert.equal(fs.existsSync(staging),false);
  assert.equal(fs.existsSync(release),true);
 } finally { fs.rmSync(base,{recursive:true,force:true}); }
});
