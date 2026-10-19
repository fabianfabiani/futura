const {resolveEnvironment}=require('./futures-environment');
const {normalizeAccountEvent}=require('./futures-account-events');
const EVENTS=new Set(['ACCOUNT_UPDATE','ORDER_TRADE_UPDATE','ALGO_UPDATE','ACCOUNT_CONFIG_UPDATE','MARGIN_CALL','CONDITIONAL_ORDER_TRIGGER_REJECT']);
function createUserStream({environment,client,WebSocketImpl,revision=()=>0,onChange=()=>{},now=Date.now}){
 resolveEnvironment({FUTURASIGNALS_ENVIRONMENT:environment});
 const host=environment==='REAL'?'wss://fstream.binance.com':'wss://demo-fstream.binance.com';
 let active=false,socket=null,busy=false,generation=0,key=null,version=null,retryAt=0,attempts=0,renewAt=0,wireAt=0,openedAt=0,sequence=0,lastEventAt=0,state='OFF';
 const status=()=>({environment,state,sequence,lastEventAt});
 const emit=(detail={})=>{sequence++;try{onChange({...status(),...detail});}catch{}};
 function disconnect(){const old=socket;socket=null;if(old)old.terminate();}
 function stop(){active=false;generation++;disconnect();key=null;state='OFF';emit();}
 function retry(delay){generation++;disconnect();key=null;state='RECONNECTING';retryAt=now()+(delay??Math.min(60000,1000*2**Math.min(++attempts,6)));emit();}
 function ensure(){if(active)return;active=true;version=revision();retryAt=0;state='CONNECTING';}
 async function tick(){
  if(!active)return;
  if(version!==revision()){generation++;disconnect();key=null;version=revision();retryAt=0;state='CONNECTING';emit();}
  if(socket&&(now()-wireAt>600000||now()-openedAt>23*60*60*1000||now()<openedAt))retry();
  if(busy||now()<retryAt)return;
  const epoch=generation,valid=()=>active&&epoch===generation&&version===revision();busy=true;
  try{
   if(!socket){
    const response=await client.userStream('POST');if(!valid())return;
    if(typeof response.listenKey!=='string'||! /^[A-Za-z0-9_-]{16,512}$/.test(response.listenKey))throw Error('invalid key');
    key=response.listenKey;renewAt=now()+30*60*1000;
    const ws=new WebSocketImpl(host+'/private/ws/'+encodeURIComponent(key),{followRedirects:false,handshakeTimeout:10000,maxPayload:262144});socket=ws;openedAt=wireAt=now();state='CONNECTING';emit();
    const current=()=>valid()&&socket===ws;
    ws.on('open',()=>{if(!current())return;state='LIVE';attempts=0;wireAt=now();emit();});
    ws.on('ping',()=>{if(current())wireAt=now();});
    ws.on('pong',()=>{if(current())wireAt=now();});
    ws.on('message',raw=>{
     if(!current())return;wireAt=now();
     try{const parsed=JSON.parse(String(raw)),data=parsed.data||parsed;
      if(data.e==='listenKeyExpired'){retry(1000);return;}
      if(!EVENTS.has(data.e)||!Number.isSafeInteger(data.E)||data.E>now()+60000)return;
      lastEventAt=now();const delta=normalizeAccountEvent(data);
      emit({symbols:[...new Set([data.o?.s,data.s,data.ac?.s,...(data.a?.P||[]).map(p=>p.s)].filter(s=>typeof s==='string'&&/^[\p{L}\p{N}]{1,40}USDT$/u.test(s)))],eventType:data.e,...(delta?{delta}:{})});
     }catch{/* Malformed messages never alter balances or orders. */}
    });
    ws.on('error',()=>{if(current())retry();});
    ws.on('close',()=>{if(current())retry();});
    ws.on('unexpected-response',(_req,res)=>{res.resume();if(current())retry([418,429,451].includes(res.statusCode)?120000:30000);});
   }else if(now()>=renewAt){const response=await client.userStream('PUT');if(!valid())return;if(response.listenKey&&response.listenKey!==key){retry(1000);return;}renewAt=now()+30*60*1000;}
  }catch{if(valid())retry();}finally{busy=false;}
 }
 return {ensure,tick,stop,status};
}
module.exports={createUserStream};
