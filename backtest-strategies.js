const REVERSAL='VOLATILITY_REVERSAL',CONTINUATION='VOLATILITY_CONTINUATION';
function validateStrategy(c){
 const id=c.entryStrategy??REVERSAL,version=c.strategyVersion??1;
 if(![REVERSAL,CONTINUATION].includes(id)||version!==1)throw Error('Estrategia de investigación o versión no compatible.');
 if(id===CONTINUATION&&c.signalMode!=='DIRECTIONAL_WINDOW')throw Error('Continuación requiere variación por ventana y dirección explícita.');
 return {entryStrategy:id,strategyVersion:version};
}
function volatilitySide(move,strategy=REVERSAL){return strategy===CONTINUATION?(move>0?'LONG':'SHORT'):(move>0?'SHORT':'LONG');}
module.exports={REVERSAL,CONTINUATION,validateStrategy,volatilitySide};
