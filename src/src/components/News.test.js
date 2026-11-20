import React,{act} from 'react';import {createRoot} from 'react-dom/client';import {NewsTicker} from './News';
const mockSet=jest.fn();let mockNews;
jest.mock('../context/NewsContext',()=>({useNews:()=>mockNews}));
test('compact circle controls summaries, retains all-news dialog and pauses ticker',()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 mockNews={settings:{enabled:true,showSummary:false},items:[{id:'a',title:'Título A',source:'Fuente',summary:'Resumen A'},{id:'b',title:'Título B',source:'Fuente',summary:'Resumen B'}],setSettings:mockSet,stop:jest.fn()};
 try{act(()=>root.render(<NewsTicker/>));expect(host.textContent).not.toContain('Resumen A');const toggle=host.querySelector('input[aria-label="Mostrar resúmenes de noticias"]');act(()=>toggle.click());expect(mockSet.mock.calls[0][0](mockNews.settings)).toEqual({...mockNews.settings,showSummary:true});
 mockNews.settings.showSummary=true;act(()=>root.render(<NewsTicker/>));expect(host.textContent).toContain('Resumen A');expect(host.textContent).not.toContain('Pausar');act(()=>host.querySelector('button[aria-label="Abrir todas las noticias"]').click());expect(document.body.textContent).toContain('Noticias · Fuentes originales');expect(getComputedStyle(host.querySelector('.news-track')).animationPlayState).toBe('paused');
 }finally{act(()=>root.unmount());host.remove();}
});

test('speaker reads the visible ticker item and full-article preference is separate from summaries',()=>{
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 mockNews={settings:{enabled:true,showSummary:false,readFullArticle:true},items:[{id:'a',title:'A'},{id:'b',title:'B'}],speak:jest.fn(),setSettings:jest.fn(),stop:jest.fn()};
 try{act(()=>root.render(<NewsTicker/>));host.querySelector('.news-track').style.transform='matrix(1,0,0,1,0,-44)';act(()=>host.querySelector('[aria-label="Escuchar noticias en español"]').click());expect(mockNews.speak).toHaveBeenCalledWith(mockNews.items[1],'article',mockNews.items);
 act(()=>host.querySelector('input[aria-label="Leer artículo completo"]').click());expect(mockNews.setSettings.mock.calls[0][0](mockNews.settings)).toEqual({...mockNews.settings,readFullArticle:false});
 mockNews.speaking=true;act(()=>root.render(<NewsTicker/>));act(()=>host.querySelector('[aria-label="Detener lectura de noticias"]').click());expect(mockNews.stop).toHaveBeenCalledTimes(1);
 }finally{act(()=>root.unmount());host.remove();}
});
