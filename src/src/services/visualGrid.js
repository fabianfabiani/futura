import {buildGridPlan} from './gridMath';
import {reviewContractGrid} from './contractRules';
const finite=v=>v!==''&&v!=null&&Number.isFinite(Number(v));
const numberText=v=>Number(v).toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:18});
const dist=(a,b)=>100*Math.abs(b-a)/a;

// At liquidation the maintenance bracket must contain the notional at
// that very price. Hold other contracts' marks constant in a CROSS scenario.
export function liquidation({side,quantity,cost,collateral,brackets}){
  if(!(quantity>0&&cost>0&&finite(collateral)&&brackets?.length))return null;
  const dir=side==='LONG'?1:-1;
  for(const b of brackets){
    if(![b.maintMarginRatio,b.cum,b.notionalFloor,b.notionalCap].every(finite))return null;
    const rate=Number(b.maintMarginRatio);
    if(rate<0||rate>=1||Number(b.cum)<0)return null;
    const price=(dir*cost-Number(collateral)-Number(b.cum))/(quantity*(dir-rate));
    if(price>0&&quantity*price>=Number(b.notionalFloor)&&quantity*price<=Number(b.notionalCap))return price;
  }
  return null;
}
function collateral(risk,config,margin,fees,own){
  if(config.marginType==='ISOLATED'){
    if(own&&!finite(own.isolatedWallet))return null;
    return margin+Number(own?.isolatedWallet||0);
  }
  if(!finite(risk.wallet)||!Array.isArray(risk.positions))return null;
  let balance=Number(risk.wallet)-fees;
  for(const p of risk.positions){
    if(p.symbol===config.symbol||p.marginType==='ISOLATED')continue;
    if(p.marginType!=='CROSSED'||!finite(p.unrealizedProfit)||!finite(p.maintMargin))return null;
    balance+=Number(p.unrealizedProfit)-Number(p.maintMargin);
  }
  return balance;
}
export function visualPlan(c,risk,market,edits={}){
  const side=c.side,long=side==='LONG',lev=Number(c.leverage),count=Number(c.gridOrders);
  const price=Number(c.entryType==='LIMIT'?edits[0]?.price||c.limitPrice:market);
  const fee=Number(risk?.fee);
  if(!risk?.contract||!finite(risk.fee)||fee<0||fee>=1||!finite(risk.available))return {issue:'Esperando datos del contrato'};
  if(!finite(price)||!finite(c.amount)||!Number.isInteger(lev)||lev<1||lev>125||!Number.isInteger(count)||count<1||count>(c.real?21:30)||
    !(price>0&&c.amount>0&&c.factor>=1&&c.factor<=10)||!['ISOLATED','CROSSED'].includes(c.marginType)||
    (c.unit==='PERCENT'&&c.amount>100))return {issue:'Revisá la configuración'};
  const funds=Number(risk.available);
  const total=c.unit==='PERCENT'?funds*Number(c.amount)/100/(1/lev+2*fee):Number(c.amount);
  const base=buildGridPlan({...c,entryPrice:price,entryNotional:total,leverage:lev,gridOrders:count});
  if(!base.orders.length)return {issue:'Revisá la separación y el importe'};
  const draft=base.orders.map(o=>({...o,price:edits[o.index]?.price||Number(o.price.toPrecision(14)),notional:Number(o.notional.toPrecision(14))}));
  const checked=reviewContractGrid(risk.contract,{orders:draft},side,c.entryType);
  if(!checked.rows?.length)return {issue:checked.error||'Contrato sin datos'};
  const rows=checked.rows.filter(r=>!edits[r.index]?.removed).map(r=>({...r,
    id:'G'+(r.index+1),price:Number(r.price),priceText:r.price,enabled:!edits[r.index]?.off,
    pinned:!!edits[r.index]?.price,canDrag:r.index>0||c.entryType==='LIMIT'}));
  const active=rows.filter(r=>r.enabled);
  if(!active.length)return {rows,issue:'Sin órdenes activas'};
  const first=active[0].price,last=active.at(-1).price;
  const sum=active.reduce((a,r)=>a+Number(r.notional),0);
  const qty=active.reduce((a,r)=>a+Number(r.quantity),0);
  const own=risk.positions?.find(p=>p.symbol===c.symbol);
  const compatible=!own||(own.marginType===c.marginType&&Math.sign(Number(own.quantity))===(long?1:-1)&&Number(own.entryPrice)>0);
  const oldQty=own&&compatible?Math.abs(Number(own.quantity)):0;
  const cost=sum+oldQty*Number(own?.entryPrice||0),quantity=qty+oldQty;
  const avg=quantity>0&&compatible?cost/quantity:null;
  const margin=sum/lev;
  const cash=collateral(risk,c,margin,sum*fee,own);
  const liq=avg&&liquidation({side,quantity,cost,collateral:cash,brackets:risk.brackets});
  const bad=active.find(r=>r.issues.length);
  const invalid=active.some((r,i)=>i&&(long?r.price>=active[i-1].price:r.price<=active[i-1].price));
  const crossed=active.some((r,i)=>i&&(long?r.price>=market:r.price<=market));
  const stop=c.slEnabled&&c.sl>0?first*(1+(long?-1:1)*c.sl/100):null;
  const cap=risk.brackets?.filter(b=>b.initialLeverage>=lev).at(-1)?.notionalCap;
  // Check the path too. An isolated position may reach liquidation
  // between G1 and G2 even if the final average looks acceptable.
  let exposure=0,running=oldQty,spent=0,unreachable=false;
  active.forEach((r,i)=>{
    running+=Number(r.quantity);spent+=Number(r.notional);
    exposure=Math.max(exposure,running*r.price);
    if(own||!active[i+1]||!risk.brackets?.length)return;
    const balance=collateral(risk,c,spent/lev,spent*fee,null);
    const threshold=liquidation({side,quantity:running,cost:spent,collateral:balance,brackets:risk.brackets});
    if(threshold&&(long?active[i+1].price<=threshold:active[i+1].price>=threshold))unreachable=true;
  });
  const issue=own?'Posición abierta en este par':active[0].index!==0?'Reactivá G1 o restablecé el grid':
    bad?bad.id+' · '+bad.issues[0]:invalid?'Revisá el orden de precios':crossed?'El precio cruzó una reentrada':
    stop&&(long?last<=stop:last>=stop)?'El SL debe quedar después del grid':
    margin+sum*fee*2>funds+1e-8?'Margen insuficiente':
    c.real&&(!cap||exposure>Number(cap))?'Revisá el límite de apalancamiento':
    unreachable||(liq&&(long?liq>=last:liq<=last))?'Liquidación antes de completar el grid':'';
  const payload={symbol:c.symbol,side:long?'BUY':'SELL',leverage:lev,marginType:c.marginType,revision:risk.revision,at:risk.at,
    entry:active[0].notional,levels:active.slice(1).map(r=>({price:r.priceText,quantity:r.quantity}))};
  return {rows,active,issue,avg,liq,sum,first,last,coverage:dist(first,last),recovery:avg?dist(last,avg):null,
    fromFirst:liq?dist(first,liq):null,fromLast:liq?dist(last,liq):null,loss:quantity*Math.abs(last-avg),
    payload,orders:active.map((r,i)=>({...draft[r.index],index:i,price:r.price,notional:draft[r.index].notional,quantity:r.quantity})),
    limitPrice:numberText(first)};
}
