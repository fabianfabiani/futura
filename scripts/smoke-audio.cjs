// Run with: electron scripts/smoke-audio.cjs (no account or trading engine).
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'futurasignals-audio-'));
app.setPath('userData', path.join(temp, 'profile'));
// Uses the same per-window audio policy as the packaged application.
let finished = false;
let win;
function finish(code, message) {
  if (finished) return;
  finished = true;
  console.log(message);
  app.exit(code);
}
const timeout = setTimeout(() => finish(1, 'FAIL: audio timed out'), 45000);
app.whenReady().then(async () => {
  win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' } });
  win.webContents.on('render-process-gone', (_event, details) => finish(1, `FAIL: renderer ${details.reason} (${details.exitCode})`));
  const alert = fs.readFileSync(path.join(root, 'src/src/services/alertSound.js'), 'utf8')
    .replace("import {interruptNews} from './voiceActivity';", '')
    .replace("import {playRobot} from './robotVoice';", '')
    .replace('export const SOUND_OPTIONS', 'const SOUND_OPTIONS')
    .replace('export class AlertSound', 'class AlertSound').replace('export default alertSound;', '');
  const trade = fs.readFileSync(path.join(root, 'src/src/services/tradeSound.js'), 'utf8')
    .replace("import {interruptNews} from './voiceActivity';", '')
    .replace("import alertSound from './alertSound';", '')
    .replace('export default tradeSound;', '');
  const robot = fs.readFileSync(path.join(root,'src/src/services/robotVoice.js'),'utf8').replace("import {watchVoice} from './voiceActivity';",'').replaceAll('export function','function').replaceAll('export async function','async function');
  const activity=fs.readFileSync(path.join(root,'src/src/services/voiceActivity.js'),'utf8').replaceAll('export function','function');
  const fixture = path.join(temp, 'audio.html');
  fs.writeFileSync(fixture, '<!doctype html><title>FuturaSignals audio regression test</title>');
  await win.loadFile(fixture);
  try {
    const result = await win.webContents.executeJavaScript(`(async () => {
      const process = { env: { PUBLIC_URL: ${JSON.stringify(pathToFileURL(path.join(root, 'src/build')).href)} } };
      ${alert}
      ${activity}
${robot}
      ${trade}
      const completed = [];
      for (const sound of SOUND_OPTIONS) {
        await alertSound.play(sound.id, 30);
        completed.push(sound.id);
      }
      await alertSound.play('ascenso', 30);
      await alertSound.play('descenso', 30);
      await alertSound.announce('SHORT','BRUSDT',0);
      await alertSound.announce('LONG','BTCUSDT',0);
      await alertSound.announce('CLOSED','BTCUSDT',0);
      completed.push('robot-short-brusdt','robot-long-btcusdt','robot-btcusdt-cerrado');
      await tradeSound.play(30);
      await new Promise(resolve => setTimeout(resolve, 250));
      await alertSound.context.close();
      await tradeSound.ctx.close();
      return completed;
    })()`);
    clearTimeout(timeout);
    finish(0, 'PASS: decoded and played all 8 sounds, repeated LONG/SHORT, and trade tone: ' + result.join(', '));
  } catch (error) { finish(1, 'FAIL: ' + error.message); }
}).catch(error => finish(1, 'FAIL: ' + error.message));
