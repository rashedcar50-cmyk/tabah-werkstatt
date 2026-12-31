/* BayMeister core: storage, workshop profile, helpers */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const storeKey='baymeister_v1';
// Security fix (audit 2026-11-08): these five accounts used to ship with
// real, working plaintext passwords baked directly into this public
// source file -- readable by anyone who opened the deployed site's dev
// tools or the public GitHub repo, forever, even after rotation, because
// git history keeps every past commit. `p:null` means "this account
// exists but has no password yet" -- app.js's login handler treats that
// as "needs first-time setup" and walks the user through picking a real
// password before granting a session, rather than failing the login or
// (the old behavior) silently accepting a value anyone could read in
// source. See the freshAccount/legacyDefault checks in app.js's login()
// and engine.js's LEGACY_DEFAULT_PASSWORDS, which also forces a one-time
// rotation for any *existing* installation still using the old published
// values. Critically: this `{...base,...raw}` merge in load() below is a
// shallow spread, so an existing install's own persisted `raw.users`
// (with whatever real password each account actually has) always wins
// over this fresh seed -- `p:null` only ever applies to a genuinely new
// install with no stored data yet. See tests/run.js's "account migration"
// section for a test that pins this down directly.
const seed={
 // Confirmed with the business owner (2026-11-09): only one of these
 // five seeded accounts (Rashid) is actually used. The other four ship
 // disabled by default -- app.js's login() rejects them outright,
 // before even checking a password -- rather than relying on nobody
 // ever guessing a password for an account nobody uses. An owner who
 // does want one of them active again removes `disabled` on that
 // account (e.g. via Settings, or directly in stored data).
 users:[
  {u:'admin',p:null,name:'Admin',role:'manager',disabled:true},
  {u:'Rashid',p:null,name:'Rashid Tabah',role:'developer'},
  {u:'accountant',p:null,name:'Buchhaltung',role:'accountant',disabled:true},
  {u:'ismail',p:null,name:'Ismail',role:'mechanic',disabled:true},
  {u:'warehouse',p:null,name:'Lager',role:'warehouse',disabled:true}
 ],
 companies:[
  {id:'de',name:'TABAH AUTO — Autoteile und Autoservice Tabah UG',country:'DE',currency:'EUR',docLang:'de'},
  {id:'es',name:'Auto Service España',country:'ES',currency:'EUR',docLang:'es'}
 ],
 customers:[],
 vehicles:[],
 repairs:[],
 appointments:[],
 estimates:[],
 invoices:[],
 purchases:[],
 inventory:[],
 employees:[],
 expenses:[],
 journal:[],
 tyreSets:[],   // tyres of customers in the workshop (js/reifenlager.js)
 oldInvoices:[],   // invoices of an earlier program, to read only (js/old-invoices.js)
 audit:[],
 settings:{theme:'light',font:16,uiLang:'de',invoiceSeq:311,auftragSeq:1,lastBackup:'',hourlyRate:100,workshopName:'Autoteile und Autoservice Tabah UG (haftungsbeschränkt)',workshopBrand:'TABAH AUTO',workshopAddress:'Hans-Koch-Ring 12, 21493 Schwarzenbek',workshopPhone:'016096585124',workshopEmail:'teiltool.de@gmail.com',workshopTaxId:'DE369361489',workshopSteuerNr:'22 290/41079',workshopCourt:'Amtsgericht Lübeck',workshopOwner:'Rashid Tabah',workshopBank:'Raiffeisenbank eG',workshopIban:'DE36230631290000273384',workshopAccountHolder:'Autoservice und Autoteile UG (haftungsbeschränkt)',workshopHrb:'25248 HL',workshopBic:'GENODEF1RLB',workshopSitz:'Schwarzenbek',paymentDays:0,invoiceTpl:'modern',printPaper:'A4',printMargin:'8mm',printColor:true,katyUser:'',katyPass:'',katyUrl:'https://www.matthies.de/software/katy.html',henryUrl:'https://henry.matthies.de/',vincarioKey:'',vincarioSecret:'',openaiKey:''}
};
// Correctness fix (audit 2026-11-08): this const used to sit AFTER
// `let db=load()` below -- but load() calls ensureCompanyProfiles(), which
// calls defaultWorkshopProfile(), which reads this very array. Referencing
// a `const` before its own declaration has executed throws a
// ReferenceError (temporal dead zone), which load()'s outer try/catch
// swallowed silently, making it fall back to `clone(seed)` -- discarding
// ALL persisted data (every customer, vehicle, repair, invoice) on EVERY
// single page load, with no visible error. Moving this one array literal
// above `let db=load()` is the entire fix: nothing else changes. See
// tests/run.js's "account migration" section for a test that pins this
// down directly (it reproduces the data loss and proves this fix keeps it
// from happening).
const WORKSHOP_KEYS=['workshopBrand','workshopName','workshopAddress','workshopPhone','workshopEmail','workshopTaxId','workshopSteuerNr','workshopCourt','workshopOwner','workshopBank','workshopIban','workshopAccountHolder','workshopHrb','workshopBic','workshopSitz','hourlyRate','invoiceSeq','auftragSeq','paymentDays','invoiceNumberStyle','invoiceTpl','printPaper','printMargin','printColor','workshopLogo','laborText'];
let db=load(), session=null;
try{ stripTstBranding(db); try{migrateLegalName(db);}catch(e){}; }catch(e){}

if(window.WP){ WP.db=db; WP.session=session; }
window.db=db;

function clone(x){return JSON.parse(JSON.stringify(x))}
function load(source){
 try{
  const raw=source===undefined?(window.indexedDB?{}:loadRaw()):source;
  const base=clone(seed);
  const merged={...base,...raw};
  // Empty lists stay empty: a new workshop starts without sample data, and sample rows that older
  // versions put on a device (ids like c_demo1) are removed so they never reach a workshop's cloud.
  ['customers','vehicles','repairs','invoices','purchases','inventory','employees','expenses','appointments','estimates','journal','oldInvoices','tyreSets'].forEach(k=>{
   if(!Array.isArray(merged[k])) merged[k]=[];
   merged[k]=merged[k].filter(r=>!(r&&/^(c|v|r|ap|i|p|inv|e|x)_demo\d+$/.test(String(r.id||''))));
  });
  if(window.WP?.Payments) merged.invoices.forEach(inv=>{
    if(Array.isArray(inv.payments)) window.WP.Payments.apply(inv);
  });
  if(!Array.isArray(merged.katyCache)) merged.katyCache=[];
  if(!merged.settings) merged.settings=clone(seed.settings);
  merged.settings={...clone(seed.settings),...merged.settings};
  // Compact any full-row bases from the original P1-11 build once, before the next save.
  if(merged.settings.syncBases && !merged.settings.syncBaseFormat){
    const bases=merged.settings.syncBases;
    for(const id of Object.keys(bases)) bases[id]=syncFingerprints(bases[id]);
    merged.settings.syncBaseFormat='fnv1a32';
  }
  if(!['ar','de','en','es','tr','sr','ru','pl'].includes(merged.settings.uiLang)) merged.settings.uiLang='de';
  const dropTst=s=>String(s||'').replace(/^TST\b(\s*[—–-]\s*)?/i,'TABAH AUTO$1').replace(/^TABAH AUTO\s*[—–-]\s*TABAH AUTO/i,'TABAH AUTO');
  if(/^TST$/i.test(String(merged.settings.workshopBrand||'').trim()) || /^TST\b/i.test(String(merged.settings.workshopBrand||'')))
    merged.settings.workshopBrand='TABAH AUTO';
  (merged.companies||[]).forEach(c=>{
    if(!c) return;
    if(/^TST\b/i.test(String(c.name||''))) c.name=dropTst(c.name);
    if(c.profile){
      if(/^TST\b/i.test(String(c.profile.workshopBrand||''))) c.profile.workshopBrand='TABAH AUTO';
      if(/^TST\b/i.test(String(c.profile.workshopName||''))) c.profile.workshopName=dropTst(c.profile.workshopName);
    }
  });
  restoreOpenAI(merged);
  if(window.WP && WP.Engine) WP.Engine.migrate(merged);
  restoreOpenAI(merged);

  // Login-unification migration (2026-11-13): the separate local
  // username/password accounts above were the root cause of the
  // cross-device split -- each device had its OWN independent local
  // account, so "linking to the cloud" meant resending THAT device's own
  // local password as the assumed cloud password, which only ever
  // happened to work on the one device that originally created the
  // cloud identity. Login is now ALWAYS a direct Supabase sign-in (see
  // app.js's login()/completeLogin()) -- there is no local password check
  // left to gate. db.cloudUsers is a local DISPLAY-ONLY cache (name/role
  // per cloud email), never a credential; resolveCloudProfile() below
  // seeds it from whatever local account was already cloud-linked (so
  // the owner's name/role carries over once, on the device that had it),
  // then the old local accounts are cleared -- run once per device (the
  // cloudLoginMigrated flag), not on every load, so a later manual role
  // change in Settings is never silently re-overwritten.
  if(!merged.cloudUsers) merged.cloudUsers={};
  if(!merged.settings.cloudLoginMigrated){
    (merged.users||[]).forEach(u=>{
      if(u && u.cloudEmail){
        const key=String(u.cloudEmail).trim().toLowerCase();
        if(key) merged.cloudUsers[key]={name:u.name||u.cloudEmail, role:u.role||'developer'};
      }
    });
    merged.users=[];
    merged.settings.cloudLoginMigrated=true;
  }
  if(!Array.isArray(merged.companies) || !merged.companies.length) merged.companies=clone(seed.companies);
  ensureCompanyProfiles(merged);
  stripTstBranding(merged); migrateLegalName(merged);
  return merged;
 }catch(e){ if(source!==undefined) throw e; return clone(seed); }
}
function defaultWorkshopProfile(co, settings){
  const s=settings||(typeof db!=='undefined'&&db&&db.settings)||seed.settings;
  // Only the platform owner's own workshop ('de') starts from the device settings. Every other workshop, German ones
  // too, starts with empty legal and bank data: it must never print another company's tax number or IBAN (review 31.12.2026).
  const isDe=co.id==='de';
  const p={};
  WORKSHOP_KEYS.forEach(k=>{ p[k]= isDe ? (s[k]??seed.settings[k]) : ''; });
  if(!isDe){
    p.workshopBrand=co.name||'Werkstatt';
    p.workshopName=co.name||'';
    p.workshopAccountHolder=co.name||'';
    p.invoiceSeq=0; p.auftragSeq=0; p.hourlyRate=100; p.paymentDays=0;
    p.invoiceTpl='modern'; p.printPaper='A4'; p.printMargin='8mm'; p.printColor=true;
    p.workshopTaxId=''; p.workshopIban=''; p.workshopHrb=''; p.workshopBic='';
  }
  p.docLang=co.docLang|| (co.country==='DE'?'de':'de');
  p.currency=co.currency||'EUR';
  return p;
}
function stripTstToken(s){
  return String(s||'')
    .replace(/\bTST\b/gi,'')
    .replace(/^\s*[—–-]\s*/,'')
    .replace(/\s{2,}/g,' ')
    .trim();
}
function companyLabel(c){
  const raw=(c && ((c.profile&&c.profile.workshopBrand)||c.name))||'TABAH AUTO';
  const cleaned=stripTstToken(raw);
  return cleaned||'TABAH AUTO';
}
// Legal company name exactly as registered (Amtsgericht Lübeck, HRB 25248 HL,
// registration notice of 08.08.2024): "Autoteile und Autoservice Tabah UG
// (haftungsbeschränkt)". An earlier version had aligned the invoice name
// with the bank letterhead instead ("Autoservice und Autoteile UG ..."); an
// invoice has to carry the registered name. Only the name of the company is
// corrected -- the account holder line keeps whatever the bank account is
// actually held under.
function migrateLegalName(st){const right="Autoteile und Autoservice Tabah UG (haftungsbeschränkt)";const bad=/^\s*Autoservice und Autoteile UG\b/i;if(!st||!st.settings)return;if(bad.test(String(st.settings.workshopName||"")))st.settings.workshopName=right;(st.companies||[]).forEach(c=>{if(!c)return;if(/Autoservice und Autoteile UG\s*$/.test(String(c.name||"")))c.name=String(c.name).replace(/Autoservice und Autoteile UG\s*$/,"Autoteile und Autoservice Tabah UG");if(!c.profile)return;if(bad.test(String(c.profile.workshopName||"")))c.profile.workshopName=right;});}
function stripTstBranding(store){
  const st=store||(typeof db!=='undefined'?db:null);
  if(!st) return;
  if(st.settings){
    if(/\bTST\b/i.test(String(st.settings.workshopBrand||''))) st.settings.workshopBrand='TABAH AUTO';
    if(/\bTST\b/i.test(String(st.settings.workshopName||''))) st.settings.workshopName=stripTstToken(st.settings.workshopName)||st.settings.workshopName;
  }
  (st.companies||[]).forEach(c=>{
    if(!c) return;
    if(/\bTST\b/i.test(String(c.name||''))) c.name=stripTstToken(c.name)||'TABAH AUTO — Autoteile und Autoservice Tabah UG';
    if(c.profile){
      if(/\bTST\b/i.test(String(c.profile.workshopBrand||''))) c.profile.workshopBrand='TABAH AUTO';
      if(/\bTST\b/i.test(String(c.profile.workshopName||''))) c.profile.workshopName=stripTstToken(c.profile.workshopName);
    }
  });
}
function ensureCompanyProfiles(store){
  const st=store||db;
  if(!Array.isArray(st.companies)) st.companies=clone(seed.companies);
  st.companies.forEach(co=>{
    if(!co.profile) co.profile=defaultWorkshopProfile(co, st.settings);
    WORKSHOP_KEYS.forEach(k=>{ if(co.profile[k]===undefined) co.profile[k]=defaultWorkshopProfile(co, st.settings)[k]; });
  });
}
const OA_VAULT='werkivo_openai_v1';
function readOpenAI(){
  try{
    const a=localStorage.getItem(OA_VAULT)||'';
    const b=localStorage.getItem('werkivo_openai')||'';
    const c=(typeof db!=='undefined' && db && db.settings && db.settings.openaiKey)||'';
    return a||b||c||'';
  }catch(e){ return ''; }
}
function writeOpenAI(key){
  const k=String(key||'').trim();
  if(!k) return readOpenAI();
  try{
    localStorage.setItem(OA_VAULT, k);
    localStorage.setItem('werkivo_openai', k);
  }catch(e){}
  if(typeof db!=='undefined' && db && db.settings) db.settings.openaiKey=k;
  return k;
}
// The emergency key leaves the device: on request in the settings and at logout (review 14.12.2026, H19).
function clearOpenAI(){
  try{ localStorage.removeItem(OA_VAULT); localStorage.removeItem('werkivo_openai'); }catch(e){}
  if(typeof db!=='undefined' && db && db.settings) delete db.settings.openaiKey;
}
function restoreOpenAI(store){
  const target=store|| (typeof db!=='undefined'?db:null);
  if(!target) return '';
  target.settings=target.settings||{};
  const k=readOpenAI() || target.settings.openaiKey || '';
  if(k){
    target.settings.openaiKey=k;
    try{
      localStorage.setItem(OA_VAULT, k);
      localStorage.setItem('werkivo_openai', k);
    }catch(e){}
  }
  return k;
}
if(typeof window!=='undefined'){
  window.readOpenAI=readOpenAI;
  window.writeOpenAI=writeOpenAI;
  window.restoreOpenAI=restoreOpenAI;
}
function slimForStorage(src){
  const slim=clone(src);
  // Drop orphaned fingerprints when their local rows disappear.
  const bases=slim.settings?.syncBases;
  if(bases){
    const live={};
    for(const key of ['customers','vehicles','repairs','appointments','inventory','invoices','purchases','expenses']){
      for(const row of slim[key]||[]){
        const id=syncBaseKey(key,row);
        if(bases[id]) live[id]=bases[id];
      }
    }
    slim.settings.syncBases=live;
  }
  return slim;
}
function touch(row){
  if(row && typeof row==='object') row.updatedAt=new Date().toISOString();
  return row;
}
let _saveTimer=null;
let _rowsMemo=null,_rowsCid=null;
function flushRows(){ _rowsMemo=null; _rowsCid=null; }
// One database snapshot and its revision commit together. The revision prevents a stale
// tab from overwriting a newer snapshot before its notification has arrived.
let localStore=null, revision=0, changes=null, pendingWrites=0, storageFailed=false;
function storageError(message){
  storageFailed=true;
  window.WP?.Diagnostics?.record('storage');
  const text=message||'Speichern fehlgeschlagen. Daten sind nur im Arbeitsspeicher. Bitte diese Seite nicht schließen.';
  try{ window.alert(text); }catch(e){ if(typeof toast==='function') toast(text); }
  return false;
}
function storageTransaction(mode,work){
  return new Promise((resolve,reject)=>{
    const tx=localStore.transaction('state',mode), store=tx.objectStore('state');
    let result, failure;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(failure||tx.error||new Error('Storage transaction aborted'));
    function run(fn){
      try{ fn(); }catch(e){ failure=e; tx.abort(); }
    }
    run(()=>work(store,value=>{result=value;},run));
  });
}
function openStorage(){
  return new Promise((resolve,reject)=>{
    const req=window.indexedDB.open(storeKey,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('state');
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>storageError('Lokaler Speicher blockiert. Bitte andere Tabs von Tabah Werkstatt schließen.');
    req.onsuccess=()=>resolve(req.result);
  });
}
function publishDatabase(){
  flushRows();
  window.db=db;
  if(window.WP) window.WP.db=db;
}
async function initializeStorage(){
  try{
    if(!window.indexedDB) throw Error("IndexedDB unavailable");
    localStore=await openStorage();
  }catch(e){
    // A previous migration makes a blank localStorage fallback unsafe.
    try{
      if(!localStorage.getItem(storeKey+'_migrated')){
        db=load(loadRaw(true)); publishDatabase();
        return true;
      }
    }catch(ignore){}
    return storageError('IndexedDB ist nicht verfügbar. Tabah Werkstatt kann die gespeicherten Daten nicht öffnen.');
  }
  let migrated=false;
  try{
    revision=await storageTransaction('readwrite',(store,done,run)=>{
      const read=store.get('db');
      read.onsuccess=()=>run(()=>{
        if(read.result===undefined){
          // Re-read the legacy copy under the initial write lock; a second tab may have migrated first.
          if(localStorage.getItem(storeKey+'_migrated')) throw Error('Missing IndexedDB snapshot');
          db=load(loadRaw(true)); publishDatabase();
          store.put(slimForStorage(db),'db');
          store.put(1,'revision'); migrated=true; done(1);
        }else{
          db=load(read.result); publishDatabase();
          const rev=store.get('revision');
          rev.onsuccess=()=>done(rev.result);
        }
      });
    });
    try{
      localStorage.setItem(storeKey+'_migrated','1');
      if(migrated){
        localStorage.removeItem(storeKey);
        localStorage.removeItem(storeKey+'_bak');
      }
    }catch(e){ /* IndexedDB is authoritative after commit. */ }
    if(typeof window.BroadcastChannel==='function'){
      changes=new window.BroadcastChannel(storeKey);
      changes.onmessage=async e=>{
        if(e.data<=revision || pendingWrites || _saveTimer || storageFailed || window.WP?.Payments?.posting?.()) return;
        try{
          const next=await storageTransaction('readonly',(store,done)=>{
            const data=store.get('db'), rev=store.get('revision');
            rev.onsuccess=()=>done({data:data.result,revision:rev.result});
          });
          if(next.revision<=revision || pendingWrites || _saveTimer || storageFailed || window.WP?.Payments?.posting?.()) return;
          const own=ownPrefs();
          db=load(next.data); revision=next.revision; keepOwnPrefs(own); publishDatabase();
          if(session?.company) session.company=db.companies.find(c=>c.id===session.company.id)||session.company;
          _mergedFromOtherTab=true; showMergedIfIdle();
        }catch(e){ storageError('Änderungen aus einem anderen Tab konnten nicht geladen werden.'); }
      };
    }
    return true;
  }catch(e){
    return storageError('Lokale Daten konnten nicht geöffnet oder übernommen werden. Bitte Speicher prüfen und erneut laden.');
  }
}
// Two tabs can belong to two people (one sign-in per tab, js/auth.js): language, font, Maxi's face and the other
// personal settings (js/doc-sync.js, PREFS) of this tab's person stay when the tab of somebody else has saved.
function ownPrefs(){
  const me=String((typeof session!=='undefined'&&session&&session.authId)||''), keys=window.WP?.DocSync?.PREFS||[];
  if(!me || !db?.settings || String(db.settings.prefsOwner||'')!==me) return null;
  return {me, keys, values:Object.fromEntries(keys.filter(k=>db.settings[k]!==undefined).map(k=>[k,db.settings[k]]))};
}
function keepOwnPrefs(own){
  if(!own || !db?.settings || String(db.settings.prefsOwner||'')===own.me) return;
  own.keys.forEach(k=>{ if(k in own.values) db.settings[k]=own.values[k]; else delete db.settings[k]; });
  db.settings.prefsOwner=own.me;
}
async function persistNow(){
  _saveTimer=null;
  pendingWrites++;
  try{
    if(!await window.storageReady) return false;
    const data=slimForStorage(db);
    if(localStore){
      revision=await storageTransaction('readwrite',(store,done,run)=>{
        const rev=store.get('revision');
        rev.onsuccess=()=>run(()=>{
          if(rev.result!==revision) throw Error('stale tab');
          store.put(data,'db'); store.put(revision+1,'revision'); done(revision+1);
        });
      });
      changes?.postMessage(revision);
    }else{
      const json=JSON.stringify(data);
      // One complete, bounded fallback. Never truncate a document to make it fit.
      if(json.length>1024*1024) throw Error('fallback too large');
      localStorage.setItem(storeKey,json);
    }
    storageFailed=false;
  }catch(e){
    return storageError(e.message==='stale tab'?'Ein anderer Tab hat neuere Daten. Änderungen nicht gespeichert. Bitte diesen Tab offen lassen und Daten sichern.':undefined);
  }finally{ pendingWrites--; }
  publishDatabase();
  if(window.WP){ window.WP.session=session; window.WP.run?.('afterSave', db); }
  return true;
}
function save(immediate){
  // Always invalidate the companyRows()/rowById() memo synchronously, even
  // when the actual disk write below is debounced -- otherwise a row
  // pushed into db.* and immediately read back via companyRows() (e.g.
  // scanning a document creates a customer+vehicle and opens vehicleModal
  // in the same tick) sees the stale pre-push cache until the debounced
  // write fires ~80ms later. flushRows() itself is O(1), so there is no
  // performance reason to debounce it along with the disk write.
  flushRows();
  if(typeof noteWorkshopProfileChange==='function') noteWorkshopProfileChange();
  if(immediate){ if(_saveTimer) clearTimeout(_saveTimer); return persistNow(); }
  if(_saveTimer) clearTimeout(_saveTimer);
  _saveTimer=setTimeout(persistNow, 80);
}
// ---- Several tabs of the app on one device ----
// Every tab keeps the whole database in memory and writes all of it on save.
// Without this, a tab that was opened earlier would overwrite what a second
// tab saved in the meantime (found in the end-to-end run 2026-11-24: an
// invoice issued in the tab opened from the Teiltool cart was wiped by the
// first tab). Now each tab merges what another tab wrote, in place:
// rows it does not have are added, a row both have keeps the newer version,
// number counters never go backwards.
const MERGE_LISTS=['customers','vehicles','repairs','invoices','purchases','inventory','employees','expenses','appointments','estimates','journal','oldInvoices','tyreSets','audit','archive','companies'];
function mergeDbInto(mine, theirs){
  if(!mine || !theirs || typeof theirs!=='object') return 0;
  let changed=0;
  const maxNum=(o,p,k)=>{ const a=Number(o[k]||0), b=Number(p[k]||0); if(b>a){ o[k]=p[k]; changed++; } };
  MERGE_LISTS.forEach(k=>{
    if(!Array.isArray(theirs[k])) return;
    if(!Array.isArray(mine[k])) mine[k]=[];
    const byId=new Map(); mine[k].forEach(r=>{ if(r && r.id!=null) byId.set(r.id,r); });
    theirs[k].forEach(r=>{
      if(!r || r.id==null) return;
      const own=byId.get(r.id);
      if(!own){ mine[k].push(r); byId.set(r.id,r); changed++; return; }
      if(k==='companies'){
        if(r.profile && typeof r.profile==='object'){
          own.profile=own.profile||{};
          Object.keys(r.profile).forEach(pk=>{ if(/Seq$/.test(pk)) maxNum(own.profile,r.profile,pk); else if(own.profile[pk]===undefined){ own.profile[pk]=r.profile[pk]; changed++; } });
        }
        return;
      }
      if(k==='invoices' && own.companyId===r.companyId && own.number===r.number && !own.issuedXml && r.issuedXml){
        own.issuedXml=r.issuedXml; changed++;
      }
      if(r.updatedAt && String(r.updatedAt)>String(own.updatedAt||'')){
        if(k==='purchases' && own.original?.void && !r.original?.void) return;
        Object.assign(own,r); changed++;
      }
    });
  });
  if(Array.isArray(theirs.katyCache)){
    mine.katyCache=mine.katyCache||[];
    const kk=x=>String(x.companyId||'')+'|'+String(x.sku).toUpperCase();
    const have=new Set(mine.katyCache.map(kk));
    theirs.katyCache.forEach(x=>{ if(x && x.sku && !have.has(kk(x))){ mine.katyCache.push(x); changed++; } });
  }
  if(theirs.settings && typeof theirs.settings==='object'){
    mine.settings=mine.settings||{};
    Object.keys(theirs.settings).forEach(sk=>{
      const v=theirs.settings[sk];
      if(/Seq$/.test(sk)) maxNum(mine.settings,theirs.settings,sk);
      else if(sk==='ttImports' && Array.isArray(v)){ const u=[...new Set([...(mine.settings.ttImports||[]),...v])].slice(-50); if(u.length!==(mine.settings.ttImports||[]).length){ mine.settings.ttImports=u; changed++; } }
      else if(mine.settings[sk]===undefined){ mine.settings[sk]=v; changed++; }
    });
  }
  return changed;
}
window.mergeDbInto=mergeDbInto;
let _mergedFromOtherTab=false;
window.addEventListener('storage', function(e){
  if(e.key!==storeKey || localStore || !e.newValue) return;
  let theirs; try{ theirs=JSON.parse(e.newValue); }catch(err){ return; }
  if(!mergeDbInto(db, theirs)) return;
  flushRows(); _mergedFromOtherTab=true;
  showMergedIfIdle();
});
function showMergedIfIdle(){
  // Redraw only when nobody is typing here: tab in the background, or no dialog open.
  if(!_mergedFromOtherTab || typeof session==='undefined' || !session || typeof render!=='function') return;
  if(document.querySelector('.modal-back,.ask-overlay')) return;
  if(!document.hidden && document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  _mergedFromOtherTab=false;
  try{ if(session.company) session.company=db.companies.find(c=>c.id===session.company.id)||session.company; render(true); }catch(err){}
}
if(typeof document!=='undefined' && document.addEventListener) document.addEventListener('visibilitychange', function(){ if(!document.hidden) showMergedIfIdle(); else if(_saveTimer) save(true); });
window.addEventListener('pagehide', function(){ if(_saveTimer) save(true); });
window.addEventListener('beforeunload', function(){ if(_saveTimer) save(true); });
function loadRaw(strict=false){
  let invalid=false;
  for(const key of [storeKey, storeKey+'_bak']){
    try{
      const raw=localStorage.getItem(key);
      if(!raw) continue;
      const parsed=JSON.parse(raw);
      if(parsed && typeof parsed==='object' && !Array.isArray(parsed)) return parsed;
      invalid=true;
    }catch(e){ invalid=true; }
  }
  if(invalid && strict) throw Error('Unreadable legacy data');
  return {};
}


function id(p='x'){return p+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function uiLocale(){
  const lang=(typeof db!=='undefined' && db.settings && db.settings.uiLang) || 'de';
  return ({de:'de-DE',en:'en-GB',tr:'tr-TR',sr:'sr-Latn-RS',ru:'ru-RU',pl:'pl-PL',es:'es-ES',ar:'ar-SY'}[lang])||'de-DE';
}
function fmtWhen(ts){
  try{ return new Date(ts).toLocaleString(uiLocale(),{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',numberingSystem:'latn',hour12:false}); }
  catch(e){ return String(ts||''); }
}
window.uiLocale=uiLocale; window.fmtWhen=fmtWhen;
function money(v){return Number(v||0).toLocaleString('de-DE',{style:'currency',currency:'EUR'})}
function toast(msg){
  const x=document.createElement('div');
  x.className='toast';
  const text=(typeof L==='function')?L(String(msg||'')):String(msg||'');
  x.innerHTML=text.split('\n').map(l=>`<div>${(l||'').replace(/</g,'')}</div>`).join('');
  document.body.append(x);
  setTimeout(()=>x.remove(),2800);
}
function askConfirm(title, detail, onYes){
  document.querySelectorAll('.ask-overlay').forEach(n=>n.remove());
  const box=document.createElement('div');
  box.className='ask-overlay';
  const yes=typeof t==='function'?t('save'):'OK';
  const no=typeof t==='function'?t('cancelBtn'):'Cancel';
  box.innerHTML=`<div class="ask-box" role="dialog">
    <h3>${String(title||'').replace(/</g,'')}</h3>
    ${detail?`<p style="white-space:pre-line">${String(detail).replace(/</g,'')}</p>`:''}
    <div class="ask-actions">
      <button type="button" class="btn ghost" id="askNo">${no}</button>
      <button type="button" class="btn bad" id="askYes">${yes}</button>
    </div>
  </div>`;
  document.body.appendChild(box);
  const close=()=>box.remove();
  box.querySelector('#askNo').onclick=close;
  box.querySelector('#askYes').onclick=()=>{ close(); if(onYes) onYes(); };
  box.addEventListener('click',e=>{ if(e.target===box) close(); });
}
window.askConfirm=askConfirm;
function audit(action,detail=''){db.audit.unshift({id:id('a'),ts:new Date().toISOString(),user:session?.user?.name||'system',company:session?.company?.id||'',action,detail});save()}
// Login-unification (2026-11-13): the ONLY account record login now needs
// -- a local display cache (name/role) keyed by the cloud email that just
// signed in, never a credential. Auto-provisions a full-access profile
// the first time a given cloud email is ever seen (this app's login is a
// single unified account per workshop, not a multi-user roster), while
// preserving a name/role a previous migration or manual Settings edit
// already set for that email.
function resolveCloudProfile(email){
  const key=String(email||'').trim().toLowerCase();
  if(!db.cloudUsers) db.cloudUsers={};
  if(!db.cloudUsers[key]) db.cloudUsers[key]={name:email, role:'none'};       // rights come from the membership only (settleMemberships)
  return {email:key, name:db.cloudUsers[key].name, role:db.cloudUsers[key].role};
}
function companyRows(name){
  const cid=session&&session.company&&session.company.id;
  if(!cid) return [];
  if(_rowsCid!==cid || !_rowsMemo){ _rowsMemo=Object.create(null); _rowsCid=cid; }
  if(_rowsMemo[name]) return _rowsMemo[name];
  return _rowsMemo[name]=(db[name]||[]).filter(x=>x && x.companyId===cid);
}
function rowById(col, rid){
  if(!rid) return null;
  const list=companyRows(col);
  const key='#'+col;
  if(!_rowsMemo[key]){
    const m=Object.create(null);
    list.forEach(x=>{ if(x&&x.id) m[x.id]=x; });
    _rowsMemo[key]=m;
  }
  return _rowsMemo[key][rid]||null;
}
window.flushRows=flushRows;
window.rowById=rowById;
// ---- Workshops this login belongs to (cloud memberships) ----
// The database only accepts rows of workshops the signed-in user is an active
// member of (table company_memberships). The app mirrors that: the profile
// gets the list and the role, and a workshop that exists in the cloud but not
// yet on this device is created locally with an EMPTY profile -- it must
// never inherit another company's bank, tax or address data.
function applyCloudMemberships(profile, rows, meta, companies){
  const act=(rows||[]).filter(r=>r && r.active!==false && r.company_id);
  if(!act.length) return profile;
  profile.cloudScoped=true;
  profile.companies=[...new Set(act.map(r=>String(r.company_id)))];
  profile.roles={}; act.forEach(r=>{ profile.roles[String(r.company_id)]=r.role||'manager'; });
  const names={}; (companies||[]).forEach(c=>{ if(c&&c.id) names[c.id]=c; });
  const fromMeta=(meta&&meta.workshops)||{};
  profile.companies.forEach(cid=>{
    if(db.companies.some(c=>c.id===cid)) return;
    const src=names[cid]||fromMeta[cid]||{};
    const co={id:cid, name:String(src.name||cid).slice(0,100), country:src.country||'DE', currency:src.currency||'EUR', docLang:'de'};
    co.profile={}; WORKSHOP_KEYS.forEach(k=>{ co.profile[k]=''; });
    co.profile.workshopBrand=co.name; co.profile.workshopName=co.name; co.profile.workshopAccountHolder=co.name;
    co.profile.invoiceSeq=0; co.profile.auftragSeq=0;
    db.companies.push(co);
  });
  return profile;
}
// What a login may open (review 12.12.2026, P0-01). m is the answer of WP.CloudAuth.loadMemberships(), or null
// after the time limit. Only memberships the server confirmed count: 'ok' (confirmed now), 'cached' (no answer
// now, the list confirmed at the last login on this device is used), 'none' (the server says: no active
// membership) and 'unknown' (no answer and nothing confirmed before). 'none' and 'unknown' open no workshop.
function settleMemberships(profile, m, meta){
  if(!db.cloudUsers) db.cloudUsers={};
  const cu=db.cloudUsers[profile.email]||(db.cloudUsers[profile.email]={name:profile.email, role:'none'});
  const active=rows=>(rows||[]).filter(r=>r && r.active!==false && r.company_id);
  const deny=()=>{ profile.cloudScoped=true; profile.companies=[]; profile.roles={}; profile.role='none'; };
  if(m && m.ok!==false && Array.isArray(m.rows)){
    const act=active(m.rows);
    cu.memberships=act.map(r=>({company_id:String(r.company_id), role:r.role||'manager', active:true}));
    if(!act.length){ deny(); return 'none'; }
    applyCloudMemberships(profile, act, meta, m.companies);
    return 'ok';
  }
  const kept=active(cu.memberships);
  if(kept.length){ applyCloudMemberships(profile, kept, meta, []); return 'cached'; }
  deny(); return 'unknown';
}
function roleForCompany(profile, cid){
  const ok=['developer','manager','office','accountant','mechanic','warehouse'];
  const r=profile&&profile.roles&&profile.roles[cid];
  if(ok.includes(r)) return r;
  if(r || (profile&&profile.cloudScoped)) return 'none';                    // unknown role or no membership for this workshop
  return profile&&profile.role;
}
function visibleCompanies(){
  const u=session?.user;
  if(!u) return db.companies||[];
  // A login with cloud memberships sees exactly those workshops -- whatever
  // its role and whatever else is stored on this device.
  if(u.cloudScoped) return (db.companies||[]).filter(c=>(u.companies||[]).includes(c.id));
  if(['developer','manager'].includes(u.role) || !u.companies) return db.companies||[];
  return (db.companies||[]).filter(c=>(u.companies||[]).includes(c.id));
}
function workshop(){
  ensureCompanyProfiles();
  const co=session?.company || db.companies[0];
  if(!co.profile) co.profile=defaultWorkshopProfile(co, db.settings);
  return co.profile;
}
function patchWorkshop(fields){
  const co=session.company; if(!co) return;
  co.profile=Object.assign({}, workshop(), fields||{});
  if(fields && fields.workshopBrand) co.name=fields.workshopBrand+(fields.workshopName?(' — '+fields.workshopName):'');
  else if(fields && fields.workshopName && !co.name) co.name=fields.workshopName;
  save();
}
// Repeated-conflict bugfix (2026-11-13): found by actually inspecting a
// real account's db.conflicts after ~36h of use -- ONE invoice logged 24
// separate "local wins" conflicts against the SAME cloud row, every sync
// cycle, forever. Root cause: when "local wins" here, that only updated
// the LOCAL in-memory copy -- it never told the cloud about it. So the
// cloud row stayed stale forever, every next pull saw the exact same
// mismatch again, and logged the exact same conflict again, in an
// infinite loop that never actually converges. Automatic retries never
// catch this either, since retryPendingCloud() only ever re-pushes a
// record with no cloudId yet or a recorded syncError -- a record that
// already synced once successfully, then drifted locally ahead of the
// cloud, has neither. mergeByCompany() now returns every record whose
// conflict resolved with "local" as the winner, so the caller (each
// load*FromCloud() in cloud.js) can push that winning version back to
// the cloud immediately -- the conflict then actually resolves, instead
// of re-detecting itself forever.
function mergeByCompany(key, rows){
  if(!Array.isArray(db[key])) db[key]=[];
  if(window.WP && WP.Backup) rows=WP.Backup.guardFilter(db, session&&session.company&&session.company.id, key, rows);
  const localWon=[];
  (rows||[]).forEach(incoming=>{
    const winner=upsertRow(key, incoming);
    if(winner) localWon.push(winner);
  });
  return localWon;
}
// Device-only, outside the row: neither cloud metadata nor workshop snapshots include settings.
// Key by workshop, table and stable local ID (the cloud ID can change after a restore).
function syncBaseKey(key,row){
  return JSON.stringify([row.companyId,key,row.id]);
}
function syncBase(key,row){
  return db.settings?.syncBases?.[syncBaseKey(key,row)];
}
// FNV-1a over the JSON representation. Missing fields stay distinct from null.
function syncFingerprint(value){
  const text=JSON.stringify(value);
  if(text===undefined) return undefined;
  let hash=0x811c9dc5;
  for(let i=0;i<text.length;i++) hash=Math.imul(hash^text.charCodeAt(i),0x01000193);
  return (hash>>>0).toString(16).padStart(8,'0');
}
function syncMetadata(field){
  return ['id','companyId','cloudId','updatedAt','syncPending','syncError','deleteRejected'].includes(field);
}
function syncUntracked(field){
  return ['photo','photos','snapshot','logo'].includes(field);
}
// Lists inside a repair order that two devices can both add to (review 23.12.2026: the part or photo of one device
// disappeared when another device saved the same order). They are merged line by line, never taken as a whole.
function syncLists(key){ return key==='repairs'?['parts','jobs','photos','maxiDiagnosen']:[]; }
function syncListKey(field,item){
  if(field==='photos' && item && typeof item==='object') return 'p:'+(item.kind||'')+'|'+(item.url||'');
  return syncFingerprint(item)||'';
}
function syncListKeys(field,list){
  return (Array.isArray(list)?list:[]).map(x=>syncListKey(field,x)).join(',');
}
// before: the keys both sides last agreed on ('' = an empty list, undefined = unknown). A line that one side removed
// stays removed, a line that either side added stays, a part booked from stock is never dropped, and a part that is
// booked on one side replaces its unbooked copy on the other, so that it cannot be booked twice.
function mergeSyncList(field,local,remote,before){
  local=Array.isArray(local)?local:[]; remote=Array.isArray(remote)?remote:[];
  const base=before===undefined?null:new Set(String(before).split(',').filter(Boolean));
  const key=x=>syncListKey(field,x), mine=new Map(local.map(x=>[key(x),x])), theirs=new Set(remote.map(key));
  const out=[];
  for(const x of remote){
    const k=key(x);
    if(base && base.has(k) && !mine.has(k) && !(x && x.consumed)) continue;   // removed here
    out.push(mine.get(k)||x);
  }
  for(const x of local){
    const k=key(x);
    if(theirs.has(k)) continue;
    if(base && base.has(k) && !(x && x.consumed)) continue;                   // removed there
    out.push(x);
  }
  if(field!=='parts') return out;
  const booked=new Set(out.filter(p=>p && p.consumed).map(p=>syncFingerprint({...p,consumed:undefined})));
  return out.filter(p=>!p || p.consumed || !booked.has(syncFingerprint({...p,consumed:undefined})));
}
function syncFingerprints(row,key){
  const fields=Object.create(null);
  const issued=key==='invoices' && row.number && row.lifecycle!=='draft';
  for(const field of Object.keys(row)){
    if(syncLists(key).includes(field) && Array.isArray(row[field])) fields[field+'#']=syncListKeys(field,row[field]);
    if(syncMetadata(field) || syncUntracked(field) || (issued && !invoiceMergeMark(field))) continue;
    if(row[field]!==undefined) fields[field]=syncFingerprint(row[field]);
  }
  return fields;
}
function rememberSyncBase(key,row,fields){
  db.settings ||= {};
  db.settings.syncBaseFormat='fnv1a32';
  const bases=(db.settings.syncBases ||= {});
  bases[syncBaseKey(key,row)]=fields;
}
function invoiceMergeMark(field){
  return ['status','payments','paid','paidAt','paidAmount','openAmount','paymentStatus','payment','paymentDate','stornoAt','stornoBy','stornoById','stornoRequest','replacedBy','replacedById'].includes(field);
}
function upsertRow(key, incoming){
  if(!incoming) return null;
  const list=db[key];
  const cid=incoming.companyId||session?.company?.id;
  const idx=list.findIndex(l=>{
    if((l.companyId||cid)!==cid) return false;
    // Distinct archived purchases may legitimately share an invoice number.
    if(key==='purchases' && (incoming.original || l.original) && incoming.cloudId && l.cloudId)
      return incoming.cloudId===l.cloudId;
    return (incoming.cloudId && l.cloudId===incoming.cloudId) ||
      (incoming.number && incoming.number===l.number) ||
      (incoming.vin && incoming.vin===l.vin) ||
      (incoming.invoice_number && incoming.invoice_number===l.invoice_number && l.supplier===incoming.supplier) ||
      (incoming.sku && incoming.sku===l.sku) || (incoming.id && l.id===incoming.id);
  });
  if(idx<0){
    list.push(incoming);
    rememberSyncBase(key,incoming,syncFingerprints(incoming,key));
    return null;
  }
  const local=list[idx], base=syncBase(key,local);
  const lt=Date.parse(local.updatedAt||local.date||'')||0;
  const rt=Date.parse(incoming.updatedAt||incoming.date||'')||0;
  const issued=key==='invoices' && local.number && local.lifecycle!=='draft';
  const remote=syncFingerprints(incoming,key);
  const merged={...local,cloudId:local.cloudId||incoming.cloudId,companyId:local.companyId||cid};
  const ledger=key==='invoices' && window.WP?.Payments && (local.payments?.length || Array.isArray(incoming.payments));
  let localWon=false, changed=false;
  if(ledger){
    const combined=window.WP.Payments.combine(local.payments,incoming.payments);
    if(incoming.paymentLedger){
      // A stale local array is evidence for review, never a new ledger entry.
      merged.paymentLedger=true;
      const extra=combined.filter(p=>!incoming.payments.some(r=>r.id===p.id && (!p.conflict ||
        window.WP.Payments.combine([p],[r]).length===1)));
      if(extra.length) merged.paymentReview=window.WP.Payments.combine(local.paymentReview,extra);
      merged.payments=incoming.payments;
      changed=!local.paymentLedger || JSON.stringify(local.payments)!==JSON.stringify(merged.payments);
    }else{
      localWon=combined.length>(incoming.payments||[]).length;
      changed=JSON.stringify(local.payments)!==JSON.stringify(combined);
      merged.payments=combined;
    }
  }
  for(const field of Object.keys(incoming)){
    if(syncMetadata(field)) continue;
    if(key==='purchases' && field==='original' && local.original?.void && !incoming.original?.void){
      localWon=true; continue;
    }
    if(ledger && ['payments','paid','paidAmount','openAmount','paymentStatus'].includes(field)) continue;
    if(issued && (!invoiceMergeMark(field) || (field==='status' && local.status==='storno'))) continue;
    if(local[field]===incoming[field]) continue;
    if(syncLists(key).includes(field) && Array.isArray(local[field]) && Array.isArray(incoming[field])){
      const here=syncListKeys(field,local[field]), there=syncListKeys(field,incoming[field]), before=base?.[field+'#'];
      if(here===there) continue;
      if(before!==undefined && here===before){ merged[field]=incoming[field]; changed=true; continue; }
      if(before!==undefined && there===before){ localWon=true; continue; }
      // Both changed, or nothing is known about the last common state: keep the lines of both.
      const both=mergeSyncList(field,local[field],incoming[field],before), kept=syncListKeys(field,both);
      if(kept!==here){ merged[field]=both; changed=true; }
      if(kept!==there) localWon=true;
      continue;
    }
    // Media and rows without a common base use timestamps without claiming a conflict.
    let keepLocal=lt>rt && field in local;
    if(base && !syncUntracked(field)){
      const here=syncFingerprint(local[field]), there=remote[field], before=base[field];
      if(here===there) continue;
      if(here===before) keepLocal=false;
      else if(there===before) keepLocal=true;
      else {
        db.conflicts ||= [];
        db.conflicts.unshift({ts:new Date().toISOString(),key,id:local.id,field,winner:keepLocal?'local':'cloud'});
        db.conflicts=db.conflicts.slice(0,80);
      }
    }
    else if(JSON.stringify(local[field])===JSON.stringify(incoming[field])) continue;
    if(keepLocal) localWon=true;
    else { merged[field]=incoming[field]; changed=true; }
  }
  if(key==='invoices' && window.WP?.Payments){
    // A legacy peer can send an aggregate without a movements list.
    if(!ledger && !merged.payments?.length && merged.paidAmount>0) delete merged.payments;
    window.WP.Payments.apply(merged);
  }
  if(incoming.updatedAt && rt>=lt) merged.updatedAt=incoming.updatedAt;
  if(!localWon && local.syncError && !local.deleteRejected){
    merged.syncError=''; merged.syncPending=false;
  }
  // Periodic overlap can return the same row many times. Keep the existing object
  // (including any in-flight save) when neither its data nor the sync base changed.
  if(base && !changed && !localWon && !local.syncError && merged.updatedAt===local.updatedAt &&
     merged.companyId===local.companyId && merged.cloudId===local.cloudId &&
     Object.keys(base).length===Object.keys(remote).length && Object.keys(remote).every(k=>base[k]===remote[k])) return null;
  list[idx]=merged;
  // Until a repush succeeds only the remote version is acknowledged.
  rememberSyncBase(key,merged,remote);
  return localWon ? list[idx] : null;
}
function cloudCompanyFilter(query){
  const cid=session?.company?.id;
  return cid ? query.eq('company_id', cid) : query;
}


try{ if(typeof db!=='undefined'&&db){ stripTstBranding(db); try{migrateLegalName(db);}catch(e){}; } }catch(e){}

// The public db stays synchronous. No login, restore or sync starts until hydration commits.
window.storageReady=initializeStorage();
