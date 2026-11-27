import {manualProtectionSettings} from './manualProtection';
const base={tpEnabled:true,slEnabled:true,tp:'5',sl:'60',trailing:false};
test('blank SL is optional; explicit disable accepts empty dormant value',()=>{expect(manualProtectionSettings({...base,sl:''})).toEqual({tpEnabled:true,slEnabled:false,tpPercent:'5',slPercent:'0'});expect(manualProtectionSettings({...base,sl:'',slEnabled:false})).toEqual({tpEnabled:true,slEnabled:false,tpPercent:'5',slPercent:'0'});});
test('decimal commas normalize without changing the requested percentages',()=>{expect(manualProtectionSettings({...base,tp:'0,65',sl:'60,0'})).toEqual({tpEnabled:true,slEnabled:true,tpPercent:'0.65',slPercent:'60.0'});});

test('populated invalid SL still rejects',()=>{expect(()=>manualProtectionSettings({...base,sl:'abc'})).toThrow('Stop Loss');expect(()=>manualProtectionSettings({...base,sl:'100'})).toThrow('Stop Loss');});
