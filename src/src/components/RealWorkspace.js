import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Alert, Box } from '@mui/material';


import {applyConfiguration,reflected} from '../services/backgroundConfiguration';
import Trading from './Trading';
import { useTrading } from '../context/TradingContext';
import { useRealAccount } from '../context/RealAccountContext';
import RealManualTicket from './RealManualTicket';
import RealGridControls from './RealGridControls';
import { createRealTradingActions } from '../services/realTradingActions';
import { realAdapter } from '../services/tradingAdapters';

async function readExecutions(symbol) {
  if (!window.binanceDemo?.executions) throw Error('Abrí el ejecutable actualizado para consultar ejecuciones.');
  const result = await window.binanceDemo.executions({ symbol });
  if (!result.ok) throw Error(result.error || 'No se pudieron consultar las ejecuciones.');
  if (result.data?.environment !== 'REAL' || result.data.symbol !== symbol || !Array.isArray(result.data.executions)) throw Error('Respuesta de ejecuciones de otra cuenta o par.');
  return result.data;
}
export default function RealWorkspace() {
  const { account, error, busy, refresh, blocked, connection } = useRealAccount();
  const trading = useTrading();
  const [symbol, setSymbol] = useState(trading.selectedSymbol || 'BTCUSDT'), [side, setSide] = useState('');
  useEffect(()=>{if(trading.selectedSymbol&&trading.selectedSymbol!==symbol){setSymbol(trading.selectedSymbol);setSide('');}},[trading.selectedSymbol]); // eslint-disable-line react-hooks/exhaustive-deps
  const [editError,setEditError]=useState(''),[manageRequest,setManageRequest]=useState(0);
  const [orderPlan,setOrderPlan]=useState(null);
  useEffect(()=>window.binanceDemo?.onOrderPlan?.(data=>setOrderPlan(data?.levels?.length?data:null)),[]);
  const controlsRef=useRef(null);


  const mounted = useRef(true), latest = useRef({ account, error, blocked }); latest.current = { account, error, blocked };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const commands = useMemo(() => createRealTradingActions({ bridge: () => window.binanceDemo,
    isActive: () => mounted.current,
    isReady: () => !!latest.current.account && !(latest.current.blocked ?? !!latest.current.error),
    onChanged: result => { if (mounted.current) refresh(result); }
  }), [refresh]);
  const engine = realAdapter({ account, symbol, selectSymbol: value => { setSymbol(value); trading.setSelectedSymbol?.(value); setSide(''); }, positionId: side,
    selectPosition: p => { setSymbol(p.symbol); trading.setSelectedSymbol?.(p.symbol); setSide(p.id); },
    commands, readExecutions, blocked, connection, error: error ? error + (account ? ' · Datos anteriores; esperando actualización.' : '') : '', refresh: () => refresh(), busy });
  const livePositions=useRef([]);
  livePositions.current=engine.positions;
  const [plans,setPlans]=useState({});
  const queues=useRef(new Map());
  engine.actions.configurePosition=(position,changes)=>{
    const id=position.id;
    setEditError('');
    const plan={position,changes};
    setPlans(old=>({...old,[id]:plan}));
    const job=(queues.current.get(id)||Promise.resolve()).then(()=>applyConfiguration(position,changes,{
      read:key=>mounted.current&&livePositions.current.find(p=>p.id===key),
      send:commands.configurePosition,refresh,wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))
    })).catch(error=>{
      if(mounted.current)setPlans(old=>old[id]===plan?{...old,[id]:{
        position,changes:[error.configurationChange],failure:error.message
      }}:old);
    }).finally(()=>{
      if(queues.current.get(id)===job)queues.current.delete(id);
      if(mounted.current){
        setPlans(old=>old[id]===plan?{...old,[id]:undefined}:old);
        refresh();
      }
    });
    queues.current.set(id,job);
  };
  useEffect(()=>{
    const obsolete=Object.keys(plans).filter(id=>{
      const plan=plans[id];
      if(!plan?.failure)return false;
      const p=livePositions.current.find(item=>item.id===id);
      return !p||p.side!==plan.position.side||p.exchangeIdentity.updateTime!==plan.position.exchangeIdentity.updateTime
        ||plan.changes.every(c=>reflected(p,c));
    });
    if(obsolete.length)setPlans(old=>{
      const next={...old};
      for(const id of obsolete)if(old[id]===plans[id])delete next[id];
      return next;
    });
  },[account,plans]);
  engine.positions=engine.positions.map(p=>{
    const plan=plans[p.id];
    if(!plan||plan.position.side!==p.side||p.exchangeIdentity.updateTime!==plan.position.exchangeIdentity.updateTime)return p;
    const pendingConfiguration=plan.changes.filter(c=>!reflected(p,c));
    return {...p,pendingConfiguration,configurationFailure:plan.failure,
      protectionIssue:plan.failure&&pendingConfiguration.length?
        pendingConfiguration[0].kind+' sin confirmar · '+plan.failure:p.protectionIssue};
  });
  engine.orderPlan=orderPlan;
  engine.actions.closePosition=async value=>{
    const position=typeof value==='string'?engine.positions.find(p=>p.id===value):value;
    if(!position)return;
    try{return await commands.closePosition(position);}catch(e){setEditError(e.message);}
  };
  engine.managePosition=p=>{engine.selectPosition(p);setManageRequest(n=>n+1);};
  useEffect(()=>{
    if(!manageRequest)return;
    const target=[...(controlsRef.current?.querySelectorAll('[role=tab]')||[])].find(b=>b.textContent.includes('TP · Trailing · SL'));
    if(target){target.click();target.scrollIntoView?.({block:'center',behavior:'smooth'});target.focus();}
    else controlsRef.current?.scrollIntoView?.({block:'start',behavior:'smooth'});
  },[manageRequest]);
  engine.actions.editOrder=async(positionId,kind,orderId,price)=>{
    const position=engine.positions.find(p=>p.id===positionId)||(positionId==='orders:'+symbol?{id:positionId,symbol,orders:engine.orders.filter(o=>o.symbol===symbol)}:null);
    const order=position?.orders.find(o=>o.id===orderId&&o.editableProtection===kind);
    if(price===null&&position){
      try{
        if(kind==='GRID'){
          const grid=engine.grids.find(g=>g.symbol===position.symbol&&g.levels.some(l=>l.clientOrderId===orderId));
          if(!grid)throw Error('Reentrada no disponible.');
          await commands.cancelChartOrder({symbol:position.symbol,kind,gridId:grid.id,clientOrderId:orderId});
        }else if(order?.editableProtection==='ALGO')await commands.cancelChartOrder({symbol:order.symbol,kind:'ALGO',clientAlgoId:order.clientAlgoId,expectedTriggerPrice:order.triggerPrice});
        else if(order?.editableProtection==='LIMIT')await commands.cancelChartOrder({symbol:order.symbol,kind:'LIMIT',orderId:order.id,expectedPrice:order.price});
        else if(order)await commands.cancelChartOrder({symbol:position.symbol,kind,clientAlgoId:order.clientAlgoId,expectedPosition:{...position.exchangeIdentity}});
        return true;
      }catch(e){setEditError(e.message);return false;}
    }
    if(!position||!engine.capabilities.edit||!(price>0))return false;
    if(kind==='GRID') {
      const grid=engine.grids.find(g=>g.symbol===position.symbol&&g.levels.some(l=>l.clientOrderId===orderId));
      if(!grid)return false;
      setEditError('');
      try {const result=await commands.controlGrid({id:grid.id,action:'MOVE_LEVEL',clientOrderId:orderId,price:price.toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:18})});return result?.change?.phase==='CONFIRMED';}
      catch(e){return {ok:false,error:e.message};}
    }
    if(!order)return false;
    setEditError('');
    try {const result=await commands.moveProtection(position,order,price.toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:20}));
      if(mounted.current&&result?.change?.phase!=='CONFIRMED')setEditError('Binance no confirmó el cambio de TP/SL. Actualizá las protecciones antes de repetir.');
      return result?.change?.phase==='CONFIRMED'?{ok:true,replacementClientId:result.change.clientAlgoId||result.change.params?.clientAlgoId}:false;
    }catch(e){return {ok:false,error:e.message};}
  };
  const controls = <Box ref={controlsRef} sx={{ display: 'grid', gap: 1, height:'100%', minHeight:0 }}>
    <RealManualTicket key={symbol} engine={engine} maxOpenPositions={trading.settings?.maxOpenPositions} />
  </Box>;
  return <Box sx={{ display: 'grid', gap: 1.5 }}>
    <Trading engine={engine} orderPanel={controls} />
    {editError&&<Alert severity="error" onClose={()=>setEditError('')}>{editError}</Alert>}
    {(engine.grids||[]).filter(g=>!['FINISHED','CANCELED'].includes(g.status)&&!engine.positions.some(p=>p.symbol===g.symbol)).map(g=><RealGridControls key={g.id} engine={engine} position={{symbol:g.symbol}} existingOnly />)}

  </Box>;
}
