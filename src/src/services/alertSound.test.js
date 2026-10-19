import { AlertSound, SOUND_OPTIONS } from './alertSound';

let context;
let sources;
const originalContext = window.AudioContext;
const originalFetch = global.fetch;
beforeEach(() => {
  sources = [];
  context = {
    state: 'suspended', currentTime: 0, destination: {},
    resume: jest.fn(async () => { context.state = 'running'; }),
    decodeAudioData: jest.fn(async () => ({ duration: 0.5 })),
    createGain: jest.fn(() => ({ gain: { value: 0 }, connect: jest.fn(), disconnect: jest.fn() })),
    createBufferSource: jest.fn(() => {
      const source = { connect: jest.fn(), disconnect: jest.fn(), start: jest.fn(() => source.onended()) };
      sources.push(source);
      return source;
    })
  };
  window.AudioContext = jest.fn(() => context);
  global.fetch = jest.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
});
afterEach(() => { window.AudioContext = originalContext; global.fetch = originalFetch; });

test('all eight distinct files decode and play, with the selected volume', async () => {
  const player = new AlertSound();
  expect(new Set(SOUND_OPTIONS.map(sound => sound.id)).size).toBe(8);
  for (const sound of SOUND_OPTIONS) await player.play(sound.id, 40);
  expect(sources).toHaveLength(8);
  expect(context.resume).toHaveBeenCalledTimes(1);
  expect(context.createGain.mock.results[0].value.gain.value).toBe(0.4);
  expect(global.fetch.mock.calls.map(call => call[0])).toEqual(SOUND_OPTIONS.map(sound => './sounds/' + (sound.file || sound.id) + '.wav'));
  await player.play('ascenso', 40);
  expect(global.fetch).toHaveBeenCalledTimes(8);
});

test('failed downloads are reported instead of silently suppressing sound', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false });
  await expect(new AlertSound().play('radar')).rejects.toThrow('No se pudo cargar');
  expect(sources).toHaveLength(0);
});

test('execution audio can wait for the current alert without blocking its caller',async()=>{
 const player=new AlertSound();let finish;
 player.playBuffer=jest.fn(()=>new Promise(resolve=>{finish=resolve;}));
 const playing=player.play('radar');const ready=jest.fn();const quiet=player.whenQuiet().then(ready);
 await Promise.resolve();expect(ready).not.toHaveBeenCalled();
 finish();await playing;await quiet;expect(ready).toHaveBeenCalledTimes(1);expect(player.pending.size).toBe(0);
});
