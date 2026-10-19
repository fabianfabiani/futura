import {createPositionEntryTracker} from './positionEntrySound';
const p={symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1'};
test('initial snapshot is silent; first confirmed partial entry plays once across WS and REST',()=>{
 const sound=jest.fn(), tracker=createPositionEntryTracker(sound);
 tracker.observe([p]);expect(sound).not.toHaveBeenCalled();
 tracker.reconcile([]);tracker.observe([{...p,quantity:'.2'}]);
 tracker.observe([p]);tracker.reconcile([p]);expect(sound).toHaveBeenCalledTimes(1);
 tracker.observe([]);tracker.observe([p]);expect(sound).toHaveBeenCalledTimes(2);
});
test('startup, reconnection and credential reset do not replay old positions; new cycles still sound',()=>{
 const sound=jest.fn(),tracker=createPositionEntryTracker(sound);
 tracker.reconcile([p]);tracker.suspend();tracker.observe([{...p,symbol:'ETHUSDT'}]);
 tracker.reconcile([p,{...p,symbol:'ETHUSDT'}],true);expect(sound).not.toHaveBeenCalled();
 tracker.observe([p,{...p,symbol:'ETHUSDT'},{...p,symbol:'SOLUSDT'}]);expect(sound).toHaveBeenCalledTimes(1);
 tracker.reset();tracker.reconcile([p]);expect(sound).toHaveBeenCalledTimes(1);
});
