const {test}=require('node:test'),assert=require('node:assert/strict');
const {createNewsService,allowedLink}=require('./news-service');
test('news deduplicates concurrent reads, caches and isolates source failure',async()=>{let calls=0;const api=createNewsService(async url=>{calls++;if(url.includes('federalreserve'))throw Error('offline');return new Response('<rss/>');});const [a,b]=await Promise.all([api.read(),api.read()]);assert.deepEqual(a,b);assert.equal(calls,2);assert.equal(a[0].xml,'<rss/>');assert.match(a[1].error,/offline/);await api.read();assert.equal(calls,2);});
test('news rejects arbitrary links and overlong speech before starting a process',async()=>{assert.equal(allowedLink('https://www.criptonoticias.com/news/'),true);for(const url of ['file:///secret','https://evil.com','https://www.criptonoticias.com.evil.org','https://user@www.criptonoticias.com/'])assert.equal(allowedLink(url),false);await assert.rejects(createNewsService().synthesize('a'.repeat(2001)),/inválido/);});
test('news limits feed sizes',async()=>{const api=createNewsService(async()=>new Response('x'.repeat(1000001)));assert.match((await api.read())[0].error,/grande/);});

test('article reader only fetches approved public HTML and limits response size',async()=>{
 let calls=0;const api=createNewsService(async(url,options)=>{calls++;assert.equal(options.redirect,'error');return new Response('<article>Text</article>',{headers:{'content-type':'text/html'}});});
 await assert.rejects(api.article('https://evil.com/test'),/autorizado/);assert.equal(calls,0);
 assert.match(await api.article('https://www.criptonoticias.com/test'),/article/);assert.equal(calls,1);
 await assert.rejects(createNewsService(async()=>new Response('x'.repeat(2000001),{headers:{'content-type':'text/html'}})).article('https://www.federalreserve.gov/test'),/grande/);
 await assert.rejects(createNewsService(async()=>new Response('{}',{headers:{'content-type':'application/json'}})).article('https://www.federalreserve.gov/test'),/Formato/);
});
const {Readable}=require('node:stream');
test('Dalia uses selected voice and pace, escapes text, closes resources and returns audio',async()=>{
 let closed=0;const tts={setMetadata:async(name,format)=>{assert.equal(name,'es-MX-DaliaNeural');assert.match(format,/mp3/);},toStream:(text,options)=>{assert.equal(text,'A &amp; B &lt;test&gt;');assert.equal(options.rate,.9);return {audioStream:Readable.from([Buffer.from([1,2,3])])};},close:()=>closed++};
 assert.deepEqual(Array.from(await createNewsService(fetch,()=>tts).synthesize('A & B <test>','dalia')),[1,2,3]);assert.equal(closed,1);
 await assert.rejects(createNewsService(fetch,()=>tts).synthesize('test','other'),/Voz/);
});
test('Dalia failures release lock and return actionable error instead of claiming speech',async()=>{
 let closed=0;const api=createNewsService(fetch,()=>({setMetadata:async()=>{throw Error('offline')},close:()=>closed++}));
 await assert.rejects(api.synthesize('test'),/Internet/);await assert.rejects(api.synthesize('test'),/Internet/);assert.equal(closed,2);
});
test('Dalia alert phonemes are packaged local PCM audio, including close notification',()=>{
 const fs=require('node:fs');for(const token of [...'abcdefghijklmnopqrstuvwxyz0123456789','long','short','usdt','closed']){const b=fs.readFileSync('src/public/sounds/dalia/'+token+'.wav');assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WAVE');assert.ok(b.length>1000);}
});

test('English news is translated to Spanish once and failures never return English as fallback',async()=>{
 const calls=[];const service=createNewsService(undefined,undefined,async(text,opts)=>{calls.push({text,opts});if(text==='fail')throw Error('offline');return {text:'Titular traducido'};});
 assert.equal(await service.translate('Headline','en'),'Titular traducido');assert.equal(await service.translate('Headline','en'),'Titular traducido');assert.equal(calls.length,1);assert.equal(calls[0].opts.to,'es');
 assert.equal(await service.translate('Noticia española','es'),'Noticia española');await assert.rejects(service.translate('fail','en'),/No se pudo traducir/);assert.equal(await service.translate('Other','en'),'Titular traducido');
});
