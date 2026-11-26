import {migrateRequestedLeverage} from './preferenceMigration';
import {simulationCycle} from './simulationCycle';
import {palette,THEMES} from './appearance';
beforeEach(()=>localStorage.clear());
test('migration caps requested saved trading values once and preserves live positions and research',()=>{
 const settings={leverage:20,slPercent:60},profiles=[{strategy:{leverage:25},research:{config:{leverage:25}}},{strategy:{leverage:6}}];
 localStorage.setItem('fs-trading-settings',JSON.stringify(settings));localStorage.setItem('fs-alert-profiles-v1',JSON.stringify(profiles));localStorage.setItem('fs-real-ticket-v1:BTCUSDT:requestedLeverage','"20"');localStorage.setItem('fs-real-manual-presets-v1',JSON.stringify([{values:{leverage:30}}]));localStorage.setItem('fs-simulation-account','{"leverage":20}');
 migrateRequestedLeverage(localStorage);expect(JSON.parse(localStorage.getItem('fs-trading-settings'))).toEqual({...settings,leverage:10});const p=JSON.parse(localStorage.getItem('fs-alert-profiles-v1'));expect(p[0].strategy.leverage).toBe(10);expect(p[0].research.config.leverage).toBe(25);expect(p[1].strategy.leverage).toBe(6);expect(localStorage.getItem('fs-real-ticket-v1:BTCUSDT:requestedLeverage')).toBe('"10"');expect(localStorage.getItem('fs-simulation-account')).toBe('{"leverage":20}');localStorage.setItem('fs-trading-settings','{"leverage":12}');migrateRequestedLeverage(localStorage);expect(localStorage.getItem('fs-trading-settings')).toBe('{"leverage":12}');
});
test('SIM final cycle includes partial net results and selects deepest executed level, not pending levels',()=>{
 const p={id:'a',symbol:'BTCUSDT',side:'LONG',quantity:2,exitPrice:12,pnl:3,closedAt:2000,reductions:[{quantity:1}],fills:[{quantity:3,price:10}],grid:[{index:2,status:'FILLED'},{index:7,status:'PENDING'}]};
 const partial={parentPositionId:'a',closeReason:'PARCIAL',quantity:1,exitPrice:11,pnl:-5};const e=simulationCycle(p,[p,partial]);expect(e.pnl).toBe(-2);expect(e.notional).toBe(35);expect(e.quantity).toBe(3);expect(e.level).toBe(3);expect(simulationCycle(p,[p])).toBeNull();expect(simulationCycle({...p,closeReason:'PARCIAL'},[p,partial])).toBeNull();
});
test('new themes keep semantic profit and loss colors and black backgrounds',()=>{for(const name of ['obsidian','terminal']){expect(THEMES[name]).toBeDefined();expect(palette(name,true).success.main).toBe('#0ecb81');expect(palette(name,true).error.main).toBe('#f6465d');}expect(THEMES.terminal.background).toBe('#000000');});
