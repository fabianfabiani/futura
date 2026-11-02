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
