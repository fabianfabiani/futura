import {candidateAlert,routedProfiles} from './candidateAlert';
const config={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',mode:'SHORT',windowMinutes:30,moveMin:1,minVolume:1e8,orders:5,step:1.5,factor:1.8,budget:50,leverage:2,tp:0,sl:10,trailing:.65,callback:.1,maxHours:12};
test('candidate preserves budget, grid, exits and direction independently of global settings',()=>{const p=candidateAlert(config,'r');expect(p).toMatchObject({exclusiveSymbol:'BTCUSDT',direction:'UP',signalMode:'CLOSED_WINDOW',threshold:1,strategy:{budget:{unit:'USDT',amount:'50'},leverage:2,grid:{count:4,stepPercent:'1.5',factor:'1.8'},protection:{tpEnabled:false,slPercent:'10',activationPercent:'0.65',callbackPercent:'0.1',maxHours:12}}});config.budget=60;expect(p.research.config.budget).toBe(50);});
test('a paused exclusive rule still reserves its pair; other pairs retain general rules',()=>{const general={id:'g',enabled:true},own={id:'e',exclusiveSymbol:'BTCUSDT',enabled:false};expect(routedProfiles([general,own],'BTCUSDT')).toEqual([own]);expect(routedProfiles([general,own],'ETHUSDT')).toEqual([general]);expect(routedProfiles([general],'BTCUSDT')).toEqual([general]);});
test('legacy candidate cannot silently change its signal',()=>{expect(()=>candidateAlert({...config,signalMode:'WINDOW_CHANGE'},'r')).toThrow(/anteriores/);});

test('new no-duration candidates omit the optional live field instead of sending NaN',()=>{const {maxHours,...c}=config;const p=candidateAlert(c,'new');expect(p.strategy.protection).not.toHaveProperty('maxHours');expect(p.research.config).not.toHaveProperty('maxHours');});

test('continuation and unknown research versions cannot create real reversal alerts',()=>{
 for(const extra of [{entryStrategy:'VOLATILITY_CONTINUATION'},{entryStrategy:'unknown'},{strategyVersion:2}])expect(()=>candidateAlert({...config,...extra},'r')).toThrow(/investigación/);
 expect(candidateAlert({...config,entryStrategy:'VOLATILITY_REVERSAL',strategyVersion:1},'r').direction).toBe('UP');
});

test('reversal with research technical filters cannot be promoted to live alert',()=>{
 expect(()=>candidateAlert({symbol:'BTCUSDT',mode:'BOTH',signalMode:'DIRECTIONAL_WINDOW',technicalFilters:{ema:{enabled:true}}},'test')).toThrow(/investigación/);
});


test.each(['stochastic','atr','bollinger'])('%s research filters cannot be promoted to live alerts',key=>{
 expect(()=>candidateAlert({...config,technicalFilters:{[key]:{enabled:true}}},'test')).toThrow(/investigación/);
 expect(candidateAlert({...config,technicalFilters:{[key]:{enabled:false}}},'test').exclusiveSymbol).toBe('BTCUSDT');
});

test('exclusive budgets support percentages without mutating original research and reject invalid values',()=>{
 const original={...config,budget:50,capital:1000};const p=candidateAlert(original,'r',{unit:'PERCENT',amount:'10,5'});
 expect(p.strategy.budget).toEqual({unit:'PERCENT',amount:'10.5'});expect(p.research.config).toEqual(original);expect(original.budget).toBe(50);
 for(const budget of [{unit:'PERCENT',amount:101},{unit:'USDT',amount:0},{unit:'USDT',amount:''},{unit:'OTHER',amount:5}])expect(()=>candidateAlert(original,'r',budget)).toThrow(/Presupuesto/);
});
