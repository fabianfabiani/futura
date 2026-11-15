import {defaultSearch,unifiedSearch,searchPayload} from './BacktestSearch';
const c={minVolume:100e6,moveMin:1,windowMinutes:30,orders:4,step:1,factor:1.8,tp:8,sl:20,trailing:.65,callback:.02};
test('new limit 1024, saved manual limits 2..2048 and old auto flag pass through unchanged',()=>{
 expect(defaultSearch(c).maxCandidates).toBe(1024);
 for(const maxCandidates of [2,64,256,1024,2048])for(const autoLimit of [true,false]){const s={...defaultSearch(c),autoLimit,maxCandidates};expect(unifiedSearch(c,s).maxCandidates).toBe(maxCandidates);expect(searchPayload(c,s).search.maxCandidates).toBe(maxCandidates);}
});

test('independent EMA ignores volatility ranges in UI payload and cannot create a live alert',()=>{
 const {rangeInactive,combinationCount}=require('./BacktestSearch'),{canCreateLiveAlert,strategyName}=require('../services/backtestStrategies');
 const config={...c,entryStrategy:'INDICATORS_EMA_CROSS'},search={formVersion:3,maxCandidates:2048,ranges:{...Object.fromEntries(Object.entries(c).map(([k,v])=>[k,{min:k==='minVolume'?v/1e6:v,max:k==='minVolume'?v/1e6:v}])),orders:{min:2,max:3},moveMin:{min:1,max:2},windowMinutes:{min:15,max:30}}};
 expect(rangeInactive('moveMin',config,search)).toBe(true);expect(rangeInactive('windowMinutes',config,search)).toBe(true);expect(combinationCount(config,search)).toBe(2);expect(searchPayload(config,search).search.ranges).toEqual({orders:{min:2,max:3,step:1}});expect(canCreateLiveAlert({...config,signalMode:'DIRECTIONAL_WINDOW'})).toBe(false);expect(strategyName(config)).toContain('Cruce EMA');
});
