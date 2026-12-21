import React,{createContext,useContext,useState,useEffect,useCallback} from 'react';
import {Box,Button,Radio,TextField,FormControlLabel} from '@mui/material';
import {visualPlan} from '../services/visualGrid';

export const VisualContext=createContext(null);
const pink='#ff65b3';
function goalFor(side){
  try{return localStorage.getItem('fs-grid-goal-'+side)|| (side==='SHORT'?'200':'50');}catch{return side==='SHORT'?'200':'50';}
}
export function VisualProvider({children,symbol,real,market,trading,connected}){
  const [session,setSession]=useState(null),[risk,setRisk]=useState(null),[fault,setFault]=useState('');
  const [frozen,freeze]=useState(null);
  const [side,setSide]=useState('SHORT'),[goals,setGoals]=useState(()=>({SHORT:goalFor('SHORT'),LONG:goalFor('LONG')}));
  const goal=goals[side];
  const active=!!session&&session.symbol===symbol&&session.real===real;
  const exit=useCallback(()=>{setSession(null);freeze(null);setRisk(null);setFault('');},[]);
  useEffect(()=>{exit();},[symbol,real,exit]);
  useEffect(()=>{
    if(!real||!active)return;
    let live=true,timer,revision;
    async function refresh(){
      try{
        const response=await window.binanceDemo.simulationRisk({symbol});
        if(!live)return;
        if(!response?.ok||response.data?.symbol!==symbol)throw Error(response?.error||'Riesgo no disponible');
        if(revision!==undefined&&revision!==response.data.revision){exit();return;}
        revision=response.data.revision;setRisk(response.data);setFault('');
      }catch(e){if(live)setFault(e.message);}
      if(live)timer=setTimeout(refresh,15000);
    }
    refresh();
    return ()=>{live=false;clearTimeout(timer);};
  },[symbol,real,active,exit]);
  const start=config=>setSession({symbol,real,config,edits:{}});
  const edit=(index,patch)=>setSession(old=>old?{...old,edits:{...old.edits,[index]:{...old.edits[index],...patch}}}:null);
  const setConfig=useCallback(config=>setSession(old=>{
    if(!old)return null;
    const resetEntry=config.entryType!==old.config.entryType||config.limitPrice!==old.config.limitPrice;
    const edits={...old.edits};
    if(resetEntry)delete edits[0];
    return {...old,config,edits};
  }),[]);
  const sim=!real&&active?{available:trading.availableSimulationMargin,fee:trading.settings.simulationFeePercent/100,
    contract:trading.simulationContract,positions:trading.positions,wallet:trading.simulationBalance}:null;
  let plan;
  if(active){
    plan=visualPlan({...session.config,symbol,side,real},real?risk:sim,market,session.edits);
    const stale=real&&risk&&Date.now()-risk.at>30000;
    if(fault||stale||!connected||!(Number(market)>0)){
      plan.issue=fault||'Esperando datos recientes';
      plan.liq=plan.fromFirst=plan.fromLast=null;
    }
  }
  if(active&&frozen)plan=frozen;
  const direction=v=>{setSide(v);if(active&&side!==v)setSession(old=>({...old,edits:{}}));};
  const target=value=>{
    setGoals(old=>({...old,[side]:value}));
    if(Number(value)>0&&Number.isFinite(Number(value)))try{localStorage.setItem('fs-grid-goal-'+side,value);}catch{}
  };
  return <VisualContext.Provider value={{active,start,exit,freeze,locked:!!frozen,edit,setConfig,side,direction,goal,target,plan,symbol,real,config:session?.config}}>
    {children}
  </VisualContext.Provider>;
}

export function useVisualTicket(config,grid,busy){
  const ctx=useContext(VisualContext);
  const {active,exit,setConfig}=ctx||{};
  const key=JSON.stringify(config);
  useEffect(()=>{
    if(!active||busy)return;
    if(!grid)exit();else setConfig(JSON.parse(key));
  },[active,key,grid,exit,setConfig,busy]);
  const matches=active&&grid&&JSON.stringify(ctx.config)===key;
  const allowed=side=>!active||!!(matches&&ctx.side===side&&ctx.plan?.payload&&!ctx.plan.issue);
  const label=side=>active&&ctx.side===side?side+(ctx.real?' REAL':' SIM'):side;
  return {active,allowed,label,plan:ctx?.plan,exit,freeze:ctx?.freeze,controls:ctx&&<SimulationControls ctx={ctx} busy={busy} config={config}/>};
}
function SimulationControls({ctx,busy,config}){
 const {active,side,goal,direction,start,exit,target}=ctx;
 return <Box sx={{display:'contents',alignItems:'center',
   '& .MuiButton-root':{minWidth:0,fontSize:10,py:.4},'& .MuiFormControlLabel-label':{fontSize:10}}}>
   <TextField label="Objetivo holgura %" size="small" value={goal} disabled={busy} error={!(Number(goal)>0)} inputProps={{inputMode:'decimal'}} onChange={e=>target(e.target.value.replace(',','.'))}/>
   <Box role="radiogroup"  aria-label="Dirección simulada" sx={{display:'flex',justifyContent:'space-around'}}>
     {['LONG','SHORT'].map(v=><FormControlLabel key={v} sx={{m:0}} label={v} control={<Radio size="small" sx={{p:.25,'&.Mui-checked':{color:pink}}} checked={v===side} onChange={()=>direction(v)} disabled={busy}/>}/>)}
   </Box>
   <Button variant="contained" disabled={busy||active} onClick={()=>start(config)} sx={{bgcolor:pink,color:'#241024','&:hover':{bgcolor:'#ff91c6'}}}>Simular</Button>
   <Button variant="outlined" size="small" disabled={busy||!active} onClick={()=>start(config)}>Restablecer</Button>
   <Button variant="outlined" size="small" disabled={busy||!active} onClick={exit}>Salir</Button>
 </Box>;
}
