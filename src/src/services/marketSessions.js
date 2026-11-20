// Cash-equity regular sessions, not FX sessions or Binance trading hours.
const ZONE='America/Argentina/Buenos_Aires';
const markets=[
 {id:'tokyo',name:'Tokio · TSE',zone:'Asia/Tokyo',segments:[[540,690],[750,930]],from:'2026-01-01',until:'2027-12-31',url:'https://www.jpx.co.jp/english/corporate/about-jpx/calendar/',holidays:{2026:'01-01 01-02 01-03 01-12 02-11 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-20 08-11 09-21 09-22 09-23 10-12 11-03 11-23 12-31',2027:'01-01 01-02 01-03 01-11 02-11 02-23 03-21 03-22 04-29 05-03 05-04 05-05 07-19 08-11 09-20 09-23 10-11 11-03 11-23 12-31'}},
 {id:'london',name:'Londres · LSE',zone:'Europe/London',segments:[[480,720],[722,990]],from:'2026-08-31',until:'2027-12-31',url:'https://www.londonstockexchange.com/en/resources/markets-products/business-days',holidays:{2026:'08-31 12-25 12-28',2027:'01-01 03-26 03-29 05-03 05-31 08-30 12-27 12-28'},early:{'2026-12-24':750,'2026-12-31':750,'2027-12-24':750,'2027-12-31':750}},
 {id:'newyork',name:'Nueva York · NYSE',zone:'America/New_York',segments:[[570,960]],from:'2026-01-01',until:'2027-12-31',url:'https://www.nyse.com/markets/hours-calendars',holidays:{2026:'01-01 01-19 02-16 04-03 05-25 06-19 07-03 09-07 11-26 12-25',2027:'01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24'},early:{'2026-11-27':780,'2026-12-24':780,'2027-11-26':780}}
];
const formats=new Map();
function parts(time,zone=ZONE){if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));const p=Object.fromEntries(formats.get(zone).formatToParts(time).map(p=>[p.type,p.value]));return {date:p.year+'-'+p.month+'-'+p.day,year:p.year,minute:Number(p.hour)*60+Number(p.minute)};}
function status(m,time){const p=parts(time,m.zone),day=new Date(p.date+'T12:00:00Z').getUTCDay();if(p.date<m.from||p.date>m.until)return {open:false,verified:false,reason:'Calendario sin verificar',date:p.date};const holiday=(m.holidays[p.year]||'').split(' ').includes(p.date.slice(5));const segments=(m.id==='london'&&m.early?.[p.date]?[[480,m.early[p.date]]]:m.segments).map(([a,b])=>[a,Math.min(b,m.early?.[p.date]??b)]).filter(([a,b])=>b>a);const open=day!==0&&day!==6&&!holiday&&segments.some(([a,b])=>p.minute>=a&&p.minute<b);return {open,verified:true,date:p.date,reason:holiday?'Feriado':day===0||day===6?'Fin de semana':open?'Abierta':'Cerrada / pausa'};}
function sessionContext(time){return markets.map(m=>({id:m.id,name:m.name,...status(m,time)}));}
function localTime(date,minute,zone){const target=Date.parse(date+'T00:00:00Z')+minute*60000;let guess=target;for(let i=0;i<3;i++){const p=parts(guess,zone);guess+=target-(Date.parse(p.date+'T00:00:00Z')+p.minute*60000);}return guess;}
const dayCache=new Map();
function timeline(time){const p=parts(time),start=Date.parse(p.date+'T00:00:00-03:00');return {start,now:time,rows:markets.map(m=>{
 const key=m.id+':'+p.date;let spans=dayCache.get(key);
 if(!spans){spans=[];let begin=null;for(let i=0;i<=1440;i++){const open=i<1440&&status(m,start+i*60000).open;if(open&&begin==null)begin=i;if(!open&&begin!=null){spans.push([begin,i]);begin=null;}}if(dayCache.size>=6)dayCache.clear();dayCache.set(key,spans);}
 const current=status(m,time),candidates=[];
 if(current.verified)for(let day=0;day<9;day++){const date=parts(time+day*86400000,m.zone).date;for(const minute of new Set([...m.segments.flat(),m.early?.[date]].filter(Number.isFinite))){const at=localTime(date,minute,m.zone);if(at>time&&status(m,at).verified&&status(m,at).open!==status(m,at-60000).open)candidates.push(at);}}
 return {...m,...current,spans,next:candidates.length?Math.min(...candidates):null};})};}
module.exports={ZONE,markets,parts,status,sessionContext,timeline};
