import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
let host,root;beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');root=createRoot(host);});
const render=element=>act(()=>root.render(element));
const screen={getByText:text=>[...host.querySelectorAll('div,button')].find(n=>n.textContent===text)};
const fireEvent={click:el=>act(()=>el.click())};
jest.mock('../services/voiceActivity',()=>({watchVoice:()=>()=>{}}));
import {NewsProvider,useNews} from './NewsContext';
const feed=title=>[{id:'crypto',name:'CriptoNoticias',url:'https://www.criptonoticias.com/feed/',xml:`<rss><channel><item><title>${title}</title><link>https://www.criptonoticias.com/${title}</link></item></channel></rss>`}];
function View(){const n=useNews();return <><div>{n.items[0]?.title}</div><div>{n.speaking?'speaking':'silent'}</div><button onClick={()=>n.speak({title:'manual'},'headline')}>Speak</button></>;}
afterEach(()=>{act(()=>root.unmount());jest.useRealTimers();delete window.futuraNews;localStorage.clear();});
test('startup is silent and only new headlines request voice',async()=>{jest.useFakeTimers();localStorage.setItem('fs-news-settings',JSON.stringify({voice:'headline'}));window.futuraNews={read:jest.fn().mockResolvedValueOnce(feed('old')).mockResolvedValue(feed('new')),speak:jest.fn(()=>new Promise(()=>{}))};render(<NewsProvider><View/></NewsProvider>);await act(async()=>{});expect(screen.getByText('old')).toBeDefined();expect(window.futuraNews.speak).not.toHaveBeenCalled();await act(async()=>jest.advanceTimersByTime(300000));expect(window.futuraNews.speak).toHaveBeenCalledWith('new','dalia');act(()=>window.dispatchEvent(new Event('futura-priority-audio')));expect(screen.getByText('speaking')).toBeDefined();await act(async()=>jest.advanceTimersByTime(300000));expect(window.futuraNews.speak).toHaveBeenCalledTimes(1);});
test('a priority event discards native speech still being generated',async()=>{let resolve;window.futuraNews={read:jest.fn().mockResolvedValue([]),speak:jest.fn(()=>new Promise(r=>{resolve=r;}))};render(<NewsProvider><View/></NewsProvider>);await act(async()=>{});fireEvent.click(screen.getByText('Speak'));expect(screen.getByText('speaking')).toBeDefined();act(()=>window.dispatchEvent(new Event('futura-priority-audio')));await act(async()=>resolve(new Uint8Array([1,2])));expect(screen.getByText('speaking')).toBeDefined();});

test('a transient empty refresh retains the last headlines',async()=>{
 jest.useFakeTimers();window.futuraNews={read:jest.fn().mockResolvedValueOnce(feed('retained')).mockResolvedValue([{id:'crypto',name:'CriptoNoticias',error:'offline'}])};
 render(<NewsProvider><View/></NewsProvider>);await act(async()=>{});
 await act(async()=>jest.advanceTimersByTime(300000));expect(screen.getByText('retained')).toBeDefined();
});

test('read all translates English first and waits six seconds between complete stories',async()=>{
 jest.useFakeTimers();
 let news;function All(){news=useNews();return null;}
 const played=[];window.AudioContext=class{constructor(){this.destination={};}resume(){return Promise.resolve();}decodeAudioData(){return Promise.resolve({});}createGain(){return {gain:{},connect(){},disconnect(){}};}createBufferSource(){const source={connect(){},disconnect(){},start(){played.push(source);},stop(){source.onended?.();}};return source;}};
 window.futuraNews={read:jest.fn().mockResolvedValue([{...feed('second')[0],language:'es'}, {id:'fed',name:'Fed',language:'en',url:'https://www.federalreserve.gov/feed',xml:'<rss><channel><item><title>First headline</title><link>https://www.federalreserve.gov/first</link></item></channel></rss>'}]),translate:jest.fn().mockResolvedValue('Primer titular'),speak:jest.fn().mockResolvedValue(new Uint8Array([1]))};
 render(<NewsProvider><All/></NewsProvider>);await act(async()=>{});
 await act(async()=>{void news.speakAll(news.items.find(x=>x.language==='en'),'headline');});
 expect(window.futuraNews.translate).toHaveBeenCalledWith('First headline','en');expect(window.futuraNews.speak).toHaveBeenCalledWith('Primer titular','dalia');
 await act(async()=>played[0].onended());expect(window.futuraNews.speak).toHaveBeenCalledTimes(1);await act(async()=>jest.advanceTimersByTime(5999));expect(window.futuraNews.speak).toHaveBeenCalledTimes(1);await act(async()=>jest.advanceTimersByTime(1));expect(window.futuraNews.speak).toHaveBeenLastCalledWith('second','dalia');
 await act(async()=>played[1].onended());expect(news.speaking).toBe(false);delete window.AudioContext;
});

test.each(['stop','mode'])('cancels the six second wait on %s',async action=>{
 jest.useFakeTimers();let news;function Probe(){news=useNews();return null;}const played=[];
 window.AudioContext=class{constructor(){this.destination={};}resume(){return Promise.resolve();}decodeAudioData(){return Promise.resolve({});}createGain(){return {gain:{},connect(){},disconnect(){}};}createBufferSource(){const source={connect(){},disconnect(){},start(){played.push(source);},stop(){source.onended?.();}};return source;}};
 window.futuraNews={read:jest.fn().mockResolvedValue([{...feed('one')[0],xml:feed('one')[0].xml.replace('</channel>','<item><title>two</title><link>https://www.criptonoticias.com/two</link></item></channel>')}]),speak:jest.fn().mockResolvedValue(new Uint8Array([1]))};
 render(<NewsProvider><Probe/></NewsProvider>);await act(async()=>{});await act(async()=>{void news.speakAll(news.items[0],'headline');});await act(async()=>played[0].onended());
 act(()=>action==='stop'?news.stop():news.setSettings({...news.settings,voice:'read'}));await act(async()=>jest.advanceTimersByTime(7000));expect(window.futuraNews.speak).toHaveBeenCalledTimes(1);expect(news.speaking).toBe(false);delete window.AudioContext;
});
test('chunks of the same article continue immediately without an inter-article pause',async()=>{
 jest.useFakeTimers();let news;function Probe(){news=useNews();return null;}const played=[];
 window.AudioContext=class{constructor(){this.destination={};}resume(){return Promise.resolve();}decodeAudioData(){return Promise.resolve({});}createGain(){return {gain:{},connect(){},disconnect(){}};}createBufferSource(){const source={connect(){},disconnect(){},start(){played.push(source);},stop(){source.onended?.();}};return source;}};
 window.futuraNews={read:jest.fn().mockResolvedValue([]),speak:jest.fn().mockResolvedValue(new Uint8Array([1]))};render(<NewsProvider><Probe/></NewsProvider>);await act(async()=>{});
 await act(async()=>{void news.speak({title:'Título',summary:'palabra '.repeat(500)},'read');});expect(played).toHaveLength(1);await act(async()=>played[0].onended());expect(played).toHaveLength(2);act(()=>news.stop());delete window.AudioContext;
});

test('read all continues across Binance announcements even when RSS feeds are empty',async()=>{
 jest.useFakeTimers();let news;function Probe(){news=useNews();return null;}const played=[];
 window.AudioContext=class{constructor(){this.destination={};}resume(){return Promise.resolve();}decodeAudioData(){return Promise.resolve({});}createGain(){return {gain:{},connect(){},disconnect(){}};}createBufferSource(){const source={connect(){},disconnect(){},start(){played.push(source);},stop(){source.onended?.();}};return source;}};
 window.futuraNews={read:jest.fn().mockResolvedValue([]),speak:jest.fn().mockResolvedValue(new Uint8Array([1]))};render(<NewsProvider><Probe/></NewsProvider>);await act(async()=>{});
 const rows=[{id:'one',title:'Primer anuncio',language:'es',announcement:true},{id:'two',title:'Segundo anuncio',language:'es',announcement:true}];
 await act(async()=>{void news.speakAll(rows[0],'headline',rows);});expect(window.futuraNews.speak).toHaveBeenLastCalledWith('Primer anuncio','dalia');
 await act(async()=>played[0].onended());await act(async()=>jest.advanceTimersByTime(6000));expect(window.futuraNews.speak).toHaveBeenLastCalledWith('Segundo anuncio','dalia');
 await act(async()=>played[1].onended());expect(news.speaking).toBe(false);delete window.AudioContext;
});
