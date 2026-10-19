import {persistChartPanes} from './chartPanes';
const chart=values=>{const panes=values.map(v=>({getStretchFactor:()=>v,setStretchFactor:n=>{v=n;}}));return {panes:()=>panes};};
beforeEach(()=>{localStorage.clear();jest.useFakeTimers();});afterEach(()=>jest.useRealTimers());
test('separator proportions survive release, remount and chart resize without swapping indicators',()=>{
 const host=document.createElement('div'),first=chart([1,1,1]),stop=persistChartPanes(first,['price','volume','rsi'],host);
 host.dispatchEvent(new Event('pointerdown'));first.panes()[0].setStretchFactor(8);first.panes()[1].setStretchFactor(2);first.panes()[2].setStretchFactor(3);window.dispatchEvent(new Event('pointerup'));jest.runOnlyPendingTimers();stop();
 const next=chart([1,1,1]),finish=persistChartPanes(next,['price','volume','rsi'],host);expect(next.panes().map(p=>p.getStretchFactor())).toEqual([8,2,3]);finish();
 const different=chart([1,1]);const end=persistChartPanes(different,['price','rsi'],host);expect(different.panes().map(p=>p.getStretchFactor())).toEqual([3.5,1]);end();
});
test('malformed stored proportions fall back and cleanup saves last drag before unmount',()=>{
 localStorage.setItem('fs-chart-panes-v1:price,volume','[0,-1]');const c=chart([1,1]),stop=persistChartPanes(c,['price','volume'],document.createElement('div'));expect(c.panes()[0].getStretchFactor()).toBe(3.5);c.panes()[1].setStretchFactor(2);stop();expect(JSON.parse(localStorage.getItem('fs-chart-panes-v1:price,volume'))).toEqual([3.5,2]);
});
