/* BayMeister cloud (Supabase) */
/* ===== Supabase data layer (purchases أولاً) ===== */
async function sbReady(){
  return !!(window.supabaseClient);
}

/* ===== Relation helpers =====
   The real tables use numeric bigint ids for relations (customer_id,
   vehicle_id, ...), but Tabah Werkstatt's local records use string ids
   (e.g. "c_abc123"). resolveCloudId looks up the related local
   record's cloudId, syncing it first (recursively) if it hasn't
   synced yet -- this makes relation order self-healing instead of
   depending on every call site syncing parents before children.
   localIdForCloudId is the reverse, used when reading cloud rows back
   into local state. */
// A new record is inserted once. A second call while the first is still on its way waits for the id and then updates:
// saving customer and vehicle together had created the customer twice (23.12.2026).
const _inserting = new WeakMap();
function onceInserted(row, write){
  if(!row || row.cloudId) return write(row);
  const before=_inserting.get(row);
  const run=(before ? before.then(()=>write(row)) : write(row));
  const done=Promise.resolve(run).catch(()=>{}).finally(()=>{ if(_inserting.get(row)===done) _inserting.delete(row); });
  _inserting.set(row, done);
  return run;
}
// A whole workshop from another program (owner 26.12.2026): thousands of new rows. One request per row took minutes, so
// new rows go 200 at a time. Each keeps its own upsert function (same fields, same marks); only the insert itself is
// collected here. While they are on their way no other round may insert the same rows a second time.
const _importRows=new WeakSet();
function heldByImport(row,bulk){ return !bulk && !!row && !row.cloudId && _importRows.has(row); }
const BULK_CHECK={customers:'name',vehicles:'plate',inventory:'sku',repairs:'complaint',appointments:'title',purchases:'invoice_number',expenses:'description'};
async function upsertManyCloud(table, rows, send, progress){
  const sb=window.supabaseClient, cid=session?.company?.id, vins=new Map();
  if(!sb || !cid) return;
  const fresh=rows.filter(r=>!r.cloudId), known=rows.filter(r=>r.cloudId);
  let done=0;
  const step=n=>{ done+=n; try{ progress?.(done); }catch(e){} };
  if(table==='vehicles'){
    const list=[...new Set(fresh.map(v=>v.vin).filter(Boolean))];
    for(let i=0;i<list.length;i+=100){
      const {data,error}=await sb.from('vehicles').select('id,vin').eq('company_id',cid).in('vin',list.slice(i,i+100));
      if(error) return;   // unknown whether they are there: the usual sync sends them one by one
      (data||[]).forEach(r=>{ if(!vins.has(r.vin)) vins.set(r.vin,r.id); });
    }
  }
  const waiting=new Map(), check=BULK_CHECK[table];
  const flush=async key=>{
    const part=waiting.get(key)||[]; waiting.delete(key);
    if(!part.length) return;
    let res;
    try{ res=await sb.from(table).insert(part.map(p=>p.row)).select('id,'+check); }catch(e){ res={error:{message:e.message}}; }
    const back=res.data;
    if(!res.error && Array.isArray(back) && back.length===part.length && part.every((p,i)=>String(back[i][check]??'')===String(p.row[check]??''))){
      part.forEach((p,i)=>p.done({data:{id:back[i].id},error:null}));
      return;
    }
    if(!res.error && Array.isArray(back)){   // stored, but in another order: each finds its own by that value
      const left=[...back];
      part.forEach(p=>{ const i=left.findIndex(x=>String(x[check]??'')===String(p.row[check]??'')); p.done(i<0?{data:null,error:{message:'import: row not found again'}}:{data:{id:left.splice(i,1)[0].id},error:null}); });
      return;
    }
    // Refused by the database: nothing of this part was stored. One faulty row must not hold back the other 199.
    if(res.error?.code){ for(const p of part) p.done(await sb.from(table).insert(p.row).select('id').single()); return; }
    part.forEach(p=>p.done({data:null,error:res.error||{message:'import'}}));
  };
  const bulk={
    vin:v=>(v&&vins.get(v))||null,
    insert:(t,row)=>new Promise(resolve=>{
      const key=Object.keys(row).sort().join();
      let part=waiting.get(key);
      if(!part){ part=[]; waiting.set(key,part); setTimeout(()=>{ if(waiting.get(key)===part) flush(key); },25); }
      part.push({row,done:resolve});
      if(part.length>=200) flush(key);
    })
  };
  fresh.forEach(r=>_importRows.add(r));
  try{
    for(let i=0;i<fresh.length;i+=400){
      if(session?.company?.id!==cid) return;
      const part=fresh.slice(i,i+400);
      await Promise.all(part.map(r=>Promise.resolve(send(r,bulk)).catch(()=>{})));
      step(part.length);
    }
  }finally{ fresh.forEach(r=>_importRows.delete(r)); }
  const queue=[...known];
  await Promise.all([1,2,3,4].map(async()=>{ for(let r;(r=queue.shift());){ if(session?.company?.id===cid) await Promise.resolve(send(r)).catch(()=>{}); step(1); } }));
}
async function resolveCloudId(table, localId, upsertFn){
  if(!localId) return null;
  const row = (db[table]||[]).find(x=>x.companyId===session?.company?.id && x.id===localId);
  if(!row) return null;
  if(!row.cloudId && typeof upsertFn==='function'){
    try{ await upsertFn(row); }catch(e){ window.WP?.Diagnostics?.record('sync',table,e); }
  }
  return row.cloudId!=null ? row.cloudId : null;
}
function localIdForCloudId(table, cloudId){
  if(cloudId===null || cloudId===undefined || cloudId==='') return '';
  const n = Number(cloudId);
  const row = (db[table]||[]).find(x=>x.companyId===session?.company?.id && (x.cloudId===n || x.cloudId===cloudId));
  return row ? row.id : '';
}
// Cross-device sync bugfix (2026-11-12): a pending-sync badge that only
// ever updates on the NEXT full page load is barely better than no
// badge -- upsert*Cloud() calls are deliberately fire-and-forget (the UI
// doesn't block on the network), so the badge needs to catch up once the
// background call actually resolves. Debounced so a batch of parallel
// retries (e.g. retryPendingCloud() resolving many records at once)
// triggers one re-render, not one per record.
let _syncRerenderTimer=null;
function scheduleSyncRerender(){
  if(typeof session==='undefined' || !session || typeof render!=='function') return;
  if(!['customers','vehicles','dashboard'].includes(session.page)) return;
  clearTimeout(_syncRerenderTimer);
  _syncRerenderTimer=setTimeout(()=>{ try{ render(); }catch(e){} }, 300);
}
// Bugfix (2026-11-12): found by inspecting a REAL sync failure recorded
// on the owner's own laptop -- the Nissan Almera's save was rejected
// with "date/time field value out of range: \"19.05.2004\"". Root cause:
// production's vehicles.first_registration column is a real Postgres
// `date` column (one of the richer pre-existing columns alongside the
// simple set this app writes, per the schema audit in
// reports/fix-report-11-cloud-sync-full.md), but firstRegistration is
// always stored/displayed as a German-format string (DD.MM.YYYY, e.g.
// from Autosiastik's own ez_string or from manual entry) -- sent
// unconverted, "19" as a month is invalid to Postgres's date parser. Has
// nothing to do with auth/RLS -- a plain data-format bug that made every
// scanned vehicle's save fail at the database, after authentication and
// RLS had already passed. Converts DD.MM.YYYY -> YYYY-MM-DD; passes an
// already-ISO value through; anything else (blank, unparseable, an
// out-of-range day/month) becomes null -- never guessed, never sent as
// literal text to a typed date column.
function toIsoDateOrNull(s){
  s=String(s||'').trim();
  if(!s) return null;
  let m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if(m){
    const day=+m[1], month=+m[2], year=+m[3];
    if(month>=1 && month<=12 && day>=1 && day<=31) return year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    return null;
  }
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}
// Reverse of the above, for reading first_registration back from the
// cloud's real `date` column (PostgREST returns ISO "YYYY-MM-DD") into
// the German DD.MM.YYYY string this app stores/displays everywhere else.
function isoDateToGerman(s){
  const m=String(s||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? (m[3]+'.'+m[2]+'.'+m[1]) : '';
}
// Capture only the dispatched fingerprints, before any edits made during the request.
function captureSyncBase(table,row){
  return typeof syncFingerprints==='function' ? syncFingerprints(row,table) : null;
}
function markSyncOk(x,table,sent,syncedAt){
  if(syncedAt) x.updatedAt=syncedAt;
  // A local delete can race the response to the first insert.
  if(x?.cloudId && deletedDuringInsert.has(x)){
    const table=deletedDuringInsert.get(x);
    deletedDuringInsert.delete(x);
    queueCloudDelete(table,x);
    return;
  }
  if(sent && typeof rememberSyncBase==='function'){
    rememberSyncBase(table,x,sent);
    save();
  }
  if(x){ delete x.deleteRejected; x.syncError=''; x.syncPending=false; scheduleSyncRerender(); }
  // Owner 11.12.2026: an old error (06.12.) kept the sync warning on although every record had reached the cloud.
  // Once nothing is left pending, the last recorded sync error is history and is cleared.
  try{ if(db && db.settings && db.settings.lastSyncError && pendingSyncCount()===0) delete db.settings.lastSyncError; }catch(e){}
}
// Send one timestamp and keep it locally on success. Editors that track pending
// edit times pass the record. Customer, vehicle and inventory edits can retain the
// last pull's timestamp, so those writes must take a fresh reading of the clock.
function syncTimestamp(x){
  return x?.updatedAt || new Date().toISOString();
}
function markSyncError(x, message, table){
  if(table) window.WP?.Diagnostics?.record('sync',table,message,x?.companyId);
  if(x){ x.syncError=message||'sync failed'; x.syncPending=false; save(); scheduleSyncRerender(); }
  if(db && db.settings){ db.settings.lastSyncError={message, at:new Date().toISOString()}; }
  // Mobile root-cause fix (2026-11-12): "new row violates row-level
  // security policy" has TWO genuinely different real causes that read
  // identically in the error text alone -- (a) a validly, currently
  // authenticated identity that simply has no company_memberships row
  // for this workshop, and (b) a session that LOOKS signed-in locally
  // but has actually expired/gone invalid server-side (a known failure
  // mode when a mobile browser tab sits backgrounded long enough that
  // its token refresh timer gets suspended). These need different
  // messages and the same one action (sign in again) -- (a) additionally
  // needs the owner to grant access, which no client-side action can do.
  // getUser() is the one call that actually asks the AUTH SERVER "is
  // this token still good right now" (unlike getSession(), which only
  // reads the locally-cached token and its claimed, not verified,
  // expiry) -- so it's the only way to tell these apart with evidence
  // instead of guessing from the error text alone.
  if(classifySyncError(message)==='company' && typeof window!=='undefined' && window.supabaseClient){
    window.supabaseClient.auth.getUser().then(({data, error})=>{
      if(!db || !db.settings) return;
      if(error || !(data && data.user)){
        db.settings.cloudAuthError='session-expired';
        try{ save(); scheduleSyncRerender(); }catch(e){}
      }
    }).catch(()=>{});
  }
}

// Repeated-conflict bugfix (2026-11-13): mergeByCompany() now returns
// every record whose pull-time conflict resolved with "local" as the
// winner -- that resolution only ever changed the in-memory copy, so
// without this, the cloud row stayed stale forever and the SAME conflict
// re-logged on every single future sync pass (found live: one real
// invoice logged 24 identical "local wins" conflicts over ~36h because
// nothing ever told the cloud about the resolution). Re-pushing the
// winning version here is what actually makes the conflict resolve
// instead of just re-detecting itself endlessly.
function repushLocalWinners(records, upsertFn){
  (records||[]).forEach(rec=>{
    if(rec.deleteRejected || (!_manualCloudSync && ['company','auth'].includes(classifySyncError(rec.syncError)))) return;
    try{ upsertFn(rec); }catch(e){ window.WP?.Diagnostics?.record('sync',cloudSyncTables().find(pair=>pair[1]===upsertFn)?.[0],e,rec.companyId); }
  });
}
// Only operational rows can be deleted. Invoices, archives and cash never enter this path.
const deletableTables=new Set(['customers','vehicles','repairs','appointments','inventory','purchases','expenses']);
const deletedDuringInsert=new WeakMap();
function cloudDeletes(cid,table){
  return db.settings?.cloudDeletes?.[cid]?.[table] || [];
}
function finishCloudDelete(cid,table,id,refused){
  const ids=cloudDeletes(cid,table), i=ids.indexOf(id);
  if(i<0) return;
  ids.splice(i,1);
  const copies=db.settings.cloudDeleteRows?.[cid]?.[table];
  const row=copies?.[id]?.row;
  if(copies) delete copies[id];
  if(!refused) return;
  window.WP?.Diagnostics?.record('delete',table,null,cid);
  const message='Löschen in der Cloud abgelehnt. Datensatz wiederhergestellt.';
  if(row){
    const current=db[table].find(x=>x.companyId===cid && String(x.cloudId)===id);
    if(!current) db[table].push(row);
    (current||row).deleteRejected=true;
    markSyncError(current||row,message);
  }
  save(true);
  if(session?.company?.id===cid){
    if(typeof render==='function') render();
    if(typeof toast==='function') toast(message);
  }
}
// A DELETE already sent cannot be cancelled by clearing the local guard.
const activeCloudDeletes=new Map();
function sendCloudDelete(cid,table,id){
  const key=JSON.stringify([cid,table,id]);
  if(activeCloudDeletes.has(key)) return activeCloudDeletes.get(key).request;
  const request=performCloudDelete(cid,table,id).finally(()=>activeCloudDeletes.delete(key));
  activeCloudDeletes.set(key,{cid,request});
  return request;
}
async function performCloudDelete(cid,table,id){
  const sb=window.supabaseClient;
  if(!sb || !deletableTables.has(table) || session?.company?.id!==cid || !cloudTableAllowed(table) || !cloudDeletes(cid,table).includes(id)) return;
  const entry=db.settings.cloudDeleteRows?.[cid]?.[table]?.[id];
  if(entry?.confirmed) return; // still hide stale reads until a full pull acknowledges absence
  let result;
  try{
    const deletion=sb.from(table).delete({count:'exact'}).eq('company_id',cid).eq('id',id);
    result=await (table==='purchases'?deletion.is('original_invoice',null):deletion);
  }catch(error){ result={error}; }
  if(entry!==db.settings.cloudDeleteRows?.[cid]?.[table]?.[id]) return; // restored or superseded
  const {error,count,status}=result;
  if(error){
    // Transport failures remain queued. A definitive constraint or access refusal is reversible.
    if(['23503','42501'].includes(error.code) || [403,409].includes(status||error.status) ||
       /foreign key|row.level security|permission denied|RLS/i.test(error.message||'')){
      finishCloudDelete(cid,table,id,true);
    }else window.WP?.Diagnostics?.record('sync',table,error,cid);
  }else if(entry && count>0){
    entry.confirmed=true;
    save(true);
  }else if(entry && count===0){
    // RLS can silently affect zero rows. The next scoped pull distinguishes this from an already absent row.
    entry.noMatch=true;
    save(true);
  }
}
function queueCloudDelete(table,row){
  const cid=row.companyId;
  db.settings ||= {};
  const byCompany=(db.settings.cloudDeletes ||= {});
  const ids=((byCompany[cid] ||= {})[table] ||= []);
  const id=String(row.cloudId);
  if(!ids.includes(id)) ids.push(id);
  const copies=(db.settings.cloudDeleteRows ||= {});
  ((copies[cid] ||= {})[table] ||= {})[id]={row:{...row}};
  save(true);
  return sendCloudDelete(cid,table,id);
}
function deleteCloudRow(table,row){
  if(table==='purchases' && row?.original) return false;
  const cid=session?.company?.id;
  if(!cid || !deletableTables.has(table) || !cloudTableAllowed(table) ||
     !row || row.companyId!==cid || !db[table]?.includes(row)) return;
  db[table]=db[table].filter(x=>x!==row);
  if(row.cloudId) return queueCloudDelete(table,row);
  deletedDuringInsert.set(row,table);
  save(true);
}

// Reconcile only the cloud IDs present when this complete, workshop-scoped pull began.
// New local rows, concurrent inserts, failed pages and incomplete reads cannot be mistaken for deletes.
async function loadCompanyPages(query,table,pass){
  const cid=session?.company?.id;
  const user=session?.user;
  const reconcile=cid && deletableTables.has(table) && (!pass || pass.full);
  if(!cid || !cloudTableAllowed(table)) return {data:null,error:{message:'Table access denied'}};
  const restored=reconcile && db.settings?.restoreGuard?.[cid]?.restored;
  const local=reconcile ? new Set((db[table]||[]).filter(x=>x.companyId===cid && x.cloudId)) : null;
  const pending=reconcile ? new Set(cloudDeletes(cid,table)) : null;
  const scoped=cloudCompanyFilter(query).order('id');
  // Client clocks can differ. Overlap the query, never the saved high-water mark.
  if(pass?.since) scoped.gte('updated_at',new Date(Date.parse(pass.since)-10*60000).toISOString());
  const data=[], size=1000;
  let count;
  for(let from=0;;from+=size){
    const page=await scoped.range(from,from+size-1);
    if(page.error || !Array.isArray(page.data)) return page;
    if(from===0) count=page.count;
    if(count!==page.count) return {data:null,error:{message:'Workshop changed while paging'}};
    data.push(...page.data);
    if(page.data.length<size) break;
  }
  const present=new Set(data.map(r=>String(r.id)));
  if(data.some(r=>r.company_id!==cid || r.id==null) || present.size!==data.length ||
     ((local?.size || pending?.size || count!=null) && count!==data.length)){
    return {data:null,error:{message:'Incomplete workshop pull'}};
  }
  if(pass){
    // Advance only after the loader has successfully mapped and merged every page.
    for(const r of data){
      const t=r.updated_at;
      if(!t || !Number.isFinite(Date.parse(t))) continue;
      const diff=Date.parse(t)-Date.parse(pass.newest);
      if(!pass.newest || diff>0 || (diff===0 && t>pass.newest)) pass.newest=t;
    }
    // A failed offline update may have an unchanged server timestamp. Fetch just those
    // IDs so P1-11 can merge them before retrying instead of waiting six hours.
    if(pass.since){
      const ids=(db[table]||[]).filter(x=>x.companyId===cid && x.cloudId && x.syncError &&
        !x.deleteRejected && !present.has(String(x.cloudId))).map(x=>x.cloudId);
      for(let i=0;i<ids.length;i+=100){
        const retry=await window.supabaseClient.from(table).select('*').eq('company_id',cid).in('id',ids.slice(i,i+100));
        if(retry.error || !Array.isArray(retry.data) || retry.data.some(r=>r.company_id!==cid)) return {data:null,error:retry.error||{message:'Invalid retry read'}};
        data.push(...retry.data);
      }
    }
  }
  if(!reconcile){
    if(session?.company?.id!==cid || session?.user!==user || !cloudTableAllowed(table))
      return {data:null,error:{message:'Workshop changed while loading'}};
    // Never infer deletion from a delta, including a fallback read without updated_at.
    const hidden=new Set(cloudDeletes(cid,table));
    return {data:data.filter(r=>!hidden.has(String(r.id))),error:null};
  }
  // An expired or revoked membership can look like a successful empty read under RLS.
  const missing=[...local].some(x=>!present.has(String(x.cloudId))) || [...pending].some(id=>!present.has(id));
  if(missing && user?.cloudScoped){
    const membership=await window.WP?.CloudAuth?.loadMemberships();
    if(!membership?.ok || !membership.rows.some(r=>r.active!==false && r.company_id===cid && r.role===user.role)){
      return {data:null,error:{message:'Workshop access not confirmed'}};
    }
  }
  if(session?.company?.id!==cid || session?.user!==user || !cloudTableAllowed(table)){
    return {data:null,error:{message:'Workshop changed while loading'}};
  }
  if(restored!==db.settings?.restoreGuard?.[cid]?.restored) return {data:null,error:{message:'Restore during pull'}};
  for(const id of pending){
    if(!present.has(id)) finishCloudDelete(cid,table,id,false);
    else {
      const queued=db.settings.cloudDeleteRows?.[cid]?.[table]?.[id];
      if(queued?.noMatch) finishCloudDelete(cid,table,id,true);
      else if(queued) delete queued.confirmed;
    }
  }
  const hidden=new Set(cloudDeletes(cid,table));
  const snapshot=new Set(restored?.[table]);
  const recreate=[];
  // Empty reads never authorize pruning. Only explicit restore intent authorizes re-insertion.
  if(local.size && missing){
    db[table]=db[table].filter(x=>{
      if(table==='purchases' && x.original) return true;
      if(!local.has(x) || present.has(String(x.cloudId)) || x.deleteRejected || (x.syncError && !snapshot.has(String(x.cloudId)))) return true;
      if(!snapshot.has(String(x.cloudId))) return !data.length;
      delete x.cloudId;
      recreate.push(x);
      return true;
    });
    if(typeof flushRows==='function') flushRows();
  }
  if(restored) delete restored[table];
  if(recreate.length){
    save(true);
    const [,upsert]=cloudSyncTables().find(([key])=>key===table);
    for(const row of recreate){
      if(session?.company?.id!==cid || session?.user!==user || !cloudTableAllowed(table)) break;
      if(db[table].includes(row) && !row.cloudId) await upsert(row);
    }
    if(session?.company?.id!==cid || session?.user!==user || restored!==db.settings?.restoreGuard?.[cid]?.restored)
      return {data:null,error:{message:'Workshop changed during restore'}};
  }
  return {data:data.filter(r=>!hidden.has(String(r.id))),error:null};
}
async function loadPurchasesFromCloud(pass){
  try{
    const sb = window.supabaseClient;
    if(!sb) return false;
    const { data, error } = await loadCompanyPages(sb.from('purchases').select('*',{count:'exact'}).order('purchase_date', { ascending: false }),'purchases',pass);
    if(error){ window.WP?.Diagnostics?.record('sync','purchases',error); return false; }
    if(!Array.isArray(data)) return false;
    const localWon = mergeByCompany('purchases', data.map(r => ({
      updatedAt:r.updated_at||r.purchase_date||'',
      id: 'p_cloud_' + r.id,
      cloudId: r.id,
      companyId: r.company_id || 'de',
      supplier: r.supplier || '',
      invoice_number: r.invoice_number || '',
      item: r.item || '',
      qty: r.qty,
      price: r.price,
      subtotal: r.subtotal,
      tax_amount: r.tax_amount,
      total_amount: r.total_amount,
      date: r.purchase_date || r.date || '',
      payment_status: r.payment_status || r.status || 'pending',
      notes: r.notes || '',
      // The persisted receipt reference identifies both Teiltool invoices and corrections.
      ...(/^teiltool:\d{1,20}(?:#K\d{1,3})?$/.test(r.receipt_url||'')?{source:'teiltool'}:{}),
      receipt_url: r.receipt_url || '', ...(r.original_invoice?{original:r.original_invoice}:{})
    })));
    repushLocalWinners(localWon, upsertPurchaseCloud);
    return true;
  }catch(e){ window.WP?.Diagnostics?.record('sync','purchases',e); return false; }
}

async function upsertPurchaseCloud(p,bulk){
  try{
    const sb = window.supabaseClient;
    if(!sb || heldByImport(p,bulk)) return;
    const syncedAt = syncTimestamp(p);
    const sent=captureSyncBase('purchases',p);
    const row = {
      company_id: p.companyId || session?.company?.id || 'de',
      supplier: p.supplier || '',
      invoice_number: p.invoice_number || '',
      item: p.item || '',
      qty: Number(p.qty ?? 1),
      price: Number(p.price ?? 0),
      subtotal: Number(p.subtotal ?? 0),
      tax_amount: Number(p.tax_amount ?? 0),
      total_amount: Number(p.total_amount ?? 0),
      purchase_date: p.date || new Date().toISOString().slice(0,10),
      payment_status: p.payment_status || 'pending',
      notes: p.notes || '',
      receipt_url: p.receipt_url || '',
      updated_at: syncedAt
    };
    let error;
    if(p.original) row.original_invoice=p.original;
    if(p.cloudId){
      ({ error } = await sb.from('purchases').update(row).eq('id', p.cloudId).eq('company_id',row.company_id));
    } else {
      const res = bulk ? await bulk.insert('purchases',row) : await sb.from('purchases').insert(row).select('id').single();
      error = res.error;
      if(res.data?.id){
        p.cloudId = res.data.id;
        const local = db.purchases.find(x => x.companyId===p.companyId && x.id===p.id);
        if(local) local.cloudId = res.data.id;
        save();
      }
    }
    if(error){ markSyncError(p,error.message,'purchases'); }
    else { p.updatedAt=syncedAt; markSyncOk(p,'purchases',sent); }
  }catch(e){ markSyncError(p,e.message,'purchases'); }
}

// One customer <-> one cloud row, with every field of the customer card (review 12.12.2026, P1-12).
function customerToRow(c){
  const meta={};
  ['type','salutation','contact','companyName','taxId','kdNr','country'].forEach(k=>{ if(c[k]!==undefined && c[k]!==null) meta[k]=c[k]; });
  return {updated_at:syncTimestamp(),name:c.name||'', phone:c.phone||'', email:c.email||'', address:c.address||'', company_id:c.companyId||session?.company?.id||'de',
          company_name:c.companyName||null, tax_id:c.taxId||null, customer_number:c.kdNr||null, metadata:meta};
}
function customerFromRow(r){
  const m=(r.metadata&&typeof r.metadata==='object')?r.metadata:{};
  const c={id:'c_cloud_'+r.id, cloudId:r.id, companyId:r.company_id||session?.company?.id||'de',
           name:r.name||'', phone:r.phone||'', email:r.email||'', address:r.address||''};
  const put=(k,v)=>{ if(v!==undefined && v!==null && v!=='') c[k]=v; };     // a missing value never overwrites what the device knows
  if(m.country!==undefined || r.country) c.country=m.country??r.country;
  put('type',m.type); put('salutation',m.salutation); put('contact',m.contact);
  put('companyName',m.companyName!==undefined?m.companyName:r.company_name);
  put('taxId',m.taxId!==undefined?m.taxId:r.tax_id);
  put('kdNr',m.kdNr!==undefined?m.kdNr:r.customer_number);
  if(r.updated_at) c.updatedAt=r.updated_at;
  return c;
}
async function loadCustomersFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('customers').select('*',{count:'exact'}),'customers',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','customers',error); return false; }
    if(!data.length) return !!pass;
    const mapped=data.map(r=>customerFromRow(r)).filter(x=>x.name);
    if(mapped.length){ repushLocalWinners(mergeByCompany('customers', mapped), upsertCustomerCloud); return true; }
  }catch(e){window.WP?.Diagnostics?.record('sync','customers',e)}
  return false;
}
function upsertCustomerCloud(c,bulk){ return onceInserted(c, x=>upsertCustomerCloudNow(x,bulk)); }
async function upsertCustomerCloudNow(c,bulk){
  try{
    const sb=window.supabaseClient; if(!sb || heldByImport(c,bulk)) return;
    const sent=captureSyncBase('customers',c);
    const row=customerToRow(c);
    if(c.cloudId){
      const {error}=await sb.from('customers').update(row).eq('id',c.cloudId).eq('company_id',row.company_id);
      if(error){ markSyncError(c,error.message,'customers'); } else markSyncOk(c,'customers',sent,row.updated_at);
    } else {
      const {data,error}=bulk ? await bulk.insert('customers',row) : await sb.from('customers').insert(row).select('id').single();
      if(!error && data?.id){ c.cloudId=data.id; markSyncOk(c,'customers',sent,row.updated_at); save(); }
      else if(error){ markSyncError(c,error.message,'customers'); }
    }
  }catch(e){markSyncError(c,e.message,'customers')}
}
async function loadInventoryFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('inventory').select('*',{count:'exact'}),'inventory',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','inventory',error); return false; }
    if(!data.length) return !!pass;
    const mapped=data.map(r=>({
      id:'inv_cloud_'+r.id, cloudId:r.id, updatedAt:r.updated_at||'', companyId:r.company_id||session?.company?.id||'de',
      sku:r.sku||'', name:r.name||'', qty:Number(r.qty||0), buy:Number(r.buy||0), sell:Number(r.sell||0),
      ...(r.manufacturer?{maker:r.manufacturer}:{}), ...(r.barcode?{ean:r.barcode}:{}), ...(r.storage_location?{loc:r.storage_location}:{}),
      ...(r.min_qty==null?{}:{minQty:Number(r.min_qty)})   // the minimum travels between devices (review 23.12.2026)
    })).filter(x=>x.name||x.sku);
    if(mapped.length){ repushLocalWinners(mergeByCompany('inventory', mapped), upsertInventoryCloud); return true; }
  }catch(e){window.WP?.Diagnostics?.record('sync','inventory',e)}
  return false;
}
async function upsertInventoryCloud(item,bulk){
  try{
    const sb=window.supabaseClient; if(!sb || heldByImport(item,bulk)) return;
    const sent=captureSyncBase('inventory',item);
    const row={updated_at:syncTimestamp(),sku:item.sku||'',name:item.name||'',qty:Number(item.qty||0),buy:Number(item.buy||0),sell:Number(item.sell||0),company_id:item.companyId||session?.company?.id||'de'};
    // Maker, barcode and place (owner 26.12.2026). Sent once they were ever known here, so that an old list never empties them.
    for(const [k,col] of [['maker','manufacturer'],['ean','barcode'],['loc','storage_location']]) if(item[k]!==undefined) row[col]=item[k]||null;
    if(item.minQty!==undefined && item.minQty!==null && item.minQty!=='' && Number.isFinite(Number(item.minQty))) row.min_qty=Number(item.minQty);
    if(item.cloudId){
      // A stale price edit must not put back stock booked by another device.
      if(sent && syncBase('inventory',item)?.qty===sent.qty) delete row.qty;
      const {error}=await sb.from('inventory').update(row).eq('id',item.cloudId).eq('company_id',row.company_id);
      if(error){ markSyncError(item,error.message,'inventory'); } else markSyncOk(item,'inventory',sent,row.updated_at);
    } else {
      const {data,error}=bulk ? await bulk.insert('inventory',row) : await sb.from('inventory').insert(row).select('id').single();
      if(!error && data?.id){ item.cloudId=data.id; markSyncOk(item,'inventory',sent,row.updated_at); save(); }
      else if(error){ markSyncError(item,error.message,'inventory'); }
    }
  }catch(e){markSyncError(item,e.message,'inventory')}
}

async function loadVehiclesFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('vehicles').select('*',{count:'exact'}),'vehicles',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','vehicles',error); return false; }
    if(!data.length) return !!pass;
    const localWon = mergeByCompany('vehicles', data.map(r=>({
      id:'v_cloud_'+r.id, cloudId:r.id, updatedAt:r.updated_at||'', companyId:r.company_id||'de',
      customerId:localIdForCloudId('customers', r.customer_id), plate:r.plate||'', vin:r.vin||'',
      make:r.make||'', model:r.model||'', year:r.year||'', engine:r.engine||'',
      paint:r.paint||'', km:r.km||0, nextServiceKm:r.next_service_km||0, photo:r.photo||'',
      hsn:r.hsn||'', tsn:r.tsn||'', vsn:r.vsn||'', kba:r.kba||'', firstRegistration:isoDateToGerman(r.first_registration),
      engine_displacement_cm3:r.engine_displacement_cm3||'', engine_power_kw:r.engine_power_kw||'',
      ratedRpm:r.rated_rpm||'', fuel_type:r.fuel_type||'', maxWeight:r.max_weight||'',
      seats:r.seats||'', vehicleClass:r.vehicle_class||'', ocrSource:r.ocr_source||'',
      nextHu:r.next_hu||'', tsnFull:r.tsn_full||'', vinCheckDigit:r.vin_check_digit||'',
      typ1:r.typ1||'', typ2:r.typ2||'', typ3:r.typ3||'', typ4:r.typ4||'',
      emissionClass:r.emission_class||'', emissionCode:r.emission_code||'', specialNotes:r.special_notes||'',
      maxWeightNational:r.max_weight_national||'', unladenWeight:r.unladen_weight||'',
      tireAxle1:r.tire_axle1||'', tireAxle2:r.tire_axle2||'', dateK:r.date_k||'',
      gearboxCode:r.gearbox_code||'', brakeCodeFront:r.brake_code_front||'', brakeCodeRear:r.brake_code_rear||'',
      factoryData:r.factory_data||null,
      ocrRaw: r.ocr_raw ? (typeof r.ocr_raw==='string'?r.ocr_raw:JSON.stringify(r.ocr_raw)) : ''
    })));
    // a picture that is only in the cloud (e.g. too large for this device's storage before) is kept
    const cloudPhotos={}; data.forEach(r=>{ if(r.photo) cloudPhotos[r.id]=r.photo; });
    (db.vehicles||[]).forEach(v=>{ if(v.companyId===session.company.id && !v.photo && v.cloudId!=null && cloudPhotos[v.cloudId]) v.photo=cloudPhotos[v.cloudId]; });
    repushLocalWinners(localWon, upsertVehicleCloud);
    return true;
  }catch(e){window.WP?.Diagnostics?.record('sync','vehicles',e);return false}
}
function upsertVehicleCloud(v,bulk){ return onceInserted(v, x=>upsertVehicleCloudNow(x,bulk)); }
async function upsertVehicleCloudNow(v,bulk){
  try{
    const sb=window.supabaseClient; if(!sb || heldByImport(v,bulk)) return;
    const customerCloudId = await resolveCloudId('customers', v.customerId, upsertCustomerCloud);
    const yearNum = v.year!=null && String(v.year).trim()!=='' ? (parseInt(v.year,10)||null) : null;
    const sent=captureSyncBase('vehicles',v);
    const row={updated_at:syncTimestamp(),company_id:v.companyId||'de',customer_id:customerCloudId,plate:v.plate||'',vin:v.vin||'',make:v.make||'',model:v.model||'',year:yearNum,engine:v.engine||'',paint:v.paint||'',km:Number(v.km||0),next_service_km:Number(v.nextServiceKm||0),
      hsn:v.hsn||'', tsn:v.tsn||'', vsn:v.vsn||'', kba:v.kba||'', first_registration:toIsoDateOrNull(v.firstRegistration),
      engine_displacement_cm3:v.engine_displacement_cm3||'', engine_power_kw:v.engine_power_kw||'',
      rated_rpm:v.ratedRpm||'', fuel_type:v.fuel_type||'', max_weight:v.maxWeight||'',
      seats:v.seats||'', vehicle_class:v.vehicleClass||'', ocr_source:v.ocrSource||'',
      next_hu:v.nextHu||'', tsn_full:v.tsnFull||'', vin_check_digit:v.vinCheckDigit||'',
      typ1:v.typ1||'', typ2:v.typ2||'', typ3:v.typ3||'', typ4:v.typ4||'',
      emission_class:v.emissionClass||'', emission_code:v.emissionCode||'', special_notes:v.specialNotes||'',
      max_weight_national:v.maxWeightNational||'', unladen_weight:v.unladenWeight||'',
      tire_axle1:v.tireAxle1||'', tire_axle2:v.tireAxle2||'', date_k:v.dateK||'',
      gearbox_code:v.gearboxCode||'', brake_code_front:v.brakeCodeFront||'', brake_code_rear:v.brakeCodeRear||'',
      ocr_raw:v.ocrRaw||''};
    if(v.factoryData && v.factoryData.source && !window.__noFactoryData) row.factory_data=v.factoryData;   // partslink24 data (column added 10.12.2026)
    // an empty photo is never sent: it would delete the picture already in the cloud
    if(v.photo && v.photo.length<180000) row.photo=v.photo;
    if(v.cloudId){
      const {error}=await sb.from('vehicles').update(row).eq('id',v.cloudId).eq('company_id',row.company_id);
      if(error){ if(/factory_data/.test(error.message||'') && !window.__noFactoryData){ window.__noFactoryData=true; return upsertVehicleCloud(v); } markSyncError(v,error.message,'vehicles'); } else markSyncOk(v,'vehicles',sent,row.updated_at);
    } else {
      // Cross-device dedup bugfix (2026-11-12): a vehicle with no LOCAL
      // cloudId does not mean no CLOUD row exists for it -- the exact
      // bug found live in production: the three demo-seed vehicles
      // (shipped identically on every fresh install, see js/core.js)
      // ended up as six rows in the cloud, because each separate device
      // that ever synced them had its own never-yet-set cloudId and
      // blindly inserted its own copy. VIN is a real-world unique
      // identifier (unlike a name), so it's safe to look an existing
      // cloud row up by it first and adopt/update that one instead of
      // inserting a duplicate -- this is the same natural-key principle
      // mergeByCompany() already applies on the PULL side (js/core.js),
      // extended here to the PUSH side where it was missing.
      let existingId=null;
      if(bulk) existingId=bulk.vin(v.vin);
      else if(v.vin){
        try{
          const {data:existing}=await cloudCompanyFilter(sb.from('vehicles').select('id').eq('vin', v.vin)).limit(1).maybeSingle();
          if(existing && existing.id) existingId=existing.id;
        }catch(e){ window.WP?.Diagnostics?.record('sync','vehicles',e); }
      }
      if(existingId){
        const {error}=await sb.from('vehicles').update(row).eq('id',existingId).eq('company_id',row.company_id);
        if(error){ if(/factory_data/.test(error.message||'') && !window.__noFactoryData){ window.__noFactoryData=true; return upsertVehicleCloud(v); } markSyncError(v,error.message,'vehicles'); }
        else{ v.cloudId=existingId; markSyncOk(v,'vehicles',sent,row.updated_at); save(); }
      } else {
        const {data,error}=bulk ? await bulk.insert('vehicles',row) : await sb.from('vehicles').insert(row).select('id').single();
        if(!error&&data?.id){ v.cloudId=data.id; markSyncOk(v,'vehicles',sent,row.updated_at); save(); }
        else if(error){ if(/factory_data/.test(error.message||'') && !window.__noFactoryData){ window.__noFactoryData=true; return upsertVehicleCloud(v); } markSyncError(v,error.message,'vehicles'); }
      }
    }
  }catch(e){markSyncError(v,e.message,'vehicles')}
}
// Either table can arrive first. Only the server ID crosses device boundaries.
function linkRepairInvoices(){
  const cid=session?.company?.id;
  const repairs=new Map((db.repairs||[]).filter(r=>r.companyId===cid && r.cloudId).map(r=>[String(r.cloudId),r]));
  for(const inv of db.invoices||[]){
    if(inv.companyId!==cid || !inv.repairCloudId) continue;
    const repair=repairs.get(String(inv.repairCloudId));
    if(!repair) continue;
    inv.repairId=repair.id;
    if(inv.number && inv.lifecycle!=='draft' && inv.status!=='storno' && !inv.stornoOf && inv.type!=='Stornorechnung') repair.invoiceId=inv.id;
    else if(repair.invoiceId===inv.id) delete repair.invoiceId;
  }
}
async function loadRepairsFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('repairs').select('*',{count:'exact'}),'repairs',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','repairs',error); return false; }
    if(!data.length) return !!pass;
    const localWon = mergeByCompany('repairs', data.map(r=>({
      id:'r_cloud_'+r.id, cloudId:r.id, updatedAt:r.updated_at||'', companyId:r.company_id||'de',
      vehicleId: localIdForCloudId('vehicles', r.vehicle_id) || r.vehicle_id || '',
      description:r.description||'', complaint:r.complaint||'', tech:r.tech||'', hours:r.hours||0,
      status:r.status||'intake', km:r.km||'', fuel:r.fuel||'', date:r.repair_date||'',
      jobs: r.jobs? (typeof r.jobs==='string'? JSON.parse(r.jobs||'[]'):r.jobs):[],
      parts: r.parts? (typeof r.parts==='string'? JSON.parse(r.parts||'[]'):r.parts):[],
      photos: r.photos? (typeof r.photos==='string'? JSON.parse(r.photos||'[]'):r.photos):[],
      maxiDiagnosen: Array.isArray(r.maxi_diagnosen)? r.maxi_diagnosen:[],
      ...(r.no_invoice_reason?{noInvoiceReason:r.no_invoice_reason}:{}),   // why a delivered order has no invoice (0052)
      createdBy:r.created_by||'', updatedBy:r.updated_by||''
    })));
    linkRepairInvoices();
    repushLocalWinners(localWon, upsertRepairCloud);
    return true;
  }catch(e){window.WP?.Diagnostics?.record('sync','repairs',e);return false}
}
async function upsertRepairCloud(r,bulk){
  try{
    const sb=window.supabaseClient; if(!sb || heldByImport(r,bulk)) return;
    const vehicleCloudId = await resolveCloudId('vehicles', r.vehicleId, upsertVehicleCloud);
    const sent=captureSyncBase('repairs',r);
    const row={company_id:r.companyId||'de',vehicle_id:vehicleCloudId!=null?String(vehicleCloudId):'',description:r.description||'',complaint:r.complaint||'',tech:r.tech||'',hours:Number(r.hours||0),status:r.status||'',km:Number(r.km||0)||null,fuel:r.fuel||'',jobs:JSON.stringify(r.jobs||[]),parts:JSON.stringify(r.parts||[]),photos:JSON.stringify((r.photos||[]).map(x=>({kind:x.kind,url:x.url}))),repair_date:r.date||new Date().toISOString().slice(0,10)};
    row.no_invoice_reason=r.noInvoiceReason||null;   // was kept on one device only until 0052
    if(Array.isArray(r.maxiDiagnosen) && r.maxiDiagnosen.length) row.maxi_diagnosen=r.maxiDiagnosen;   // Maxi's diagnosis notes (0033)
    if(r.cloudId){
      // Another device may have added a part, a photo or a diagnosis since this one last read the order. Read the
      // lists as they are now, keep the lines of both, and write only if nobody wrote in between (review 23.12.2026).
      for(let attempt=0;;attempt++){
        const base=syncBase('repairs',r), sentNow=captureSyncBase('repairs',r);
        const own=typeof syncListKeys==='function' ? ['parts','jobs','photos','maxiDiagnosen'].filter(f=>Array.isArray(r[f]) && syncListKeys(f,r[f])!==base?.[f+'#']) : [];
        let cur=null;
        if(own.length && typeof mergeSyncList==='function'){
          try{
            const got=await sb.from('repairs').select('parts,jobs,photos,maxi_diagnosen,updated_at').eq('id',r.cloudId).eq('company_id',row.company_id).maybeSingle();
            cur=got && !got.error ? got.data : null;
          }catch(e){ cur=null; }
        }
        if(cur){
          const list=v=>{ try{ const x=typeof v==='string'?JSON.parse(v||'[]'):v; return Array.isArray(x)?x:[]; }catch(e){ return []; } };
          const there={parts:list(cur.parts),jobs:list(cur.jobs),photos:list(cur.photos),maxiDiagnosen:list(cur.maxi_diagnosen)};
          let touched=false;
          for(const f of own){
            const both=mergeSyncList(f,r[f],there[f],base?.[f+'#']);
            if(syncListKeys(f,both)!==syncListKeys(f,r[f])){ r[f]=f==='maxiDiagnosen'?both.slice(-50):both; touched=true; }
          }
          if(touched) save();
          row.jobs=JSON.stringify(r.jobs||[]); row.parts=JSON.stringify(r.parts||[]);
          row.photos=JSON.stringify((r.photos||[]).map(x=>({kind:x.kind,url:x.url})));
          if(Array.isArray(r.maxiDiagnosen) && r.maxiDiagnosen.length) row.maxi_diagnosen=r.maxiDiagnosen;
        }
        const sending=cur?captureSyncBase('repairs',r):sentNow;
        if(sending && base?.parts===sending.parts) delete row.parts;
        let q=sb.from('repairs').update(row).eq('id',r.cloudId).eq('company_id',row.company_id);
        const guarded=!!(cur && cur.updated_at && typeof q.select==='function');
        if(guarded) q=q.eq('updated_at',cur.updated_at).select('id');
        const {data,error}=await q;
        if(error){ markSyncError(r,error.message,'repairs'); break; }
        if(guarded && Array.isArray(data) && !data.length){
          // Somebody wrote between reading and writing: read again, once. After that the next sync settles it.
          if(attempt<1) continue;
          markSyncError(r,'Auftrag wurde gleichzeitig auf einem anderen Gerät geändert. Wird erneut abgeglichen.','repairs'); break;
        }
        markSyncOk(r,'repairs',sending); break;
      }
    } else {
      const {data,error}=bulk ? await bulk.insert('repairs',row) : await sb.from('repairs').insert(row).select('id').single();
      if(!error&&data?.id){ r.cloudId=data.id; markSyncOk(r,'repairs',sent); save(); }
      else if(error){ markSyncError(r,error.message,'repairs'); }
    }
  }catch(e){markSyncError(r,e.message,'repairs')}
}
async function loadAppointmentsFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('appointments').select('*',{count:'exact'}),'appointments',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','appointments',error); return false; }
    if(!data.length) return !!pass;
    const localWon = mergeByCompany('appointments', data.map(r=>{
      const meta=r.metadata||{};
      const dt=r.start_at?new Date(r.start_at):null;
      return {
        id:'ap_cloud_'+r.id, cloudId:r.id, companyId:r.company_id||'de',
        vehicleId:localIdForCloudId('vehicles', r.vehicle_id), customerId:localIdForCloudId('customers', r.customer_id),
        date: dt?dt.toISOString().slice(0,10):'', time: meta.time || (dt?dt.toISOString().slice(11,16):''),
        tech: meta.tech||'', note:r.notes||'', status:r.status||'',
        updatedAt:r.updated_at||''
      };
    }));
    repushLocalWinners(localWon, upsertAppointmentCloud);
    return true;
  }catch(e){window.WP?.Diagnostics?.record('sync','appointments',e);return false}
}
async function upsertAppointmentCloud(a,bulk){
  try{
    const sb=window.supabaseClient; if(!sb || heldByImport(a,bulk)) return;
    const customerCloudId = await resolveCloudId('customers', a.customerId, upsertCustomerCloud);
    const vehicleCloudId = await resolveCloudId('vehicles', a.vehicleId, upsertVehicleCloud);
    const startAt = new Date((a.date||new Date().toISOString().slice(0,10))+'T'+(a.time||'00:00')+':00').toISOString();
    const vehicleLocal=(db.vehicles||[]).find(x=>x.companyId===a.companyId && x.id===a.vehicleId);
    const title = a.note || (vehicleLocal?(vehicleLocal.plate||vehicleLocal.make||'Termin'):'Termin');
    const syncedAt = syncTimestamp(a);
    const sent=captureSyncBase('appointments',a);
    const row={company_id:a.companyId||'de',customer_id:customerCloudId,vehicle_id:vehicleCloudId,title,status:a.status||'confirmed',start_at:startAt,notes:a.note||'',metadata:{tech:a.tech||'',time:a.time||''},updated_at:syncedAt};
    if(a.cloudId){
      const {error}=await sb.from('appointments').update(row).eq('id',a.cloudId).eq('company_id',row.company_id);
      if(error){ markSyncError(a,error.message,'appointments'); } else { a.updatedAt=syncedAt; markSyncOk(a,'appointments',sent); }
    } else {
      const {data,error}=bulk ? await bulk.insert('appointments',row) : await sb.from('appointments').insert(row).select('id').single();
      if(!error&&data?.id){ a.cloudId=data.id; a.updatedAt=syncedAt; markSyncOk(a,'appointments',sent); save(); }
      else if(error){ markSyncError(a,error.message,'appointments'); }
    }
  }catch(e){markSyncError(a,e.message,'appointments')}
}
async function loadInvoicesFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('invoices').select('*',{count:'exact'}),'invoices',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','invoices',error); return false; }
    if(!data.length) return !!pass;
    const localWon = mergeByCompany('invoices', data.map(r=>{
      const meta=r.metadata||{};
      const paid = r.status==='paid' || (Number(r.total_amount||0)>0 && Number(r.paid_amount||0)>=Number(r.total_amount||0));
      const invoice=Object.assign((window.WP&&WP.InvoiceLifecycle)?WP.InvoiceLifecycle.fromMeta(meta):{}, {
        id:'i_cloud_'+r.id, cloudId:r.id, companyId:r.company_id||'de',
        vehicleId:localIdForCloudId('vehicles', r.vehicle_id),
        customerId:localIdForCloudId('customers', r.customer_id),
        ...(meta.repairCloudId?{repairCloudId:meta.repairCloudId}:{}),
        repairId:meta.repairCloudId?localIdForCloudId('repairs',meta.repairCloudId):meta.repairLocalId||'', number:r.invoice_number||'', type:meta.type||'Rechnung',
        parts:meta.parts||0, labor:meta.labor||0, discount:meta.discount||0, tax:(meta.taxPercent===undefined||meta.taxPercent===null||meta.taxPercent==='')?19:Number(meta.taxPercent),
        net:r.subtotal||0, total:r.total_amount||0, payment:meta.payment||'', paid, paidAmount:Number(r.paid_amount||0),
        date:r.issue_date||'', updatedAt:r.updated_at||r.issue_date||'', lines: meta.lines||[],
        createdBy:r.created_by||'', updatedBy:r.updated_by||''
      });
      if(Array.isArray(meta.payments)) invoice.payments=meta.payments;
      if(r.payment_ledger && invoice.number && invoice.lifecycle!=='draft'){
        invoice.paymentLedger=true;
        invoice.payments=window.WP.Payments.history(invoice);
        const requests=db.settings.paymentRequests;
        const key=JSON.stringify([invoice.companyId,invoice.cloudId]);
        if(requests?.[key] && invoice.payments.some(p=>p.id===requests[key].id)) delete requests[key];
      }
      return window.WP.Payments.apply(invoice);
    }));
    linkRepairInvoices();
    repushLocalWinners(localWon, upsertInvoiceCloud);
    return true;
  }catch(e){window.WP?.Diagnostics?.record('sync','invoices',e);return false}
}
const invoiceMarks=['payments','paid','paidAmount','openAmount','paymentStatus','payment',
  'lifecycleStatus','stornoAt','stornoBy','stornoById','stornoRequest','replacedBy','replacedById'];
// One cloud write per invoice at a time: issuing and the payment right after it must not both insert the
// invoice (review 14.12.2026, H13). A second call waits for the first and then updates the same row.
const invoiceWrites=new Map();
async function upsertInvoiceCloud(inv){
  const turnBefore=inv&&invoiceWrites.get(inv.id); let turnDone=()=>{};
  const turn=new Promise(r=>{ turnDone=r; });
  if(inv) invoiceWrites.set(inv.id,turn);
  try{
    if(turnBefore) await turnBefore;
    const sb=window.supabaseClient; if(!sb) return;
    const net = Number(inv.net||0), total = Number(inv.total||0);
    window.WP.Payments.apply(inv);
    const syncedAt = syncTimestamp(inv);
    const sent=captureSyncBase('invoices',inv);
    const row={
      company_id:inv.companyId||'de',
      invoice_number:inv.number||'', status:inv.paymentStatus,
      issue_date:inv.date||new Date().toISOString().slice(0,10),
      subtotal:net, tax_amount:Math.round((total-net)*100)/100, total_amount:total,
      paid_amount: inv.paidAmount,
      metadata:Object.assign({type:inv.type||'Rechnung', parts:Number(inv.parts||0), labor:Number(inv.labor||0), discount:Number(inv.discount||0), taxPercent:(inv.tax===undefined||inv.tax===null||inv.tax==='')?19:Number(inv.tax), payment:inv.payment||'', repairLocalId:inv.repairId||'', lines:inv.lines||[]}, (window.WP&&WP.InvoiceLifecycle)?WP.InvoiceLifecycle.toMeta(inv):{}),
      updated_at: syncedAt
    };
    if(Array.isArray(inv.payments)) row.metadata.payments=inv.payments;
    // Resolve parent IDs only for full writes. A restore can give them different IDs.
    let legacy=false;
    if(inv.cloudId && inv.number && inv.lifecycle!=='draft'){
      const marks={};
      for(const key of invoiceMarks){
        const value=key==='lifecycleStatus'?inv.status:inv[key];
        if(value!==undefined) marks[key]=value;
      }
      const result=await sb.rpc('mark_issued_invoice',{p_company:row.company_id,p_id:inv.cloudId,
        p_marks:marks,p_status:row.status,p_paid_amount:row.paid_amount});
      if(result.error){
        if(window.WP.Numbers?.classify(result.error)!=='UNAVAILABLE') throw result.error;
        legacy=true;
      }else if(!result.data?.draft){
        if(!result.data?.updated_at) throw Error('Invalid invoice mark response');
        markSyncOk(inv,'invoices',sent,result.data.updated_at);
        return;
      }
    }
    if(inv.repairId){
      const repairId=await resolveCloudId('repairs',inv.repairId,upsertRepairCloud);
      if(!repairId && !inv.repairCloudId) throw Error('Repair has not synced');
      row.metadata.repairCloudId=inv.repairCloudId=repairId||inv.repairCloudId;
    }
    const vehicleCloudId = await resolveCloudId('vehicles', inv.vehicleId, upsertVehicleCloud);
    const vehicle = (db.vehicles||[]).find(x=>x.companyId===inv.companyId && x.id===inv.vehicleId);
    const customerLocalId = inv.customerId || vehicle?.customerId;
    const customerCloudId = await resolveCloudId('customers', customerLocalId, upsertCustomerCloud);
    row.customer_id=customerCloudId;
    row.vehicle_id=vehicleCloudId;
    if(inv.cloudId){
      // Check the draft predicate in the write itself in case another device just issued it.
      const update=sb.from('invoices').update(row).eq('id',inv.cloudId).eq('company_id',row.company_id);
      const {error}=await (legacy?update:update.or('invoice_number.is.null,invoice_number.eq."",metadata->>lifecycle.eq.draft')).select('id').single();
      if(error){ markSyncError(inv,error.message,'invoices'); } else { inv.updatedAt=syncedAt; markSyncOk(inv,'invoices',sent); }
    } else {
      const {data,error}=await sb.from('invoices').insert(row).select('id').single();
      if(!error&&data?.id){ inv.cloudId=data.id; inv.updatedAt=syncedAt; markSyncOk(inv,'invoices',sent); save(); }
      else if(error){ markSyncError(inv,error.message,'invoices'); }
    }
  }catch(e){markSyncError(inv,e.message,'invoices')}
  finally{ turnDone(); if(inv && invoiceWrites.get(inv.id)===turn) invoiceWrites.delete(inv.id); }
}
// ---- Receipts (photos/PDF of purchase invoices and expenses), owner 03.12.2026 ----
// Private bucket `workshop-receipts`, one folder per workshop: <company id>/<kind>/<file>. Only members of
// the workshop can read or add (supabase/workshop-receipts). A record keeps the reference "storage:<path>";
// older records keep their former public link.
const RECEIPT_BUCKET='workshop-receipts';
function receiptPath(companyId, kind, fileName, now){
  const safe=String(fileName||'beleg').toLowerCase().replace(/[^a-z0-9._-]+/g,'_').replace(/^_+/,'').slice(-60)||'beleg';
  const k=kind==='expense'?'ausgaben':kind==='vehicle'?'fahrzeuge':'einkauf';
  return String(companyId)+'/'+k+'/'+String(now||Date.now())+'-'+Math.random().toString(36).slice(2,8)+'-'+safe;
}
function isStorageReceipt(ref){ return /^storage:[A-Za-z0-9_-]+\/(einkauf|ausgaben|fahrzeuge)\/[A-Za-z0-9._-]+$/.test(String(ref||'')); }
// Photos are scaled down before upload (long side 2000 px, JPEG); PDF stays as it is. Max. 10 MB.
function shrinkReceipt(file){
  return new Promise(res=>{
    if(!file || !/^image\/(jpeg|png|webp)$/.test(file.type||'')) return res(file);
    const img=new Image(), u=URL.createObjectURL(file);
    img.onload=()=>{ try{
      const k=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight)), c=document.createElement('canvas');
      c.width=Math.round(img.naturalWidth*k); c.height=Math.round(img.naturalHeight*k);
      const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height);
      c.toBlob(b=>{ URL.revokeObjectURL(u); res(b&&b.size<file.size?new File([b],(file.name||'beleg').replace(/\.\w+$/,'')+'.jpg',{type:'image/jpeg'}):file); },'image/jpeg',0.85);
    }catch(e){ URL.revokeObjectURL(u); res(file); } };
    img.onerror=()=>{ URL.revokeObjectURL(u); res(file); };
    img.src=u;
  });
}
async function uploadReceipt(file, kind){
  const sb=window.supabaseClient; if(!sb) throw new Error('offline');
  if(!file) throw new Error('file');
  if(!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(file.type||'')) throw new Error(t('receiptType')||'Nur Foto (JPG/PNG) oder PDF');
  const f=await shrinkReceipt(file);
  if(f.size>10*1024*1024) throw new Error(t('receiptBig')||'Datei größer als 10 MB');
  const path=receiptPath(session.company.id, kind, f.name);
  const {error}=await sb.storage.from(RECEIPT_BUCKET).upload(path, f, {contentType:f.type||'image/jpeg', upsert:false});
  if(error){ window.WP?.Diagnostics?.record('sync','workshop-receipts',error); throw error; }
  return 'storage:'+path;
}
// A file that belongs to a vehicle (data sheet, report), exactly as the user gave it (js/maxi-datei.js, migration 0049).
const VEHICLE_FILE_TYPES={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',csv:'text/csv',txt:'text/plain',json:'application/json',xml:'application/xml',vcf:'text/vcard',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
async function uploadVehicleFile(file){
  const sb=window.supabaseClient; if(!sb) throw new Error('offline');
  const f=file.size>9e6?await shrinkReceipt(file):file, type=VEHICLE_FILE_TYPES[(f.name.match(/\.([a-z0-9]+)$/i)||['',''])[1].toLowerCase()]||f.type;
  if(f.size>10*1024*1024) throw new Error(t('receiptBig')||'Datei größer als 10 MB');
  const path=receiptPath(session.company.id,'vehicle',f.name);
  const {error}=await sb.storage.from(RECEIPT_BUCKET).upload(path, new Blob([f],{type}), {contentType:type, upsert:false});
  if(error){ window.WP?.Diagnostics?.record('sync','workshop-receipts',error); throw error; }
  return {ref:'storage:'+path, name:file.name, type, size:f.size, at:new Date().toISOString()};
}
async function receiptLink(ref){
  if(!ref) return '';
  if(!isStorageReceipt(ref)) return /^https:\/\//.test(ref)?ref:'';
  const {data,error}=await window.supabaseClient.storage.from(RECEIPT_BUCKET).createSignedUrl(ref.slice(8), 600);
  if(error) window.WP?.Diagnostics?.record('sync','workshop-receipts',error);
  return error?'':data.signedUrl;
}
async function receiptFile(ref){
  try{
    if(/^teiltool:/.test(String(ref||''))) return (window.WP&&WP.TeiltoolBelege&&WP.TeiltoolBelege.blob)?await WP.TeiltoolBelege.blob(ref):null;
    if(isStorageReceipt(ref)){ const {data,error}=await window.supabaseClient.storage.from(RECEIPT_BUCKET).download(ref.slice(8)); return error?null:data; }
    if(/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\//.test(String(ref||''))){ const r=await fetch(ref); return r.ok?await r.blob():null; }
  }catch(e){}
  return null;
}
// Gross, net and VAT of an expense (older entries only have the gross amount: VAT 0 until someone enters the rate).
function expenseAmounts(x){
  const total=Number(x.total_amount||x.amount||0), tax=Number(x.tax_amount||0);
  const net=(x.net_amount!==undefined&&x.net_amount!=='')?Number(x.net_amount):Math.round((total-tax)*100)/100;
  return {total, tax, net};
}
// Gross amount and VAT rate -> net and VAT (rounded to cents).
function splitGross(total, rate){
  total=Number(total)||0; rate=Number(rate)||0;
  const net=Math.round(total/(1+rate/100)*100)/100;
  return {net, tax:Math.round((total-net)*100)/100, total:Math.round(total*100)/100};
}
function deleteExpenseCloud(x){ return deleteCloudRow('expenses',x); }
async function upsertExpenseCloud(x,bulk){
  try{
    const sb=window.supabaseClient; if(!sb || heldByImport(x,bulk)) return;
    const syncedAt = syncTimestamp(x);
    const sent=captureSyncBase('expenses',x);
    const row={company_id:x.companyId||'de',category:x.category||'',description:x.note||x.description||'',expense_date:x.date||new Date().toISOString().slice(0,10),net_amount:expenseAmounts(x).net,tax_amount:expenseAmounts(x).tax,total_amount:expenseAmounts(x).total,payment_method:x.payment_method||'',receipt_number:x.receipt_number||'',metadata:{supplier_name:x.supplier_name||'',taxRate:x.taxRate===undefined?null:x.taxRate,receipt_url:x.receipt_url||'',cashOperation:x.cashOperation||'',cashPending:x.cashPending||null,noJournal:x.noJournal?true:undefined},notes:x.note||'',updated_at:syncedAt};
    if(x.original) row.original_invoice=x.original;
    if(x.cloudId){
      const {error}=await sb.from('expenses').update(row).eq('id',x.cloudId).eq('company_id',row.company_id);
      if(error){ markSyncError(x,error.message,'expenses'); } else { x.updatedAt=syncedAt; markSyncOk(x,'expenses',sent); }
    } else {
      const {data,error}=bulk ? await bulk.insert('expenses',row) : await sb.from('expenses').insert(row).select('id').single();
      if(!error&&data?.id){ x.cloudId=data.id; x.updatedAt=syncedAt; markSyncOk(x,'expenses',sent); save(); }
      else if(error){ markSyncError(x,error.message,'expenses'); }
    }
  }catch(e){markSyncError(x,e.message,'expenses')}
}
async function loadExpensesFromCloud(pass){
  try{
    const sb=window.supabaseClient; if(!sb) return false;
    const {data,error}=await loadCompanyPages(sb.from('expenses').select('*',{count:'exact'}),'expenses',pass);
    if(error||!Array.isArray(data)){ window.WP?.Diagnostics?.record('sync','expenses',error); return false; }
    if(!data.length) return !!pass;
    const localWon = mergeByCompany('expenses', data.map(r=>({
      id:'ex_cloud_'+r.id, cloudId:r.id, companyId:r.company_id||'de',
      category:r.category||'', note:r.notes||r.description||'', date:r.expense_date||'',
      amount:Number(r.total_amount||0), total_amount:Number(r.total_amount||0), net_amount:Number(r.net_amount||0), tax_amount:Number(r.tax_amount||0),
      payment_method:r.payment_method||'', receipt_number:r.receipt_number||'', supplier_name:(r.metadata&&r.metadata.supplier_name)||'', receipt_url:(r.metadata&&r.metadata.receipt_url)||'', cashOperation:(r.metadata&&r.metadata.cashOperation)||'', cashPending:(r.metadata&&r.metadata.cashPending)||null, noJournal:!!(r.metadata&&r.metadata.noJournal)||undefined, ...(r.original_invoice?{original:r.original_invoice}:{}),
      taxRate:(r.metadata&&r.metadata.taxRate!=null)?Number(r.metadata.taxRate):undefined, updatedAt:r.updated_at||''
    })));
    repushLocalWinners(localWon, upsertExpenseCloud);
    return true;
  }catch(e){window.WP?.Diagnostics?.record('sync','expenses',e);return false}
}
/* Network-recovery fix (2026-11-09): a record saved while the cloud
   was unreachable gets its upsert call's rejection recorded via
   markSyncError (syncError set, cloudId stays unset) -- but nothing
   ever retried it afterward. syncAllCloud() only ever *pulled* from
   the cloud; reconnecting (even logging back in) did not re-push a
   single locally-pending change. Found by actually simulating a
   blocked connection, creating/editing a record, restoring the
   connection, and watching it stay unsynced -- not by code reading.
   Fixed by retrying every record (in the current company) that has
   no cloudId yet or still carries a syncError, using the exact same
   upsert function a normal save would call, before the usual pull. */
// Which synced tables the signed-in role may read and write (same areas as the database rules in
// supabase/staff/migration-staff.sql). A staff device never pulls or pushes the others.
const CLOUD_TABLE_SECTION={customers:'customers', vehicles:'vehicles', repairs:'repairs', appointments:'appointments',
  invoices:'invoices', purchases:'purchases', inventory:'inventory', expenses:'expenses'};
function cloudTableAllowed(table){
  try{
    if(typeof session==='undefined' || !session || !session.user || typeof roleCan!=='function') return true;
    const sec=CLOUD_TABLE_SECTION[table]; return !sec || roleCan(sec);
  }catch(e){ return true; }
}
function cloudOwnerRole(){
  try{ return typeof session==='undefined' || !session || !session.user || ['manager','developer'].includes(session.user.role); }catch(e){ return true; }
}
function cloudSyncTables(){
  return [
    ['customers', upsertCustomerCloud], ['vehicles', upsertVehicleCloud],
    ['purchases', upsertPurchaseCloud], ['inventory', upsertInventoryCloud],
    ['expenses', upsertExpenseCloud], ['repairs', upsertRepairCloud],
    ['appointments', upsertAppointmentCloud], ['invoices', upsertInvoiceCloud]
  ];
}
// Mobile root-cause fix (2026-11-12): this used to retry EVERY pending
// record on EVERY trigger (online, tab-visible, every 5 minutes) with no
// exceptions -- harmless for a transient network blip, but for a
// company/auth-category rejection (no valid session, or no membership
// for this workshop), no amount of silent automatic retrying can ever
// succeed; it would just re-send the identical doomed request forever.
// Automatic triggers now skip a record stuck on a company/auth error --
// only an explicit user action (the "retry now" button on that record,
// or "sync now" after actually signing back in) retries those, via
// `manual:true`.
async function retryPendingCloud(manual){
  const companyId = session && session.company && session.company.id;
  if(!companyId) return;
  for(const [table, fn] of cloudSyncTables()){
    if(!cloudTableAllowed(table)) continue;
    if(session?.company?.id!==companyId) return;
    const deleted=new Set(cloudDeletes(companyId,table));
    for(const id of deleted) await sendCloudDelete(companyId,table,id);
    if(session?.company?.id!==companyId) return;
    // Updates with a common base must see the peer's changes before sending a full row.
    // The following pull repushes merged local edits. New rows still need an initial insert.
    const pending = (db[table]||[]).filter(x => x.companyId===companyId && !x.deleteRejected &&
      !deleted.has(String(x.cloudId)) && (!x.cloudId || (x.syncError && !(typeof syncBase==='function' && syncBase(table,x)))));
    const toRetry = manual ? pending : pending.filter(x => !['company','auth'].includes(classifySyncError(x.syncError)));
    await Promise.all(toRetry.map(rec => fn(rec).catch(e => window.WP?.Diagnostics?.record('sync',table,e))));
  }
}
// Mobile sync-diagnosis bugfix (2026-11-12): a bare "pending" badge on
// every row told the user THAT something was wrong but never WHY, and
// never distinguished "never linked on this device" from "signed in but
// this identity has no access to this workshop" from "a genuine network
// problem" from "a server-side data error" -- all of which need a
// different action, and none of which the user could previously tell
// apart. Classifies the last recorded error's TEXT (Postgres/PostgREST
// error messages -- never a secret, key, or token) into a category.
function classifySyncError(message){
  if(!message) return null;
  const m=String(message).toLowerCase();
  if(m.includes('row-level security') || m.includes('rls')) return 'company';
  if(m.includes('invalid login credentials') || m.includes('jwt') || m.includes('refresh_token') || m.includes('session') || m.includes('user_not_found')) return 'auth';
  if(m.includes('failed to fetch') || m.includes('network') || m.includes('timeout') || m.includes('timed out')) return 'network';
  if(m.includes('date/time') || m.includes('invalid input syntax') || m.includes('column') || m.includes('constraint') || m.includes('violates')) return 'data';
  return 'unknown';
}
// One structured snapshot of "why isn't this device's data in the
// cloud" -- online/config/link/auth/company/pending/last-error, each a
// SEPARATE signal (never collapsed into one generic status), so the UI
// can name the actual blocker instead of a silent/perpetual spinner.
// Read-only; never changes anything, never exposes a key/token/password.
function cloudDiagnostics(){
  const companyId = session && session.company && session.company.id;
  const pending = pendingSyncCount();
  const lastErr = db && db.settings && db.settings.lastSyncError;
  const lastErrCategory = lastErr ? classifySyncError(lastErr.message) : null;
  const authError = db && db.settings && db.settings.cloudAuthError;
  let status;
  if(typeof navigator!=='undefined' && navigator.onLine===false) status='offline';
  // Login-unification (2026-11-13): 'not-linked'/'auth-failed' no longer
  // exist as distinct states -- being logged in at all now means the
  // cloud sign-in already succeeded (see app.js's completeLogin()), so
  // db.settings.cloudAuthError is only ever '' or 'session-expired'.
  else if(authError==='session-expired') status='session-expired';
  else if(db.settings?.failedPulls?.[companyId]?.length) status='data-error';
  else if(lastErrCategory==='company') status='no-company-access';
  // A network or data error only matters while something is still waiting to be sent (pending 0 = all in the cloud).
  else if(lastErrCategory==='network' && pending>0) status='network';
  else if(lastErrCategory==='data' && pending>0) status='data-error';
  else if(pending>0) status='pending';
  else status='ok';
  return {
    status, online: typeof navigator!=='undefined' ? navigator.onLine!==false : true,
    companyId: companyId||null, pendingCount: pending,
    lastError: (lastErr && (pending>0 || !['network','data'].includes(lastErrCategory))) ? {message:lastErr.message, category:lastErrCategory, at:lastErr.at} : null,
    checkedAt: new Date().toISOString()
  };
}
// Cross-device sync bugfix (2026-11-12): how many of THIS company's
// records have never reached the cloud (no cloudId yet) or are sitting
// on a recorded error (syncError) -- the dashboard surfaces this count
// so "saved" never silently means "saved locally only" with no visible
// trace. Read-only; never changes anything.
function pendingSyncCount(){
  const companyId = session && session.company && session.company.id;
  if(!companyId) return 0;
  let n=0;
  for(const [table] of cloudSyncTables()){
    n += cloudDeletes(companyId,table).length;
    n += (db[table]||[]).filter(x => x.companyId===companyId && (!x.cloudId || x.syncError)).length;
  }
  return n;
}
let _cloudSyncInFlight=null, _manualCloudSync=false, _syncCompany=null, _syncUser=null;
// `manual:true` (the user's own "sync now" / post-relink retry) also
// retries records stuck on a company/auth error -- the automatic
// triggers below never pass it, so they can never hammer a persistently
// -rejected request (see retryPendingCloud's own comment).
// ---- The workshop's own details live in the cloud (owner 03.12.2026) ----
// Name, address, tax and bank details, logo and invoice settings of a workshop
// are one row in `workshop_profiles` (supabase/workshop-profile), readable and
// writable only by that workshop's members. Every device of the workshop gets
// them at sign-in and sends each change at once -- nothing is typed twice.
// The newer side wins as a whole; the invoice/order counters never go back.
const WP_PROFILE_SEQ=['invoiceSeq','auftragSeq'];
function mergeWorkshopProfile(local, remote){
  local=local||{}; remote=remote||null;
  if(!remote) return {profile:local, from:'local'};
  const lt=String(local._updatedAt||''), rt=String(remote._updatedAt||'');
  const fromRemote=!lt || rt>lt;
  const profile=fromRemote?Object.assign({},local,remote):Object.assign({},local);
  WP_PROFILE_SEQ.forEach(k=>{ const m=Math.max(Number(local[k]||0),Number(remote[k]||0)); if(m||profile[k]!==undefined) profile[k]=m; });
  // Order marks are independent per line, even when another device edited the profile.
  if((local.supplierMarks || remote.supplierMarks) && typeof window!=='undefined' && window.WP?.SupplierOrders){
    profile.supplierMarks=window.WP.SupplierOrders.mergeMarks(local.supplierMarks,remote.supplierMarks);
  }
  return {profile, from:fromRemote?'remote':'local'};
}
const _wpProf={snap:{}, ready:{}, timer:null};
function wpProfileSnap(p){ const o=Object.assign({},p||{}); delete o._updatedAt; return JSON.stringify(o); }
async function pushWorkshopProfile(cid){
  if(!cloudOwnerRole()) return false;              // staff read the workshop details, only the owner changes them
  try{
    const sb=window.supabaseClient, co=(db.companies||[]).find(c=>c.id===cid); if(!sb||!co||!co.profile) return false;
    if(!co.profile._updatedAt) co.profile._updatedAt=new Date().toISOString();
    const {error}=await sb.from('workshop_profiles').upsert({company_id:cid, profile:co.profile, updated_at:new Date().toISOString()},{onConflict:'company_id'});
    if(error){ window.WP?.Diagnostics?.record('sync','workshop_profiles',error); return false; }
    return true;
  }catch(e){ window.WP?.Diagnostics?.record('sync','workshop_profiles',e); return false; }
}
async function syncWorkshopProfile(){
  if(_cloudSyncInFlight && (session?.company?.id!==_syncCompany || session?.user!==_syncUser)) return false;
  const sb=window.supabaseClient, co=(typeof session!=='undefined'&&session)?session.company:null;
  if(!sb||!co) return false;
  if(!co.profile) workshop();
  const cid=co.id;
  if(_wpProf.snap[cid]===undefined) _wpProf.snap[cid]=wpProfileSnap(co.profile);
  const {data,error}=await sb.from('workshop_profiles').select('profile').eq('company_id',cid).maybeSingle();
  if(error){ window.WP?.Diagnostics?.record('sync','workshop_profiles',error); return false; }
  if(session?.company!==co) return false;
  const before=wpProfileSnap(co.profile);
  const m=mergeWorkshopProfile(co.profile, data&&data.profile&&typeof data.profile==='object'?data.profile:null);
  co.profile=m.profile;
  const after=wpProfileSnap(co.profile);
  _wpProf.snap[cid]=after; _wpProf.ready[cid]=true;
  if(after!==before){
    save();
    // Show the fresh details, but never while somebody is typing or a dialog is open.
    try{ const a=document.activeElement, busy=document.querySelector('.modal-back')||(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)); if(!busy&&typeof render==='function') render(); }catch(e){}
  }
  const marks=co.profile.supplierMarks||{}, prior=data?.profile?.supplierMarks||{};
  const marksChanged=Object.keys(marks).length!==Object.keys(prior).length ||
    Object.keys(marks).some(k=>marks[k]!==prior[k]);
  if(marksChanged || (m.from==='local' && (!data || wpProfileSnap(data.profile)!==after))) await pushWorkshopProfile(cid);
  return true;
}
// Called on every save(): a changed profile is stamped and sent a moment later.
function noteWorkshopProfileChange(){
  try{
    const co=(typeof session!=='undefined'&&session)?session.company:null;
    if(!co||!co.profile||!window.supabaseClient) return;
    const cid=co.id;
    if(_wpProf.snap[cid]===undefined) return;                       // not compared with the cloud yet
    if(!_wpProf.ready[cid] && !co.profile._updatedAt) return;       // a device that never synced must not overwrite the cloud
    const snap=wpProfileSnap(co.profile);
    if(snap===_wpProf.snap[cid]) return;
    // A mark has its own timestamp. Giving the whole profile a new one here could
    // replace a newer address or bank detail edited on another device.
    const previous=JSON.parse(_wpProf.snap[cid]);
    const marksOnly=co.profile.supplierMarks &&
      wpProfileSnap({...co.profile,supplierMarks:previous.supplierMarks})===_wpProf.snap[cid];
    _wpProf.snap[cid]=snap;
    if(!marksOnly) co.profile._updatedAt=new Date().toISOString();
    if(_wpProf.timer) clearTimeout(_wpProf.timer);
    _wpProf.timer=setTimeout(()=>{
      _wpProf.timer=null;
      if(co.profile.supplierMarks){
        if(session?.company===co) return syncWorkshopProfile().catch(e=>window.WP?.Diagnostics?.record('sync','workshop_profiles',e));
        return; // still stored locally, merge on the next visit to this workshop
      }
      pushWorkshopProfile(cid);
    }, 700);
  }catch(e){}
}
// ---- Daily cloud backup of the whole workshop (owner 03.12.2026) ----
// One snapshot per workshop and day in `workshop_backups` (supabase/workshop-backups), 30 days kept,
// readable only by the workshop's members. Taken automatically after the first sync of the day and by
// hand in the settings; the workshop restores a snapshot itself (settings > Cloud-Sicherungen).
function workshopPack(cid){ return WP.Backup.build(db, cid).pack; }
function backupCounts(pack){ const c={}; Object.keys(pack||{}).forEach(k=>{ if(Array.isArray(pack[k])) c[k]=pack[k].length; }); return c; }
function backupCountsTotal(c){ return Object.values(c||{}).reduce((a,b)=>a+Number(b||0),0); }
// An automatic backup never replaces today's snapshot by a smaller one and never stores an empty workshop.
function backupAllowed(todayCounts, newCounts, manual){
  if(manual) return true;
  const n=backupCountsTotal(newCounts);
  if(!n) return false;
  return !(todayCounts && backupCountsTotal(todayCounts)>n);
}
// Puts a snapshot back (rules and reasons in js/backup.js): restored rows become the newest version, issued invoices
// and the cash book are never removed, rows that a restore removes stay away after the next sync.
function applyWorkshopPack(store, cid, pack){ WP.Backup.apply(store, cid, pack); return store; }
async function backupWorkshopToCloud(manual){
  if(!cloudOwnerRole()) return false;              // a staff device holds only part of the data: never its snapshot
  try{
    const sb=window.supabaseClient, co=(typeof session!=='undefined'&&session)?session.company:null; if(!sb||!co) return false;
    const cid=co.id, day=new Date().toISOString().slice(0,10);
    db.settings.cloudBackupDay=db.settings.cloudBackupDay||{};
    if(!manual && db.settings.cloudBackupDay[cid]===day) return true;
    const built=WP.Backup.build(db, cid), pack=built.pack, counts=backupCounts(pack);
    const cur=await sb.from('workshop_backups').select('counts').eq('company_id',cid).eq('day',day).maybeSingle();
    if(cur.error){ window.WP?.Diagnostics?.record('sync','workshop_backups',cur.error); return false; }
    if(!backupAllowed(cur.data&&cur.data.counts, counts, manual)){ db.settings.cloudBackupDay[cid]=day; return true; }
    try{ await WP.Backup.backupFiles(sb, cid, built); }catch(e){ pack.manifest.filesCopied=false; }       // pictures and receipts into the backup bucket
    await WP.Backup.seal(pack);
    const {error}=await sb.from('workshop_backups').upsert({company_id:cid, day, taken_at:new Date().toISOString(), counts, data:pack},{onConflict:'company_id,day'});
    if(error){ window.WP?.Diagnostics?.record('sync','workshop_backups',error); return false; }
    db.settings.cloudBackupComplete=db.settings.cloudBackupComplete||{}; db.settings.cloudBackupComplete[cid]={day, complete:!!pack.manifest.complete, omitted:pack.manifest.omitted.length};
    db.settings.cloudBackupDay[cid]=day; save();
    return true;
  }catch(e){ window.WP?.Diagnostics?.record('sync','workshop_backups',e); return false; }
}
async function listWorkshopBackups(cid){
  try{
    const {data,error}=await window.supabaseClient.from('workshop_backups').select('id,day,taken_at,counts').eq('company_id',cid).order('day',{ascending:false}).limit(40);
    if(error) window.WP?.Diagnostics?.record('sync','workshop_backups',error,cid);
    return error?null:(data||[]);
  }catch(e){ window.WP?.Diagnostics?.record('sync','workshop_backups',e,cid); return null; }
}
async function restoreWorkshopBackup(cid, backupId){
  try{
    const {data,error}=await window.supabaseClient.from('workshop_backups').select('company_id,day,data').eq('id',backupId).eq('company_id',cid).maybeSingle();
    if(error||!data||!data.data||typeof data.data!=='object'){ window.WP?.Diagnostics?.record('sync','workshop_backups',error,cid); return false; }
    const check=await WP.Backup.verify(data.data);                          // a snapshot that does not match its manifest is refused
    if(!check.ok){ window.WP?.Diagnostics?.record('backup','workshop_backups',null,cid); return false; }
    const files=await WP.Backup.restoreFiles(window.supabaseClient, data.data);
    if(!files.ok) window.WP?.Diagnostics?.record('backup','workshop_backups',null,cid);
    if(typeof downloadWorkshopFile==='function') downloadWorkshopFile(cid,'vor-wiederherstellung');
    // Let any already-issued deletes settle before deciding which snapshot IDs still exist.
    const active=[...activeCloudDeletes.values()].filter(x=>x.cid===cid);
    if(active.length) await Promise.all(active.map(x=>x.request));
    applyWorkshopPack(db, cid, data.data);
    const co=db.companies.find(c=>c.id===cid); if(co&&session.company&&session.company.id===cid) session.company=co;
    if(typeof audit==='function') audit('workshop.restore', String(data.day));
    save(true);
    // A pull started before apply cannot consume the new restore guard.
    const refresh=()=>{ if(session?.company?.id===cid) syncAllCloud(true).catch(e=>window.WP?.Diagnostics?.record('sync','workshop_backups',e)); };
    if(_cloudSyncInFlight) _cloudSyncInFlight.then(refresh,refresh);
    else refresh();
    return files.ok ? true : {partial:true, problems:files.problems};      // data is back, some documents/pictures are not
  }catch(e){ window.WP?.Diagnostics?.record('sync','workshop_backups',e); return false; }
}
function syncAllCloud(manual){
  const cid=session?.company?.id, user=session?.user;
  if(!cid) return Promise.resolve(false);
  const current=()=>session?.company?.id===cid && session?.user===user;
  if(_cloudSyncInFlight){
    if(_syncCompany===cid && _syncUser===user && (!manual || _manualCloudSync)) return _cloudSyncInFlight;
    const follow=()=>current()?syncAllCloud(manual):false;
    return _cloudSyncInFlight.then(follow,follow);
  }
  _syncCompany=cid; _syncUser=user;
  const byCompany=(db.settings.cloudPulls ||= {});
  const cursors=(byCompany[cid] ||= {});
  const failed=[];
  async function checked(table,load){
    if(!current()) return false;
    let ok, error;
    try{ ok=await load(); }catch(e){ error=e; }
    if(!ok && current()){
      failed.push(table);
      window.WP?.Diagnostics?.record('sync',table,error,cid);
    }
    return !!ok;
  }
  async function pull(table,load){
    if(!current() || !cloudTableAllowed(table)) return false;
    // A successful initial read discovers updated_at without probing unknown columns.
    // No usable timestamp means read all rows, but only full passes may reconcile.
    const previous=cursors[table]||{}, now=Date.now();
    const full=manual || !previous.fullAt || now-previous.fullAt>=6*3600000;
    // Repairs has no updated_at column, even if an old cached cursor is present.
    const since=full || table==='repairs'?null:previous.newest;
    const pass={full,since,newest:since};
    const ok=await checked(table,()=>load(pass));
    if(ok && current()) cursors[table]={fullAt:full?now:previous.fullAt,newest:pass.newest};
    return ok;
  }
  /* Customers and vehicles must land first -- repairs, appointments
     and invoices resolve their relations against db.customers /
     db.vehicles while loading, so those two load sequentially before
     everything else (which has no inter-dependencies among itself). */
  _manualCloudSync=!!manual;
  _cloudSyncInFlight = retryPendingCloud(manual)
    .then(()=>checked('workshop_profiles',syncWorkshopProfile))
    .then(()=>pull('customers',loadCustomersFromCloud))
    .then(()=>pull('vehicles',loadVehiclesFromCloud))
    .then(()=>Promise.all([
      ['purchases',loadPurchasesFromCloud], ['inventory',loadInventoryFromCloud], ['expenses',loadExpensesFromCloud],
      ['repairs',loadRepairsFromCloud], ['appointments',loadAppointmentsFromCloud], ['invoices',loadInvoicesFromCloud]
    ].map(([table,load])=>pull(table,load))))
    // Estimates, journal and remembered articles (js/doc-sync.js): after customers and vehicles, which they name.
    .then(()=>window.WP?.DocSync ? checked('workshop_docs',()=>window.WP.DocSync.run(true)) : true)
    .then(function(){
      if(!current()) return false;
      const errors=(db.settings.failedPulls ||= {});
      if(failed.length){ errors[cid]=failed; save(); return false; }
      delete errors[cid];
      db.settings.lastCloudSync=new Date().toISOString();
      save();
      backupWorkshopToCloud(false).catch(()=>false);
      return true;
    })
    .finally(()=>{ _cloudSyncInFlight=null; _manualCloudSync=false; _syncCompany=null; _syncUser=null; });
  return _cloudSyncInFlight;
}
// Cross-device sync bugfix (2026-11-12): previously the ONLY things that
// ever triggered a sync pass were login and switching the active
// company -- a tab left open for a long shift never saw what a
// colleague on another device added, and a save made while offline only
// got pushed again on the NEXT full login, not as soon as the network
// actually came back. Three triggers now cover "fetch on open" (already
// true via login), "fetch on return to the app", and "push the moment
// connectivity returns": `online`, the tab becoming visible again, and a
// light periodic refresh while the tab stays open and visible. All three
// share the same in-flight guard above, so they can never pile up.
// Owner 21.12.2026: the refresh redrew the settings page and emptied a new password typed there, so «Speichern»
// saved without it. A redraw now waits while a dialog is open, a field has focus or a field was changed.
function formBusy(){
  if(typeof document==='undefined' || typeof document.querySelector!=='function') return false;
  try{ return formBusyNow(); }catch(e){ return false; }
}
function formBusyNow(){
  if(document.querySelector('.modal-back,.ask-overlay')) return true;
  const a=document.activeElement;
  if(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  const root=(typeof document.getElementById==='function' && document.getElementById('content'))||document;
  return Array.from(root.querySelectorAll('input,textarea,select')).some(el=>{
    if(el.type==='checkbox'||el.type==='radio') return el.checked!==el.defaultChecked;
    if(el.tagName==='SELECT') return Array.from(el.options).some(o=>o.selected!==o.defaultSelected);
    if(el.type==='file'||el.type==='button'||el.type==='submit') return false;
    return el.value!==el.defaultValue;
  });
}
function renderIfIdle(){
  if(typeof render!=='function') return;
  if(formBusy()){ window.__wpRenderLater=true; return; }
  window.__wpRenderLater=false; render();
}
if(typeof window!=='undefined' && window.WP){ window.WP.formBusy=formBusy; window.WP.renderIfIdle=renderIfIdle; }
if(typeof window!=='undefined' && typeof window.addEventListener==='function'){
  window.addEventListener('online', ()=>{ if(typeof session!=='undefined' && session) syncAllCloud().then(renderIfIdle); });
  if(typeof document!=='undefined' && typeof document.addEventListener==='function'){
    document.addEventListener('visibilitychange', ()=>{
      if(document.visibilityState==='visible' && typeof session!=='undefined' && session){
        syncAllCloud().then(renderIfIdle);
      }
    });
  }
  setInterval(()=>{
    if(typeof session!=='undefined' && session && typeof document!=='undefined' && document.visibilityState==='visible'){
      syncAllCloud().then(renderIfIdle);
    }
  }, 5*60*1000);
}
