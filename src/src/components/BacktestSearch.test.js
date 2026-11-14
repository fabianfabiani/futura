import {defaultSearch,unifiedSearch,searchPayload} from './BacktestSearch';
const c={minVolume:100e6,moveMin:1,windowMinutes:30,orders:4,step:1,factor:1.8,tp:8,sl:20,trailing:.65,callback:.02};
test('new limit 1024, saved manual limits 2..2048 and old auto flag pass through unchanged',()=>{
 expect(defaultSearch(c).maxCandidates).toBe(1024);
 for(const maxCandidates of [2,64,256,1024,2048])for(const autoLimit of [true,false]){const s={...defaultSearch(c),autoLimit,maxCandidates};expect(unifiedSearch(c,s).maxCandidates).toBe(maxCandidates);expect(searchPayload(c,s).search.maxCandidates).toBe(maxCandidates);}
});
