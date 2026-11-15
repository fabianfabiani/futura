const REVERSAL='VOLATILITY_REVERSAL',CONTINUATION='VOLATILITY_CONTINUATION',EMA_CROSS='INDICATORS_EMA_CROSS';
function validateStrategy(c){
 const id=c.entryStrategy??REVERSAL,version=c.strategyVersion??1;
 if(![REVERSAL,CONTINUATION,EMA_CROSS].includes(id)||version!==1)throw Error('Estrategia de investigación o versión no compatible.');
 if((id===CONTINUATION||id===EMA_CROSS)&&c.signalMode!=='DIRECTIONAL_WINDOW')throw Error('Continuación requiere variación por ventana y dirección explícita.');
 if(id===EMA_CROSS&&(!c.technicalFilters?.ema?.enabled||c.technicalFilters.ema.rule!=='CROSS'))throw Error('Indicadores independientes requiere EMA activada con regla Cruce.');
 return {entryStrategy:id,strategyVersion:version};
}
function volatilitySide(move,strategy=REVERSAL){return strategy===CONTINUATION?(move>0?'LONG':'SHORT'):(move>0?'SHORT':'LONG');}
module.exports={REVERSAL,CONTINUATION,EMA_CROSS,validateStrategy,volatilitySide};
