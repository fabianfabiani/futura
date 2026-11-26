// One-time migration of requested LIVE preferences; never touch positions or research results.
export function migrateRequestedLeverage(storage){
 const marker='fs-requested-leverage-10-v1';if(storage.getItem(marker))return;
 const cap=o=>{if(o&&Number(o.leverage)>10)o.leverage=10;};
 const change=(key,fn)=>{const raw=storage.getItem(key);if(raw===null)return;const data=JSON.parse(raw);fn(data);storage.setItem(key,JSON.stringify(data));};
 change('fs-trading-settings',cap);
 change('fs-manual-ticket-v1',o=>cap(o.settings));
 change('fs-manual-grid-draft-v1',o=>cap(o.settings));
 change('fs-manual-presets-v1',rows=>rows.forEach(o=>cap(o.draft?.settings)));
 change('fs-real-manual-presets-v1',rows=>rows.forEach(o=>cap(o.values)));
 change('fs-alert-profiles-v1',rows=>rows.forEach(o=>cap(o.strategy)));
 for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith('fs-real-ticket-v1:')&&key.endsWith(':requestedLeverage')){const value=JSON.parse(storage.getItem(key));if(Number(value)>10)storage.setItem(key,JSON.stringify(typeof value==='string'?'10':10));}}
 storage.setItem(marker,'1');
}
