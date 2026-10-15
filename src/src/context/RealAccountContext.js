import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { useTrading } from './TradingContext';
const RealAccountContext = createContext(null);
export function useRealAccount() { return useContext(RealAccountContext) || { account: null, error: '', busy: false }; }
export function RealAccountProvider({ children }) {
  const { settings, playCloseSound } = useTrading();
  const [account, setAccount] = useState(null), [error, setError] = useState('');
  const [stream,setStream]=useState(null);
  const [blocked,setBlocked]=useState(false), [connection,setConnection]=useState('CONNECTING');
  const [ready, setReady] = useState(false), [refresh, setRefresh] = useState(0), [busy, setBusy] = useState(false);
  const gridRevision=useRef(0);
  const requestLoad = useRef(null), confirmedClose = useRef(null);
  const refreshAccount = useCallback(result => { confirmedClose.current?.(result); requestLoad.current?.(); }, []);
  useEffect(()=>{
    if(settings.mode!=='REAL')return;
    let last=-Infinity;
    const resume=()=>{if(document.visibilityState==='hidden'||Date.now()-last<2000)return;last=Date.now();refreshAccount();};
    window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
    return()=>{window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
  },[settings.mode,refreshAccount]);
  useEffect(()=>{if(settings.mode!=='REAL')return;return window.binanceDemo?.onGridChanged?.(grids=>{if(Array.isArray(grids)){gridRevision.current++;setAccount(old=>old?{...old,grids}:old);}});},[settings.mode]);
  const previous = useRef(null), sound = useRef(playCloseSound);
  sound.current = playCloseSound;
  const reset = () => { previous.current = null; setAccount(null); setBlocked(true);setConnection('CONNECTING');setError('Actualizando la cuenta con las claves verificadas.'); setRefresh(n => n + 1); };
  useEffect(() => {
    if (settings.mode !== 'REAL') { previous.current = null; setAccount(null); setError(''); setReady(false); setBusy(false); return; }
    let stopped = false, timer, loading=false, dirty=false, lastSuccess=0, revision=0;
    const failure = response => Object.assign(Error(response.error || 'No se pudo actualizar la cuenta.'), { code: response.code, httpStatus: response.httpStatus });
    const transient = e => e.code === 'NETWORK' || e.code === 'RATE_LIMIT' || e.code === -1021 || e.httpStatus >= 500 || e.httpStatus === 429 || e.httpStatus === 418;
    const load = async () => {
      if(loading){dirty=true;return;}loading=true;dirty=false;clearTimeout(timer);setBusy(true);
      const startedRevision=revision;
      try {
        if (!window.binanceDemo?.snapshot) throw Error('Abrí FuturaSignals.exe para consultar tu cuenta Binance.');
        const config = await window.binanceDemo.config();
        if (!config.ok || config.data?.environment !== 'REAL') throw Error('Esta sesión no está conectada al entorno REAL.');
        if (stopped) return;
        setReady(true);
        const startedGridRevision=gridRevision.current;
        const results = await Promise.allSettled([window.binanceDemo.snapshot(),window.binanceDemo.openOrders(),window.binanceDemo.gridState?window.binanceDemo.gridState():Promise.resolve({ok:true,data:[]})]);
        const [response,orders,grids] = results.map(r=>r.status==='fulfilled'?r.value:{ok:false,error:r.reason?.message});
        if (!response.ok) throw failure(response);
        const data = response.data;
        if (data?.environment !== 'REAL' || !Array.isArray(data.assets) || !Array.isArray(data.positions)) throw Error('La respuesta no corresponde a una cuenta REAL válida.');
        const ordersValid=orders.ok && Array.isArray(orders.data?.orders);
        const gridsValid=grids.ok && Array.isArray(grids.data);
        if (!stopped && startedRevision===revision) {
          const keys = new Set(data.positions.filter(p => Number(p.quantity) !== 0).map(p => `${p.symbol}:${p.positionSide}:${Math.sign(Number(p.quantity))}`));
          if (previous.current && [...previous.current].some(key => !keys.has(key))) sound.current?.();
          previous.current = keys;
          setAccount(old=>({ ...data, openOrders: ordersValid?orders.data.orders:(old?.openOrders||[]), grids: gridsValid&&startedGridRevision===gridRevision.current?grids.data:(old?.grids||[]) }));
          lastSuccess=Date.now();setConnection('CONNECTED');
          const secondary=!ordersValid?failure(orders):!gridsValid?failure(grids):null;
          setBlocked(!!secondary&&!transient(secondary));if(secondary&&!transient(secondary))setConnection('BLOCKED');setError(secondary?.message||'');
        }
      } catch (e) { if (!stopped && startedRevision===revision) {
        setError(e.message);setBlocked(!transient(e));
        // A failed background read is not a revoked authenticated session.
        // Commands still run their own fresh backend checks before dispatch.
        setConnection(transient(e)&&lastSuccess&&Date.now()-lastSuccess<120000?'CONNECTED':transient(e)?'RECOVERING':'BLOCKED');
      } }
      finally { loading=false;if (!stopped) { setBusy(false); timer = setTimeout(load, dirty?1000:10000); } }
    };
    const receive=state=>{if(stopped||state?.environment!=='REAL')return;setStream(state);if(!loading&&!dirty){clearTimeout(timer);timer=setTimeout(load,1000);}dirty=true;};
    const unsubscribe=window.binanceDemo?.onAccountChanged?.(receive);
    const unprice=window.binanceDemo?.onMarkPrice?.(tick=>{
      if(stopped||tick.environment!=='REAL'||!(Number(tick.price)>0)||!Number.isFinite(Number(tick.price)))return;
      setAccount(old=>{
        if(!old)return old;
        const p=old.positions.find(p=>p.symbol===tick.symbol);
        if(!p||tick.eventTime<=(p.markEventTime||0))return old;
        const pnl=(Number(tick.price)-Number(p.entryPrice))*Number(p.quantity);
        const delta=pnl-Number(p.unrealizedProfit);
        if(!Number.isFinite(delta))return old;
        return {...old,assets:old.assets.map(a=>a.asset==='USDT'?{...a,unrealizedProfit:String(Number(a.unrealizedProfit)+delta)}:a),
          totalMarginBalance:Number.isFinite(Number(old.totalMarginBalance))?String(Number(old.totalMarginBalance)+delta):old.totalMarginBalance,
          positions:old.positions.map(row=>row===p?{...p,markPrice:tick.price,unrealizedProfit:String(pnl),notional:String(Number(tick.price)*Number(p.quantity)),markEventTime:tick.eventTime,markReceivedAt:Date.now()}:row)};
      });
    });
    window.binanceDemo?.userStreamState?.().then(r=>{if(!stopped&&r.ok)setStream(r.data);}).catch(()=>{});
    const receipt = result => {
      if(stopped || result?.action!=='CLOSE' || result.status!=='FILLED' || !(Number(result.executedQty)>0) || Number(result.executedQty)!==Number(result.quantity) || !result.previousPosition) return;
      const identity=result.previousPosition;
      revision++; dirty=true;
      const key=`${result.symbol}:BOTH:${Math.sign(Number(identity.quantity))}`;
      if(previous.current?.has(key)){previous.current.delete(key);sound.current?.();}
      setAccount(old=>old ? {...old,positions:old.positions.filter(p=>!(p.symbol===result.symbol && ['quantity','entryPrice','updateTime'].every(k=>String(p[k])===String(identity[k]))))} : old);
    };
    confirmedClose.current=receipt;
    requestLoad.current = load;
    load();
    return () => { if(requestLoad.current===load)requestLoad.current=null;if(confirmedClose.current===receipt)confirmedClose.current=null; stopped = true; clearTimeout(timer);unsubscribe?.();unprice?.(); };

  }, [refresh, settings.mode]);
  return <RealAccountContext.Provider value={{ account, error, ready, busy, stream, blocked, connection, refresh: refreshAccount, reset }}>{children}</RealAccountContext.Provider>;
}
