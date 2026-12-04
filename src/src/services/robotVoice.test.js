import {robotTokens} from './robotVoice';
import {AlertSound} from './alertSound';

test('spoken message contains only side and the exact ticker, including numeric prefixes',()=>{
 expect(robotTokens('SHORT','BRUSDT')).toEqual(['short','b','r','usdt']);
 expect(robotTokens('CLOSED','BTCUSDT')).toEqual(['b','t','c','usdt','closed']);
 expect(robotTokens('LONG','1000SHIBUSDT')).toEqual(['long','1','0','0','0','s','h','i','b','usdt']);
 expect(()=>robotTokens('SELL','BTCUSDT')).toThrow();
 expect(()=>robotTokens('LONG','../bad')).toThrow();
});

test('voice alerts serialize without overlap, reuse files and release pending audio',async()=>{
 const original=global.fetch;global.fetch=jest.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}));
 const player=new AlertSound(),scheduled=[];let finish;
 player.unlock=jest.fn().mockResolvedValue();
 player.context={currentTime:0,destination:{},decodeAudioData:async()=>({duration:.3}),createGain:()=>({gain:{},connect(){},disconnect(){}}),createBufferSource:()=>{
  const source={connect(){},disconnect(){},start(at){scheduled.push(at);if(!finish)finish=()=>source.onended();else source.onended();}};return source;
 }};
 try{
  const first=player.announce('SHORT','BRUSDT',40),second=player.announce('LONG','BRUSDT',40);
  for(let i=0;i<15;i++)await Promise.resolve();
  expect(scheduled).toHaveLength(4);expect(player.pending.size).toBe(2);
  finish();await first;await second;
  expect(scheduled).toHaveLength(8);expect(scheduled[4]).toBeGreaterThan(scheduled[3]);
  expect(global.fetch).toHaveBeenCalledTimes(5);expect(player.pending.size).toBe(0);
 }finally{global.fetch=original;}
});

test('missing recording reports failure and does not poison next voice request',async()=>{
 const old=global.fetch;global.fetch=jest.fn(async()=>({ok:false}));
 const p=new AlertSound();p.unlock=jest.fn().mockResolvedValue();p.context={};
 try{await expect(p.announce('LONG','BRUSDT')).rejects.toThrow('cargar');expect(p.pending.size).toBe(0);expect(p.voiceCount).toBe(0);}finally{global.fetch=old;}
});

test('female voice uses its own packaged recordings',async()=>{
 const old=global.fetch;global.fetch=jest.fn(async()=>({ok:false}));const p=new AlertSound();p.unlock=jest.fn().mockResolvedValue();p.context={};
 try{await expect(p.announce('LONG','BRUSDT',70,'female')).rejects.toThrow('cargar');expect(global.fetch.mock.calls.every(([url])=>url.includes('/robot-female/'))).toBe(true);}finally{global.fetch=old;}
});

test('exclusive alert adds cached backtesting prefix and speaks symbol before side locally',async()=>{
 const original=global.fetch;global.fetch=jest.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}));const player=new AlertSound();player.unlock=jest.fn().mockResolvedValue();player.context={currentTime:0,destination:{},decodeAudioData:async()=>({duration:.1}),createGain:()=>({gain:{},connect(){},disconnect(){}}),createBufferSource:()=>{const s={connect(){},disconnect(){},start(){s.onended();}};return s;}};
 try{await player.announce('LONG','BTCUSDT',50,'dalia',true);expect(global.fetch.mock.calls.map(c=>c[0])).toContain('./sounds/information/backtest-alert.mp3');const count=global.fetch.mock.calls.length;await player.announce('LONG','BTCUSDT',50,'dalia',true);expect(global.fetch).toHaveBeenCalledTimes(count);expect(player.pending.size).toBe(0);}finally{global.fetch=original;}
});

test('manual-only alert uses Dalia with alert prefix and manual action suffix',async()=>{const original=global.fetch;global.fetch=jest.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}));const player=new AlertSound();player.unlock=jest.fn().mockResolvedValue();player.context={currentTime:0,destination:{},decodeAudioData:async()=>({duration:.1}),createGain:()=>({gain:{},connect(){},disconnect(){}}),createBufferSource:()=>{const s={connect(){},disconnect(){},start(){s.onended();}};return s;}};try{await player.announce('LONG','MEMEUSDT',70,'dalia',false,true);const urls=global.fetch.mock.calls.map(c=>c[0]);expect(urls).toContain('./sounds/information/manual-alert.mp3');expect(urls).toContain('./sounds/information/manual-action.mp3');expect(urls).toContain('./sounds/dalia/long.wav');expect(urls.some(u=>u.includes('backtest'))).toBe(false);}finally{global.fetch=original;}});
