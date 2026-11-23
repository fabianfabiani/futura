export const definitions={
 windowMinutes:'Minutos hacia atrás para comparar cierres. 30 compara el cierre actual con el de hace 30 minutos. No es la duración de la operación.',
 minVolume:'Importe negociado en las últimas 24 horas, en millones de USDT. 1000 = 1.000 millones.',
 minPrice:'Precio mínimo del contrato. Con 0 no se aplica este filtro.',
 moveMin:'Cambio porcentual mínimo entre el cierre actual y el de hace los minutos configurados. Reversión: subida propone SHORT y bajada LONG. Continuación: subida LONG y bajada SHORT. Se filtra por la dirección elegida. Mínimo/Máximo de búsqueda son diferentes porcentajes a probar, no una banda.',
 moveMax:'Límite superior del mismo filtro de 30 minutos. Con 0,3–1,5% solo se admiten variaciones cuya magnitud esté dentro de ese intervalo.',
 surge:'Subida mínima del precio en la ventana de régimen: por ejemplo, 1% respecto del cierre de hace 2 horas para Rápido. Es un filtro distinto del de 30 minutos.',
 fastHours:'Ventana usada para clasificar Rápido. En Lento también se usa para excluir señales rápidas. No es la duración de la operación.',
 slowHours:'Ventana usada para Lento: alcanza la subida mínima aquí, pero no en la ventana rápida.',
 cooldown:'Minutos de espera después de cerrar antes de permitir una nueva entrada; una señal persistente no dispara entradas repetidas.',
 capital:'Capital inicial ficticio de cada escenario. No utiliza el saldo real de Binance.',
 budget:'Presupuesto total del ciclo, repartido entre G1 y las reentradas, con reserva estimada para comisiones. USDT mantiene un importe fijo. Porcentaje usa el capital restante al abrir cada ciclo y mantiene ese importe hasta cerrarlo.',
 leverage:'Apalancamiento simulado. No se optimiza ni modifica Binance.',
 orders:'Cantidad total de órdenes, incluyendo la entrada G1. Tres órdenes son G1 y dos reentradas.',
 step:'Separación porcentual entre niveles del grid desde la primera entrada. La búsqueda prueba separaciones con incrementos de 0,1.',
 factor:'Multiplicador del importe de cada nivel respecto del anterior. El presupuesto total sigue siendo el mismo.',
 tp:'Take profit fijo en porcentaje del precio promedio. 0 lo desactiva.',
 sl:'Stop loss de cada operación, calculado respecto del precio promedio. No es el límite de caída del capital acumulado.',
 trailing:'Avance favorable necesario para activar el trailing; no garantiza cerrar con ese porcentaje. 0 lo desactiva.',
 callback:'Retroceso desde el mejor precio después de activar el trailing. Una reentrada reinicia su activación.',
 fee:'Comisión porcentual por ejecución; se cobra al entrar y salir. Ajustala a tus condiciones reales.',
 slippage:'Deslizamiento adverso supuesto para entradas y salidas a mercado.',
 maintenance:'Mantenimiento del modelo de margen virtual. No reproduce los niveles de liquidación CROSS de Binance.'
};
export function rememberedTab(key,allowed,fallback){try{const value=JSON.parse(localStorage.getItem(key));return allowed.includes(value)?value:fallback;}catch{return fallback;}}
export function btcResearchExample(now=new Date()){
 const end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0));
 const start=new Date(Date.UTC(end.getUTCFullYear()-3,end.getUTCMonth()+1,1));
 return {symbol:'BTCUSDT',start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10),mode:'BOTH',signalMode:'DIRECTIONAL_WINDOW',windowMinutes:30,capital:1000,budget:100,leverage:2,orders:3,step:.5,factor:1.2,tp:0,sl:2,trailing:.65,callback:.15,fee:.05,slippage:.03,maintenance:.5,minVolume:1e9,minPrice:0,moveMin:.3,moveMax:1.5,fastHours:2,slowHours:5,surge:1,cooldown:60};
}
