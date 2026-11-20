export function periodBounds(date, period) {
  const start = new Date(date + 'T00:00:00');
  if (period === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  if (period === 'month') start.setDate(1);
  const end = new Date(start);
  if (period === 'month') end.setMonth(end.getMonth() + 1);
  else end.setDate(end.getDate() + (period === 'week' ? 7 : 1));
  return { start: +start, end: +end };
}
export function statistics(rows, date, period, symbol = '') {
  const { start, end } = periodBounds(date, period);
  const seen = new Set();
  const selected = rows.filter(r => {
    const key = `${r.symbol}:${r.id}:${r.closedAt}`;
    if (seen.has(key) || r.closedAt < start || r.closedAt >= end || (symbol && r.symbol !== symbol)) return false;
    seen.add(key); return true;
  });
  const valid = selected.filter(r => r.net != null && Number.isFinite(Number(r.net))).sort((a,b) => a.closedAt-b.closedAt);
  let total=0, peak=0, drawdown=0, gains=0, losses=0, fees=0, wins=0;
  for (const r of valid) {
    const n=Number(r.net); total+=n; peak=Math.max(peak,total); drawdown=Math.max(drawdown,peak-total);
    if(n>0){gains+=n;if(!r.realized||r.hasResult)wins++;}else losses+=n;
    fees+=Number(r.fees?.USDT||0);
  }
  const bins=[];
  for(let t=start;t<end;){
    const next=new Date(t);
    if(period==='day')next.setHours(next.getHours()+1);else next.setDate(next.getDate()+1);
    const closed=valid.filter(r=>r.closedAt>=t&&r.closedAt<+next);
    bins.push({at:t,end:+next,count:closed.filter(r=>!r.realized||r.hasResult).length,net:closed.reduce((a,r)=>a+Number(r.net),0)});t=+next;
  }
  let cumulative=0;for(const bin of bins){cumulative+=bin.net;bin.cumulative=cumulative;}
  return {start,end,bins,total,gains,losses,fees,wins,count:valid.filter(r=>!r.realized||r.hasResult).length,winRate:valid.filter(r=>!r.realized||r.hasResult).length?100*wins/valid.filter(r=>!r.realized||r.hasResult).length:null,drawdown,excluded:selected.length-valid.length};
}
export function localDate(value=new Date()) {
 const d=new Date(value);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
