export const NEWS_DEFAULTS={enabled:true,minutes:5,voice:'off',volume:65,crypto:true,fed:true};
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
