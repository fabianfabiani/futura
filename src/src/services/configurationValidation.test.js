import {validateConfiguration} from './configurationValidation';
import {DEFAULT_TRADING_SETTINGS} from './gridMath';
const valid={...DEFAULT_TRADING_SETTINGS,sizeUnit:'MARGIN_USDT',slPercent:60};
test('Spanish decimals preserve precision and fixed/trailing are independent',()=>{
 const s=validateConfiguration({...valid,tpPercent:'8',trailingActivationPercent:'0,65',trailingCallbackPercent:'0,02'});expect(s.tpPercent).toBe(8);expect(s.trailingActivationPercent).toBe(.65);expect(s.trailingCallbackPercent).toBe(.02);expect(s.tpEnabled&&s.trailingEnabled).toBe(true);
});
test.each([{leverage:0},{maxOpenPositions:2.5},{walletPercent:101,sizeUnit:'BALANCE_MARGIN_PERCENT'},{gridStepPercent:27},{slPercent:2},{gridDistanceMultiplier:1.5}])('reject invalid configuration %j',changes=>expect(()=>validateConfiguration({...valid,...changes})).toThrow());
test('empty multiplier uses fixed distance and disabled protections retain values',()=>{expect(validateConfiguration({...valid,gridDistanceMultiplier:'',gridInitialStepPercent:999,tpEnabled:false,tpPercent:8}).tpPercent).toBe(8);});
