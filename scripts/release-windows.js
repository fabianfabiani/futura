const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const runtimeFiles = ['main.js', 'preload.js', 'credential-vault.js', 'account-recovery.js', 'binance-demo.js', 'futures-environment.js', 'demo-orders.js', 'defensive-reduction.js','defense-loss.js', 'momentum.js', 'strategy-tracker.js', 'demo-risk.js', 'leverage-plan.js', 'demo-protection.js', 'demo-diagnostics.js', 'futures-trailing.js', 'futures-price-feed.js', 'futures-user-stream.js', 'dca-plan.js', 'dca-state.js', 'grid-execution.js', 'native-grid.js', 'automatic-trading.js', 'external-order-edits.js', 'operational-store.js', 'futures-account-events.js', 'chart-executions.js', 'news-service.js', 'news-ipc.js', 'asset-icons.js', 'news-voice.ps1', 'trusted-interface.js', 'portability-diagnostics.js', 'backtest-engine.js','backtest-strategies.js','backtest-indicators.js', 'backtest-search.js','backtest-comparator.js',  'backtest-data.js', 'backtest-worker.js', 'backtest-service.js','backtest-storage.js','backtest-progress.js','real-history.js','realized-ledger.js','history-discovery.js','email-service.js','celebration-service.js','cycle-notifications.js','telegram-service.js','telegram-ipc.js','telegram-executions.js','market-activity.js','market-activity-worker.js','binance-announcements.js','announcement-directory.js','capital.js','capital-service.js','spot-service.js','spot-client.js','spot-market.js','radar-engine.js','radar-worker.js','radar-ipc.js','information-ipc.js','src/src/services/marketSessions.js'];
function releaseEnvironment(source) {
  const env = { ...source, CI: 'true', CSC_IDENTITY_AUTO_DISCOVERY: 'false' };
  // Builds and tests never need exchange credentials or a production session.
  for (const key of Object.keys(env)) if (/^FUTURASIGNALS_/i.test(key)) delete env[key];
  return env;
}
function validateSources(directory = root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
  for (const file of runtimeFiles) {
    if (!pkg.build.files.includes(file) || !fs.existsSync(path.join(directory, file))) throw Error(`Falta el módulo de ejecución: ${file}`);
  }
  for (const file of ['Iniciar-FuturaSignals.ps1', 'Abrir-DEMO.cmd', 'Abrir-REAL.cmd', 'LEEME-PORTABLE.md', 'README.md', 'PROMPT-RECONSTRUCCION.md', 'FEATURES.md', 'ARQUITECTURA.md']) {
    if (!fs.existsSync(path.join(directory, file))) throw Error(`Falta el archivo de distribución: ${file}`);
  }
  if (pkg.build.win.artifactName !== 'FuturaSignals.exe') throw Error('El nombre del ejecutable no coincide con el lanzador.');
  if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) throw Error('Versión de distribución inválida.');
  return pkg;
}
function validateExecutable(filename) {
  const fd = fs.openSync(filename, 'r');
  try {
    const header = Buffer.alloc(64);
    if (fs.readSync(fd, header, 0, 64, 0) !== 64 || header.toString('ascii', 0, 2) !== 'MZ') throw Error('El archivo no es un ejecutable Windows.');
    const offset = header.readUInt32LE(60), signature = Buffer.alloc(4);
    if (offset < 64 || fs.readSync(fd, signature, 0, 4, offset) !== 4 || !signature.equals(Buffer.from([80, 69, 0, 0]))) throw Error('Cabecera PE inválida.');
  } finally { fs.closeSync(fd); }
}
// Only the staging directory created by this run may be removed, after publishing.
function cleanupStaging(staging, directory = root) {
  const base = fs.realpathSync(directory), target = path.resolve(staging);
  if (path.dirname(target) !== base || !/^dist-build-[A-Za-z0-9]+$/.test(path.basename(target)) ||
      fs.lstatSync(target).isSymbolicLink() || fs.realpathSync(target) !== target) throw Error('Ruta temporal no válida.');
  fs.rmSync(target, { recursive: true, force: false });
}
function run() {
  const pkg = validateSources();
  if (process.argv.includes('--check')) { console.log('Archivos y configuración de distribución: correctos.'); return; }
  if (process.platform !== 'win32') throw Error('Generá esta entrega en Windows x64: npm run release:win. Este comando no declara validado un ejecutable desde Linux.');
  if (process.arch !== 'x64') throw Error('Esta entrega requiere Node.js x64 sobre Windows x64.');
  const npm = process.env.npm_execpath;
  if (!npm || !fs.existsSync(npm)) throw Error('Ejecutá mediante npm run release:win.');
  const env = releaseEnvironment(process.env);
  const invoke = (program, args) => {
    const result = spawnSync(program, args, { cwd: root, env, stdio: 'inherit', shell: false });
    if (result.error || result.status !== 0) throw Error(`Falló la etapa: ${args.join(' ')}. No se generó una entrega completa.`);
  };
  if (process.argv.includes('--single-process-tests')) {
    const tests = pkg.scripts.test.replace(/^node --test /, '').split(' ');
    invoke(process.execPath, ['--test', '--experimental-test-isolation=none', ...tests]);
  } else invoke(process.execPath, [npm, 'test']);
  invoke(process.execPath, [path.join(root, 'src/node_modules/react-scripts/scripts/test.js'), '--watchAll=false', '--runInBand']);
  invoke(process.execPath, [npm, 'run', 'build:react']);
  if (!fs.existsSync(path.join(root, 'src/build/index.html'))) throw Error('Falta la interfaz compilada.');
  // Unique destination prevents an old .exe from being mistaken for a successful build.
  const staging = fs.mkdtempSync(path.join(root, 'dist-build-'));
  invoke(process.execPath, [require.resolve('electron-builder/out/cli/cli.js'), '--win', 'portable', '--x64', '--publish', 'never', `--config.directories.output=${staging}`]);
  const exe = path.join(staging, 'FuturaSignals.exe');
  validateExecutable(exe);
  const output = path.join(root, 'releases'); fs.mkdirSync(output, { recursive: true });
  const folder = fs.mkdtempSync(path.join(output, `FuturaSignals-${pkg.version}-Windows-x64-`));
  fs.copyFileSync(exe, path.join(folder, 'FuturaSignals.exe'));
  for (const file of ['Iniciar-FuturaSignals.ps1', 'Abrir-DEMO.cmd', 'Abrir-REAL.cmd', 'LEEME-PORTABLE.md', 'README.md', 'PROMPT-RECONSTRUCCION.md', 'FEATURES.md', 'ARQUITECTURA.md']) fs.copyFileSync(path.join(root, file), path.join(folder, file));
  const files = fs.readdirSync(folder).sort().map(name => ({ name, sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(folder, name))).digest('hex') }));
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ version: pkg.version, builtAt: new Date().toISOString(), platform: 'win32-x64', signed: false, authenticatedTradingValidated: false, windowsManualValidationRequired: true, files }, null, 2));
  // Use the packager's bundled archiver without changing Windows script policy.
  invoke(require('7zip-bin').path7za, ['a', '-tzip', '-mx=5', folder + '.zip', path.join(folder, '*')]);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(folder + '.zip')).digest('hex');
  fs.writeFileSync(folder + '.zip.sha256', `${hash}  ${path.basename(folder)}.zip\n`);
  try { cleanupStaging(staging); } catch (error) { console.warn('La entrega está lista, pero su carpeta temporal se conservó:', error.message); }
  console.log(`Entrega creada: ${folder}.zip\nPendiente: prueba manual en Windows y validación autenticada. No se enviaron órdenes.`);
}
if (require.main === module) { try { run(); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { releaseEnvironment, validateSources, validateExecutable, cleanupStaging };
