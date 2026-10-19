import {statistics,periodBounds,localDate} from './tradingStatistics';
const row=(id,date,net,symbol='BTCUSDT')=>({id,symbol,closedAt:+new Date(date),net,fees:{USDT:1}});
test('calendar periods include last instant and exclude following period, with Monday weeks',()=>{
 const b=periodBounds('2026-10-15','week');expect(localDate(b.start)).toBe('2026-10-12');expect(localDate(b.end)).toBe('2026-10-19');
 const m=periodBounds('2026-02-20','month');expect(localDate(m.end)).toBe('2026-03-01');
 expect(statistics([row('a','2026-02-28T23:59:59',2),row('b','2026-03-01T00:00:00',10)],'2026-02-20','month').total).toBe(2);
});
test('net curve deduplicates closes, excludes unknown net and calculates per-close drawdown',()=>{
 const a=row('a','2026-10-15T10:00:00',10);
 const data=statistics([a,a,row('b','2026-10-15T10:05:00',-7),row('c','2026-10-15T10:06:00',5),row('d','2026-10-15T11:00:00',null)],'2026-10-15','day');
 expect(data).toMatchObject({total:8,gains:15,losses:-7,drawdown:7,count:3,fees:3,excluded:1});expect(data.winRate).toBeCloseTo(200/3);expect(data.bins[10].cumulative).toBe(8);
});
test('symbol filter and empty periods never mix results',()=>{
 const rows=[row('a','2026-10-15T12:00:00',4),row('b','2026-10-15T13:00:00',-9,'ETHUSDT')];
 expect(statistics(rows,'2026-10-15','month','ETHUSDT').total).toBe(-9);expect(statistics(rows,'2026-09-15','month').count).toBe(0);
});
