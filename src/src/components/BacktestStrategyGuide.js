import React from 'react';
import {Box,Typography} from '@mui/material';
import {filterDefaults} from './BacktestTechnicalFilters';
import {EMA_CROSS,CONTINUATION,strategyName} from '../services/backtestStrategies';

const pink='#ff819e',green='#53d6b9',muted='#8c9da7',white='#e5ecef';
const rules={CROSS:'Cruce',ALIGNMENT:'Precio y alineación',PRICE_SLOPE:'Precio y pendiente',MOMENTUM:'Impulso',REVERSION:'Reversión',BREAKOUT:'Ruptura',REENTRY:'Retorno',EXPANSION:'Expansión',CONTRACTION:'Contracción'};
const clamp=n=>Math.max(0,Math.min(100,n));
export const oscillatorY=value=>110-clamp(Number(value))*0.9;
const line=(points,color=green)=> <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>;
const label=(x,y,text,color=white)=> <text x={x} y={y} fill={color} fontSize="10">{text}</text>;
function Canvas({title,children}){return <svg role="img" aria-label={title} viewBox="0 0 360 135" style={{width:'100%',display:'block',maxHeight:160}}><title>{title}</title><path d="M30 15 V115 H345" fill="none" stroke="#394650"/>{children}</svg>;}
function Panel({name,rule,children,description}){return <Box data-guide-panel={name} data-rule={rule} sx={{border:'1px solid',borderColor:'divider',borderRadius:1.5,p:1,bgcolor:'background.default'}}><Typography variant="subtitle2">{name}{rule?' · '+rules[rule]:''}</Typography>{children}<Typography variant="caption" color="text.secondary">{description}</Typography></Box>;}
function Ema({value:f}){
 const cross=f.rule==='CROSS',slope=f.rule==='PRICE_SLOPE';
 const description=cross?'LONG: rápida cruza por encima de lenta. SHORT: cruza por debajo; solo en esa vela.':slope?'LONG: precio sobre rápida ascendente. SHORT: precio bajo rápida descendente. La lenta no decide esta regla.':'LONG: precio > rápida > lenta. SHORT: precio < rápida < lenta. No exige un cruce.';
 return <Panel name={`EMA ${f.fast}/${f.slow}`} rule={f.rule} description={description}><Canvas title={'EMA · '+rules[f.rule]}>
  {cross?<>{line('35,92 65,84 100,60 135,38 175,39 210,54 240,72 280,90 335,85',pink)}{line('35,65 100,64 175,61 240,62 335,66')}{label(100,25,'↑ LONG',green)}{label(232,40,'↓ SHORT',pink)}</>:<>{line('35,85 70,72 110,60 155,48',pink)}{line('205,48 240,60 280,72 335,85',pink)}{!slope&&<>{line('35,102 70,92 110,80 155,68')}{line('205,28 240,40 280,50 335,63')}</>}{line('35,65 70,52 110,40 155,28',white)}{line('205,68 240,80 280,92 335,105',white)}{label(55,23,'LONG',green)}{label(270,23,'SHORT',pink)}</>}
  {label(35,130,`Rápida ${f.fast}`,pink)}{!slope&&label(140,130,`Lenta ${f.slow}`,green)}{!cross&&label(265,130,'Precio',white)}
 </Canvas></Panel>;
}
function Oscillator({value:f,stochastic=false}){
 const lower=Number(f.lower),upper=Number(f.upper),valid=Number.isFinite(lower)&&Number.isFinite(upper)&&lower<upper;
 if(!valid)return <Panel name={stochastic?'Estocástico':'RSI'} description="Completá un nivel inferior menor que el superior para representar la escala."/>;
 const high=clamp(upper+(100-upper)/2),low=lower/2,middle=(lower+upper)/2;
 const cross=f.rule==='CROSS',reverse=f.rule==='REVERSION';
 const ys=(values)=>values.map(([x,v])=>`${x},${oscillatorY(v)}`).join(' ');
 const values=cross?[[35,middle],[85,middle],[130,high],[175,high],[225,middle],[275,low],[335,low]]:[[35,middle],[85,high],[130,high],[175,middle],[225,low],[275,low],[335,middle]];
 const desc=stochastic?(cross?'%K cruza %D: hacia arriba confirma LONG; hacia abajo SHORT. Los niveles no condicionan el cruce.':reverse?'LONG: %K ≤ inferior. SHORT: %K ≥ superior. No exige cruzar %D.':'LONG: %K ≥ superior y %K > %D. SHORT: %K ≤ inferior y %K < %D.'):(cross?'LONG: pasa de debajo del superior a alcanzarlo/superarlo. SHORT: pasa de encima del inferior a alcanzarlo/perforarlo.':reverse?'LONG: RSI ≤ inferior. SHORT: RSI ≥ superior.':'LONG: RSI ≥ superior. SHORT: RSI ≤ inferior.');
 return <Panel name={stochastic?`Estocástico ${f.period}/${f.smooth}/${f.d}`:`RSI ${f.period}`} rule={f.rule} description={desc}><Canvas title={(stochastic?'Estocástico':'RSI')+' · '+rules[f.rule]}>
  {label(4,22,'100',muted)}{label(15,113,'0',muted)}
  {[lower,upper].map((n,i)=><g key={i}><line data-threshold={i?'upper':'lower'} x1="30" x2="345" y1={oscillatorY(n)} y2={oscillatorY(n)} stroke={muted} strokeDasharray="4 4"/>{label(3,oscillatorY(n)+3,n,muted)}</g>)}
  {stochastic&&line(ys(cross?[[35,high],[85,high],[130,middle],[175,middle],[225,high],[275,middle],[335,middle]]:[[35,middle],[85,middle],[130,middle],[175,middle],[225,middle],[275,middle],[335,middle]]),pink)}
  {line(ys(values))}{label(cross?130:85,Math.max(12,oscillatorY(high)-7),reverse?'SHORT':'LONG',reverse?pink:green)}{label(cross?275:225,Math.min(124,oscillatorY(low)+13),reverse?'LONG':'SHORT',reverse?green:pink)}
  {stochastic&&label(290,130,'%K / %D',muted)}
 </Canvas></Panel>;
}
function Atr({value:f}){
 const min=Number(f.minPercent),max=Number(f.maxPercent),valid=Number.isFinite(min)&&Number.isFinite(max)&&min>=0&&max>0&&max>=min;
 const scale=n=>35+280*n/(max*1.25||1);
 return <Panel name={`ATR ${f.period}`} description="Filtro para ambos lados: ATR % = 100 × ATR / cierre. Debe quedar dentro del rango, incluidos sus extremos.">
  {valid?<Canvas title="ATR · rango de volatilidad no direccional"><rect x={scale(min)} y="38" width={scale(max)-scale(min)} height="55" fill={green} opacity=".15"/>{line(`${scale(min)},95 ${scale(min)},35 ${scale(max)},35 ${scale(max)},95`,green)}{label(scale(min),27,`${f.minPercent}%`)}{min!==max&&label(scale(max),27,`${f.maxPercent}%`)}{label(50,70,min===max?'Valor fijo admitido · sin dirección':'Zona admitida · sin dirección')}{label(35,130,'0% · volatilidad relativa',muted)}</Canvas>:<Typography variant="caption">Completá un rango ATR válido.</Typography>}
 </Panel>;
}
function Bollinger({value:f}){
 const widthOnly=['EXPANSION','CONTRACTION'].includes(f.rule),expands=f.rule==='EXPANSION';
 const top=widthOnly?(expands?'35,53 100,45 180,35 260,25 335,18':'35,18 100,25 180,35 260,45 335,53'):'35,40 100,35 180,40 260,35 335,40';
 const bottom=widthOnly?(expands?'35,77 100,85 180,95 260,105 335,112':'35,112 100,105 180,95 260,85 335,77'):'35,90 100,95 180,90 260,95 335,90';
 const reentry=f.rule==='REENTRY',reverse=f.rule==='REVERSION';
 const desc=widthOnly?'Compara el ancho porcentual con la vela anterior. Confirma ambos lados, sin elegir dirección.':reentry?'LONG: vuelve dentro desde debajo de la banda inferior. SHORT: vuelve dentro desde encima de la superior.':reverse?'LONG: precio debajo de la banda inferior. SHORT: encima de la superior.':'LONG: precio encima de la banda superior. SHORT: debajo de la inferior.';
 return <Panel name={`Bollinger ${f.period} · ${f.deviations} σ`} rule={f.rule} description={desc}><Canvas title={'Bollinger · '+rules[f.rule]}>
  {line(top,green)}{line(bottom,green)}<path d="M35 65 H335" stroke={muted} strokeDasharray="4 4"/>
  {widthOnly?<>{line('35,65 80,60 120,70 180,58 240,72 300,62 335,67',white)}{label(90,130,expands?'Ancho creciente':'Ancho decreciente',muted)}</>:<>{line(reentry?'35,105 75,106 120,75 155,65 200,23 245,22 290,55 335,65':'35,65 75,55 120,20 155,25 200,65 245,105 290,108 335,75',white)}{label(reentry?110:110,reentry?90:16,reentry||!reverse?'LONG':'SHORT',reentry||!reverse?green:pink)}{label(reentry?285:250,reentry?48:125,reentry||!reverse?'SHORT':'LONG',reentry||!reverse?pink:green)}</>}
 </Canvas></Panel>;
}
export default function BacktestStrategyGuide({config}){
 const raw=config.technicalFilters||{},f={...filterDefaults,...raw};
 for(const key of ['ema','rsi','stochastic','atr','bollinger'])f[key]={...filterDefaults[key],...raw[key]};
 const independent=config.entryStrategy===EMA_CROSS;
 return <Box aria-label="Guía ilustrativa de la estrategia" sx={{display:'grid',gap:1,animation:'guideEnter 190ms ease-out','@keyframes guideEnter':{from:{opacity:0},to:{opacity:1}},'@media(prefers-reduced-motion: reduce)':{animation:'none'}}}>
  <Box><Typography variant="subtitle1">Guía visual · ilustrativa</Typography><Typography variant="caption" color="text.secondary">Sin datos históricos. {independent?'EMA dispara; los demás filtros confirman.':'Los indicadores confirman la señal de volatilidad.'} Todos los filtros activos deben coincidir. Dirección: {config.mode==='LONG'?'solo LONG':config.mode==='SHORT'?'solo SHORT':'LONG y SHORT'}.</Typography></Box>
  {!independent&&<Panel name={strategyName(config)} description={config.entryStrategy===CONTINUATION?'Subida → LONG · Bajada → SHORT':'Subida → SHORT · Bajada → LONG'}><Canvas title="Variación entre dos cierres"><path d="M35 90 L75 80 L110 85 L150 35 M210 35 L250 55 L290 50 L335 90" fill="none" stroke={green} strokeWidth="2.5"/>{label(60,120,'Subida')}{label(250,120,'Bajada')}</Canvas></Panel>}
  {f.ema.enabled&&<Ema value={f.ema}/>}{f.rsi.enabled&&<Oscillator value={f.rsi}/>}{f.stochastic.enabled&&<Oscillator value={f.stochastic} stochastic/>}{f.atr.enabled&&<Atr value={f.atr}/>}{f.bollinger.enabled&&<Bollinger value={f.bollinger}/>}
  <Typography variant="caption" color="text.secondary">Velas de {f.timeframe} min para indicadores. Los ejemplos muestran ambas condiciones; se respeta la dirección elegida. No representan rentabilidad.</Typography>
 </Box>;
}
