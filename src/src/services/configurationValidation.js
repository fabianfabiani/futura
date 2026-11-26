// Form validation runs before normalization so invalid values are never silently replaced.
export function validateConfiguration(input) {
 const s={...input,alertVolume:input.alertVolume??70,appearanceTheme:input.appearanceTheme||'classic'};
 const number=(key,label,min,max=Infinity,integer=false)=>{
  const text=String(s[key]??'').trim().replace(',','.');const n=Number(text);
  if(!text||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(`${label}: ingresá un valor ${integer?'entero ':''}entre ${min} y ${max===Infinity?'un máximo válido':max}.`);
  s[key]=n;
 };
 number('maxOpenPositions','Máx. posiciones',1,50,true);number('leverage','Apalancamiento',1,125,true);
 number('firstPricePercent','Primera entrada',-99,1000);number('entryTimeoutSeconds','Vencimiento',1,86400,true);
 if(s.mode!=='REAL'){number('simulatedBalance','Saldo simulado',.00000001);number('simulationFeePercent','Comisión',0,5);}
 if(s.sizeUnit==='BALANCE_MARGIN_PERCENT')number('walletPercent','Porcentaje por operación',.00000001,100);else number('entryMargin','Importe',.00000001);
 if(!['CROSSED','ISOLATED'].includes(s.marginType))throw Error('Margen inválido.');
 if(s.gridEnabled){
  number('gridOrders','Órdenes',1,s.mode==='REAL'?21:30,true);number('gridFactor','Factor de importe',.00000001);
  const progressive=String(s.gridDistanceMultiplier??'').trim()!=='';
  if(progressive){number('gridDistanceMultiplier','Multiplicador de distancia',.9,1.3);number('gridInitialStepPercent','Separación inicial',.00000001);}else number('gridStepPercent','Separación fija',.00000001);
  let distance=0,gap=progressive?s.gridInitialStepPercent:s.gridStepPercent;
  for(let i=1;i<s.gridOrders;i++){distance+=gap;gap*=progressive?s.gridDistanceMultiplier:1;}
  if(!Number.isFinite(distance)||distance>=100)throw Error('La distancia acumulada del grid debe ser menor que 100%.');
  if(s.slEnabled&&distance>=Number(String(s.slPercent).replace(',','.')))throw Error('El SL debe quedar después de la última reentrada del grid.');
 }
 if(s.tpEnabled)number('tpPercent','Take Profit',.00000001);
 if(s.slEnabled)number('slPercent','Stop Loss',.00000001);
 if(s.trailingEnabled){number('trailingActivationPercent','Activación trailing',.00000001);number('trailingCallbackPercent','Retroceso trailing',.00000001);}
 number('closeSoundVolume','Volumen cierre',0,100);number('entrySoundVolume','Volumen ejecución',0,100);number('closeSoundChoice','Sonido cierre',1,5,true);
 number('alertVolume','Volumen general de alertas',0,100);if(!['classic','night','emerald','obsidian','terminal'].includes(s.appearanceTheme))throw Error('Tema inválido.');
 return s;
}
