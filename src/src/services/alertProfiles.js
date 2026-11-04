import { SOUND_OPTIONS } from './alertSound';
export const PROFILE_KEY = 'fs-alert-profiles-v1';
export function soundSettings(value = {}) {
  const valid = id => SOUND_OPTIONS.some(sound => sound.id === id);
  const volume = Number(value.soundVolume ?? 70);
  return { soundEnabled: value.soundEnabled !== false, voiceEnabled:value.voiceEnabled!==false, voiceStyle:['female','dalia'].includes(value.voiceStyle)?value.voiceStyle:'male',
    soundVolume: Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : 70,
    longSound: valid(value.longSound) ? value.longSound : 'ascenso',
    shortSound: valid(value.shortSound) ? value.shortSound : 'descenso' };
}
export function signalSettings(value) {
  const rule = { threshold: Number(value.threshold), windowMinutes: Number(value.windowMinutes),
    minPrice: Number(value.minPrice || 0), minVolume: Number(value.minVolume || 0),
    whitelist: String(value.whitelist || '').trim().toUpperCase(), direction: value.direction || 'BOTH' };
  if (!(rule.threshold > 0) || !(rule.windowMinutes > 0) ||
      !Object.values(rule).filter(v => typeof v === 'number').every(Number.isFinite) ||
      rule.minPrice < 0 || rule.minVolume < 0 || !['UP', 'DOWN', 'BOTH'].includes(rule.direction)) throw Error('Revisá los valores de la alerta. Movimiento y tiempo deben ser mayores que cero.');
  return rule;
}
export function scanRule(rule, tick, reference, now) {
  if (!rule.enabled) return { reference: null };
  if (!(tick.price>0)||!Number.isFinite(tick.price)||!Number.isFinite(now))return {reference};
  const whitelist = rule.whitelist.split(',').map(s => s.trim()).filter(Boolean);
  if (!whitelist.includes(tick.symbol) && (tick.price < rule.minPrice || tick.volume24h < rule.minVolume)) return { reference };
  if(reference?.lastAt>now)return {reference};
  const seed={price:tick.price,startedAt:now};
  const reset=()=>({...seed,lastAt:now,lows:[seed],highs:[seed]});
  if(!reference)return {reference:reset()};
  const cutoff=now-rule.windowMinutes*60000;
  const valid=p=>p.startedAt>=cutoff&&p.startedAt<=now&&p.price>0;
  const lows=(reference.lows||[reference]).filter(valid),highs=(reference.highs||[reference]).filter(valid);
  const up=lows.length?(tick.price-lows[0].price)/lows[0].price*100:0;
  const down=highs.length?(tick.price-highs[0].price)/highs[0].price*100:0;
  const candidates=[...(rule.direction!=='DOWN'&&up>=rule.threshold-1e-10?[up]:[]),...(rule.direction!=='UP'&&down<=-rule.threshold+1e-10?[down]:[])];
  if(candidates.length)return {reference:reset(),change:candidates.sort((a,b)=>Math.abs(b)-Math.abs(a))[0]};
  while(lows.length&&lows.at(-1).price>=tick.price)lows.pop();
  while(highs.length&&highs.at(-1).price<=tick.price)highs.pop();
  lows.push(seed);highs.push(seed);
  return {reference:{...seed,lastAt:now,lows,highs}};
}
