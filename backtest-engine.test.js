const test=require('node:test'),assert=require('node:assert/strict');
const {validateConfig,validateCandles,signals,simulate,runBacktest,MINUTE,DAY}=require('./backtest-engine');
const base={symbol:'BTCUSDT',start:'2025-01-02',end:'2025-01-02',mode:'COMPARE',capital:1000,budget:100,leverage:2,orders:3,step:2,factor:1.8,tp:1,sl:20,trailing:0,callback:.02,maxHours:24,fee:0,slippage:0,maintenance:.5,minVolume:0,minPrice:0,moveMin:4,moveMax:6,fastHours:2,slowHours:5,surge:80,cooldown:0};
const config=extra=>validateConfig({...base,...extra});
const candle=(t,o=100,h=o,l=o,c=o,v=1000)=>({t,o,h,l,c,v});
const flat=()=>Array.from({length:2880},(_,i)=>candle(Date.UTC(2025,0,1)+i*MINUTE));
const signal={regime:'FAST',side:'LONG',move:5,volume:100000000,surge:80};
test('closure diagnostics reconcile net costs, sides, reasons and deepest grid level',()=>{
 for(const side of ['LONG','SHORT'])for(const scenario of ['OHLC','OLHC']){
  const r=shortRun([[100],[100,103,97,100],[100,110,90,100]],{orders:3,step:.5,tp:1,sl:2,fee:.05},side,scenario),d=r.metrics.diagnostics;
  assert.equal(d.total.trades,r.trades.length);assert.ok(d.total.trades>0);
  assert.ok(Math.abs(d.total.gains-d.total.lossAmount-r.metrics.net)<1e-9);
  assert.deepEqual(d.bySide[side],d.total);
  for(const t of r.trades){assert.equal(d.byReason[t.reason].net,t.net);assert.equal(d.byLevel[t.levels].trades,1);}
 }
});
test('diagnostics include all closures beyond table cap and are identical without collection',()=>{
 const c=config({end:'2025-01-04',capital:100000,orders:1,tp:.5,sl:1,fee:.05}),rows=Array.from({length:4000},(_,i)=>candle(c.startTime+i*MINUTE,100,102,98,100)),sig=rows.map((_,i)=>({...signal,side:i%2?'SHORT':'LONG'}));
 const a=simulate(rows,[],c,'FAST','OHLC',sig),b=simulate(rows,[],c,'FAST','OHLC',sig,{collect:false});
 assert.ok(a.metrics.trades>1500);assert.equal(a.trades.length,1500);assert.ok(a.dropped>0);assert.equal(b.trades.length,0);
 assert.deepEqual(a.metrics.diagnostics,b.metrics.diagnostics);assert.equal(a.metrics.diagnostics.total.trades,a.metrics.trades);
 assert.ok(Math.abs(a.metrics.diagnostics.total.gains-a.metrics.diagnostics.total.lossAmount-a.metrics.net)<1e-7);
});
test('open positions do not count as closed losses; empty diagnostics remain zero',()=>{
 const r=shortRun([[100],[100,100,99,99]],{orders:1,tp:0,sl:20,fee:.05});
 assert.ok(r.openPosition);assert.ok(r.metrics.unrealizedPnl<0);assert.equal(r.metrics.diagnostics.total.trades,0);assert.equal(r.metrics.diagnostics.total.lossAmount,0);
 const empty=shortRun([[100]],{orders:1});assert.equal(empty.metrics.diagnostics.total.net,0);
});
function shortRun(bars,extra={},side='LONG',scenario='OHLC'){
 const c=config({...extra,start:'2025-01-02',end:'2025-01-02'}),rows=bars.map((b,i)=>candle(c.startTime+i*MINUTE,...b)),s=rows.map(()=>null);s[0]={...signal,side};return simulate(rows,[],c,'FAST',scenario,s);
}
test('configuration validates finite bounds, dates and grid before stop',()=>{
 for(const patch of [{orders:2.5},{budget:1001},{step:15},{callback:1,trailing:.65},{moveMin:6,moveMax:4},{fastHours:8},{start:'2025-02-30'},{symbol:'../BTCUSDT'},{capital:''}])assert.throws(()=>config(patch));
 assert.equal(config().startTime,Date.UTC(2025,0,2));
});
test('historical bars must be continuous, positive and cover warmup',()=>{
 const rows=flat(),c=config();validateCandles(rows,c.startTime-DAY,c.endTime);
 assert.throws(()=>validateCandles(rows.filter((_,i)=>i!==10),c.startTime-DAY,c.endTime),/huecos/);
 assert.throws(()=>validateCandles(rows.slice(1),c.startTime-DAY,c.endTime),/cobertura/);
 assert.throws(()=>validateCandles([{...rows[0],l:0}],c.startTime-DAY,c.endTime),/inválidas/);
});
test('regime uses preceding 30 minute and 2/5h prices without future leakage',()=>{
 const c=config(),rows=flat();rows[1440]=candle(rows[1440].t,185,185,185,185);rows[1410]=candle(rows[1410].t,176.2,176.2,176.2,176.2);
 const before=signals(rows,c);assert.equal(before[1440].regime,'FAST');assert.equal(before[1440].side,'SHORT');
 for(let i=1441;i<rows.length;i++)rows[i]=candle(rows[i].t,10000);assert.deepEqual(signals(rows,c)[1440],before[1440]);
 rows[1320]=candle(rows[1320].t,150);assert.equal(signals(rows,c)[1440].regime,'SLOW');
});
test('no signals produces zero trades and no invented win probability',()=>{
 const r=runBacktest(flat(),[],base);assert.equal(r.runs.length,4);for(const s of r.runs){assert.equal(s.metrics.trades,0);assert.equal(s.metrics.winRate,null);assert.equal(s.metrics.finalCapital,1000);}
});
test('signal fills next minute open, not the triggering close; long TP has exact known profit',()=>{
 const r=shortRun([[100],[110,112,110,111]],{orders:1});const t=r.trades[0];assert.equal(t.entry,110);assert.equal(t.reason,'TP');assert.equal(t.openedAt,config().startTime+MINUTE);assert.ok(Math.abs(t.net-2)<1e-9);
});
test('SHORT reverses exit direction and adds both entry and exit fees',()=>{
 const r=shortRun([[100],[100,100,98,99]],{orders:1,fee:.05},'SHORT');const t=r.trades[0];assert.equal(t.reason,'TP');assert.ok(t.gross>0);assert.ok(t.net<t.gross);assert.ok(t.fees>0);assert.ok(Math.abs(r.metrics.finalCapital-1000-t.net)<1e-9);
});
test('fixed total budget is shared by geometric grid and does not multiply with levels',()=>{
 const r=shortRun([[100],[100,100,95,96],[96]],{tp:0}),t=r.openPosition;assert.equal(t.levels,3);assert.ok(Math.abs(t.fills.reduce((s,f)=>s+f.price*f.quantity,0)/2-100)<1e-9);assert.ok(t.average<100);
});
test('two intrabar scenarios expose outcome ambiguity without labeling a guaranteed result',()=>{
 const bars=[[100],[100,102,98,100]],a=shortRun(bars,{orders:1,sl:1}),b=shortRun(bars,{orders:1,sl:1},'LONG','OLHC');assert.equal(a.trades[0].reason,'TP');assert.equal(b.trades[0].reason,'SL');assert.ok(a.metrics.net>b.metrics.net);
});
test('trailing activation is not a fill and retracement determines exit',()=>{
 const r=shortRun([[100],[100,101,100.5,100.7]],{orders:1,tp:0,trailing:.65,callback:.2});const t=r.trades[0];assert.equal(t.reason,'TRAIL');assert.ok(Math.abs(t.exit-100.798)<1e-9);
});
test('unrealized adverse excursion is reflected in drawdown before a winning close',()=>{
 const r=shortRun([[100],[100,100,90,95],[95,102,95,101]],{orders:1},'LONG','OLHC');assert.ok(r.metrics.net>0);assert.ok(r.metrics.maxDrawdown>=20-1e-8);assert.ok(r.metrics.worstFloatingLoss>=20-1e-8);
});
test('margin exhaustion is modeled and explicitly separate from exchange liquidation',()=>{
 const r=shortRun([[100],[100,120,100,110]],{capital:100,budget:100,orders:1,tp:0,leverage:10,sl:40},'SHORT');assert.equal(r.trades[0].reason,'CROSS_LIQUIDATION');assert.equal(r.metrics.marginExhaustions,1);
});
test('funding has correct LONG/SHORT signs and uses actual historical rates',()=>{
 for(const side of ['LONG','SHORT']){const c=config({orders:1,tp:0}),rows=[0,1,2].map(i=>candle(c.startTime+i*MINUTE));const s=[{...signal,side},null,null];const r=simulate(rows,[{time:rows[2].t,rate:.001,interval:8}],c,'FAST','OHLC',s);assert.equal(r.metrics.funding,side==='LONG'?-.2:.2);}
});
test('a persistent signal never creates repeated trades from the same episode',()=>{
 const c=config({orders:1}),rows=Array.from({length:6},(_,i)=>candle(c.startTime+i*MINUTE,100,102,100,101)),s=rows.map(()=>signal);const r=simulate(rows,[],c,'FAST','OHLC',s);assert.equal(r.metrics.signals,1);assert.equal(r.metrics.trades,1);
});
test('inactive parameters do not block validation; active dependencies still do',()=>{
 assert.equal(config({mode:'FAST',fastHours:24,slowHours:''}).fastHours,24);
 assert.doesNotThrow(()=>config({orders:1,step:'bad',factor:'',trailing:0,callback:''}));
 assert.throws(()=>config({mode:'SLOW',fastHours:5,slowHours:2}));
 assert.throws(()=>config({orders:2,step:'bad'}));
 assert.throws(()=>config({trailing:.65,callback:''}));
});
test('FAST ignores slow window while SLOW still excludes fast signals',()=>{
 const rows=flat();rows[1440]=candle(rows[1440].t,185);rows[1410]=candle(rows[1410].t,176.2);
 assert.deepEqual(signals(rows,config({mode:'FAST',slowHours:1})),signals(rows,config({mode:'FAST',slowHours:24})));
 rows[1320]=candle(rows[1320].t,150);
 assert.equal(signals(rows,config({mode:'FAST',slowHours:''}))[1440],null);
 assert.equal(signals(rows,config({mode:'SLOW'}))[1440].regime,'SLOW');
});

test('threshold-only signals retain large moves while historical band configurations remain unchanged',()=>{
 const rows=flat();rows[1440]=candle(rows[1440].t,400);
 assert.equal(signals(rows,config())[1440],null);
 const signal=signals(rows,config({thresholdOnly:true}))[1440];assert.equal(signal.side,'SHORT');assert.equal(signal.move,300);
});


test('window-only strategy does not require a second 30-minute move or cumulative-rise threshold',()=>{
 const rows=flat(),c=config({signalMode:'WINDOW_CHANGE',moveMin:1,surge:80});
 rows[1440]=candle(rows[1440].t,102);rows[1410]=candle(rows[1410].t,102);
 assert.equal(signals(rows,config({moveMin:1,surge:80}))[1440],null);
 assert.deepEqual(signals(rows,c)[1440],{regime:'FAST',side:'SHORT',move:2.0000000000000018,volume:1440000,windowHours:2});
 rows[1320]=candle(rows[1320].t,102);assert.equal(signals(rows,c)[1440].regime,'SLOW');assert.equal(signals(rows,c)[1440].side,'SHORT');
 rows[1440]=candle(rows[1440].t,98);rows[1320]=candle(rows[1320].t,98);assert.equal(signals(rows,c)[1440].side,'LONG');
 assert.equal(signals(rows,config({signalMode:'WINDOW_CHANGE',moveMin:1,mode:'FAST'}))[1440],null);
});

test('directional window uses past closes, exact thresholds, selected side and no future data',()=>{
 const rows=flat();rows[1440]=candle(rows[1440].t,101);rows[1500]=candle(rows[1500].t,99);
 const c=config({signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,moveMin:1});
 assert.equal(signals(rows,c)[1440].side,'SHORT');assert.equal(signals(rows,c)[1500].side,'LONG');
 assert.equal(signals(rows,{...c,mode:'LONG'})[1440],null);assert.equal(signals(rows,{...c,mode:'SHORT'})[1500],null);
 const before=signals(rows,c)[1440];for(let i=1441;i<rows.length;i++)rows[i]=candle(rows[i].t,900);assert.deepEqual(signals(rows,c)[1440],before);
 rows[1410]=candle(rows[1410].t,100.9);assert.equal(signals(rows,c)[1440],null);
});
test('directional windows validate integer minutes and BOTH uses one scenario per price path',()=>{
 for(const windowMinutes of ['',null,0,1.5,1441])assert.throws(()=>config({signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes}));
 assert.throws(()=>config({signalMode:'DIRECTIONAL_WINDOW',mode:'COMPARE',windowMinutes:30}));
 for(const windowMinutes of [1,30,1440])assert.equal(config({signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes}).windowMinutes,windowMinutes);
 const c=config({signalMode:'DIRECTIONAL_WINDOW',mode:'BOTH',windowMinutes:30,moveMin:1,orders:1,tp:.5});const rows=flat();rows[1440]=candle(rows[1440].t,102);rows[1500]=candle(rows[1500].t,98);
 const r=runBacktest(rows,[],c);assert.equal(r.runs.length,2);for(const run of r.runs){assert.equal(run.regime,'BOTH');assert.ok([...run.trades,run.openPosition].filter(Boolean).some(t=>t.side==='LONG'));assert.ok([...run.trades,run.openPosition].filter(Boolean).some(t=>t.side==='SHORT'));}
});

for(const scenario of ['OHLC','OLHC']) for(const side of ['LONG','SHORT']){
 test(`trailing ${side} ${scenario}: activation, continuation, extreme and reversal`,()=>{
  const long=side==='LONG',prices=long?[100,100,101,103,102]:[100,100,99,97,98];
  const r=shortRun(prices.map(p=>[p]),{orders:1,tp:0,trailing:.4,callback:.18},side,scenario),t=r.trades[0];
  assert.equal(t.reason,'TRAIL');assert.equal(t.trailingDetail.bestPrice,long?103:97);
  assert.ok(Math.abs(t.trailingDetail.activationPrice-(long?100.4:99.6))<1e-9);
  assert.equal(t.exit,long?102:98); // gap crosses the stop: cannot fill at a stale stop price
 });
 test(`trailing ${side} ${scenario}: multiple DCA then activation on averaged entry`,()=>{
  const bars=side==='LONG'?[[100],[100],[98],[96],[99],[100],[99]]:[[100],[100],[102],[104],[101],[100],[101]];
  const t=shortRun(bars,{orders:3,tp:0,trailing:.4,callback:.18},side,scenario).trades[0];
  assert.equal(t.levels,3);assert.equal(t.reason,'TRAIL');
  assert.ok(Math.abs(t.trailingDetail.activationPrice-t.average*(side==='LONG'?1.004:.996))<1e-8);
 });
}
test('intrabar trailing activation and reversal differ between OHLC and OLHC',()=>{
 const bars=[[100],[100,102,99,101.9]],c={orders:1,tp:0,trailing:.4,callback:.18};
 const a=shortRun(bars,c),b=shortRun(bars,c,'LONG','OLHC');
 assert.equal(a.trades[0].reason,'TRAIL');assert.equal(b.metrics.trades,0);assert.equal(b.openPosition.reason,'OPEN_END');
 assert.ok(Math.abs(a.trades[0].exit-102*.9982)<1e-8);
});
test('CROSS free wallet supports loss greater than complete grid allocation',()=>{
 const r=shortRun([[100],[100],[120]],{orders:1,tp:0,leverage:10,sl:40},'SHORT'),t=r.openPosition;
 assert.equal(t.reason,'OPEN_END');assert.equal(r.metrics.marginExhaustions,0);assert.equal(t.unrealizedPnl,-200);assert.equal(t.net,null);assert.equal(r.metrics.net,0);
 assert.equal(t.accountAtValuation.wallet,1000);assert.equal(t.accountAtValuation.equity,800);
 assert.equal(t.accountAtValuation.initialMargin,120);assert.equal(t.accountAtValuation.available,680);
});
test('CROSS gap through account exhaustion exits at available price, not theoretical boundary',()=>{
 const t=shortRun([[100],[100],[250]],{orders:1,tp:0,leverage:10,sl:90},'SHORT').trades[0];
 assert.equal(t.reason,'CROSS_LIQUIDATION');assert.equal(t.exit,250);assert.equal(t.net,-1500);
});
test('CROSS funding and fees debit the wallet and can exhaust account without price movement',()=>{
 const c=config({capital:100,budget:100,orders:1,leverage:10,tp:0,fee:.05}),rows=[0,1,2].map(i=>candle(c.startTime+i*MINUTE));
 const r=simulate(rows,[{time:rows[2].t,rate:.2}],c,'FAST','OHLC',[signal,null,null]),t=r.trades[0];
 assert.equal(t.reason,'CROSS_LIQUIDATION');assert.ok(t.accountAtExit.wallet<0);
 assert.ok(Math.abs(r.metrics.finalCapital-c.capital-t.net)<1e-8);
});
test('insufficient initial margin rejects remaining DCA without inventing a liquidation',()=>{
 const r=shortRun([[100],[100],[98],[96]],{capital:100,budget:100,orders:3,tp:0,leverage:10,sl:40});
 assert.equal(r.metrics.rejectedDca,1);assert.equal(r.metrics.marginExhaustions,0);assert.equal(r.openPosition.levels,1);
});

for(const side of ['LONG','SHORT'])test(`CROSS ${side}: exact continuous maintenance boundary`,()=>{
 const long=side==='LONG',bars=[[100],long?[100,100,80,90]:[100,120,100,110]];
 const r=shortRun(bars,{capital:100,budget:100,orders:1,tp:0,leverage:10,sl:40},side),t=r.trades[0];
 assert.equal(t.reason,'CROSS_LIQUIDATION');
 assert.ok(Math.abs(t.exit-(long?900/9.95:1100/10.05))<1e-9);
 assert.ok(Math.abs(t.accountAtExit.equity-t.accountAtExit.maintenance)<1e-8);
});
test('new saved results identify CROSS model and preserve old-results distinction',()=>{
 const r=runBacktest(flat(),[],base);assert.equal(r.engineVersion,3);assert.equal(r.riskModel,'CROSS_ACCOUNT_V1');
});

test('active trailing records the favorable extreme when fixed TP closes first',()=>{
 const t=shortRun([[100],[100,102,100,102]],{orders:1,tp:1,trailing:.4,callback:.18}).trades[0];
 assert.equal(t.reason,'TP');assert.equal(t.trailingDetail.bestPrice,101);
});

for(const side of ['LONG','SHORT'])test(`no TIME or END close: ${side} retains open exposure, fees and funding`,()=>{
 const c=config({maxHours:.1,orders:1,tp:0,fee:.05,slippage:0}),rows=Array.from({length:121},(_,i)=>candle(c.startTime+i*MINUTE,i<2?100:side==='LONG'?99:101)),sig=rows.map(()=>null);sig[0]={...signal,side};
 const funding=[{time:rows[60].t,rate:.001}],r=simulate(rows,funding,c,'FAST','OHLC',sig),p=r.openPosition;
 assert.equal(c.maxHours,undefined);assert.equal(r.metrics.trades,0);assert.equal(r.metrics.wins,0);assert.equal(r.metrics.losses,0);assert.equal(r.metrics.net,0);assert.equal(r.metrics.winRate,null);assert.equal(r.trades.length,0);
 assert.equal(p.status,'OPEN');assert.equal(p.closedAt,null);assert.equal(p.exit,null);assert.equal(p.net,null);assert.equal(p.valuationAt,rows.at(-1).t+MINUTE-1);
 assert.ok(Math.abs(r.metrics.fees-p.fills[0].price*p.quantity*.0005)<1e-9); // entry fee only
 assert.ok(Math.abs(r.metrics.finalWallet-(c.capital-p.fees+p.funding))<1e-9);
 assert.ok(Math.abs(r.metrics.finalCapital-r.metrics.finalWallet-p.unrealizedPnl)<1e-9);
 assert.ok(Math.abs(r.metrics.totalNet-p.netContribution)<1e-9);
 assert.ok(Math.abs(r.metrics.worstFloatingLossPercent-r.metrics.worstFloatingLoss/c.capital*100)<1e-9);
});
test('closed net and open mark-to-market reconcile without inventing a second trade',()=>{
 const c=config({orders:1,tp:1,fee:.05}),prices=[100,100,102,100,100,99],rows=prices.map((p,i)=>candle(c.startTime+i*MINUTE,p)),sig=prices.map(()=>null);sig[0]=signal;sig[3]=signal;
 const r=simulate(rows,[],c,'FAST','OHLC',sig);
 assert.equal(r.metrics.trades,1);assert.equal(r.metrics.openPositions,1);assert.equal(r.trades[0].reason,'TP');
 assert.ok(Math.abs(r.metrics.net-r.trades[0].net)<1e-9);
 assert.ok(Math.abs(r.metrics.totalNet-r.metrics.net-r.openPosition.netContribution)<1e-9);
 assert.equal(r.equity.at(-1).value,r.metrics.finalCapital);
});
test('floating loss is distinct from a profitable realized close',()=>{
 const r=shortRun([[100],[100,100,90,95],[95,102,95,101]],{orders:1},'LONG','OLHC');
 assert.ok(r.metrics.net>0);assert.ok(r.metrics.worstFloatingLoss>0);assert.ok(Math.abs(r.metrics.worstFloatingLossPercent-2)<1e-8);assert.equal(r.openPosition,null);
});


test('percentage budgets compound completed cycles for LONG and SHORT; fixed budgets remain unchanged',()=>{
 for(const side of ['LONG','SHORT'])for(const outcome of ['win','loss']){
  const run=mode=>{const c=config({budgetMode:mode,budget:mode==='PERCENT'?10:100,orders:1,tp:10,sl:10}),rows=Array.from({length:6},(_,i)=>candle(c.startTime+i*MINUTE,100,...(i%2?(side==='LONG')===(outcome==='win')?[111,100,100]:[100,89,100]:[100,100,100]))),sig=rows.map((_,i)=>i%2?null:{...signal,side});return simulate(rows,[],c,'FAST','OHLC',sig);};
  const fixed=run('USDT'),compound=run('PERCENT'),rate=outcome==='win'?.02:-.02;
  assert.equal(compound.metrics.trades,3);
  assert.ok(Math.abs(compound.metrics.finalCapital-1000*(1+rate)**3)<1e-7);
  assert.ok(Math.abs(fixed.metrics.finalCapital-(1000+1000*rate*3))<1e-7);
 }
});
test('budget mode validates percentage bounds independently of capital; legacy is fixed',()=>{
 assert.equal(config().budgetMode,'USDT');assert.doesNotThrow(()=>config({capital:5,budgetMode:'PERCENT',budget:10}));
 for(const patch of [{budgetMode:'OTHER'},{budgetMode:'PERCENT',budget:101},{budgetMode:'PERCENT',budget:0}])assert.throws(()=>config(patch));
});
test('percentage grid freezes allocations through adverse prices and fees',()=>{
 const r=shortRun([[100],[100,100,100,100],[100,100,95,95]],{budgetMode:'PERCENT',budget:10,orders:3,factor:2,step:2,tp:0,fee:.05});
 assert.equal(r.openPosition.levels,3);
 const fills=r.openPosition.fills;assert.equal(fills.length,3);
 // Prices change, but the planned notional weights stay 1:2:4.
 const amounts=fills.map(f=>f.price*f.quantity);
 assert.ok(Math.abs(amounts[1]/amounts[0]-2)<1e-8);assert.ok(Math.abs(amounts[2]/amounts[0]-4)<1e-8);
});
