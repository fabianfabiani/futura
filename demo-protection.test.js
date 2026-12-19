const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDemoProtection, buildProtection } = require('./demo-protection');
const contract = { symbol: 'BTCUSDT', status: 'TRADING', quoteAsset: 'USDT', contractType: 'PERPETUAL',
  filters: [{ filterType: 'PRICE_FILTER', minPrice: '0.01', maxPrice: '1000000', tickSize: '0.01' }] };
const settings = { tpPercent: '0.65', slPercent: '3' };
function fixture({ short = false } = {}) {
  let groups = [];
  let positions = [{ symbol: 'BTCUSDT', positionSide: 'BOTH', quantity: short ? '-1' : '1', entryPrice: '100' }];
  const requests = [], remote = new Map();
  const store = { get: () => JSON.parse(JSON.stringify(groups)), set: value => { groups = JSON.parse(JSON.stringify(value)); } };
  const client = {
    snapshot: async () => ({ positions }), exchangeInfo: async () => ({ symbols: [contract] }),
    markPrice: async () => ({ markPrice: '100' }),
    signed: async (path, params, method = 'GET') => {
      requests.push({ path, params, method });
      if (path.endsWith('/dual')) return { dualSidePosition: false };
      if (path.endsWith('/openAlgoOrders')) return [];
      if (method === 'POST') {
        assert.ok(groups.some(g => g.legs.some(l => l.params.clientAlgoId === params.clientAlgoId && l.status === 'SENDING') || (g.change?.params.clientAlgoId === params.clientAlgoId && g.change.phase === 'SENDING')));
        const result = { clientAlgoId: params.clientAlgoId, symbol: params.symbol, algoStatus: 'NEW', triggerPrice: params.triggerPrice };
        remote.set(params.clientAlgoId, result); return result;
      }
      if (method === 'DELETE') {
        remote.get(params.clientAlgoId).algoStatus = 'CANCELED';
        return { code: '200', clientAlgoId: params.clientAlgoId };
      }
      if (!remote.has(params.clientAlgoId)) throw Error('No encontrada');
      return remote.get(params.clientAlgoId);
    }
  };
  return { client, store, requests, remote, protection: createDemoProtection({ client, store }),
    positions: value => { positions = value; } };
}

test('position configuration enables, cancels and restores only the selected protection',async()=>{
 for(const short of [false,true]){
  const f=fixture({short}),position=(await f.client.snapshot()).positions[0];
  const base={symbol:'BTCUSDT',expectedPosition:position,configure:'LEG'};
  await f.protection.configureLeg({...base,kind:'SL',enabled:true,price:short?'103':'97'});
  let group=f.protection.active('BTCUSDT');const sl=group.legs[0];
  await f.protection.configureLeg({...base,kind:'TP',enabled:true,price:'ignored',percent:'0.655'});
  group=f.protection.active('BTCUSDT');const tp=group.legs.find(l=>l.kind==='TP');
  assert.equal(tp.params.triggerPrice,short?'99.34':'100.66');
  await f.protection.configureLeg({...base,kind:'SL',clientAlgoId:sl.params.clientAlgoId,enabled:false});
  assert.equal(f.remote.get(tp.params.clientAlgoId).algoStatus,'NEW');
  await f.protection.configureLeg({...base,kind:'SL',enabled:true,price:short?'104':'96'});
  assert.equal(f.protection.active('BTCUSDT').legs.filter(l=>l.kind==='SL').length,1);
  assert.equal(f.requests.filter(r=>r.method==='POST').length,3);
  assert.ok(f.requests.filter(r=>r.method==='POST').every(r=>r.params.closePosition==='true'&&!r.params.quantity));
  assert.deepEqual((await f.client.snapshot()).positions,[position]);
 }
});

test('configuration refuses changed positions and never repeats an uncertain protection send',async()=>{
 const f=fixture(),position=(await f.client.snapshot()).positions[0];
 const input={symbol:'BTCUSDT',expectedPosition:position,kind:'SL',enabled:true,price:'97'};
 await assert.rejects(f.protection.configureLeg({...input,expectedPosition:{...position,quantity:'2'}}),/cambió/);
 assert.equal(f.requests.filter(r=>r.method==='POST').length,0);
 const original=f.client.signed;
 f.client.signed=async(...args)=>{const result=await original(...args);if(args[2]==='POST')throw Error('timeout');return result;};
 await assert.rejects(f.protection.configureLeg(input));
 await assert.rejects(f.protection.configureLeg(input));
 assert.equal(f.requests.filter(r=>r.method==='POST').length,1);
 f.client.signed=original;await f.protection.monitor();
 assert.equal(f.protection.active('BTCUSDT').legs[0].status,'NEW');
 assert.equal(f.requests.filter(r=>r.method==='POST').length,1);
});

test('fixed price TP and independently configured trailing survive a position rebase',()=>{
 const group=buildProtection({symbol:'BTCUSDT',quantity:'2',entryPrice:'101'},
  {tpMode:'PRICE',tpPrice:'105',slPercent:'3',trailing:true,activationPercent:'0.65',callbackPercent:'0.02'},contract);
 assert.equal(group.legs.find(l=>l.kind==='TP').params.triggerPrice,'105');
 assert.equal(group.settings.activationPercent,'0.65');
});

test('a canceled protection cannot be recreated by saving an outdated edit',async()=>{
 const f=fixture();const group=await f.protection.install('BTCUSDT',settings),position=(await f.client.snapshot()).positions[0];
 const sl=group.legs.find(l=>l.kind==='SL');
 const input={symbol:'BTCUSDT',kind:'SL',clientAlgoId:sl.params.clientAlgoId,expectedPosition:position};
 await f.protection.configureLeg({...input,enabled:false});
 const posts=f.requests.filter(r=>r.method==='POST').length;
 await assert.rejects(f.protection.configureLeg({...input,enabled:true,price:'96'}),/ya no está activa/);
 assert.equal(f.requests.filter(r=>r.method==='POST').length,posts);
});

test('LONG and SHORT plans use exact price ticks and closePosition only', () => {
  for (const quantity of ['1', '-1']) {
    const group = buildProtection({ symbol: 'BTCUSDT', entryPrice: '100', quantity }, settings, contract);
    assert.deepEqual(group.legs.map(l => l.params.triggerPrice), quantity === '1' ? ['97', '100.65'] : ['103', '99.35']);
    for (const leg of group.legs) {
      assert.equal(leg.params.closePosition, 'true');
      assert.equal(leg.params.workingType, 'MARK_PRICE');
      assert.equal(leg.params.side, quantity === '1' ? 'SELL' : 'BUY');
      assert.equal(leg.params.quantity, undefined);
      assert.equal(leg.params.reduceOnly, undefined);
      assert.ok(leg.params.clientAlgoId.length <= 36);
    }
  }
});
test('non power-of-ten tick rounds to exact multiples', () => {
  const group = buildProtection({ symbol: 'BTCUSDT', entryPrice: '100.03', quantity: '1' }, settings,
    { ...contract, filters: [{ ...contract.filters[0], tickSize: '0.05' }] });
  assert.deepEqual(group.legs.map(l => l.params.triggerPrice), ['97.05', '100.7']);
});
test('invalid protection percentages and zero-distance rounded triggers are rejected', () => {
  for (const tpPercent of ['0', '-1', '100', 'Infinity']) {
    assert.throws(() => buildProtection({ symbol: 'BTCUSDT', entryPrice: '100', quantity: '-1' },
      { ...settings, tpPercent }, contract));
  }
  assert.throws(() => buildProtection({ symbol: 'BTCUSDT', entryPrice: '100', quantity: '1' },
    { ...settings, slPercent: '0.000000000000000001' }, contract));
});
test('installs SL before TP and persists each dispatch', async () => {
  const f = fixture();
  await f.protection.install('BTCUSDT', settings);
  assert.deepEqual(f.requests.filter(r => r.method === 'POST').map(r => r.params.type), ['STOP_MARKET', 'TAKE_PROFIT_MARKET']);
  assert.ok(f.store.get()[0].legs.every(l => l.status === 'NEW'));
});
test('uncertain SL never sends TP and restart queries instead of resending', async () => {
  const f = fixture(); const original = f.client.signed;
  f.client.signed = async (...args) => {
    const result = await original(...args);
    if (args[2] === 'POST') throw Error('timeout after acceptance');
    return result;
  };
  await assert.rejects(f.protection.install('BTCUSDT', settings));
  assert.deepEqual(f.store.get()[0].legs.map(l => l.status), ['UNKNOWN', 'PLANNED']);
  f.client.signed = original;
  const restarted = createDemoProtection({ client: f.client, store: f.store });
  await restarted.monitor();
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 1);
  await restarted.resume('BTCUSDT');
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 2);
  assert.ok(f.store.get()[0].legs.every(l => l.status === 'NEW'));
});
test('uncertain TP preserves confirmed SL and is not duplicated', async () => {
  const f = fixture(); const original = f.client.signed;
  f.client.signed = async (...args) => {
    const result = await original(...args);
    if (args[2] === 'POST' && args[1].type === 'TAKE_PROFIT_MARKET') throw Error('timeout');
    return result;
  };
  await assert.rejects(f.protection.install('BTCUSDT', settings));
  assert.deepEqual(f.store.get()[0].legs.map(l => l.status), ['NEW', 'UNKNOWN']);
  f.client.signed = original;
  await f.protection.monitor();
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 2);
  assert.ok(f.store.get()[0].legs.every(l => l.status === 'NEW'));
});
test('closed position cancels only owned sibling after TP completion', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  const [sl, tp] = f.store.get()[0].legs;
  f.remote.get(tp.params.clientAlgoId).algoStatus = 'FINISHED';
  f.positions([]);
  await f.protection.monitor();
  const deletes = f.requests.filter(r => r.method === 'DELETE');
  assert.equal(deletes.length, 1);
  assert.equal(deletes[0].params.clientAlgoId, sl.params.clientAlgoId);
  assert.equal(f.store.get()[0].closed, true);
});
test('failed account refresh never cancels a live protection', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  f.client.snapshot = async () => { throw Error('offline'); };
  assert.match((await f.protection.monitor()).join(), /offline/);
  assert.equal(f.requests.filter(r => r.method === 'DELETE').length, 0);
});
test('triggered order with remaining position does not cancel its sibling', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  f.remote.get(f.store.get()[0].legs[1].params.clientAlgoId).algoStatus = 'TRIGGERED';
  await f.protection.monitor();
  assert.equal(f.requests.filter(r => r.method === 'DELETE').length, 0);
  assert.equal(f.store.get()[0].closed, false);
});
test('cancellation timeout remains pending and next query confirms without duplicate delete', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings); f.positions([]);
  const original = f.client.signed; let fail = true;
  f.client.signed = async (...args) => {
    const result = await original(...args);
    if (args[2] === 'DELETE' && fail) { fail = false; throw Error('timeout'); }
    return result;
  };
  await f.protection.monitor();
  assert.equal(f.store.get()[0].closed, false);
  await f.protection.monitor();
  assert.equal(f.requests.filter(r => r.method === 'DELETE').length, 2);
  assert.equal(f.store.get()[0].closed, true);
});
test('manual external protective orders prevent duplicate installation', async () => {
  const f = fixture(); const original = f.client.signed;
  f.client.signed = (...args) => args[0].endsWith('/openAlgoOrders') ? [{}] : original(...args);
  await assert.rejects(f.protection.install('BTCUSDT', settings), /Ya hay/);
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 0);
});
test('market already crossed SL refuses to post', async () => {
  const f = fixture(); f.client.markPrice = async () => ({ markPrice: '96' });
  await assert.rejects(f.protection.install('BTCUSDT', settings), /alcanzó/);
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 0);
});
test('position closes between legs: no TP is sent and cleanup cancels SL', async () => {
  const f = fixture(); const original = f.client.signed;
  f.client.signed = async (...args) => {
    const result = await original(...args);
    if (args[2] === 'POST') f.positions([]);
    return result;
  };
  await assert.rejects(f.protection.install('BTCUSDT', settings), /cambió/);
  await f.protection.monitor();
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 1);
  assert.equal(f.store.get()[0].closed, true);
});
test('mismatched query is not trusted and does not cancel protections', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  f.client.signed = async () => ({ symbol: 'OTHERUSDT', clientAlgoId: 'other', algoStatus: 'FINISHED' });
  assert.match((await f.protection.monitor()).join(), /no coincide/);
  assert.equal(f.store.get()[0].closed, false);
});

test('resume never labels canceled or rejected protections as active', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  for (const row of f.remote.values()) row.algoStatus = 'CANCELED';
  await assert.rejects(f.protection.resume('BTCUSDT'), /no están ambas activas/);
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 2);
});
test('fixed TP accepts a price independently of trailing and enforces the tick', () => {
  const position = { symbol: 'BTCUSDT', entryPrice: '100', quantity: '1' };
  const group = buildProtection(position, { tpMode: 'PRICE', tpPrice: '105.25', slPercent: '3' }, contract);
  assert.equal(group.legs[1].params.triggerPrice, '105.25');
  assert.throws(() => buildProtection(position, { tpMode: 'PRICE', tpPrice: '105.255', slPercent: '3' }, contract), /paso/);
  assert.throws(() => buildProtection(position, { tpMode: 'PRICE', tpPrice: '105', slPercent: '3', trailing: true }, contract));
});
const moveInput = (f, kind = 'SL', price = '98') => ({ symbol: 'BTCUSDT', kind, price,
  clientAlgoId: f.store.get()[0].legs.find(l => l.kind === kind).params.clientAlgoId });
test('moving SL cancels only its prior order and confirms the exact replacement', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  const tp = f.store.get()[0].legs[1].params.clientAlgoId;
  const result = await f.protection.move(moveInput(f));
  assert.equal(result.change.phase, 'CONFIRMED'); assert.equal(result.legs[0].params.triggerPrice, '98');
  assert.equal(result.legs[1].params.clientAlgoId, tp);
  assert.equal(f.requests.filter(r => r.method === 'DELETE').length, 1);
  assert.equal(f.remote.get(tp).algoStatus, 'NEW');
});
test('SL can lock in profit when still below the current mark', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  f.client.markPrice = async () => ({ markPrice: '103' });
  assert.equal((await f.protection.move(moveInput(f, 'SL', '101'))).legs[0].params.triggerPrice, '101');
});
test('invalid new level or stale chart id does not cancel existing protection', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  await assert.rejects(f.protection.move(moveInput(f, 'SL', '101')), /alcanzado/);
  await assert.rejects(f.protection.move({ ...moveInput(f), clientAlgoId: 'stale' }), /cambió/);
  assert.equal(f.requests.filter(r => r.method === 'DELETE').length, 0);
});
test('cancellation timeout is recovered by querying without repeating delete', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  const original = f.client.signed;
  f.client.signed = async (...args) => { const value = await original(...args); if (args[2] === 'DELETE') throw Error('timeout'); return value; };
  await assert.rejects(f.protection.move(moveInput(f)), /cancelación/);
  assert.equal(f.store.get()[0].change.phase, 'CANCELING');
  await createDemoProtection({ client: f.client, store: f.store }).monitor();
  assert.equal(f.store.get()[0].change.phase, 'CONFIRMED');
  assert.equal(f.requests.filter(r => r.method === 'DELETE').length, 1);
});
test('uncertain replacement stays pending and is queried instead of resent after restart', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  const original = f.client.signed;
  f.client.signed = async (...args) => { const value = await original(...args); if (args[2] === 'POST') throw Error('timeout'); return value; };
  await assert.rejects(f.protection.move(moveInput(f)), /nuevo no está confirmado/);
  assert.equal(f.store.get()[0].legs[0].status, 'CANCELED');
  await createDemoProtection({ client: f.client, store: f.store }).monitor();
  assert.equal(f.store.get()[0].change.phase, 'CONFIRMED');
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 3);
});
test('rejected replacement never portrays canceled old SL as active', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  const original = f.client.signed;
  f.client.signed = async (...args) => { if (args[2] === 'POST') throw Object.assign(Error('Rejected'), { definitiveRejection: true }); return original(...args); };
  await assert.rejects(f.protection.move(moveInput(f)));
  assert.equal(f.store.get()[0].change.phase, 'FAILED');
  assert.equal(f.store.get()[0].legs[0].status, 'CANCELED');
  assert.equal(f.store.get()[0].legs[0].params.triggerPrice, '97');
  f.client.signed = original;
  assert.equal((await f.protection.move(moveInput(f, 'SL', '96'))).legs[0].params.triggerPrice, '96');
});
test('position closed during cancellation is not reprotected and remaining TP is cleaned', async () => {
  const f = fixture(); await f.protection.install('BTCUSDT', settings);
  const original = f.client.signed;
  f.client.signed = async (...args) => { const value = await original(...args); if (args[2] === 'DELETE') f.positions([]); return value; };
  await f.protection.move(moveInput(f)); await f.protection.monitor();
  assert.equal(f.store.get()[0].closed, true);
  assert.equal(f.requests.filter(r => r.method === 'POST').length, 2);
});

test('grid rebase replaces owned levels for the new average and is idempotent',async()=>{
 const f=fixture();f.positions([{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1',entryPrice:'100',updateTime:1}]);
 const g=await f.protection.install('BTCUSDT',settings);
 const previous={symbol:'BTCUSDT',quantity:'1',entryPrice:'100',updateTime:1};
 const position={symbol:'BTCUSDT',positionSide:'BOTH',quantity:'2',entryPrice:'99.8',updateTime:2};f.positions([position]);
 const input={symbol:'BTCUSDT',groupId:g.id,previous,position,fillId:'fill-1'};
 await f.protection.rebaseGrid(input);
 assert.equal(f.protection.active('BTCUSDT').quantity,'2');
 assert.equal(f.protection.active('BTCUSDT').gridRebase.done,true);
 const posts=f.requests.filter(r=>r.method==='POST').length;
 assert.equal(posts,4);await f.protection.rebaseGrid(input);
 assert.equal(f.requests.filter(r=>r.method==='POST').length,posts);
});
test('grid rebase recovers ambiguous protective replacement without a duplicate',async()=>{
 const f=fixture();f.positions([{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1',entryPrice:'100',updateTime:1}]);
 const g=await f.protection.install('BTCUSDT',settings);
 const previous={symbol:'BTCUSDT',quantity:'1',entryPrice:'100',updateTime:1};
 const position={symbol:'BTCUSDT',positionSide:'BOTH',quantity:'2',entryPrice:'99.8',updateTime:2};f.positions([position]);
 const input={symbol:'BTCUSDT',groupId:g.id,previous,position,fillId:'fill-1'};
 const original=f.client.signed;let fail=true;f.client.signed=async(...args)=>{const r=await original(...args);if(args[2]==='POST'&&fail){fail=false;throw Error('timeout');}return r;};
 await assert.rejects(f.protection.rebaseGrid(input));
 const restarted=createDemoProtection({client:f.client,store:f.store});await restarted.rebaseGrid(input);
 assert.equal(f.requests.filter(r=>r.method==='POST').length,4);
 assert.equal(restarted.active('BTCUSDT').gridRebase.done,true);
});

test('adopting a confirmed reduction preserves protective prices and never replaces orders',async()=>{
 const f=fixture();const previous={symbol:'BTCUSDT',positionSide:'BOTH',quantity:'1',entryPrice:'100',updateTime:1};f.positions([previous]);const g=await f.protection.install('BTCUSDT',settings);
 const position={...previous,quantity:'0.75',updateTime:2};f.positions([position]);
 const before=f.requests.filter(r=>r.method==='POST'||r.method==='DELETE').length;
 const input={symbol:'BTCUSDT',groupId:g.id,previous,position,orderId:'reduction'};
 await f.protection.adoptReduction(input);await f.protection.adoptReduction(input);
 assert.equal(f.requests.filter(r=>r.method==='POST'||r.method==='DELETE').length,before);
 assert.equal(f.protection.active('BTCUSDT').quantity,'0.75');assert.deepEqual(f.protection.active('BTCUSDT').legs.map(l=>l.params.triggerPrice),['97','100.65']);
});

test('externally changed trigger under same id blocks moving and never cancels the order',async()=>{
 const f=fixture();const g=await f.protection.install('BTCUSDT',settings);const leg=g.legs.find(l=>l.kind==='SL');f.remote.get(leg.params.clientAlgoId).triggerPrice='96';
 await assert.rejects(f.protection.move({symbol:'BTCUSDT',kind:'SL',clientAlgoId:leg.params.clientAlgoId,price:'98'}),/fuera de la aplicación/);
 assert.equal(f.requests.filter(r=>r.method==='DELETE').length,0);
});


test('explicit chart cancellation removes only the selected owned leg and never recreates it',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);const g=f.protection.list()[0],sl=g.legs.find(l=>l.kind==='SL');
 await f.protection.cancelLeg({symbol:'BTCUSDT',kind:'SL',clientAlgoId:sl.params.clientAlgoId,expectedPosition:{quantity:'1',entryPrice:'100'}});
 const count=f.requests.filter(r=>r.method==='POST').length;await f.protection.monitor();
 assert.equal(f.protection.list()[0].legs.find(l=>l.kind==='SL').status,'CANCELED');assert.equal(f.protection.list()[0].legs.find(l=>l.kind==='TP').status,'NEW');assert.equal(f.requests.filter(r=>r.method==='POST').length,count);
 await assert.rejects(f.protection.cancelLeg({symbol:'BTCUSDT',kind:'TP',clientAlgoId:'foreign',expectedPosition:{quantity:'1',entryPrice:'100'}}));
});

test('chart action adopts an externally replaced full-position SL only after old leg is canceled',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);
 const old=f.protection.active('BTCUSDT').legs.find(l=>l.kind==='SL');
 f.remote.get(old.params.clientAlgoId).algoStatus='CANCELED';
 const replacement={...old.params,clientAlgoId:'binance-replacement',triggerPrice:'96',algoStatus:'NEW'};
 f.remote.set(replacement.clientAlgoId,replacement);
 const original=f.client.signed;f.client.signed=async(path,p,m)=>path.endsWith('/openAlgoOrders')?[replacement]:original(path,p,m);
 const result=await f.protection.move({symbol:'BTCUSDT',kind:'SL',clientAlgoId:replacement.clientAlgoId,price:'95',expectedTriggerPrice:'96',expectedPosition:{quantity:'1',entryPrice:'100',updateTime:undefined}});
 assert.equal(result.change.phase,'CONFIRMED');assert.equal(result.legs.find(l=>l.kind==='SL').params.triggerPrice,'95');
});

test('chart cannot adopt a replacement while the previous leg still exists',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);
 const old=f.protection.active('BTCUSDT').legs.find(l=>l.kind==='TP');
 const replacement={...old.params,clientAlgoId:'foreign',algoStatus:'NEW'};
 const original=f.client.signed;f.client.signed=async(path,p,m)=>path.endsWith('/openAlgoOrders')?[replacement]:original(path,p,m);
 await assert.rejects(f.protection.cancelLeg({symbol:'BTCUSDT',kind:'TP',clientAlgoId:'foreign',expectedPosition:{quantity:'1',entryPrice:'100'}}),/sigue activa/);
 assert.equal(f.requests.filter(r=>r.method==='DELETE').length,0);
});


test('external full-position TP can be moved without an existing app protection group',async()=>{
 const f=fixture();const external={clientAlgoId:'external-tp',symbol:'BTCUSDT',positionSide:'BOTH',side:'SELL',type:'TAKE_PROFIT_MARKET',closePosition:true,triggerPrice:'105',workingType:'CONTRACT_PRICE',algoStatus:'NEW'};
 f.remote.set(external.clientAlgoId,external);const signed=f.client.signed;
 f.client.signed=async(path,p,m)=>path.endsWith('/openAlgoOrders')?[external]:signed(path,p,m);
 const group=await f.protection.move({symbol:'BTCUSDT',kind:'TP',clientAlgoId:external.clientAlgoId,expectedTriggerPrice:'105',price:'106',expectedPosition:{quantity:'1',entryPrice:'100',updateTime:undefined}});
 assert.equal(group.change.phase,'CONFIRMED');assert.equal(group.legs.find(l=>l.kind==='TP').params.triggerPrice,'106');
 assert.equal(group.legs.find(l=>l.kind==='TP').params.workingType,'CONTRACT_PRICE');assert.equal(group.legs.some(l=>l.kind==='SL'),false);
});

test('background protection maintenance yields between complete groups',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);const group=f.store.get()[0];f.store.set([group,{...group,id:'another'}]);
 let checks=0;f.requests.length=0;await f.protection.monitor(undefined,()=>++checks>1);
 assert.equal(checks,2);assert.equal(f.requests.filter(r=>r.path.endsWith('/algoOrder')&&r.method==='GET').length,2);
});

test('monitor recovers never-sent protection after a pre-dispatch read failure without duplicating SL',async()=>{
 const f=fixture();const mark=f.client.markPrice;let reads=0;
 f.client.markPrice=async()=>{if(++reads===2)throw Error('network');return mark();};
 await assert.rejects(f.protection.install('BTCUSDT',settings),/network/);
 assert.deepEqual(f.protection.active('BTCUSDT').legs.map(l=>l.status),['NEW','PLANNED']);
 f.client.markPrice=mark;await f.protection.monitor();await f.protection.monitor();
 assert.equal(f.requests.filter(r=>r.method==='POST').length,2);
 assert.ok(f.protection.active('BTCUSDT').legs.every(l=>l.status==='NEW'));
});
test('planned protection recovery refuses changed positions and crossed prices',async()=>{
 for(const changed of [true,false]){
 const f=fixture();f.client.markPrice=async()=>{throw Error('network');};
 await assert.rejects(f.protection.install('BTCUSDT',settings));
 f.client.markPrice=async()=>({markPrice:changed?'100':'90'});
 if(changed)f.positions([{symbol:'BTCUSDT',quantity:'2',entryPrice:'100'}]);
 await f.protection.monitor();assert.equal(f.requests.filter(r=>r.method==='POST').length,0);
 }
});

test('monitor adopts an externally moved TP only with matching full-position identity',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);const g=f.protection.active('BTCUSDT'),tp=g.legs.find(l=>l.kind==='TP');
 Object.assign(f.remote.get(tp.params.clientAlgoId),{triggerPrice:'102',orderType:tp.params.type,side:tp.params.side,positionSide:'BOTH',closePosition:true});
 await f.protection.monitor();assert.equal(f.protection.active('BTCUSDT').legs.find(l=>l.kind==='TP').params.triggerPrice,'102');assert.equal(f.requests.filter(r=>r.method==='POST').length,2);
});
test('missing replacement is resolved only after separated queries and no open match, without resend',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);const g=f.store.get()[0],sl=g.legs[0];sl.status='CANCELED';f.remote.get(sl.params.clientAlgoId).algoStatus='CANCELED';
 g.change={kind:sl.kind,oldId:sl.params.clientAlgoId,params:{...sl.params,clientAlgoId:'missing'},phase:'UNKNOWN'};f.store.set([g]);
 const signed=f.client.signed;f.client.signed=async(path,p,m)=>{if(p.clientAlgoId==='missing')throw Object.assign(Error('not found'),{code:-2013});return signed(path,p,m);};
 await f.protection.monitor();let next=f.store.get()[0];assert.equal(next.change.phase,'UNKNOWN');assert.ok(next.change.absentSince);
 next.change.absentSince-=61000;f.store.set([next]);await f.protection.monitor();assert.equal(f.store.get()[0].change.phase,'FAILED');assert.equal(f.requests.filter(r=>r.method==='POST').length,2);
});

test('failed absent SL replacement adopts unique verified external SL and preserves its rebase price',async()=>{
 for(const count of [1,2]){
 const f=fixture();await f.protection.install('BTCUSDT',settings);const g=f.store.get()[0],sl=g.legs[0];sl.status='CANCELED';f.remote.get(sl.params.clientAlgoId).algoStatus='CANCELED';
 g.gridRebase={fillId:'fill',targets:[{kind:sl.kind,price:'98'}],done:false};
 g.change={kind:sl.kind,oldId:sl.params.clientAlgoId,params:{...sl.params,clientAlgoId:'missing'},phase:'UNKNOWN',absentSince:Date.now()-61000};f.store.set([g]);
 const signed=f.client.signed;f.client.signed=async(path,p,m)=>{
 if(p.clientAlgoId==='missing')throw Object.assign(Error('not found'),{code:-2013});
 if(path.endsWith('/openAlgoOrders'))return Array.from({length:count},(_,i)=>({symbol:'BTCUSDT',clientAlgoId:'external'+i,algoStatus:'NEW',orderType:sl.params.type,side:sl.params.side,positionSide:'BOTH',closePosition:true,triggerPrice:'96',workingType:'MARK_PRICE'}));
 if(p.clientAlgoId==='external0')return {symbol:'BTCUSDT',clientAlgoId:'external0',algoStatus:'NEW',triggerPrice:'96'};
 return signed(path,p,m);};
 await f.protection.monitor();const updated=f.store.get()[0];assert.equal(updated.change.phase,'FAILED');
 assert.equal(updated.legs[0].status,count===1?'NEW':'CANCELED');assert.equal(updated.gridRebase.targets[0].price,count===1?'96':'98');assert.equal(f.requests.filter(r=>r.method==='POST').length,2);
 }
});


test('canceled replacement with FAILED change adopts the current full-position SL without writes',async()=>{
 for(const scenario of ['valid','ambiguous','partial','changed','version','wrongSide']){
  const f=fixture();await f.protection.install('BTCUSDT',settings);const g=f.store.get()[0],sl=g.legs[0];
  sl.status='CANCELED';f.remote.get(sl.params.clientAlgoId).algoStatus='CANCELED';g.change={kind:'SL',phase:'FAILED',params:{...sl.params,clientAlgoId:'canceled-replacement'}};
  g.gridRebase={targets:[{kind:'SL',price:'97'}],done:true};f.store.set([g]);
  const external={symbol:'BTCUSDT',clientAlgoId:'latest-external',algoStatus:'NEW',orderType:sl.params.type,side:scenario==='wrongSide'?'BUY':sl.params.side,positionSide:'BOTH',closePosition:scenario!=='partial',triggerPrice:'90',workingType:'MARK_PRICE'};
  const signed=f.client.signed;f.client.signed=async(path,p,m='GET')=>{
   assert.equal(m,'GET','reconciliation must not submit or cancel');
   if(path.endsWith('/openAlgoOrders')){
    if(scenario==='changed')f.positions([{symbol:'BTCUSDT',quantity:'2',entryPrice:'100'}]);
    if(scenario==='version')f.positions([{symbol:'BTCUSDT',quantity:'1',entryPrice:'100',updateTime:2}]);
    return scenario==='ambiguous'?[external,{...external,clientAlgoId:'second'}]:[external];
   }
   if(p.clientAlgoId==='latest-external')return external;
   return signed(path,p,m);
  };
  await f.protection.monitor();const result=f.store.get()[0];
  assert.equal(result.legs[0].status,scenario==='valid'?'NEW':'CANCELED');
  assert.equal(result.gridRebase.targets[0].price,scenario==='valid'?'90':'97');
  if(scenario==='valid'){await f.protection.monitor();assert.equal(f.store.get()[0].retired.length,1);}
 }
});


function missingFlatFixture(obstruction='',symbol='AINUSDT'){
 const group={id:'orphan-'+symbol,symbol,direction:'SHORT',entryPrice:'0.3176323956443',quantity:'-551',positionVersion:1793554608417,createdAt:Date.now()-120000,closed:false,settings:{tpPercent:'8',slPercent:'60',trailing:true,activationPercent:'0.65',callbackPercent:'0.02'},legs:[
  {kind:'SL',status:'UNKNOWN',params:{clientAlgoId:'missing-sl',symbol,type:'STOP_MARKET',side:'BUY',closePosition:'true',triggerPrice:'0.50821'}},
  {kind:'TP',status:'PLANNED',params:{clientAlgoId:'never-sent-tp',symbol,type:'TAKE_PROFIT_MARKET',side:'BUY',closePosition:'true',triggerPrice:'0.29222'}}]};
 if(obstruction==='recent')group.legs[0].submittedAt=Date.now();
 if(obstruction==='replacement')group.change={phase:'UNKNOWN',kind:'SL',oldId:'missing-sl',params:{...group.legs[0].params,clientAlgoId:'new-missing'}};
 let groups=[group],snapshots=0;const requests=[];
 const client={environment:'REAL',snapshot:async()=>{
  snapshots++;if(obstruction==='snapshot')throw Error('offline');
  return {assets:[{asset:'USDT',availableBalance:'5000'}],positions:obstruction==='position'||(obstruction==='race'&&snapshots>=2)?[{symbol,quantity:'-551',entryPrice:group.entryPrice}]:[]};
 },signed:async(path,params,method='GET')=>{
  requests.push({path,method});assert.equal(method,'GET','reconciliation must never send/cancel a real order');
  if(obstruction==='credentials')throw Object.assign(Error('account changed'),{code:'ACCOUNT_CHANGED'});
  if(path.endsWith('/algoOrder'))throw Object.assign(Error('Binance -2013'),{code:-2013});
  if(path.endsWith('/dual'))return {dualSidePosition:false};
  if(path.endsWith('/multiAssetsMargin'))return {multiAssetsMargin:false};
  if(obstruction==='network')throw Error('network');
  if(obstruction==='malformed')return {};
  if(path.endsWith('/openOrders'))return obstruction==='normal'?[{symbol,clientOrderId:'external'}]:[];
  if(path.endsWith('/openAlgoOrders'))return obstruction==='conditional'?[{symbol,clientAlgoId:'external'}]:[];
  throw Error('Unexpected read '+path);
 }};
 const store={get:()=>structuredClone(groups),set:value=>groups=structuredClone(value)};
 return {client,store,requests,protection:createDemoProtection({client,store})};
}
test('missing SL and never-sent TP archive a verified flat cycle without fabricating order outcomes',async()=>{
 for(const symbol of ['AINUSDT','ORDERUSDT','BIRBUSDT']){
  const f=missingFlatFixture('',symbol),before=f.store.get()[0];assert.deepEqual(await f.protection.monitor(symbol),[]);
  const after=f.store.get()[0];assert.equal(after.closed,true);assert.equal(after.resolution,'RECONCILED_FLAT');assert.equal(after.historicalOutcome,'UNKNOWN');assert.deepEqual(after.legs,before.legs);assert.equal(f.protection.active(symbol),undefined);
  assert.ok(f.requests.some(r=>r.path.endsWith('/openOrders')));assert.ok(f.requests.some(r=>r.path.endsWith('/openAlgoOrders')));
  const n=f.requests.length;await f.protection.monitor();assert.equal(f.requests.length,n,'archived cycle never resumes');
 }
});
test('missing protection never archives live exposure, incomplete evidence, changed accounts or a recent send',async()=>{
 for(const obstruction of ['position','normal','conditional','snapshot','network','malformed','credentials','recent','race','replacement']){
  const f=missingFlatFixture(obstruction);const warnings=await f.protection.monitor('AINUSDT');
  assert.ok(warnings.length,obstruction);assert.equal(f.store.get()[0].closed,false,obstruction);
 }
});
test('automatic activation reconciles the AINUSDT orphan first and arms without sending any order',async()=>{
 const f=missingFlatFixture();const {createDemoOrders}=require('./demo-orders');const {createAutomaticTrading}=require('./automatic-trading');
 const orders=createDemoOrders({client:f.client,protection:f.protection,journal:{get:()=>null,history:()=>[]}});let records=[];
 const automatic=createAutomaticTrading({client:f.client,orders,store:{get:()=>records,set:r=>records=r}});
 const result=await automatic.arm({entryType:'MARKET',firstPricePercent:0,maxOpenPositions:5,leverage:20,marginType:'CROSSED',budget:{unit:'USDT',amount:'10'},protection:{tpPercent:'8',slPercent:'60'},profiles:[{id:'alert',enabled:true,direction:'BOTH',threshold:3,windowMinutes:30,minPrice:0,minVolume:0}]});
 assert.equal(result.enabled,true);assert.equal(f.store.get()[0].closed,true);assert.ok(f.requests.every(r=>r.method==='GET'));automatic.stop();
});

test('explicit drag adopts a resized live position and preserves the other protection',async()=>{
 const f=fixture();const group=await f.protection.install('BTCUSDT',settings);const sl=group.legs.find(l=>l.kind==='SL'),tp=group.legs.find(l=>l.kind==='TP');
 f.positions([{symbol:'BTCUSDT',positionSide:'BOTH',quantity:'2',entryPrice:'99',updateTime:10}]);
 await f.protection.move({symbol:'BTCUSDT',kind:'SL',clientAlgoId:sl.params.clientAlgoId,price:'96'});
 const after=f.protection.active('BTCUSDT');assert.equal(after.quantity,'2');assert.equal(after.entryPrice,'99');assert.equal(f.remote.get(tp.params.clientAlgoId).algoStatus,'NEW');
});
test('explicit trailing configuration can refresh resized position without resending protections',async()=>{
 const f=fixture();await f.protection.install('BTCUSDT',settings);const pos={symbol:'BTCUSDT',positionSide:'BOTH',quantity:'2',entryPrice:'99',updateTime:10};f.positions([pos]);
 const before=f.requests.filter(r=>r.method==='POST').length;
 const group=await f.protection.trailingSettings({symbol:'BTCUSDT',enabled:true,tpPercent:'1',activationPercent:'1',callbackPercent:'0.1'},pos);
 assert.equal(group.quantity,'2');assert.equal(group.settings.trailing,true);assert.equal(f.requests.filter(r=>r.method==='POST').length,before);
});


test('protection preflight overlaps independent reads but waits for all before sending', async () => {
  const f=fixture(), original={...f.client}, gates=[], started=[];
  const hold=(name,value)=>{started.push(name);return new Promise(resolve=>gates.push(()=>resolve(value)));};
  f.client.signed=(path,params,method='GET')=>method==='GET'&&path.endsWith('/dual')?hold('mode',{dualSidePosition:false}):method==='GET'&&path.endsWith('/openAlgoOrders')?hold('orders',[]):original.signed(path,params,method);
  f.client.snapshot=async()=>hold('position',await original.snapshot());
  f.client.exchangeInfo=async()=>hold('contract',await original.exchangeInfo());
  const task=f.protection.install('BTCUSDT',settings);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(started.sort(),['contract','mode','orders','position']);
  assert.equal(f.requests.filter(r=>r.method==='POST').length,0);
  f.client.snapshot=original.snapshot;f.client.exchangeInfo=original.exchangeInfo;
  const last=gates.pop();for(const release of gates)release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.requests.filter(r=>r.method==='POST').length,0);
  last();await task;
  assert.equal(f.requests.filter(r=>r.method==='POST').length,2);
});

test('failed concurrent protection preflight never submits protection orders',async()=>{
  const f=fixture();f.client.exchangeInfo=async()=>{throw Error('unavailable');};
  await assert.rejects(f.protection.install('BTCUSDT',settings),/unavailable/);
  assert.equal(f.requests.filter(r=>r.method==='POST').length,0);
});

test('stale replacement after cancellation unlocks fresh fixed TP without replay',async()=>{
  const f=fixture({short:true});
  await f.protection.install('BTCUSDT',settings);
  const original=f.client.signed;
  const position={...(await f.client.snapshot()).positions[0],updateTime:2};
  f.client.signed=async(...args)=>{
    const response=await original(...args);
    if(args[2]==='DELETE')f.positions([position]);
    return response;
  };
  await assert.rejects(f.protection.move(moveInput(f,'TP','98')),/tras la cancelación/);
  assert.equal(f.store.get()[0].change.phase,'FAILED');
  await f.protection.monitor();
  assert.equal(f.requests.filter(r=>r.method==='POST').length,2);
  await f.protection.configureLeg({symbol:'BTCUSDT',expectedPosition:position,kind:'TP',enabled:true,price:'97'});
  const group=f.protection.active('BTCUSDT');
  assert.equal(group.settings.tpMode,'PRICE');
  assert.equal(group.settings.tpPrice,'97');
  assert.equal(f.requests.filter(r=>r.method==='POST').length,3);
});
test('stopping trailing preserves unresolved exchange replacement without sending orders',async()=>{
  const f=fixture();await f.protection.install('BTCUSDT',settings);
  const [group]=f.store.get();group.settings.trailing=true;group.change={phase:'UNKNOWN'};f.store.set([group]);
  const count=f.requests.length;
  await f.protection.trailingSettings({symbol:'BTCUSDT',enabled:false},(await f.client.snapshot()).positions[0]);
  assert.equal(f.requests.length,count);
  assert.equal(f.store.get()[0].settings.trailing,false);
  assert.equal(f.store.get()[0].change.phase,'UNKNOWN');
});
