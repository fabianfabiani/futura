import React,{act} from 'react';import {createRoot} from 'react-dom/client';import BacktestStorage from './BacktestStorage';
test('choosing a folder remains a draft; deletion requires a separate confirmation',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const h=document.createElement('div');document.body.appendChild(h);const r=createRoot(h),commit={current:null},dirty=jest.fn();
 const info={directory:'D:/old',count:2,bytes:100,pairs:[{symbol:'BTCUSDT',count:2,bytes:100,months:['2025-01']}]};
 const api=window.futuraBacktest={storage:jest.fn().mockResolvedValue(info),chooseStorage:jest.fn().mockResolvedValue('D:/new'),changeStorage:jest.fn().mockResolvedValue(info),previewCacheDelete:jest.fn().mockResolvedValue({token:'token',count:2,bytes:100}),deleteCache:jest.fn().mockResolvedValue(info)};
 const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text);
 await act(async()=>r.render(<BacktestStorage active commitRef={commit} onDirty={dirty}/>));await act(async()=>button('Elegir carpeta').click());expect(api.changeStorage).not.toHaveBeenCalled();expect(dirty).toHaveBeenCalledWith(true);
 await act(async()=>commit.current());expect(api.changeStorage).toHaveBeenCalledWith({directory:'D:/new',mode:'keep',confirm:false});
 await act(async()=>button('Limpiar toda la caché').click());expect(api.deleteCache).not.toHaveBeenCalled();await act(async()=>button('Confirmar').click());expect(api.deleteCache).toHaveBeenCalledWith({token:'token',confirm:true});
 act(()=>r.unmount());h.remove();delete window.futuraBacktest;
});
