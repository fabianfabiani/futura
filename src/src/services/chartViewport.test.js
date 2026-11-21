import {saveViewport,readViewport,latestViewport} from './chartViewport';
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
 expect(readViewport('BTC:1h',[{time:40}])).toMatchObject({recenter:true,range:{from:2,to:12}});
 localStorage.setItem('fs-chart-view-v1:BTC:1h','bad');expect(readViewport('BTC:1h',[{time:30}])).toBeNull();
});

test.each([['same day',new Date(2026,10,20,10).getTime(),new Date(2026,10,20,11,59).getTime(),false],['two hours',new Date(2026,10,20,10).getTime(),new Date(2026,10,20,12).getTime(),true],['yesterday',new Date(2026,10,19,23,50).getTime(),new Date(2026,10,20,0,10).getTime(),true]])('%s restores or recenters without losing zoom',(_,last,now,recenter)=>{
 saveViewport('BTC:5m',{from:-20,to:30},[{time:1}],{from:80,to:120},false,last);
 const value=readViewport('BTC:5m',[{time:1}],now);expect(value.recenter).toBe(recenter);expect(value.range.to-value.range.from).toBe(50);if(recenter)expect(value.autoScale).toBe(true);
});
test('undated saved view returns to present while keeping horizontal span',()=>{
 localStorage.setItem('fs-chart-view-v1:BTC:5m',JSON.stringify({range:{from:1,to:51},anchor:1,index:0,autoScale:false}));expect(readViewport('BTC:5m',[{time:1}]).recenter).toBe(true);
});
test('latest candle padding adapts to narrow panels, widest label and fullscreen',()=>{
 for(const width of [320,800,1600]){const r=latestViewport(500,{from:5,to:105},width,220),pixels=(r.to-499)/100*width;expect(r.to-r.from).toBeCloseTo(100);expect(pixels).toBeGreaterThanOrEqual(236-1e-9);expect(pixels).toBeGreaterThanOrEqual(width*.17-1e-9);}
});
