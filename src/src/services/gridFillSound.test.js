import {createGridFillTracker} from './gridFillSound';
const grid=(a,b='0')=>[{id:'g',levels:[{clientOrderId:'a',executedQty:a},{clientOrderId:'b',executedQty:b}]}];
test('short sound once per executed reentry, never on initial load, repeat or cancel',()=>{
 const notify=jest.fn(),tracker=createGridFillTracker(notify);
 tracker.observe(grid('1'));expect(notify).not.toHaveBeenCalled();
 tracker.observe(grid('1','0.2'));expect(notify).toHaveBeenCalledTimes(1);
 tracker.observe(grid('1','1'));tracker.observe(grid('1','1'));tracker.observe([]);tracker.observe(grid('1','1'));expect(notify).toHaveBeenCalledTimes(1);
 tracker.reset();tracker.observe(grid('1','1'));expect(notify).toHaveBeenCalledTimes(1);
});
test('multiple newly filled levels notify individually after empty baseline',()=>{
 const notify=jest.fn(),tracker=createGridFillTracker(notify);tracker.observe([]);tracker.observe(grid('1','1'));expect(notify).toHaveBeenCalledTimes(2);
});
