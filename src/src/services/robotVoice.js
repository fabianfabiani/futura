import {watchVoice} from './voiceActivity';
// Local recordings: Microsoft Pablo + the approved Androide digital processing.
// Tickers are spelled to avoid ambiguous pronunciations of exchange symbols.
export function robotTokens(side,symbol) {
  const pair=String(symbol||'').toUpperCase();
  if(!['LONG','SHORT','CLOSED'].includes(side)||! /^[A-Z0-9]{1,40}USDT$/.test(pair))throw Error('No se puede pronunciar este par con la voz local.');
  if(side==='CLOSED')return [...pair.slice(0,-4).toLowerCase().split(''),'usdt','closed'];
  return [side.toLowerCase(),...pair.slice(0,-4).toLowerCase().split(''),'usdt'];
}

export async function playRobot(player,side,symbol,volume,voiceStyle='male',backtesting=false,manual=false) {
  const tokens=robotTokens(side,symbol),folder=voiceStyle==='dalia'?'dalia':voiceStyle==='female'?'robot-female':'robot';
  if(backtesting&&!manual&&side!=='CLOSED')tokens.push(tokens.shift());
  await player.unlock();
  const buffers=await Promise.all(tokens.map(async token=>{
    const key=folder+':'+token;
    if(!player.buffers.has(key)){
      const response=await fetch((process.env.PUBLIC_URL||'.')+'/sounds/'+folder+'/'+token+'.wav');
      if(!response.ok)throw Error('No se pudo cargar la voz Androide digital.');
      player.buffers.set(key,await player.context.decodeAudioData(await response.arrayBuffer()));
    }
    return player.buffers.get(key);
  }));
  if(backtesting&&!manual){const key='information:backtest-alert';if(!player.buffers.has(key)){const response=await fetch((process.env.PUBLIC_URL||'.')+'/sounds/information/backtest-alert.mp3');if(!response.ok)throw Error('Voz de backtesting no disponible.');player.buffers.set(key,await player.context.decodeAudioData(await response.arrayBuffer()));}buffers.unshift(player.buffers.get(key));}
  if(manual){for(const [id,first] of [['manual-alert',true],['manual-action',false]]){const key='information:'+id;if(!player.buffers.has(key)){const response=await fetch((process.env.PUBLIC_URL||'.')+'/sounds/information/'+id+'.mp3');if(!response.ok)throw Error('Voz manual no disponible.');player.buffers.set(key,await player.context.decodeAudioData(await response.arrayBuffer()));}if(first)buffers.unshift(player.buffers.get(key));else buffers.push(player.buffers.get(key));}}
  const ctx=player.context,gain=ctx.createGain();
  gain.gain.value=Math.max(0,Math.min(100,Number(volume)||0))/100;
  gain.connect(ctx.destination);
  const sources=[];const stopMeter=watchVoice(ctx,gain);
  try{
    let at=Math.max(ctx.currentTime+.02,player.nextStart);
    const completed=buffers.map((buffer,index)=>new Promise((resolve,reject)=>{
      const source=ctx.createBufferSource();sources.push(source);source.buffer=buffer;source.connect(gain);
      source.onended=()=>{source.disconnect();resolve();};
      try{source.start(at);at+=buffer.duration+(index===0 ? .12 : .025);}catch(e){reject(e);}
    }));
    player.nextStart=at;
    await Promise.all(completed);
  }catch(e){sources.forEach(s=>{try{s.stop();}catch{}});throw e;}
  finally{stopMeter();sources.forEach(s=>s.disconnect());gain.disconnect();}
}
