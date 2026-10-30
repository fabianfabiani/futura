import { scanRule, signalSettings } from './alertProfiles';
const rule = { ...signalSettings({ threshold: 3, windowMinutes: 30 }), enabled: true };
const tick = price => ({ symbol: 'BTCUSDT', price, volume24h: 10000 });
const reference = { price: 100, startedAt: 0 };
test('OFF, direction and expiration suppress signals', () => {
  expect(scanRule({ ...rule, enabled: false }, tick(105), reference, 1000).change).toBeUndefined();
  expect(scanRule({ ...rule, direction: 'DOWN' }, tick(105), reference, 1000).change).toBeUndefined();
  expect(scanRule({ ...rule, direction: 'UP' }, tick(95), reference, 1000).change).toBeUndefined();
  expect(scanRule(rule, tick(105), reference, 31*60000).change).toBeUndefined();
  expect(scanRule(rule, tick(105), reference, 1000).change).toBeCloseTo(5);
});
test('invalid rules cannot be saved', () => {
  expect(() => signalSettings({ threshold: 0, windowMinutes: 30 })).toThrow();
  expect(() => signalSettings({ threshold: 1, windowMinutes: -1 })).toThrow();
});

test('5 percent within rolling 30 minutes survives the old fixed-window boundary',()=>{
 const r={...rule,threshold:5};let ref;
 for(const [minute,price] of [[0,100],[20,100],[29,100]])ref=scanRule(r,tick(price),ref,minute*60000).reference;
 const result=scanRule(r,tick(105),ref,31*60000);expect(result.change).toBeCloseTo(5);
 expect(scanRule(r,tick(105),result.reference,32*60000).change).toBeUndefined();
});
test('rolling window follows intrawindow low and high, respecting direction and expiry',()=>{
 const r={...rule,threshold:5,direction:'UP'};let ref=scanRule(r,tick(110),null,0).reference;
 ref=scanRule(r,tick(100),ref,10*60000).reference;
 expect(scanRule(r,tick(105),ref,20*60000).change).toBeCloseTo(5);
 expect(scanRule(r,tick(105),ref,41*60000).change).toBeUndefined();
 const down={...r,direction:'DOWN'};ref=scanRule(down,tick(100),null,0).reference;ref=scanRule(down,tick(110),ref,60000).reference;
 expect(scanRule(down,tick(104.5),ref,120000).change).toBeCloseTo(-5);
});

test('listed pairs bypass price and volume, not movement or direction; other pairs remain eligible',()=>{
 const r={...rule,whitelist:'ETHUSDT',minPrice:200,minVolume:20000};
 expect(scanRule(r,{symbol:'ETHUSDT',price:105,volume24h:1},reference,1000).change).toBeCloseTo(5);
 expect(scanRule(r,{symbol:'ETHUSDT',price:101,volume24h:1},reference,1000).change).toBeUndefined();
 expect(scanRule({...r,direction:'DOWN'},{symbol:'ETHUSDT',price:105,volume24h:1},reference,1000).change).toBeUndefined();
 expect(scanRule(r,{symbol:'BTCUSDT',price:210,volume24h:20001},{price:200,startedAt:0},1000).change).toBeCloseTo(5);
 expect(scanRule(r,tick(105),reference,1000).change).toBeUndefined();
});
