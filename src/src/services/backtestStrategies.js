export const REVERSAL='VOLATILITY_REVERSAL',CONTINUATION='VOLATILITY_CONTINUATION',EMA_CROSS='INDICATORS_EMA_CROSS';
export const strategyName=c=>c?.entryStrategy===EMA_CROSS?'Indicadores · Cruce EMA':c?.entryStrategy===CONTINUATION?'Volatilidad · Continuación':c?.entryStrategy===REVERSAL||c?.signalMode==='DIRECTIONAL_WINDOW'?'Volatilidad · Reversión':'Estrategia anterior';
export const strategyRule=c=>c?.entryStrategy===EMA_CROSS?'Cruce alcista EMA → LONG; bajista → SHORT, al cierre de la vela técnica. No requiere variación de precio.':c?.entryStrategy===CONTINUATION?'Subida → LONG; bajada → SHORT. Los filtros opcionales confirman el lado de entrada.':'Subida → SHORT; bajada → LONG.';
export const hasTechnicalFilters=c=>['ema','rsi','stochastic','atr','bollinger'].some(key=>c?.technicalFilters?.[key]?.enabled);

export const canCreateLiveAlert=c=>!!c&&!hasTechnicalFilters(c)&&(!c.entryStrategy||c.entryStrategy===REVERSAL)&&(c.strategyVersion===undefined||c.strategyVersion===1)&&c.signalMode==='DIRECTIONAL_WINDOW';


export const technicalSummary=c=>{const f=c?.technicalFilters;if(!hasTechnicalFilters(c))return "Sin filtros técnicos";return `${f.timeframe} min · ${[f.ema?.enabled?`EMA ${f.ema.fast}/${f.ema.slow} (${({ALIGNMENT:'alineación',PRICE_SLOPE:'pendiente',CROSS:'cruce'})[f.ema.rule]||f.ema.rule})`:null,f.rsi?.enabled?`RSI ${f.rsi.period} ${f.rsi.lower}/${f.rsi.upper} (${({MOMENTUM:'impulso',REVERSION:'sobrecompra/sobreventa',CROSS:'cruce'})[f.rsi.rule]||f.rsi.rule})`:null,

 f.stochastic?.enabled?`Estocástico ${f.stochastic.period}/${f.stochastic.smooth}/${f.stochastic.d} ${f.stochastic.lower}/${f.stochastic.upper} (${({REVERSION:'sobrecompra/sobreventa',MOMENTUM:'impulso',CROSS:'cruce'})[f.stochastic.rule]})`:null,

 f.atr?.enabled?`ATR ${f.atr.period} · ${f.atr.minPercent}–${f.atr.maxPercent}%`:null,

 f.bollinger?.enabled?`Bollinger ${f.bollinger.period} × ${f.bollinger.deviations} (${({BREAKOUT:'ruptura',REVERSION:'reversión',REENTRY:'retorno',EXPANSION:'expansión',CONTRACTION:'contracción'})[f.bollinger.rule]})`:null].filter(Boolean).join(" + ")} · todos deben confirmar`;};
