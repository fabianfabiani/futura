import {saveViewport,readViewport} from './chartViewport';
beforeEach(()=>localStorage.clear());
test('restores empty space and zoom after a new snapshot with different index origin',()=>{
 saveViewport('BTC:1h',{from:2,to:12},[{time:10},{time:20},{time:30}],{from:90,to:120},false);
 const saved=readViewport('BTC:1h',[{time:20},{time:30},{time:40}]);
 expect(saved.range).toEqual({from:1,to:11});expect(saved.priceRange).toEqual({from:90,to:120});expect(saved.autoScale).toBe(false);
 expect(readViewport('ETH:1h',[{time:30}])).toBeNull();
 expect(readViewport('BTC:5m',[{time:30}])).toBeNull();
});
test('invalid or out of history views do not break initialization',()=>{
 saveViewport('BTC:1h',{from:2,to:12},[{time:30}],null,true);
 expect(readViewport('BTC:1h',[{time:40}])).toBeNull();
 localStorage.setItem('fs-chart-view-v1:BTC:1h','bad');expect(readViewport('BTC:1h',[{time:30}])).toBeNull();
});
