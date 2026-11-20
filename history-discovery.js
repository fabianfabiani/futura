// Read-only symbol discovery. Pagination resumes in small batches and yields to trading.
function createHistoryDiscovery({read,canRead=()=>true,scope=()=>'',now=Date.now}){
 let binding,completed=0,cursor=null;
 return async function discover(){const current=scope();if(binding!==current){binding=current;completed=0;cursor=null;}
  const end=now();if(!cursor&&end-completed<60000)return [];
  cursor=cursor||{startTime:completed?completed-60000:end-7*86400000,endTime:end,page:1};
  const symbols=new Set();
  for(let i=0;i<2&&canRead();i++){
   const expected=binding;let rows;try{rows=await read({...cursor,incomeType:'REALIZED_PNL',limit:1000});}catch(error){if(symbols.size)return [...symbols];throw error;}
   if(expected!==scope()){binding=undefined;cursor=null;return [];}
   if(!Array.isArray(rows))throw Error('Respuesta de historial de ingresos inválida.');
   for(const row of rows)if(typeof row.symbol==='string'&&row.symbol)symbols.add(row.symbol);
   if(rows.length<1000){completed=cursor.endTime;cursor=null;break;}
   cursor.page++;
  }
  return [...symbols];
 };
}
module.exports={createHistoryDiscovery};
