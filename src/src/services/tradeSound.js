import {interruptNews} from './voiceActivity';
import alertSound from './alertSound';

class TradeSound {
  constructor() {
    this.ctx = null;
  }

  context() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error('El navegador no soporta audio WebAudio.');
    if (!this.ctx) this.ctx = new AudioCtx();
    return this.ctx;
  }

  async unlock() {
    const ctx = this.context();
    if (ctx.state === 'suspended') await ctx.resume();
    return true;
  }

  async playGrid(volume=55) {
    interruptNews();
    if(!(Number(volume)>0))return;
    await alertSound.whenQuiet();
    const ctx=this.context();
    if(ctx.state==='suspended')await ctx.resume();
    const start=Math.max(ctx.currentTime,this.gridNext||0);this.gridNext=start+.12;
    const gain=ctx.createGain(),osc=ctx.createOscillator();
    osc.type='sine';osc.frequency.setValueAtTime(640,start);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.001,Math.min(100,Number(volume))/100*.1),start+.008);
    gain.gain.exponentialRampToValueAtTime(.0001,start+.075);
    osc.connect(gain);gain.connect(ctx.destination);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
    osc.start(start);osc.stop(start+.085);
  }

  async playClose(volume = 35, choice = 1) {
    interruptNews();
    if (!(Number(volume) > 0)) return;
    const ctx = this.context();
    if (ctx.state === 'suspended') await ctx.resume();
    const tones = [[660, 520], [520, 660], [740], [440, 554], [880, 660, 440]][Math.max(0, Math.min(4, Number(choice) - 1))] || [660, 520];
    tones.forEach((frequency, index) => {
      const start = ctx.currentTime + index * .075;
      const gain = ctx.createGain(), osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(.001, Math.min(100, Number(volume)) / 100 * .1), start + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, start + .09);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      osc.start(start); osc.stop(start + .1);
    });
  }

  async play(volume = 55) {
    if (!(Number(volume) > 0)) return;
    // Only the audio waits; trading and confirmed account rendering do not.
    await alertSound.whenQuiet();
    const ctx = this.context();
    if (ctx.state === 'suspended') await ctx.resume();
    const gain = ctx.createGain();
    const osc = ctx.createOscillator();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.005, Number(volume) / 100 * 0.18), now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
    osc.start(now);
    osc.stop(now + 0.13);
  }
}

const tradeSound = new TradeSound();
export default tradeSound;
