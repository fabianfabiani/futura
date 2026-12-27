import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {candidateAlert} from '../services/candidateAlert';
import {encodeAlerts} from '../services/portableAlerts';
import PortableAlerts from './PortableAlerts';

test('import previews the budget and excludes occupied pairs before explicit confirmation', async()=>{
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const config={symbol:'BTCUSDT',signalMode:'DIRECTIONAL_WINDOW',mode:'SHORT',windowMinutes:30,
    moveMin:1,minPrice:0,minVolume:1e8,orders:5,step:1.5,factor:1.8,budget:50,leverage:2,tp:0,sl:10,trailing:.65,callback:.1};
  const btc=candidateAlert(config,'b'), eth=candidateAlert({...config,symbol:'ETHUSDT'},'e');
  const text=encodeAlerts([btc,eth]);
  const onImport=jest.fn().mockReturnValue(1);
  const host=document.createElement('div');
  document.body.appendChild(host);
  const root=createRoot(host);
  try{
    act(()=>root.render(<PortableAlerts profiles={[btc]} onImport={onImport}/>));
    const input=host.querySelector('input[type=file]');
    Object.defineProperty(input,'files',{value:[{text:async()=>text,size:text.length}]});
    await act(async()=>{input.dispatchEvent(new Event('change',{bubbles:true}));});
    const dialog=document.querySelector('[role=dialog]');
    expect(dialog.textContent).toContain('Ya existe');
    expect(dialog.textContent).toContain('50 USDT');
    expect(onImport).not.toHaveBeenCalled();
    act(()=>[...dialog.querySelectorAll('button')].find(b=>b.textContent==='Importar (1)').click());
    expect(onImport).toHaveBeenCalledWith(text,['ETHUSDT']);
  }finally{act(()=>root.unmount());host.remove();}
});
