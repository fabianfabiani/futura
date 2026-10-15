import { subscribeMarkPrices } from './markPrices';

test('mark stream rejects stale, invalid and out-of-order updates; cleanup prevents reconnect', () => {
  jest.useFakeTimers();
  let socket;
  const receive = jest.fn();
  const stop = subscribeMarkPrices(['BTCUSDT'],receive,()=>(socket={close:jest.fn()}));
  const now=Date.now();
  const send=(p,E,s='BTCUSDT')=>socket.onmessage({data:JSON.stringify({data:{e:'markPriceUpdate',s,p,E}})});
  send('100',now-6000); send('100',now+10000); send('-1',now); send('100',now,'ETHUSDT');
  expect(receive).not.toHaveBeenCalled();
  send('100',now); send('101',now-1);
  expect(receive).toHaveBeenCalledTimes(1);
  expect(receive.mock.calls[0][0].BTCUSDT.price).toBe(100);
  send('102',now+2000);
  expect(receive.mock.calls[1][0].BTCUSDT.price).toBe(102);
  stop(); expect(jest.getTimerCount()).toBe(0); jest.useRealTimers();
});
