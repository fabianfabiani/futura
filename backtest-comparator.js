const {validateConfig}=require('./backtest-engine');
const {validateSearch,searchRobust,qualifies,score,splitPeriods}=require('./backtest-search');
const {validateFilters}=require('./backtest-indicators');
const STRATEGIES=['VOLATILITY_REVERSAL','VOLATILITY_CONTINUATION','INDICATORS_EMA_CROSS'];
function validateComparison(input){
 const base=validateConfig(input?.config);
 if(base.signalMode!=='DIRECTIONAL_WINDOW')throw Error('El comparador requiere variación por ventana y dirección LONG/SHORT.');
 const maxDrawdown=Number(input?.maxDrawdown);
 if(!Number.isFinite(maxDrawdown)||maxDrawdown<=0||maxDrawdown>=100)throw Error('Caída máxima del comparador: mayor que 0 y menor que 100%.');
 if(!Array.isArray(input.variants)||input.variants.length<2||input.variants.length>302)throw Error('Seleccioná al menos dos variantes (máximo 202).');
 const seen=new Set();
 const variants=input.variants.map((v,i)=>{
  if(!STRATEGIES.includes(v.entryStrategy))throw Error('Estrategia de comparación inválida.');
  const filters=validateFilters({signalMode:'DIRECTIONAL_WINDOW',technicalFilters:v.filters||{version:1,timeframe:1}});
  const effective=Object.fromEntries(Object.entries(filters).filter(([k,x])=>k==='version'||k==='timeframe'||x?.enabled));
  if(!Object.values(effective).some(x=>x?.enabled)){delete effective.timeframe;}
  const key=JSON.stringify([v.entryStrategy,effective]);if(seen.has(key))throw Error('Hay variantes equivalentes repetidas.');seen.add(key);
  const config=validateConfig({...base,entryStrategy:v.entryStrategy,strategyVersion:1,technicalFilters:filters});
  const search=validateSearch(config,{...input.search,maxCandidates:v.maxCandidates??input.search?.maxCandidates??1024});
  return {id:String(i+1),name:String(v.name||v.entryStrategy).slice(0,160),presetId:typeof v.presetId==='string'?v.presetId:null,config,search};
 });
 return {base,maxDrawdown,variants};
}
async function compareStrategies(rows,funding,input,report=()=>{},hooks={}){
 const {base,maxDrawdown,variants}=validateComparison(input);
 const passes=s=>qualifies(s)&&s.drawdown<=maxDrawdown;
 const comparison={version:1,status:'RUNNING',maxDrawdown,periods:splitPeriods(base),planned:variants.reduce((n,v)=>n+Math.min(v.search.maxCandidates,v.search.combinations),0),tested:0,completed:0,total:variants.length,ranking:[],selectedVariantId:null,passed:false,holdoutUsedForSelection:false,objective:'Retorno mínimo OHLC/OLHC menos 0,5 × caída máxima, ordenado por validación. Prueba final solo del candidato congelado.'};
 const envelope=()=>({kind:'STRATEGY_COMPARISON',config:base,createdAt:Date.now(),runs:[],comparison:JSON.parse(JSON.stringify(comparison))});
 let winner=null;
 for(const v of variants){
  report(`Variante ${comparison.completed+1}/${variants.length} · ${v.name}`,{phase:'Evaluación de combinaciones',determinate:false,variant:comparison.completed+1,variants:variants.length,name:v.name,completedVariants:comparison.completed});
  const prepared=await searchRobust(rows,funding,v.config,v.search,(message,progress)=>report(`Variante ${comparison.completed+1}/${variants.length} · ${v.name} · ${message}`,{...progress,variant:comparison.completed+1,variants:variants.length,name:v.name,completedVariants:comparison.completed}),{...hooks,qualifies:passes,prepareOnly:true});
  const p=prepared;
  const reasons=[];
  if(!p.selected.validationPassed)reasons.push('No pasó ajuste/validación, rentabilidad, margen o límite de caída.');
  if(!p.neighbors.length||p.neighborPassed/p.neighbors.length<.6)reasons.push('Menos de 60% de vecinos válidos aprobados.');
  if(!passes(p.stress))reasons.push('No pasó costos duplicados o su caída máxima.');
  comparison.ranking.push({id:v.id,name:v.name,presetId:v.presetId,filters:v.config.technicalFilters,limit:v.search.maxCandidates,generated:p.generated,tested:p.tested,config:p.selected.config,train:p.selected.train,validation:p.selected.validation,stress:p.stress,neighbors:p.neighbors,neighborPassed:p.neighborPassed,eligible:p.eligible,reasons,score:score(p.selected.validation)});
  comparison.tested+=p.tested;comparison.completed++;
  if(p.eligible&&(!winner||score(p.selected.validation)>score(winner.prepared.selected.validation)))winner={variant:v,prepared:p};
  hooks.checkpoint?.(envelope());
 }
 comparison.ranking.sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||Number(a.id)-Number(b.id));
 comparison.status='COMPLETE';
 if(!winner){comparison.reason='Ninguna variante superó validación, sensibilidad, costos y límite de caída. No se abrió la prueba final.';return envelope();}
 comparison.selectedVariantId=winner.variant.id;
 report('Candidato principal congelado. Evaluando su única prueba final reservada…',{phase:'Prueba final',determinate:false,variants:variants.length,completedVariants:comparison.completed,name:winner.variant.name});
 comparison.test=await winner.prepared.evaluate(winner.prepared.selected.config,'test');
 comparison.passed=passes(comparison.test);
 comparison.reason=comparison.passed?'Candidato superó los controles exploratorios; no garantiza rentabilidad.':'El candidato congelado no superó la prueba final. No se prueban alternativas para buscar otro ganador.';
 const detail=await winner.prepared.detail();
 return {...detail,kind:'STRATEGY_COMPARISON',comparison,createdAt:Date.now()};
}
module.exports={validateComparison,compareStrategies};
