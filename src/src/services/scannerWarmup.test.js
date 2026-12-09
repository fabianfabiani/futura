import {createAlertScanner} from './scannerWarmup';
const rule={id:'one',enabled:true,threshold:3,windowMinutes:30,minVolume:100e6,minPrice:.04,whitelist:'',direction:'BOTH'};
const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
function fixture(extra={}){let time=60*60000,current=[{...rule}];const emit=jest.fn(),load=jest.fn().mockResolvedValue([{price:100,startedAt:time-20*60000}]);const scanner=createAlertScanner({rules:()=>current,load,emit,now:()=>time,...extra});return {scanner,load,emit,setRules:v=>current=v,advance:n=>time+=n,tick:(price=104,volume24h=200e6,symbol='BTCUSDT')=>scanner.accept({symbol,price,volume24h,timestamp:time})};}
test('startup sees the previous 30m, emits only current crossing and resets re-alert reference',async()=>{
 const f=fixture();f.tick();expect(f.load).not.toHaveBeenCalled();f.scanner.start();await settle();expect(f.load).toHaveBeenCalledWith('BTCUSDT',30,expect.anything());expect(f.emit).toHaveBeenCalledTimes(1);expect(f.emit.mock.calls[0][2]).toBeCloseTo(4);
 f.tick();await settle();expect(f.emit).toHaveBeenCalledTimes(1);f.advance(1000);f.tick(108);expect(f.emit).toHaveBeenCalledTimes(2);f.scanner.dispose();
});
test('expired extremes and historical crossings that reversed do not trigger a current signal',async()=>{
 const f=fixture();f.load.mockResolvedValue([{price:20,startedAt:0},{price:100,startedAt:40*60000},{price:102,startedAt:45*60000}]);f.tick(101);f.scanner.start();await settle();expect(f.emit).not.toHaveBeenCalled();f.scanner.dispose();
});
test('price/volume filters and direction stay intact, whitelist bypasses only price and volume',async()=>{
 const f=fixture();f.tick(104,1);f.scanner.start();await settle();expect(f.load).not.toHaveBeenCalled();expect(f.scanner.snapshot()).toMatchObject({eligible:0,discarded:1});
 f.setRules([{...rule,whitelist:'BTCUSDT',direction:'DOWN'}]);f.scanner.refresh();await settle();expect(f.load).toHaveBeenCalledTimes(1);expect(f.emit).not.toHaveBeenCalled();f.tick(96,1);expect(f.emit.mock.calls[0][2]).toBeLessThan(-3);f.scanner.dispose();
});
test('stopping or changing settings while history is loading invalidates the response',async()=>{
 let finish;const f=fixture();f.load.mockImplementation(()=>new Promise(r=>finish=r));f.tick();f.scanner.start();f.scanner.stop();finish([{price:100,startedAt:40*60000}]);await settle();expect(f.emit).not.toHaveBeenCalled();f.scanner.dispose();
});
test('reconnection reloads the gap but does not replay an already announced move',async()=>{
 const f=fixture();f.tick();f.scanner.start();await settle();expect(f.emit).toHaveBeenCalledTimes(1);f.scanner.disconnected();f.advance(1000);f.tick(104);await settle();expect(f.load).toHaveBeenCalledTimes(2);expect(f.emit).toHaveBeenCalledTimes(1);expect(f.scanner.snapshot().resets).toBe(1);f.scanner.dispose();
});
test('limited history stays visible, keeps live signals and throttles the queued symbols',async()=>{
 const f=fixture();f.load.mockRejectedValue(Object.assign(Error('429'),{retryAfterMs:120000}));f.tick(100);f.scanner.start();await settle();expect(f.scanner.snapshot()).toMatchObject({failed:1,lastError:'429'});f.tick(104);expect(f.emit).toHaveBeenCalledTimes(1);f.tick(104,200e6,'ETHUSDT');await settle();expect(f.load).toHaveBeenCalledTimes(1);f.advance(120001);f.tick(104);await settle();expect(f.load).toHaveBeenCalledTimes(2);f.scanner.dispose();
});
test('never more than two preload requests at a time; paused tick is not used as live confirmation',async()=>{
 const resolves=[];const f=fixture();f.load.mockImplementation(()=>new Promise(r=>resolves.push(r)));for(let i=0;i<5;i++)f.tick(104,200e6,'PAIR'+i);f.scanner.start();expect(f.load).toHaveBeenCalledTimes(2);f.advance(16000);resolves[0]([{price:100,startedAt:40*60000}]);await settle();expect(f.emit).not.toHaveBeenCalled();expect(f.load).toHaveBeenCalledTimes(3);f.scanner.dispose();
});


test('lowering minimum price changes eligibility only when volume and profile routing also permit it',()=>{
 let rules=[{...rule,minPrice:.02,minVolume:100e6}];const scanner=createAlertScanner({rules:()=>rules,load:async()=>[],emit:()=>{}});
 scanner.accept({symbol:'NEWUSDT',price:.015,volume24h:99e6,timestamp:Date.now()});
 expect(scanner.snapshot().eligible).toBe(0);rules=[{...rules[0],minPrice:.01}];scanner.refresh();expect(scanner.snapshot().eligible).toBe(0);
 scanner.accept({symbol:'NEWUSDT',price:.015,volume24h:100e6,timestamp:Date.now()});expect(scanner.snapshot().eligible).toBe(1);
 rules=[{...rules[0],minPrice:.02}];scanner.refresh();expect(scanner.snapshot().eligible).toBe(0);
 scanner.dispose();
});
