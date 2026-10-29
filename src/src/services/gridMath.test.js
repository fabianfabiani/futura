import { buildGridPlan } from './gridMath';
import {
  evaluateTrailingTakeProfit,
  trailingActivationPrice,
  trailingStopPrice,
  updateTrailingState
} from './gridMath';

describe('trailing take profit', () => {
  test('SHORT activa 0.65% por debajo de la entrada', () => {
    expect(trailingActivationPrice('SHORT', 100, 0.65)).toBeCloseTo(99.35, 8);
  });

  test('LONG activa 0.65% por encima de la entrada', () => {
    expect(trailingActivationPrice('LONG', 100, 0.65)).toBeCloseTo(100.65, 8);
  });

  test('SHORT callback 0.02% queda por encima del mejor precio', () => {
    expect(trailingStopPrice('SHORT', 99.35, 0.02)).toBeCloseTo(99.36987, 8);
  });

  test('SHORT no cierra con retroceso menor al callback y sí al alcanzar el callback', () => {
    const first = updateTrailingState({ side: 'SHORT', currentPrice: 99, active: true, bestPrice: 99, callbackPercent: 0.02 });
    expect(first.retraced).toBe(false);

    const smallRetrace = updateTrailingState({ side: 'SHORT', currentPrice: 99.01, active: true, bestPrice: first.bestPrice, callbackPercent: 0.02 });
    expect(smallRetrace.retraced).toBe(false);

    const enoughRetrace = updateTrailingState({ side: 'SHORT', currentPrice: 99.02, active: true, bestPrice: first.bestPrice, callbackPercent: 0.02 });
    expect(enoughRetrace.retraced).toBe(true);
  });

  test('SHORT persigue nuevos mínimos y nunca sube el mejor precio', () => {
    const moved = updateTrailingState({ side: 'SHORT', currentPrice: 98, active: true, bestPrice: 99, callbackPercent: 0.02 });
    expect(moved.bestPrice).toBe(98);
    expect(moved.stopPrice).toBeCloseTo(98.0196, 8);
  });

  test('LONG permanece esperando antes del nivel de activación', () => {
    const state = evaluateTrailingTakeProfit({ side: 'LONG', currentPrice: 100.64, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02 });
    expect(state).toEqual(expect.objectContaining({ active: false, activatedNow: false, retraced: false }));
    expect(state.activationPrice).toBeCloseTo(100.65, 8);
  });

  test('LONG se activa exactamente al alcanzar el porcentaje configurado', () => {
    const state = evaluateTrailingTakeProfit({ side: 'LONG', currentPrice: 100.65, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02 });
    expect(state.active).toBe(true);
    expect(state.activatedNow).toBe(true);
    expect(state.bestPrice).toBeCloseTo(100.65, 8);
    expect(state.stopPrice).toBeCloseTo(100.62987, 8);
    expect(state.retraced).toBe(false);
  });

  test('LONG persigue nuevos máximos y mantiene el stop por debajo', () => {
    const state = evaluateTrailingTakeProfit({ side: 'LONG', currentPrice: 102, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02, active: true, bestPrice: 101 });
    expect(state.activatedNow).toBe(false);
    expect(state.bestPrice).toBe(102);
    expect(state.stopPrice).toBeCloseTo(101.9796, 8);
    expect(state.retraced).toBe(false);
  });

  test('LONG no baja su mejor precio y cierra al retroceder el callback', () => {
    const state = evaluateTrailingTakeProfit({ side: 'LONG', currentPrice: 101.97, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02, active: true, bestPrice: 102 });
    expect(state.bestPrice).toBe(102);
    expect(state.stopPrice).toBeCloseTo(101.9796, 8);
    expect(state.retraced).toBe(true);
  });

  test('SHORT completo activa, persigue el mínimo y cierra al retroceder', () => {
    const activated = evaluateTrailingTakeProfit({ side: 'SHORT', currentPrice: 99.35, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02 });
    const advanced = evaluateTrailingTakeProfit({ side: 'SHORT', currentPrice: 98, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02, active: activated.active, bestPrice: activated.bestPrice });
    const closed = evaluateTrailingTakeProfit({ side: 'SHORT', currentPrice: 98.02, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02, active: advanced.active, bestPrice: advanced.bestPrice });
    expect(activated.activatedNow).toBe(true);
    expect(advanced).toEqual(expect.objectContaining({ bestPrice: 98, retraced: false }));
    expect(closed).toEqual(expect.objectContaining({ bestPrice: 98, retraced: true }));
  });

  test('precio inválido no activa ni genera un cierre falso', () => {
    const state = evaluateTrailingTakeProfit({ side: 'SHORT', currentPrice: 0, averagePrice: 100,
      activationPercent: 0.65, callbackPercent: 0.02 });
    expect(state).toEqual(expect.objectContaining({ active: false, activatedNow: false, stopPrice: 0, retraced: false }));
  });
});


test('grid reparte 100 nominales entre seis órdenes incluidas la entrada', () => {
  const p = buildGridPlan({entryPrice: 100, entryNotional: 100, leverage: 20, gridOrders: 6, factor: 1.8, stepPercent: 2});
  expect(p.orders).toHaveLength(6);
  expect(p.totalNotional).toBeCloseTo(100);
  expect(p.totalInitialMargin).toBeCloseTo(5);
  expect(p.orders[1].notional / p.orders[0].notional).toBeCloseTo(1.8);
  expect(p.orders.map(o => o.price)).toEqual([100,98,96,94,92,90]);
});

test('no recorta un grid con precios inválidos', () => {
  expect(buildGridPlan({entryPrice: 100, entryNotional: 100, leverage: 20, gridOrders: 6, factor: 1, stepPercent: 30}).orders).toEqual([]);
});


test('progressive simulation preserves budget and factor while changing only distances',()=>{
 const input={entryPrice:100,entryNotional:100,leverage:10,gridOrders:4,factor:1.8,stepPercent:'ignored',initialStepPercent:2,distanceMultiplier:1.1};
 const p=buildGridPlan(input),fixed=buildGridPlan({...input,stepPercent:2,distanceMultiplier:''});
 expect(p.orders.map(o=>o.price)).toEqual([100,98,95.8,93.38]);expect(p.orders.map(o=>o.notional)).toEqual(fixed.orders.map(o=>o.notional));
 expect(p.totalNotional).toBe(100);expect(buildGridPlan({...input,distanceMultiplier:0}).orders).toEqual([]);
 const q=buildGridPlan({...input,side:'SHORT',distanceMultiplier:.9});expect(q.orders[3].price).toBeCloseTo(105.42);
});
