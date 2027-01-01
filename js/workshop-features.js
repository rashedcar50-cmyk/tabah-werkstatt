// Sections per workshop (owner 20.12.2026): when the platform owner creates a workshop he ticks the program
// sections it gets (customers, vehicles, invoices ...). The workshop then sees only those in its menu; the start
// page, help, settings and Teiltool (documents and catalogue) are always there.
// Stored in the cloud table `workshop_features` (migration 0023), written only by the server function
// workshop-admin; a workshop reads its own row. No row = every section (all existing workshops unchanged).
// This shapes the menu and the pages of the program; it is not a lock on the data itself.
(function(W){
  const WP=W.WP=W.WP||{};
  // Sections the owner can tick, in menu order. Keys are the page ids of nav() in js/app.js.
  const FEATURES=[
    ['customers','Kunden','العملاء'],['vehicles','Fahrzeuge','السيارات'],['repairs','Aufträge / Reparaturen','أوامر الإصلاح'],
    ['appointments','Termine','المواعيد'],['estimates','Kostenvoranschläge','عروض الأسعار'],['invoices','Rechnungen & Barverkauf','الفواتير والبيع النقدي'],
    ['purchases','Einkäufe','المشتريات'],['important','Wichtige Informationen (Archiv, Steuerberater)','معلومات مهمة (الأرشيف، المحاسب)'],
    ['inventory','Lager & Ersatzteile','المخزون وقطع الغيار'],['tyres','Reifenlager','مستودع الإطارات'],['employees','Mitarbeiter & Löhne','الموظفون والرواتب'],['expenses','Ausgaben','المصاريف'],
    ['taxbook','Steuerbuchhaltung','المحاسبة الضريبية'],['journal','Journal','دفتر اليومية'],['cashbook','Kassenbuch','دفتر الصندوق'],
    ['reports','Berichte','التقارير'],['integrations','Schnittstellen','الربط مع برامج أخرى'],['audit','Protokoll','سجل العمليات']
  ];
  const KEYS=FEATURES.map(f=>f[0]);
  // Always there, whatever was ticked: Teiltool is part of every workshop (owner 20.12.2026).
  const ALWAYS=['dashboard','help','videos','settings','company','ttBelege','ttKatalog'];
  const state={cid:'', list:null, loaded:false, loading:false, ok:false, maxi:false, staff:false};
  // The app keeps `session` as a script variable, not on window.
  const cidNow=()=>{ try{ return (typeof session!=='undefined'&&session&&session.company&&session.company.id)||''; }catch(x){ return ''; } };

  // Only known section keys, each once, in menu order.
  function clean(list){
    if(!Array.isArray(list)) return null;
    const want=new Set(list.map(String));
    return KEYS.filter(k=>want.has(k));
  }
  // May this workshop see the section? `list` null = no choice stored = every section.
  function allowedBy(list, section){
    if(!Array.isArray(list)) return true;
    if(ALWAYS.includes(section)) return true;
    if(!KEYS.includes(section)) return true;    // owner-only pages and anything new are decided by roleCan alone
    return list.includes(section);
  }
  function allowed(section){
    const cid=cidNow();
    if(!cid) return true;
    if(cid!==state.cid){   // another workshop was opened: read its choice, then draw again
      if(!state.loading) load().then(changed=>{ if(changed && typeof render==='function') try{ render(); }catch(e){} });
      return true;
    }
    return allowedBy(state.list, section);
  }
  const chosen=()=>{ const cid=cidNow(); return !!cid && cid===state.cid && Array.isArray(state.list); };
  // Werkstatt AI (P1-3-FIX): fail closed. Only after this workshop's row was read successfully and the owner
  // stored no section choice, or the workshop has a running Maxi package. A failed or pending read hides it.
  // With chosen sections Maxi still reaches only those: every command asks roleCan.
  const aiAllowed=()=>{ const cid=cidNow(); allowed('werkstattai'); if(state.loading) state.missed=true;
    return !!cid && cid===state.cid && state.loaded && !state.loading && state.ok===true && (state.list===null || state.maxi===true); };

  // Maxi for the manager of a workshop with a running package (owner 23.12.2026). The server counts and refuses anyway
  // (migration 0036); this only shows the button. Anything unclear hides it.
  const maxiOpen=()=>{ const cid=cidNow(); allowed('werkstattai'); if(state.loading) state.missed=true; return !!cid && cid===state.cid && state.loaded && state.maxi===true && (session.user.role==='manager' || state.staff===true); };
  async function readMaxi(sb, cid){
    try{
      if(WP.features?.werkstattAI!==true || !session.user.role || session.user.role==='developer') return false;
      const r=await sb.rpc('maxi_package',{p_company:cid});
      // The manager with a running package; the staff only when the package includes them (migration 0037, review A2 B27).
      state.staff=!r.error && r.data?.staff===true;
      return !r.error && r.data?.open===true && (session.user.role==='manager' || state.staff);
    }catch(e){ return false; }
  }

  async function load(){
    const sb=W.supabaseClient, cid=cidNow();
    state.loaded=false;
    if(!sb||!cid){ state.cid=''; state.list=null; state.ok=false; state.maxi=false; state.loaded=true; return false; }
    state.loading=true;
    const before=JSON.stringify([state.cid,state.list,state.maxi]), maxi=readMaxi(sb,cid);
    try{
      const r=await sb.from('workshop_features').select('features').eq('company_id',cid).limit(1);
      if(r.error) throw r.error;
      state.cid=cid; state.list=r.data&&r.data[0]?clean(r.data[0].features):null; state.ok=true;
    }catch(e){ state.cid=cid; state.list=null; state.ok=false; }   // table not there yet or offline: nothing hidden
    state.maxi=await maxi;
    state.loaded=true; state.loading=false;
    // The program was drawn while this read was running, so without Maxi: draw again although nothing changed against
    // the read before (test workshop 26.12.2026: a running package and no button, until the next page).
    const missed=state.missed===true; state.missed=false;
    return before!==JSON.stringify([state.cid,state.list,state.maxi]) || (missed && state.maxi===true);
  }

  const lang=()=>{ try{ return (db.settings||{}).uiLang==='ar'?'ar':'de'; }catch(x){ return 'de'; } };
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  // Checkboxes for the owner's dialogs. `selected` null = everything ticked.
  function pickerHtml(selected, idp){
    const ar=lang()==='ar', sel=Array.isArray(selected)?selected:KEYS, p=idp||'wf';
    return `<div class="wf-pick" id="${p}Box">
      <div class="toolbar" style="gap:6px;margin-bottom:6px"><button type="button" class="btn small ghost" id="${p}All">${ar?'الكل':'Alle'}</button><button type="button" class="btn small ghost" id="${p}None">${ar?'ولا شي':'Keine'}</button></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:4px 12px">
      ${FEATURES.map(f=>`<label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" data-wf="${f[0]}" style="width:auto;min-height:0;margin:0"${sel.includes(f[0])?' checked':''}> ${esc(ar?f[2]:f[1])}</label>`).join('')}
      </div>
      <div class="hint" style="margin-top:6px">${ar?'دائماً موجود: الرئيسية، المساعدة، الإعدادات، ومستندات وكتالوج Teiltool.':'Immer dabei: Start, Hilfe, Einstellungen sowie Teiltool-Belege und Teiltool-Katalog.'}</div>
    </div>`;
  }
  function bindPicker(idp){
    const p=idp||'wf', box=document.getElementById(p+'Box'); if(!box) return;
    const set=v=>box.querySelectorAll('[data-wf]').forEach(i=>{ i.checked=v; });
    const a=document.getElementById(p+'All'), n=document.getElementById(p+'None');
    if(a) a.onclick=()=>set(true);
    if(n) n.onclick=()=>set(false);
  }
  function readPicker(idp){
    const box=document.getElementById((idp||'wf')+'Box'); if(!box) return null;
    return clean([...box.querySelectorAll('[data-wf]')].filter(i=>i.checked).map(i=>i.getAttribute('data-wf')));
  }
  const label=k=>{ const f=FEATURES.find(x=>x[0]===k); return f?(lang()==='ar'?f[2]:f[1]):k; };

  WP.Features={FEATURES, KEYS, ALWAYS, clean, allowedBy, allowed, chosen, aiAllowed, maxiOpen, load, pickerHtml, bindPicker, readPicker, label, state};
  // A package that the owner has just opened appears when the user comes back to the program, without a reload.
  let looked=0;
  if(W.document&&document.addEventListener) document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState!=='visible'||state.loading||state.maxi||!state.loaded||!cidNow()||Date.now()-looked<30000) return;
    if(!session.user||session.user.role==='developer') return;
    looked=Date.now();
    load().then(changed=>{ if(changed && typeof render==='function') try{ render(); }catch(e){} });
  });
  if(WP.hook) WP.hook('afterLogin', function(){ load().then(changed=>{ if(changed && typeof render==='function') try{ render(); }catch(e){} }); });
  if(typeof module!=='undefined' && module.exports) module.exports=WP.Features;
})(typeof window!=='undefined'?window:globalThis);
