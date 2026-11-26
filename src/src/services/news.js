export const NEWS_DEFAULTS={enabled:true,minutes:5,speechPauseSeconds:6,sessionVoice:false,sessionMarkets:['tokyo','london','newyork'],voice:'off',voiceProfile:'dalia',volume:65,crypto:true,fed:true,binanceVisible:false,binanceVoice:false};
export function parseNews(rows){
 const result=[];
 for(const source of rows){if(!source.xml||/<!DOCTYPE|<!ENTITY/i.test(source.xml))continue;
 const doc=new DOMParser().parseFromString(source.xml,'text/xml');if(doc.querySelector('parsererror'))continue;
 const plain=value=>{const html=new DOMParser().parseFromString(value||'','text/html');html.querySelectorAll('script,style').forEach(n=>n.remove());return (html.body.textContent||'').replace(/\s+/g,' ').trim();};
 for(const item of Array.from(doc.querySelectorAll('item')).slice(0,30)){
 const link=item.querySelector('link')?.textContent?.trim();let url;try{url=new URL(link);}catch{continue;}
 if(url.protocol!=='https:'||url.username||url.password||url.hostname!==new URL(source.url).hostname)continue;
 const title=plain(item.querySelector('title')?.textContent).slice(0,300),summary=plain(item.querySelector('description')?.textContent).slice(0,1400),date=Date.parse(item.querySelector('pubDate')?.textContent);
 if(title)result.push({id:url.href,url:url.href,title,summary,source:source.name,sourceId:source.id,language:source.language,date:Number.isFinite(date)?date:0});
 }}return Array.from(new Map(result.map(x=>[x.id,x])).values()).sort((a,b)=>b.date-a.date).slice(0,40);
}

// HTML is parsed as inert data; source markup is never mounted in the interface.
export function articleText(html){
 const doc=new DOMParser().parseFromString(html,'text/html');
 doc.querySelectorAll('script,style,nav,aside,footer,header,form,iframe,.sharedaddy,.related-posts,.jeg_post_tags,.jeg_sharelist').forEach(n=>n.remove());
 const body=doc.querySelector('.content-inner,.entry-content,[itemprop="articleBody"],#article,article');
 if(!body)throw Error('La fuente no ofrece un cuerpo de artículo reconocible. Abrí el original.');
 const text=Array.from(body.querySelectorAll('p,h2,h3,li')).map(p=>(p.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');
 if(text.length<80)throw Error('El texto completo no está disponible. Abrí el original.');
 if(text.length>50000)throw Error('El artículo es demasiado largo para leerlo desde la app. Abrí el original.');
 return text;
}
export function speechChunks(text){
 const result=[];let rest=text;while(rest.length){let end=Math.min(rest.length,1700);if(end<rest.length){const space=rest.lastIndexOf(' ',end);if(space>800)end=space;}result.push(rest.slice(0,end));rest=rest.slice(end).trim();}return result;
}
