const {sizeBudget,assessEntry}=require('./demo-risk');
const {buildDcaPlan,addDcaCosts}=require('./dca-plan');
const {buildProtection}=require('./demo-protection');
const S=10n**36n;
const n=v=>{if(!/^\d+(\.\d{1,36})?$/.test(String(v)))throw Error('Datos de apalancamiento inválidos.');const [a,b='']=String(v).split('.');return BigInt(a)*S+BigInt(b.padEnd(36,'0'));};
const text=v=>`${v/S}.${String(v%S).padStart(36,'0')}`.replace(/\.?0+$/,'')||'0';
function bracketsFor(response,symbol){
 const rows=(Array.isArray(response)?response:[response]).filter(r=>r?.symbol===symbol);
 if(rows.length!==1||!rows[0].brackets?.length)throw Error('No se pudieron verificar los límites de apalancamiento del par.');
 let floor=0n,previous=Infinity;
 for(const b of rows[0].brackets){const lower=n(b.notionalFloor),upper=n(b.notionalCap);
  if(lower!==floor||upper<=lower||!Number.isSafeInteger(b.initialLeverage)||b.initialLeverage<1||b.initialLeverage>previous)throw Error('Tramos de apalancamiento inválidos.');floor=upper;previous=b.initialLeverage;
 }
 return rows[0].brackets;
}
function limitAt(brackets,leverage){let cap=0n;for(const b of brackets)if(leverage<=b.initialLeverage)cap=n(b.notionalCap);return text(cap);}
async function readInputs(client,symbol){
 const [response,info,commission,mark,multi]=await Promise.all([client.signed('/fapi/v1/leverageBracket',{symbol}),client.exchangeInfo(),client.signed('/fapi/v1/commissionRate',{symbol}),client.markPrice(symbol),client.signed('/fapi/v1/multiAssetsMargin')]);
 const contract=info.symbols.find(c=>c.symbol===symbol&&c.status==='TRADING'&&c.contractType==='PERPETUAL'&&c.quoteAsset==='USDT');
 if(!contract)throw Error('Contrato no disponible.');
 return {brackets:bracketsFor(response,symbol),contract,commission,mark,multi};
}
// All candidates use this same immutable snapshot. No exchange writes occur here.
async function evaluate({client,inputs,account,config,side,leverage,validateQuantity,confirmedCap,entryQuantityCap}){
 const {contract,commission,multi}=inputs,symbol=contract.symbol;
 let limit=n(limitAt(inputs.brackets,leverage));
 if(!limit)throw Error(`Binance no permite ${leverage}x para ${symbol}.`);
 if(confirmedCap!==undefined&&n(confirmedCap)>0n&&n(confirmedCap)<limit)limit=n(confirmedCap);
 const mark=config.entryType==='LIMIT'?{markPrice:String(config.limitPrice)}:inputs.mark;
 const context={config:{symbol,leverage,marginType:config.marginType,maxNotionalValue:text(limit)},commission,mark,multi,limit:text(limit)};
 let budget=config.budget;
 if(config.riskUSDT!=null){
  if(config.grid||config.protection?.slEnabled===false||!n(config.protection.slPercent))throw Error('Riesgo por operación requiere SL y sin grid.');
  // Fractions of notional. Include both taker fees and a round-trip deviation allowance.
  const cost=n(config.protection.slPercent)+200n*n(commission.takerCommissionRate)+2n*n(String(config.deviation??0.25));
  const amount=n(config.riskUSDT)*100n*S/cost;
  budget={unit:'NOTIONAL',amount:text(amount)};
 }
 const total=await sizeBudget(client,account,contract,budget,undefined,context);
 let weight=S,part=S;
 if(config.grid)for(let i=0;i<config.grid.count;i++){part=part*n(config.grid.factor)/S;weight+=part;}
 const visual=config.grid?.visual;
 if(config.riskUSDT!=null){const max=total.quantity;if(!entryQuantityCap||n(entryQuantityCap)>n(max))entryQuantityCap=max;}
 const entryCap=visual?visualEntryBudget(visual,leverage,commission.takerCommissionRate):text(n(total.budgetCap)*S/weight);
 if(visual&&n(entryCap)>=n(total.budgetCap))throw Error('Distribución de importes inválida.');
 const sized=await sizeBudget(client,account,contract,{unit:'USDT',amount:entryCap},entryQuantityCap,context);
 validateQuantity(sized.quantity,contract.filters);
 const assessment=await assessEntry(client,account,contract,sized.quantity,'0',context);
 const position={symbol,quantity:side==='BUY'?sized.quantity:'-'+sized.quantity,entryPrice:mark.markPrice,updateTime:1};
 const protections=config.protection?buildProtection(position,config.protection,contract):null;
 let exposure=n(assessment.notional);
 const checkPlan=async firstNotional=>{
  const plan=buildDcaPlan({position,contract,...config.grid,firstNotional,slPrice:protections?.legs.find(l=>l.kind==='SL')?.params.triggerPrice,validateQuantity});
  if(plan.levels.some(l=>l.beforeSL===false))throw Error('El grid no cabe antes del SL según las reglas del contrato.');
  // Pending quantities at the current mark and cumulative positions at each
  // adverse fill price must both satisfy the exchange's exposure checks.
  const candidates=[n(mark.markPrice)*(n(plan.addedQuantity)+n(sized.quantity))/S,...plan.levels.map(l=>n(l.price)*n(l.cumulativeQuantity)/S)];
  for(const value of candidates)if(value>exposure)exposure=value;
  if(exposure>limit)throw Error(`Grid completo estima ${text(exposure)} USDT y supera el límite ${text(limit)} USDT a ${leverage}x.`);
  const risk=await assessEntry(client,account,contract,plan.addedQuantity,sized.quantity,context);
  const costs=addDcaCosts(plan,risk);
  if(n(costs.estimatedMargin)+2n*n(costs.estimatedFees)+n(assessment.margin)+2n*n(assessment.fee)>n(total.budgetCap))throw Error('El grid completo supera el presupuesto con comisiones.');
  return plan;
 };
 if(visual){
  await checkPlan(visual.entry);
 }else if(config.grid){
  await checkPlan(text(n(sized.quantity)*n(mark.markPrice)/S*n(config.grid.factor)/S));
  // The native ladder allocates the remaining budget after G1. Validate that
  // exact allocation too; rounding makes it differ from G1 * factor.
  const rest=await sizeBudget(client,account,contract,{unit:'USDT',amount:text(n(total.budgetCap)-n(entryCap))},undefined,context);
  let rw=0n,rp=S;for(let i=0;i<config.grid.count;i++){rw+=rp;rp=rp*n(config.grid.factor)/S;}
  await checkPlan(text(n(rest.quantity)*n(mark.markPrice)/rw));
 }
 return {leverage,limit:text(limit),exposure:text(exposure),budget:total.budgetCap,entryQuantity:sized.quantity,markPrice:mark.markPrice,entryAssessment:assessment};
}
function visualEntryBudget(visual,leverage,fee){
 const size=n(visual.entry),lev=BigInt(leverage);
 return text((size+lev-1n)/lev+2n*((size*n(fee)+S-1n)/S));
}
module.exports={visualEntryBudget,readInputs,evaluate,limitAt,bracketsFor};
