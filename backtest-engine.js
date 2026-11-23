const {validateFilters,warmupMs,technicalMask}=require('./backtest-indicators');
const {validateStrategy,volatilitySide,EMA_CROSS}=require('./backtest-strategies');
const MINUTE=60000,DAY=86400000;
function validateConfig(input,now=Date.now()){
 const c={...input};delete c.maxHours;Object.assign(c,validateStrategy(c));const filters=validateFilters(c);if(filters!==undefined)c.technicalFilters=filters;
 if(c.entryStrategy===EMA_CROSS){c.windowMinutes=30;c.moveMin=.01;c.moveMax=200;}
 if(c.thresholdOnly!==undefined&&typeof c.thresholdOnly!=='boolean')throw Error('Modo de variación inválido.');
 if(!c||typeof c.symbol!=='string'||!/^[\p{L}\p{N}][\p{L}\p{N}]{0,35}USDT$/u.test(c.symbol))throw Error('Par USDT inválido.');
 for(const k of ['start','end']){if(typeof c[k]!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(c[k])||new Date(c[k]+'T00:00:00Z').toISOString().slice(0,10)!==c[k])throw Error('Fechas inválidas.');}
 c.startTime=Date.parse(c.start+'T00:00:00Z');c.endTime=Date.parse(c.end+'T00:00:00Z')+DAY;
 if(c.endTime>Math.floor(now/DAY)*DAY||c.startTime<c.endTime-1096*DAY||c.startTime>=c.endTime||c.startTime<Date.UTC(2020,0,1))throw Error('Elegí entre 1 y 1096 días (hasta tres años) completos anteriores a hoy (UTC), desde 2020.');
 if(c.signalMode!==undefined&&!['WINDOW_CHANGE','DIRECTIONAL_WINDOW'].includes(c.signalMode))throw Error('Modo de señal inválido.');
 if(['WINDOW_CHANGE','DIRECTIONAL_WINDOW'].includes(c.signalMode)){c.surge=1;c.moveMax=200;}
 if(c.signalMode==='DIRECTIONAL_WINDOW'){
  c.windowMinutes=Number(c.windowMinutes);
  if(!Number.isInteger(c.windowMinutes)||c.windowMinutes<1||c.windowMinutes>1440)throw Error('La ventana debe tener entre 1 y 1440 minutos enteros.');
  if(!['LONG','SHORT','BOTH'].includes(c.mode))throw Error('Dirección inválida.');
  c.fastHours=2;c.slowHours=5;
 }
 c.budgetMode=c.budgetMode??'USDT';if(!['USDT','PERCENT'].includes(c.budgetMode))throw Error('Modo de presupuesto inválido.');
 const bounds={capital:[1,1e8],budget:c.budgetMode==='PERCENT'?[.01,100]:[1,1e7],leverage:[1,50],orders:[1,12],step:[.1,20],factor:[1,3],tp:[0,100],sl:[.1,90],trailing:[0,30],callback:[.01,10],fee:[0,1],slippage:[0,2],maintenance:[.1,10],minVolume:[0,1e12],minPrice:[0,1e6],moveMin:[.01,100],moveMax:[.01,200],fastHours:[.5,24],slowHours:[1,24],surge:[.1,1000],cooldown:[0,1440]};
 const unused={...(c.mode==='FAST'?{slowHours:5}:{}),...(Number(c.orders)===1?{step:.5,factor:1}:{}),...(Number(c.trailing)===0?{callback:.02}:{})};
 for(const [k,value] of Object.entries(unused)){const [min,max]=bounds[k];if(c[k]===''||c[k]===null||!Number.isFinite(Number(c[k]))||Number(c[k])<min||Number(c[k])>max)c[k]=value;}
 for(const [k,[min,max]] of Object.entries(bounds)){if(c[k]===''||c[k]===null||!Number.isFinite(Number(c[k]))||Number(c[k])<min||Number(c[k])>max)throw Error('Valor fuera de rango: '+k);c[k]=Number(c[k]);}
 if(!Number.isInteger(c.orders)||!Number.isInteger(c.leverage)||(c.budgetMode==='USDT'&&c.budget>c.capital)||c.moveMax<c.moveMin||(c.mode!=='FAST'&&c.fastHours>=c.slowHours)||!Number.isInteger(c.fastHours*60)||(c.mode!=='FAST'&&!Number.isInteger(c.slowHours*60))||c.callback>=c.trailing&&c.trailing>0)throw Error('Revisá presupuesto, ventanas, órdenes y retroceso del trailing.');
 if(c.step*(c.orders-1)>=c.sl)throw Error('Las reentradas deben quedar antes del SL.');
 if(c.signalMode!=='DIRECTIONAL_WINDOW'&&!['FAST','SLOW','COMPARE'].includes(c.mode))throw Error('Régimen inválido.');
 return c;
}
function validateCandles(rows,start,end){
 if(!Array.isArray(rows)||!rows.length)throw Error('No hay velas para el período.');
 let previous=null;
 for(const b of rows){if(!Number.isSafeInteger(b.t)||b.t%MINUTE||![b.o,b.h,b.l,b.c,b.v].every(Number.isFinite)||b.l<=0||b.v<0||b.h<Math.max(b.o,b.c)||b.l>Math.min(b.o,b.c)||b.h<b.l)throw Error('Velas inválidas.');if(previous!==null&&b.t!==previous+MINUTE)throw Error('Hay huecos o duplicados en el histórico. No se simula atravesando datos faltantes.');previous=b.t;}
 if(rows[0].t>start||rows.at(-1).t+MINUTE<end)throw Error('El par no tiene cobertura completa, incluido el historial previo requerido para calcular señales e indicadores. Acortá el período.');
}
function signals(rows,c){
 const mask=technicalMask(rows,c),out=new Array(rows.length).fill(null),fast=c.fastHours*60,slow=c.slowHours*60;let volume=0;
 for(let i=0;i<rows.length;i++){
  volume+=rows[i].v;if(i>=1440)volume-=rows[i-1440].v;
  if(i<1440||rows[i].t<c.startTime||rows[i].t>=c.endTime)continue;
  const price=rows[i].c;
  if(c.entryStrategy===EMA_CROSS){
   const side=mask?.[i]&1?'LONG':mask?.[i]&2?'SHORT':null;
   if(side&&price>=c.minPrice&&volume>=c.minVolume&&(c.mode==='BOTH'||c.mode===side))out[i]={regime:c.mode,side,move:0,volume,trigger:'EMA_CROSS',timeframe:c.technicalFilters.timeframe};
   continue;
  }
  if(c.signalMode==='DIRECTIONAL_WINDOW'){
   const move=(price/rows[i-c.windowMinutes].c-1)*100;
   const side=volatilitySide(move,c.entryStrategy);
   if(price>=c.minPrice&&volume>=c.minVolume&&Math.abs(move)+1e-10>=c.moveMin&&(c.mode==='BOTH'||c.mode===side)&&(!mask||(mask[i]&(side==='LONG'?1:2))))out[i]={regime:c.mode,side,move,volume,windowMinutes:c.windowMinutes};
   continue;
  }
  if(c.signalMode==='WINDOW_CHANGE'){
   if(price<c.minPrice||volume<c.minVolume)continue;
   const rapid=(price/rows[i-fast].c-1)*100;
   if(rapid>=c.moveMin){out[i]={regime:'FAST',side:'SHORT',move:rapid,volume,windowHours:c.fastHours};}
   else if(c.mode!=='FAST'){
    const gradual=(price/rows[i-slow].c-1)*100;
    if(Math.abs(gradual)>=c.moveMin)out[i]={regime:'SLOW',side:gradual>0?'SHORT':'LONG',move:gradual,volume,windowHours:c.slowHours};
   }
   continue;
  }
  const move=(price/rows[i-30].c-1)*100;
  if(price<c.minPrice||volume<c.minVolume||Math.abs(move)<c.moveMin||(!c.thresholdOnly&&Math.abs(move)>c.moveMax))continue;
  const rapid=(price/rows[i-fast].c-1)*100,gradual=c.mode==='FAST'?0:(price/rows[i-slow].c-1)*100;
  if(rapid>=c.surge){if(move>0)out[i]={regime:'FAST',side:'SHORT',move,volume,surge:rapid};}
  else if(c.mode!=='FAST'&&gradual>=c.surge)out[i]={regime:'SLOW',side:move>0?'SHORT':'LONG',move,volume,surge:gradual};
 }
 return out;
}
function simulate(rows,funding,c,regime,scenario,providedSignals,options={}){
 const collect=options.collect!==false;
 const sig=providedSignals||signals(rows,c),fee=c.fee/100,slip=c.slippage/100,maintenance=c.maintenance/100;
 let cash=c.capital,position=null,pending=null,lastKey='',nextEntry=0,signalsSeen=0,skipped=0,fundIndex=0,peak=c.capital,maxDD=0,maxDDpct=0,minEquity=c.capital,fees=0,fundingTotal=0,wins=0,losses=0,grossWin=0,grossLoss=0,exhaustions=0,netSum=0,heldHours=0,worst=0,tradeCount=0,maxUsed=0,maeWorst=0,levelCounts=Array(c.orders).fill(0),dropped=0;
 const trades=[],equity=[],months={};let lastDay='';
 let rejectedDca=0;
 // Aggregate every closure, including search runs that do not retain trade rows.
 const diagnosticBucket=()=>({trades:0,wins:0,losses:0,breakeven:0,gains:0,lossAmount:0,net:0});
 const diagnostics={version:1,total:diagnosticBucket(),bySide:{LONG:diagnosticBucket(),SHORT:diagnosticBucket()},byReason:{},byLevel:{}};
 const recordDiagnostic=(bucket,net)=>{bucket.trades++;bucket.net+=net;if(net>0){bucket.wins++;bucket.gains+=net;}else if(net<0){bucket.losses++;bucket.lossAmount-=net;}else bucket.breakeven++;};
 const account=price=>{const p=position,unrealized=p?p.dir*(price-p.avg)*p.qty:0,initialMargin=p?p.qty*price/c.leverage:0,reservedMargin=p&&!p.gridCancelled?p.allocations.slice(p.fills.length).reduce((a,b)=>a+b,0)/c.leverage:0;return {wallet:cash,unrealized,equity:cash+unrealized,initialMargin,reservedMargin,available:cash+unrealized-initialMargin-reservedMargin,maintenance:p?p.qty*price*maintenance:0};};
 const markEquity=price=>cash+(position?position.dir*(price-position.avg)*position.qty:0);
 const measure=price=>{const e=markEquity(price);peak=Math.max(peak,e);minEquity=Math.min(minEquity,e);maxDD=Math.max(maxDD,peak-e);maxDDpct=Math.max(maxDDpct,peak?(peak-e)/peak*100:0);if(position){const unreal=position.dir*(price-position.avg)*position.qty;position.mae=Math.max(position.mae,-unreal);maeWorst=Math.max(maeWorst,-unreal);}};
 const exit=(price,time,reason)=>{
  if(!position)return;
  measure(price);
  if(position.trailing)position.best=position.dir>0?Math.max(position.best,price):Math.min(position.best,price);
  const p=position,riskAtExit=account(price),fill=price*(1-p.dir*slip),gross=p.dir*(fill-p.avg)*p.qty,cost=fill*p.qty*fee;cash+=gross-cost;fees+=cost;p.fees+=cost;
  const net=gross-p.fees+p.funding;netSum+=net;tradeCount++;heldHours+=(time-p.openedAt)/3600000;worst=Math.min(worst,net);if(net>0){wins++;grossWin+=net;}else if(net<0){losses++;grossLoss-=net;}
  if(reason==='CROSS_LIQUIDATION')exhaustions++;levelCounts[p.fills.length-1]++;
  for(const bucket of [diagnostics.total,diagnostics.bySide[p.dir>0?'LONG':'SHORT'],diagnostics.byReason[reason]??(diagnostics.byReason[reason]=diagnosticBucket()),diagnostics.byLevel[p.fills.length]??(diagnostics.byLevel[p.fills.length]=diagnosticBucket())])recordDiagnostic(bucket,net);
  const trade={id:tradeCount,side:p.dir>0?'LONG':'SHORT',openedAt:p.openedAt,closedAt:time,entry:p.first,average:p.avg,exit:fill,quantity:p.qty,net,gross,fees:p.fees,funding:p.funding,reason,mae:p.mae,levels:p.fills.length,fills:p.fills,signal:p.signal,trailingDetail:{activationPrice:p.activationPrice??null,activatedAt:p.activatedAt??null,bestPrice:p.best,stopPrice:p.trailing?p.best*(1-p.dir*c.callback/100):null,activationPercent:c.trailing,callbackPercent:c.callback},accountAtExit:riskAtExit};
  if(collect){if(trades.length<1500)trades.push(trade);else dropped++;}
  if(collect){const month=new Date(time).toISOString().slice(0,7);months[month]=(months[month]||0)+net;}
  position=null;nextEntry=time+c.cooldown*MINUTE;measure(fill);
 };
 const add=(price,time,index,market=false)=>{
  const p=position,fill=market?price*(1+p.dir*slip):price,notional=p.allocations[index],qty=notional/fill,cost=notional*fee;
  const projected=account(price),newInitial=(p.qty*price+qty*price)/c.leverage,remaining=p.allocations.slice(index+1).reduce((a,b)=>a+b,0)/c.leverage;
  if(projected.equity-cost+p.dir*(price-fill)*qty<newInitial+remaining-1e-8){p.gridCancelled=true;rejectedDca++;return;}
  p.avg=(p.avg*p.qty+notional)/(p.qty+qty);p.qty+=qty;p.fees+=cost;cash-=cost;fees+=cost;p.fills.push({time,price:fill,quantity:qty,level:index+1});
  if(index===0)p.first=fill;
  maxUsed=Math.max(maxUsed,p.qty*price/c.leverage);
  if(account(price).equity<=account(price).maintenance)exit(price,time,'CROSS_LIQUIDATION');
 };
 const open=(price,time,signal)=>{
  const cycleBudget=c.budgetMode==='PERCENT'?cash*c.budget/100:c.budget;
  if(!(cycleBudget>0)||cash<cycleBudget||time<nextEntry){skipped++;return;}
  const weights=Array.from({length:c.orders},(_,i)=>c.factor**i),sum=weights.reduce((a,b)=>a+b,0),cap=cycleBudget/(1/c.leverage+2*fee);
  position={dir:signal.side==='LONG'?1:-1,openedAt:time,qty:0,avg:0,first:price,fees:0,funding:0,mae:0,fills:[],signal,allocations:weights.map(w=>cap*w/sum),trailing:false,best:null};add(price,time,0,true);if(position&&!position.fills.length){position=null;skipped++;}
 };
 const levels=()=>{
  const p=position;if(!p)return [];
  const out=[{kind:'SL',price:p.avg*(1-p.dir*c.sl/100)}];
  if(c.tp>0)out.push({kind:'TP',price:p.avg*(1+p.dir*c.tp/100)});
  if(p.trailing)out.push({kind:'TRAIL',price:p.best*(1-p.dir*c.callback/100)});
  else if(c.trailing>0)out.push({kind:'ACTIVATE',price:p.avg*(1+p.dir*c.trailing/100)});
  // CROSS wallet includes realized PnL, fees and funding. Initial/reserved
  // margin constrains new orders; it is not subtracted again from collateral.
  const collateral=cash;
  const liquidation=(p.dir*p.avg*p.qty-collateral)/(p.qty*(p.dir-maintenance));
  if(liquidation>0)out.push({kind:'CROSS_LIQUIDATION',price:liquidation});
  if(!p.gridCancelled&&p.fills.length<c.orders){const i=p.fills.length;out.push({kind:'GRID',index:i,price:p.first*(1-p.dir*c.step*i/100)});}
  return out;
 };
 const act=(event,price,time)=>{
  if(event.kind==='ACTIVATE'){position.trailing=true;position.best=price;position.activationPrice=price;position.activatedAt=time;}
  else if(event.kind==='GRID')add(price,time,event.index);
  else exit(price,time,event.kind);
 };
 const gap= (price,time)=>{
  // At a gap, protective exits take priority; adverse stop fills use the open.
  for(let guard=0;position&&guard<20;guard++){
   const p=position;if(account(price).equity<=account(price).maintenance){exit(price,time,'CROSS_LIQUIDATION');break;}const events=levels();const stop=events.find(e=>['CROSS_LIQUIDATION','SL','TRAIL'].includes(e.kind)&&p.dir*(price-e.price)<=0);
   if(stop){exit(price,time,stop.kind);break;}
   const tp=events.find(e=>e.kind==='TP'&&p.dir*(price-e.price)>=0);if(tp){exit(tp.price,time,'TP');break;}
   const grid=events.find(e=>e.kind==='GRID'&&p.dir*(price-e.price)<=0);if(grid){add(grid.price,time,grid.index);continue;}
   if(c.trailing>0&&!p.trailing&&p.dir*(price/p.avg-1)*100>=c.trailing){p.trailing=true;p.best=price;p.activationPrice=p.avg*(1+p.dir*c.trailing/100);p.activatedAt=time;}
   if(p.trailing)p.best=p.dir>0?Math.max(p.best,price):Math.min(p.best,price);
   break;
  }
 };
 const segment=(from,to,time)=>{
  let at=from;
  for(let guard=0;position&&guard<40;guard++){
   const p=position,up=to>at;if(to===at)break;
   const events=levels().filter(e=>up?e.price>at&&e.price<=to:e.price<at&&e.price>=to).sort((a,b)=>Math.abs(a.price-at)-Math.abs(b.price-at)||({CROSS_LIQUIDATION:0,SL:1,TRAIL:2,TP:3,ACTIVATE:4,GRID:5}[a.kind]-{CROSS_LIQUIDATION:0,SL:1,TRAIL:2,TP:3,ACTIVATE:4,GRID:5}[b.kind]));
   const e=events[0];if(!e)break;measure(e.price);at=e.price;act(e,e.price,time);
  }
  if(position&&position.trailing)position.best=position.dir>0?Math.max(position.best,to):Math.min(position.best,to);
  measure(to);
 };
 for(let i=0;i<rows.length;i++){
  const b=rows[i];if(b.t<c.startTime)continue;if(b.t>=c.endTime)break;
  if(pending){open(b.o,b.t,pending);pending=null;}
  while(fundIndex<funding.length&&funding[fundIndex].time<=b.t){const f=funding[fundIndex++];if(position&&f.time>position.openedAt){const payment=-position.dir*position.qty*b.o*f.rate;position.funding+=payment;cash+=payment;fundingTotal+=payment;}}
  gap(b.o,b.t);measure(b.o);
  if(position){const path=scenario==='OHLC'?[b.o,b.h,b.l,b.c]:[b.o,b.l,b.h,b.c];
  for(let j=1;j<4;j++)segment(path[j-1],path[j],b.t+j*15000);}
  const signal=sig[i]?.regime===regime?sig[i]:null,key=signal?signal.regime+signal.side:'';
  if(key&&key!==lastKey){signalsSeen++;if(!position&&b.t+MINUTE<c.endTime)pending=signal;else skipped++;}lastKey=key;
  if(collect){const day=Math.floor(b.t/DAY);if(day!==lastDay){equity.push({time:b.t/1000,value:markEquity(b.c)});lastDay=day;}}
 }
 let last;for(let i=rows.length-1;i>=0;i--){if(rows[i].t<c.endTime){last=rows[i];break;}}const ending=account(last?.c||0),openPosition=position?{id:'open',status:'OPEN',reason:'OPEN_END',side:position.dir>0?'LONG':'SHORT',openedAt:position.openedAt,closedAt:null,valuationAt:last.t+MINUTE-1,valuationPrice:last.c,entry:position.first,average:position.avg,exit:null,quantity:position.qty,net:null,unrealizedPnl:ending.unrealized,fees:position.fees,funding:position.funding,netContribution:ending.unrealized-position.fees+position.funding,mae:position.mae,levels:position.fills.length,fills:position.fills,signal:position.signal,trailingDetail:{activationPrice:position.activationPrice??null,activatedAt:position.activatedAt??null,bestPrice:position.best,stopPrice:position.trailing?position.best*(1-position.dir*c.callback/100):null,activationPercent:c.trailing,callbackPercent:c.callback},accountAtValuation:ending}:null;
 if(collect)equity.push({time:(c.endTime-1)/1000,value:ending.equity});
 return {regime,scenario,openPosition,metrics:{net:netSum,totalNet:ending.equity-c.capital,finalWallet:cash,finalCapital:ending.equity,unrealizedPnl:ending.unrealized,openPositions:openPosition?1:0,returnPercent:(ending.equity/c.capital-1)*100,trades:tradeCount,wins,losses,winRate:tradeCount?wins/tradeCount*100:null,profitFactor:grossLoss?grossWin/grossLoss:null,maxDrawdown:maxDD,maxDrawdownPercent:maxDDpct,minEquity,worstTrade:worst,meanHours:tradeCount?heldHours/tradeCount:0,fees,funding:fundingTotal,maxMarginUsed:maxUsed,worstFloatingLoss:maeWorst,worstFloatingLossPercent:maeWorst/c.capital*100,marginExhaustions:exhaustions,rejectedDca,signals:signalsSeen,skipped,levelCounts,diagnostics},equity,months,trades,dropped};
}
function runBacktest(rows,funding,input,now=Date.now()){
 const c=validateConfig(input,now);validateCandles(rows,c.startTime-warmupMs(c),c.endTime);
 const signal=signals(rows,c),regimes=c.mode==='COMPARE'?['FAST','SLOW']:[c.mode];
 const runs=regimes.flatMap(regime=>['OHLC','OLHC'].map(scenario=>simulate(rows,funding,c,regime,scenario,signal)));
 const candles=[];let hour;
 for(const b of rows){if(b.t<c.startTime||b.t>=c.endTime)continue;const t=Math.floor(b.t/3600000)*3600;if(!hour||hour.time!==t){hour={time:t,open:b.o,high:b.h,low:b.l,close:b.c};candles.push(hour);}else{hour.high=Math.max(hour.high,b.h);hour.low=Math.min(hour.low,b.l);hour.close=b.c;}}
 return {engineVersion:3,riskModel:'CROSS_ACCOUNT_V1',config:c,runs,candles,createdAt:now,limitations:['Sin cierre por duración: al final del histórico, las posiciones abiertas se valoran sin inventar una ejecución ni comisión de salida.','Velas de 1 minuto: OHLC y OLHC son dos escenarios ilustrativos, no límites garantizados.','Ejecución teórica: sin cola, llenados parciales ni reglas históricas de cantidad/precio.','CROSS de una cuenta con una sola posición: todo el capital respalda pérdidas. Presupuesto asigna el grid; margen inicial y reserva restringen reentradas. Mantenimiento fijo, sin escalas históricas, Mark Price, otras posiciones ni cargos reales de liquidación. No reproduce una liquidación exacta de Binance.','Funding histórico aplicado con precio de apertura de minuto como aproximación al nocional.','No es optimización ni validación fuera de muestra. No habilita órdenes reales.']};
}
module.exports={validateConfig,validateCandles,signals,simulate,runBacktest,MINUTE,DAY};
