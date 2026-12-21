import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import BinanceConnection from './BinanceConnection';
let root,host;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(()=>{act(()=>root.unmount());host.remove();delete window.binanceDemo;});
const fill=(label,value)=>{const input=[...host.querySelectorAll('input')].find(e=>e.labels?.[0]?.textContent===label);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
test('replacement is explicit, verified through bridge, and clears secrets on success',async()=>{
 const onConnected=jest.fn();
 window.binanceDemo={credentialStatus:jest.fn().mockResolvedValue({ok:true,data:{saved:true,protectedStorage:true,environment:'REAL'}}),saveCredentials:jest.fn().mockResolvedValue({ok:true,data:{replaced:true}})};
 await act(async()=>root.render(<BinanceConnection onConnected={onConnected}/>));
 act(()=>{fill('API Key','new-test-key');fill('API Secret','new-test-secret');});
 expect(window.binanceDemo.saveCredentials).not.toHaveBeenCalled();
 act(()=>host.querySelector('input[type=checkbox]').click());
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Verificar y guardar claves').click());
 expect(window.binanceDemo.saveCredentials).toHaveBeenCalledWith({apiKey:'new-test-key',secret:'new-test-secret',replace:true});
 expect(onConnected).toHaveBeenCalledTimes(1);expect(host.querySelector('input[type=password]').value).toBe('');expect(host.textContent).toContain('archivados');
});
test('diagnostic is read-only and shows the selected symbol results',async()=>{
 window.binanceDemo={credentialStatus:jest.fn().mockResolvedValue({ok:true,data:{saved:true,protectedStorage:true,environment:'REAL'}}),saveCredentials:jest.fn(),diagnose:jest.fn().mockResolvedValue({ok:true,data:{checks:[{id:'account',label:'Cuenta',status:'error',detail:'Clave rechazada'}]}})};
 await act(async()=>root.render(<BinanceConnection symbol="ETHUSDT"/>));
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Diagnóstico de conexión').click());
 expect(window.binanceDemo.diagnose).toHaveBeenCalledWith({symbol:'ETHUSDT'});expect(window.binanceDemo.saveCredentials).not.toHaveBeenCalled();expect(host.textContent).toContain('Clave rechazada');
});

test('portable diagnostic works independently from API credentials and copies only its report',async()=>{
 window.binanceDemo={credentialStatus:jest.fn().mockResolvedValue({ok:false,error:'Origen no autorizado.'}),saveCredentials:jest.fn()};
 window.futuraSupport={diagnose:jest.fn().mockResolvedValue({ok:true,data:{version:'1.1.0',environment:'REAL',architecture:'x64',checks:[{name:'Ruta de la interfaz',ok:true,detail:'Reconocida'}]}})};
 const writeText=jest.fn().mockResolvedValue();Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});
 try{await act(async()=>root.render(<BinanceConnection/>));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Diagnóstico del portable').click());
 expect(host.textContent).toContain('Reconocida');await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Copiar informe').click());expect(writeText).toHaveBeenCalledTimes(1);expect(writeText.mock.calls[0][0]).not.toContain('API Secret');expect(window.binanceDemo.saveCredentials).not.toHaveBeenCalled();}finally{delete window.futuraSupport;}
});

test('verification is available under connection diagnostics without submitting an order',async()=>{
 window.binanceDemo={credentialStatus:jest.fn().mockResolvedValue({ok:true,data:{saved:true,protectedStorage:true,environment:'REAL'}}),saveCredentials:jest.fn(),reconcile:jest.fn().mockResolvedValue({ok:true,data:null})};
 await act(async()=>root.render(<BinanceConnection/>));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Verificar última orden').click());expect(window.binanceDemo.reconcile).toHaveBeenCalledTimes(1);expect(window.binanceDemo.saveCredentials).not.toHaveBeenCalled();
});

function connectionWithClosure(){
 const recovery={issues:[{symbol:'UAIUSDT',kind:'Trailing',status:'CLOSING'}],canIsolate:true,recent:[]};
 window.binanceDemo={
  credentialStatus:jest.fn().mockResolvedValue({ok:true,data:{saved:true,protectedStorage:true,environment:'REAL',recovery}}),
  reviewClosures:jest.fn().mockResolvedValue({ok:true,data:{issues:[],canIsolate:false,recent:[{symbol:'UAIUSDT',at:10000,outcome:'UNKNOWN'}]}}),
  saveCredentials:jest.fn().mockResolvedValue({ok:true,data:{replaced:true,sameAccount:true,recovery}}),
  reconcile:jest.fn()
 };
}
test('review displays unknown outcomes without submitting orders or saving credentials',async()=>{
 connectionWithClosure();
 await act(async()=>root.render(<BinanceConnection/>));
 expect(host.textContent).toContain('UAIUSDT · Trailing · Verificando cierre');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Revisar cierres').click());
 expect(host.textContent).toContain('Resultado histórico desconocido');
 expect(host.textContent).not.toContain('Cierre ejecutado');
 expect(window.binanceDemo.saveCredentials).not.toHaveBeenCalled();
 expect(window.binanceDemo.reconcile).not.toHaveBeenCalled();
});
test.each([true,false])('isolation is optional and never preselected, enabled=%s',async isolate=>{
 connectionWithClosure();
 const commitRef={current:null},onConnected=jest.fn();
 await act(async()=>root.render(<BinanceConnection commitRef={commitRef} onConnected={onConnected}/>));
 act(()=>{fill('API Key','test-key');fill('API Secret','test-secret');host.querySelector('input[type=checkbox]').click();});
 const option=host.querySelectorAll('input[type=checkbox]')[1];
 expect(option.checked).toBe(false);
 if(isolate)act(()=>option.click());
 await act(async()=>commitRef.current());
 expect(window.binanceDemo.saveCredentials.mock.calls[0][0].isolate).toBe(isolate?true:undefined);
 expect(host.textContent).toContain('API renovada en esta PC');
 expect(onConnected).toHaveBeenCalledWith(expect.objectContaining({sameAccount:true}));
 expect([...host.querySelectorAll('input[type=password]')].every(input=>!input.value)).toBe(true);
});
