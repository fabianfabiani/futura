import {interruptNews,watchVoice} from './voiceActivity';
import {playRobot} from './robotVoice';
export const SOUND_OPTIONS = [
  { id: 'ascenso', name: '1 · Ascenso' }, { id: 'descenso', name: '2 · Descenso' },
  { id: 'campana', file: 'campana-soft', name: '3 · Toque suave' }, { id: 'doble', file: 'doble-soft', name: '4 · Doble toque breve' },
  { id: 'radar', file: 'radar-soft', name: '5 · Bip discreto' }, { id: 'cristal', file: 'cristal-soft', name: '6 · Cristal breve' },
  { id: 'grave', file: 'grave-soft', name: '7 · Pulso suave' }, { id: 'triple', file: 'triple-soft', name: '8 · Eco corto' }
];

export class AlertSound {
  constructor() { this.context = null; this.buffers = new Map(); this.nextStart = 0; this.pending = new Set(); }

  informative(id,volume=70) {
    if(!/^volatility-[123]-(long|short)$|^binance-announcement$|^backtest-(found|none)$|^session-(tokyo|london|newyork)$/.test(id))return Promise.reject(Error('Aviso no permitido.'));
    if(Number(volume)<=0)return Promise.resolve();
    if((this.voiceCount||0)>=20)return Promise.reject(Error('Cola de avisos llena; el aviso visual permanece disponible.'));
    interruptNews();this.voiceCount=(this.voiceCount||0)+1;
    const task=(this.voiceQueue||Promise.resolve()).catch(()=>{}).then(async()=>{
      await this.unlock();const key='information:'+id;
      try{if(!this.buffers.has(key)){const response=await fetch((process.env.PUBLIC_URL||'.')+'/sounds/information/'+id+'.mp3');if(!response.ok)throw Error('Audio no disponible');this.buffers.set(key,await this.context.decodeAudioData(await response.arrayBuffer()));}
       const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=this.buffers.get(key);gain.gain.value=Math.max(0,Math.min(100,Number(volume)))/100;source.connect(gain);gain.connect(this.context.destination);
       this.informationSource=source;const stopMeter=watchVoice(this.context,gain);
       await new Promise(resolve=>{source.onended=()=>{if(this.informationSource===source)this.informationSource=null;stopMeter();source.disconnect();gain.disconnect();resolve();};source.start();});
      }catch{await this.playBuffer('triple',volume);throw Error('Se reprodujo un tono alternativo: voz Dalia informativa no disponible.');}
    });this.voiceQueue=task;this.pending.add(task);const release=()=>{this.pending.delete(task);this.voiceCount--;};task.then(release,release);return task;
  }

  announce(side,symbol,volume=70,voiceStyle='male',backtesting=false,manual=false) {
    try{this.informationSource?.stop();}catch{}
    interruptNews();
    if((this.voiceCount||0)>=20)return Promise.reject(Error('Hay demasiados avisos de voz pendientes.'));
    this.voiceCount=(this.voiceCount||0)+1;
    const task=(this.voiceQueue||Promise.resolve()).catch(()=>{}).then(()=>playRobot(this,side,symbol,volume,voiceStyle,backtesting,manual));
    this.voiceQueue=task;this.pending.add(task);
    const release=()=>{this.pending.delete(task);this.voiceCount--;};task.then(release,release);
    return task;
  }

  play(id, volume = 70) {
    try{this.informationSource?.stop();}catch{}
    interruptNews();
    const task=this.playBuffer(id,volume);
    this.pending.add(task);
    const release=()=>this.pending.delete(task);
    task.then(release,release);
    return task;
  }

  async whenQuiet() {
    if(!this.pending.size)return;
    let timeout;
    try {
      await Promise.race([Promise.allSettled([...this.pending]),new Promise(resolve=>{timeout=setTimeout(resolve,5000);})]);
    } finally {clearTimeout(timeout);}
  }

  async unlock() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error('Este navegador no permite reproducir estos sonidos.');
    if (!this.context || this.context.state === 'closed') this.context = new AudioContext();
    if (this.context.state !== 'running') {
      let timeout;
      try {
        await Promise.race([
          this.context.resume(),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Presioná Probar sonido para habilitar el audio.')), 2500); })
        ]);
      } finally { clearTimeout(timeout); }
    }
    if (this.context.state !== 'running') throw new Error('Presioná Probar sonido para habilitar el audio.');
  }

  async playBuffer(id, volume = 70) {
    // Called from the scan/test button first, so browser autoplay is unlocked.
    await this.unlock();
    const selected = SOUND_OPTIONS.some(sound => sound.id === id) ? id : 'ascenso';
    if (!this.buffers.has(selected)) {
      const sound = SOUND_OPTIONS.find(option => option.id === selected);
      const response = await fetch((process.env.PUBLIC_URL || '.') + '/sounds/' + (sound.file || sound.id) + '.wav');
      if (!response.ok) throw new Error('No se pudo cargar el sonido. Volvé a intentarlo.');
      this.buffers.set(selected, await this.context.decodeAudioData(await response.arrayBuffer()));
    }
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = this.buffers.get(selected);
    gain.gain.value = Math.max(0, Math.min(100, Number(volume))) / 100;
    source.connect(gain); gain.connect(this.context.destination);
    // Small bursts play sequentially without building an unbounded audio queue.
    const at = Math.max(this.context.currentTime, Math.min(this.nextStart, this.context.currentTime + 2));
    this.nextStart = at + source.buffer.duration;
    return new Promise((resolve, reject) => {
      source.onended = () => { source.disconnect(); gain.disconnect(); resolve(); };
      try { source.start(at); } catch (error) { source.disconnect(); gain.disconnect(); reject(error); }
    });
  }
}

const alertSound = new AlertSound();
export default alertSound;
