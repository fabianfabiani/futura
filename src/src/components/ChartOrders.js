import React, { useEffect, useRef, useState } from 'react';
import { contractPrice, snapPriceToTick } from '../services/contractRules';
import { displayPrice } from '../services/displayNumbers';
import { targetPnl, distancePercent } from '../services/orderDetails';

export function chartLevels(position) {
  if (!position) return [];
  const changes=position.pendingConfiguration||[];
  const failed=!!position.configurationFailure;
  return [
    ...changes.filter(c=>c.enabled).map((c,i)=>({
      id:'config:'+i,kind:'PREVIEW',label:(c.kind==='TRAILING'?'TRAIL':c.kind)+(failed?' · sin confirmar':' · pendiente'),
      price:c.kind==='TRAILING'?position.averagePrice*(1+(position.side==='SHORT'?-1:1)*Number(c.activationPercent)/100):Number(c.price),
      color:failed?'#ef5350':'#ffb74d'
    })),
    ...(position.provisionalLevels||[]).filter(l=>!(position.grid||[]).some(g=>'G'+g.index===l.label)&&!(l.label==='G1'&&position.averagePrice>0)&&!(position.orders||[]).some(o=>l.label==='TP'?/TAKE_PROFIT/.test(o.type):l.label==='SL'&&/STOP/.test(o.type))).map(l=>({id:'preview:'+l.label,kind:'PREVIEW',label:l.label+' · previsto',price:Number(l.price),quantity:Number(l.quantity)||null,color:l.label==='G1'?'#42a5f5':'#ffb74d',editable:false})),
    { id: 'POSITION', kind: 'POSITION', label: 'PROM', price: position.averagePrice, color: '#42a5f5', quantity: position.quantity },
    { id: 'LIQ', kind: 'LIQ', label: 'LIQ', price: position.liquidationPrice, color: '#b3a044' },
    { id: 'TP', kind: 'TP', label: 'TP', price: position.tpPrice, color: '#0ecb81' },
    { id: 'SL', kind: 'SL', label: 'SL', price: position.slPrice, color: '#f6465d' },
    ...(position.orders || []).map(o => ({ id: o.id, clientAlgoId:o.clientAlgoId, kind: o.editableProtection || 'ORDER', editable: !!o.editableProtection && Number(o.priceTick)>0, tickSize:o.priceTick, label: /TAKE_PROFIT/.test(o.type) ? 'TP' : /STOP/.test(o.type) ? 'SL' : o.type, price: Number(o.triggerPrice) || Number(o.price), quantity: Number(o.quantity), color: '#ffb74d' })),
    ...(position.trailingState?.status==='WAITING'&&!changes.some(c=>c.kind==='TRAILING')?[{
      id:'TRAIL-WAIT',kind:'TRAIL',label:'TRAIL · activación',color:'#bb86fc',
      price:position.averagePrice*(1+(position.side==='SHORT'?-1:1)*Number(position.trailingState.activationPercent??position.trailingState.tpPercent)/100)
    }]:[]),
    ...(position.trailingActive&&!changes.some(c=>c.kind==='TRAILING') ? [{ id: 'TRAIL', kind: 'TRAIL', label: 'TRAIL', price: position.trailingStopPrice, color: '#bb86fc' }] : []),
    ...(position.grid || []).filter(o => o.status === 'PENDING').map(o => ({ id: o.id, clientAlgoId:o.clientAlgoId, kind: 'GRID', editable:Number(o.priceTick)>0,tickSize:o.priceTick, label: o.kind === 'ENTRY' ? 'ENT' : `G${o.index}${o.local ? " local" : ""}`, price: o.price, quantity: o.quantity ?? o.notional / o.price, color: '#ffb74d' }))
  ].filter(level => Number(level.price) > 0);
}

const format = n => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 8 });
export const distance = (price, current) => { const value = distancePercent(price, current); return value === null ? '' : ` · ${value > 0 ? '+' : ''}${value.toFixed(2)}% actual`; };
// Labels occupy separate lanes if the pane cannot fit them vertically.
export function placeOrderLabels(coordinates,height) {
 const gap=20, capacity=Math.max(1,Math.floor(height/gap));
 const sorted=[...coordinates].sort((a,b)=>a.y-b.y),result=[];
 for(let offset=0;offset<sorted.length;offset+=capacity){
  let last=-gap;
  const lane=sorted.slice(offset,offset+capacity).map(l=>{const labelY=Math.max(0,l.y-9,last+gap);last=labelY;return {...l,labelY,lane:Math.floor(offset/capacity)};});
  let bottom=Math.max(0,height-18);
  for(let i=lane.length-1;i>=0;i--){lane[i].labelY=Math.min(lane[i].labelY,bottom);bottom=lane[i].labelY-gap;}
  result.push(...lane);
 }
 return result;
}
export function compactOrderLabel(level,market,position){
 const d=distancePercent(level.price,market);
 const parts=[level.label,d==null?'':`${d>0?'+':''}${d.toFixed(2)}%`];
 if(level.quantity)parts.push(format(level.quantity));
 if(['TP','SL','TRAIL'].includes(level.kind)){
  const pnl=targetPnl(position,level.price);
  if(pnl!=null)parts.push(`≈ ${pnl.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})} USDT`);
 }
 return parts.filter(Boolean).join(' | ');
}
export default function ChartOrders({ api, position, onEdit, onClose, live, readOnly = false, currentPrice, real = false, onVisualPrice }) {
  const [placed, setPlaced] = useState([]), [draft, setDraft] = useState(null);
  const [pending,setPending]=useState([]),[editError,setEditError]=useState('');
  useEffect(()=>{onVisualPrice?.(pending);},[pending,onVisualPrice]);
  const root = useRef(null), drag = useRef(null), previous = useRef(''), queue=useRef(null), sequence=useRef(0);
  const authoritative = chartLevels(position);
  const matches=(p,l)=>l.id===p.id||(p.replacementClientId?l.clientAlgoId===p.replacementClientId:(['TP','SL'].includes(p.kind)&&p.kind===l.kind));
  const levels = authoritative.map(l=>{const edit=pending.find(p=>matches(p,l));return edit?{...l,...edit}:l;});
  for(const edit of pending)if(!levels.some(l=>matches(edit,l)))levels.push(edit);
  const latest = useRef(levels); latest.current = levels;
  const callbacks=useRef({onEdit,onClose});callbacks.current={onEdit,onClose};
  useEffect(()=>{
    const keep=pending.filter(p=>p.positionId===position?.id&&!(p.confirmed&&authoritative.some(l=>matches(p,l)&&Number(l.price)===Number(p.price))));
    if(keep.length!==pending.length)setPending(keep);
  },[pending,position,authoritative]);
  useEffect(()=>{
    if(!pending.length)return;
    const timer=setTimeout(()=>{setPending(old=>old.filter(p=>Date.now()-p.at<180000));setEditError('No se pudo confirmar la ubicación de la orden.');},Math.max(1,180000-(Date.now()-Math.min(...pending.map(p=>p.at)))));
    return()=>clearTimeout(timer);
  },[pending]);
  function enqueue(fn){let job;try{job=queue.current?queue.current.catch(()=>{}).then(fn):Promise.resolve(fn());}catch(e){job=Promise.reject(e);}queue.current=job;job.finally(()=>{if(queue.current===job)queue.current=null;}).catch(()=>{});return job;}
  useEffect(() => {
    let frame, stopped = false,lastFrame=0;
    const update = (at=0) => {
      if(at&&at-lastFrame<50&&!drag.current){if(!stopped)frame=requestAnimationFrame(update);return;}lastFrame=at;
      const view = api.current;
      if (view && root.current) {
        const height = view.chart.panes()[0].getHeight();
        const coordinates = latest.current.map(level => ({ ...level, y: view.candle.priceToCoordinate(level.price) }))
          .filter(level => level.y !== null && Number.isFinite(level.y))
          .map(level => ({ ...level, outside: level.y < 0 ? '↑' : level.y > height ? '↓' : '', y: Math.max(0, Math.min(height, level.y)) }));
        const next = placeOrderLabels(coordinates,height);
        const key = JSON.stringify(next);
        if (key !== previous.current) { previous.current = key; setPlaced(next); }
      }
      if (!stopped) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => { stopped = true; cancelAnimationFrame(frame); };
  }, [api]);

  function restore() {
    const view = api.current;
    if (view && drag.current) view.candle.priceScale().applyOptions({ autoScale: drag.current.autoScale });
    drag.current = null; setDraft(null);
  }
  useEffect(() => () => {
    if (api.current && drag.current) api.current.candle.priceScale().applyOptions({ autoScale: drag.current.autoScale });
  }, [api]);
  useEffect(() => { if (!position || !live) restore(); }, [position?.id, live]); // eslint-disable-line react-hooks/exhaustive-deps

  const movable=level=>!readOnly&&live&&(real?level.editable&&['TP','SL','LIMIT','GRID','ALGO'].includes(level.kind):['GRID','TP','SL'].includes(level.kind));
  function begin(event, level) {
    if (event.button !== 0 || !movable(level)) return;
    const view = api.current;
    if (!view) return;
    setEditError('');
    event.preventDefault(); event.stopPropagation();
    drag.current = { level, pointer: event.pointerId, startY: event.clientY, autoScale: view.candle.priceScale().options().autoScale, moved: false };
    view.candle.priceScale().applyOptions({ autoScale: false });
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft({ ...level, y: level.y });
  }
  function move(event) {
    const current = drag.current, view = api.current;
    if (!current || !view || event.pointerId !== current.pointer) return;
    const y = Math.max(1, Math.min(view.chart.panes()[0].getHeight() - 1, current.level.y + event.clientY - current.startY));
    const value = view.candle.coordinateToPrice(y);
    if (Math.abs(event.clientY - current.startY) >= 3) current.moved = true;
    if (value > 0 && Number.isFinite(value)) {
      let price = Number(value.toFixed(8));
      if(real){try{price=snapPriceToTick(value,current.level.tickSize,current.level.kind==='GRID'?position.side:position.side==='LONG'?'SHORT':'LONG');}catch{return;}}
      if (position.contractRules) {
        try { price = contractPrice(position.contractRules, price, current.level.kind === 'GRID' ? position.side : position.side === 'LONG' ? 'SHORT' : 'LONG'); }
        catch { /* The provider rejects out-of-range values on release. */ }
      }
      current.chosen={ ...current.level, price, y: view.candle.priceToCoordinate(price) ?? y };
      setDraft(current.chosen);
    }
  }
  function end(event) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    move(event);
    const chosen = current.chosen;
    restore();
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (current.moved && chosen && movable(current.level) && latest.current.some(l=>l.id===current.level.id&&l.kind===current.level.kind) && chosen.price !== current.level.price) {
      const version=++sequence.current;
      if(real)setPending(old=>[...old.filter(p=>p.id!==chosen.id),{...chosen,positionId:position.id,version,at:Date.now()}]);
      enqueue(()=>callbacks.current.onEdit?.(position.id,chosen.kind,chosen.id,chosen.price)).then(result=>{
        if(result===false||result?.ok===false)throw Error(result?.error||'No se pudo guardar el cambio de precio.');
        setPending(old=>old.map(p=>p.version===version?{...p,confirmed:true,replacementClientId:result?.replacementClientId}:p));
      }).catch(error=>{setPending(old=>old.filter(p=>p.version!==version));setEditError(error.message);});
    }
  }
  const market = Number(currentPrice ?? position?.currentPrice);
  const crosses = draft && (draft.kind === 'SL'
    ? (position.side === 'LONG' ? market <= draft.price : market >= draft.price)
    : draft.kind === 'TP' ? (position.side === 'LONG' ? market >= draft.price : market <= draft.price)
    : (position.side === 'LONG' ? market <= draft.price : market >= draft.price));
  return <div ref={root} style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none', overflow: 'hidden' }}>
    {editError&&<div role="alert" style={{position:'absolute',left:8,bottom:8,maxWidth:'85%',background:'#351919',color:'#ffb4b4',padding:'5px 8px',fontSize:12,pointerEvents:'auto',borderRadius:3}}>{editError}<button aria-label="Cerrar error del gráfico" onClick={()=>setEditError('')} style={{color:'inherit',background:'none',border:0,cursor:'pointer'}}>×</button></div>}
    <svg aria-hidden="true" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>{placed.filter(l=>Math.abs(l.labelY+9-l.y)>3).map(l=>{const edge=position?.side==='SHORT'?`calc(100% - ${Math.max(80,(api.current?.chart.priceScale('right').width()||70)+8)+l.lane*260}px)`:`${8+l.lane*260}px`;return <line key={l.id} x1={edge} x2={edge} y1={l.y} y2={l.labelY+9} stroke={l.color} strokeOpacity=".5"/>;})}</svg>
    {placed.map(level => <div data-chart-order-label title={level.id?.startsWith?.('config:')?position?.configurationFailure:undefined} key={level.id} style={{ position: 'absolute', ...(position?.side === 'SHORT' ? { right: Math.max(80, (api.current?.chart.priceScale('right').width() || 70) + 8) + level.lane*260 } : { left: 8 + level.lane*260 }), top: level.labelY, display: 'flex', alignItems: 'center', pointerEvents: 'auto', fontSize: 10, height:18, whiteSpace:'nowrap', background: '#111923', border: `1px solid ${level.color}`, color: level.color, borderRadius: 3 }}>
      <button type="button" aria-label={`Mover ${level.label}`}
        disabled={!movable(level)}
        onPointerDown={e => begin(e, level)} onPointerMove={move} onPointerUp={end} onPointerCancel={restore} onLostPointerCapture={restore}
        style={{ cursor: movable(level) ? (drag.current?.level.id === level.id ? 'grabbing' : 'grab') : 'default', color: 'inherit', background: 'none', border: 0, font: 'inherit', padding: '0 4px', lineHeight:'16px', maxWidth:230,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap', touchAction: 'none' }}>
        {level.outside ? `${level.outside} ` : ''}{compactOrderLabel(level,market,position)}{pending.some(p=>matches(p,level))?' · verificando…':''}
      </button>
      {!readOnly && !['TRAIL','LIQ'].includes(level.kind) && (!real||level.kind==='POSITION'||level.kind==='GRID'||level.editable) && <button type="button" aria-label={level.kind === 'POSITION' ? 'Cerrar posición desde gráfico' : `Cancelar ${level.label}`}
        onClick={() => enqueue(()=>level.kind === 'POSITION' ? callbacks.current.onClose?.(position.id, 'MANUAL') : callbacks.current.onEdit?.(position.id, level.kind, level.id, null)).then(result=>{if(result===false||result?.ok===false)throw Error(result?.error||'No se pudo cancelar la orden.');}).catch(e=>setEditError(e.message))}
        style={{ cursor: 'pointer', background: 'none', color: 'inherit', border: 0, borderLeft: `1px solid ${level.color}`, fontSize: 13, lineHeight:'16px', padding: '0 4px' }}>×</button>}
    </div>)}
    {draft && <div style={{ position: 'absolute', left: 0, right: 0, top: draft.y, borderTop: '1px dashed #ffd54f' }}>
      <span style={{ background: '#222', color: '#ffd54f', fontSize: 11, position: 'absolute', left: '35%', bottom: 2 }}>{displayPrice(draft.price)}{distance(draft.price, market)} · {real ? 'Soltá para aplicar' : crosses ? 'Se ejecutará al soltar (SIM)' : 'Soltá para aplicar'}</span>
    </div>}

  </div>;
}



