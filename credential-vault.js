const { createHash } = require('node:crypto');
function createCredentialVault({ safeStorage, store, environment }) {
  const key = 'encryptedCredentials';
  function available() { return !!safeStorage?.isEncryptionAvailable(); }
  function read() {
    const encrypted = store.get(key, null);
    if (!encrypted) return {};
    if (!available()) throw Error('Windows no permite descifrar las claves en esta sesión.');
    try {
      const value = JSON.parse(safeStorage.decryptString(Buffer.from(encrypted, 'base64')));
      if (value.environment !== environment || !value.apiKey || !value.secret) throw Error();
      return { apiKey: value.apiKey, secret: value.secret };
    } catch { throw Error('No se pudieron leer las claves protegidas de este usuario de Windows.'); }
  }
  function validate(input, replace = false) {
    if (typeof input?.apiKey !== 'string' || typeof input?.secret !== 'string' ||
        !/^[A-Za-z0-9]{16,256}$/.test(input.apiKey) || !/^[A-Za-z0-9]{16,256}$/.test(input.secret)) throw Error('Revisá API Key y API Secret.');
    const fingerprint = createHash('sha256').update(input.apiKey).digest('hex');
    const previous = store.get('keyFingerprint', null);
    if (previous && previous !== fingerprint && !replace) throw Error('Esta instalación está vinculada a otra clave. No se mezclaron sus órdenes ni sus registros.');
    return { apiKey: input.apiKey, secret: input.secret };
  }
  return {
    read, validate,
    async verifyAndSave(input, verify, commit=fn=>fn()) {
      const pair=validate(input,input?.replace===true);
      const fingerprint=createHash('sha256').update(pair.apiKey).digest('hex');
      const previous=store.get('keyFingerprint',null);
      const replacing=!!previous&&previous!==fingerprint;
      if(!available())throw Error('El almacenamiento protegido de Windows no está disponible.');
      // Network checks use an independent client. Never hold the trading
      // engine's exclusive gate while waiting for the candidate credentials.
      const checked=await verify(pair,{previous,replacing});
      if(!Array.isArray(checked?.positions)||!Array.isArray(checked?.orders))throw Error('No se pudo verificar la cuenta y sus órdenes.');
      const encryptedCredentials=safeStorage.encryptString(JSON.stringify({...pair,environment})).toString('base64');
      return commit(()=>{
        if(previous!==store.get('keyFingerprint',null))throw Error('La clave cambió durante la comprobación. Volvé a verificar.');
        const currentOwner=store.get('accountIdentity',null)||checked.previousIdentity;
        const sameAccount=replacing&&!!currentOwner&&currentOwner===checked.identity;
        const switching=replacing&&!sameAccount;
        if(sameAccount&&checked.futuresAllowed!==true)throw Error('Para renovar la clave de esta cuenta, Binance debe confirmar el permiso de Futuros.');
        const {recoveryStatus}=require('./account-recovery');
        const report=recoveryStatus(store);
        if(switching){
          if(checked.oldChanged?.())throw Error('Hubo una operación en la cuenta anterior durante la comprobación. Volvé a guardar.');
          if(checked.automaticActive?.())throw Error('Detené el automático antes de cambiar a otra cuenta.');
          const isolate=input.isolate===true&&checked.previousUnavailable===true&&report.canIsolate;
          if(report.issues.length&&!isolate)throw Error('Todavía hay actividad local en '+(report.issues[0].symbol||'la cuenta anterior')+'. Revisá Diagnóstico y recuperación.');
          if(checked.oldExposure)throw Error('La cuenta anterior tiene posiciones u órdenes abiertas. Se conserva su conexión.');
          if(checked.positions.length||checked.orders.length)throw Error('No se pudo verificar que sea la misma cuenta. Para cambiar de cuenta, la nueva debe estar sin posiciones ni órdenes.');
        }
        const changes={encryptedCredentials,keyFingerprint:fingerprint,
          credentialRevision:store.get('credentialRevision',0)+(!previous||switching?1:0),
          accountIdentity:checked.identity||(!replacing&&currentOwner)||null,
          accountBinding:sameAccount?(store.get('accountBinding',null)||previous):switching?fingerprint:(store.get('accountBinding',null)||fingerprint),
          legacyBindingUncertain:switching?false:store.get('legacyBindingUncertain',false)||(!previous&&!!store.get('pending',null))};
        if(switching){
          const records={};
          for(const name of ['history','protections','trailing','dcaPlans','gridExecutions','automaticHistory','externalOrderEdits','automaticSessionEvents','recoveredClosures']){
            records[name]=store.get(name,[]);changes[name]=[];
          }
          changes.credentialArchives=[...store.get('credentialArchives',[]),{fingerprint:previous,archivedAt:Date.now(),...records}];
          changes.pending=null;
        }
        store.set(changes);
        return {saved:true,replaced:replacing,sameAccount,isolated:switching&&report.issues.length>0,environment};
      });
    },
    status: () => ({ saved: !!store.get(key, null), protectedStorage: available(), environment }),
    save(input) {
      if (!available()) throw Error('El almacenamiento protegido de Windows no está disponible. No se guardaron claves.');
      const pair = validate(input);
      store.set(key, safeStorage.encryptString(JSON.stringify({ ...pair, environment })).toString('base64'));
      return { saved: true, environment };
    }
  };
}
module.exports = { createCredentialVault };

// Covers whole multi-request operations, including background monitors.
function createCredentialGate() {
  let active = 0, changing = false;
  // A save waits for a quiet boundary. New trading work runs normally
  // during validation. Only the synchronous, atomic commit is exclusive.
  let waiting;
  function drain(){
    if(!waiting||changing||active)return;
    const job=waiting;waiting=null;clearTimeout(job.timer);
    changing=true;
    try{job.resolve(job.fn());}catch(e){job.reject(e);}finally{changing=false;}
  }
  function commit(fn){
    if(waiting)return Promise.reject(Error('Ya se está guardando otra clave.'));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{waiting=null;reject(Error('El motor continúa ocupado. Se conservaron las claves anteriores.'));},30000);
      waiting={fn,resolve,reject,timer};drain();
    });
  }

  return {
    commit,
    async run(fn) {
      if (changing) throw Error('Se están verificando las claves; esperá a que termine.');
      active++;
      try { return await fn(); } finally { active--; drain(); }
    },
    async replace(fn) {
      if (changing || active) throw Error('Hay una consulta u operación en curso. Esperá unos segundos y volvé a guardar.');
      changing = true;
      try { return await fn(); } finally { changing = false; drain(); }
    }
  };
}
module.exports.createCredentialGate = createCredentialGate;
