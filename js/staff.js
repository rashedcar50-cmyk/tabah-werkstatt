// Staff logins of a workshop (owner 09.12.2026): the owner invites employees by e-mail, gives each a role,
// switches a login off when someone leaves. Every person sets his own password from the invitation mail.
// Answered by the cloud function `workshop-staff` (owner of the workshop only). What each role may open is
// decided by roleCan() here AND by the database rules (supabase/staff/migration-staff.sql), so hiding a
// button is never the only protection. Logins are never deleted: documents keep their author (GoBD).
(function(){
  const ROLES=['office','mechanic','accountant','warehouse'];
  const AR={stTitle:'حسابات الموظفين',stHint:'كل موظف يدخل ببريده وكلمة سره الخاصة. الدور يحدد ما يراه. كلمة السر يضعها الموظف بنفسه من بريد الدعوة.',
    stName:'الاسم',stMail:'البريد الإلكتروني',stRole:'الدور',stStatus:'الحالة',stLast:'آخر دخول',stInvite:'دعوة موظف',stSend:'إرسال الدعوة',
    stActive:'فعّال',stOff:'موقوف',stPending:'لم يدخل بعد',stNever:'—',stYou:'أنت',stOwner:'صاحب الورشة',stDisable:'إيقاف',stEnable:'تفعيل',
    stResend:'إعادة إرسال البريد',stRename:'تغيير الاسم',stLoading:'جارٍ التحميل …',stReload:'تحديث',stNone:'لا يوجد موظفون بعد.',
    stInvited:'أُرسلت الدعوة إلى',stSent:'أُرسل البريد.',stDisableAsk:'إيقاف دخول هذا الموظف؟ لن يستطيع رؤية أي شيء أو تعديله. فواتيره وسجلاته تبقى.',
    stEnableAsk:'إعادة تفعيل دخول هذا الموظف؟',stRoleAsk:'تغيير الدور؟ يسري عند تحديث الموظف للصفحة.',
    e_forbidden:'هذه الصفحة لصاحب الورشة فقط.',e_email_in_use:'هذا البريد مستخدم لحساب آخر. استعمل بريداً آخر.',e_already_member:'هذا الموظف موجود في القائمة.',
    e_input:'تحقق من الاسم والبريد والدور.',e_limit:'وصلت إلى الحد الأقصى للحسابات.',e_offline:'لا يوجد اتصال. حاول بعد قليل.',e_not_found:'الحساب غير موجود.',
    e_inactive:'الحساب موقوف.',e_auth:'سجّل الدخول من جديد.',e_any:'تعذّر التنفيذ. حاول مرة أخرى.',
    r_office:'مكتب',r_mechanic:'ميكانيكي',r_accountant:'محاسب',r_warehouse:'مستودع',r_manager:'صاحب الورشة',r_developer:'صاحب الورشة',
    d_office:'الزبائن والسيارات وأوامر العمل والمواعيد والعروض والفواتير والمشتريات والمخزون والصندوق. بدون المصروفات والمحاسبة الضريبية والرواتب والإعدادات.',
    d_mechanic:'أوامر العمل والسيارات والزبائن والمواعيد فقط. بدون أسعار وفواتير وصندوق.',
    d_accountant:'المحاسبة فقط: يقرأ الفواتير ودفتر الصندوق، ويُدخل المصاريف وإيصالات المشتريات. لا يرى الزبائن ولا السيارات ولا أوامر الإصلاح.',d_warehouse:'المشتريات والمخزون فقط.',
    stLog:'حركاته',stTimeAct:'تفعيل الدوام',stTimeOn:'الدوام مفعّل',stTimeDone:'تم التفعيل: تظهر له قائمة الدوام عند فتح البرنامج.',stTimeMiss:'لم يُفعَّل الدوام: اضغط «تفعيل الدوام» بجانب اسمه.',
    stBy:'أنشأه',stChanged:'آخر تعديل'};
  const DE={stTitle:'Zugänge der Mitarbeiter',stHint:'Jede Person meldet sich mit eigener E-Mail und eigenem Passwort an. Die Rolle bestimmt, was sie sieht. Das Passwort legt die Person selbst über die Einladungs-E-Mail fest.',
    stName:'Name',stMail:'E-Mail',stRole:'Rolle',stStatus:'Status',stLast:'Letzte Anmeldung',stInvite:'Mitarbeiter einladen',stSend:'Einladung senden',
    stActive:'aktiv',stOff:'gesperrt',stPending:'noch nicht angemeldet',stNever:'—',stYou:'Sie',stOwner:'Inhaber',stDisable:'Sperren',stEnable:'Freigeben',
    stResend:'E-Mail erneut senden',stRename:'Name ändern',stLoading:'Wird geladen …',stReload:'Aktualisieren',stNone:'Noch keine Mitarbeiter.',
    stInvited:'Einladung gesendet an',stSent:'E-Mail gesendet.',stDisableAsk:'Zugang dieses Mitarbeiters sperren? Er kann danach nichts mehr sehen oder ändern. Seine Belege und Einträge bleiben erhalten.',
    stEnableAsk:'Zugang dieses Mitarbeiters wieder freigeben?',stRoleAsk:'Rolle ändern? Gilt, sobald der Mitarbeiter die Seite neu lädt.',
    e_forbidden:'Nur der Inhaber der Werkstatt kann Zugänge verwalten.',e_email_in_use:'Diese E-Mail gehört schon zu einem anderen Zugang. Bitte eine andere verwenden.',e_already_member:'Dieser Mitarbeiter ist schon eingetragen.',
    e_input:'Bitte Name, E-Mail und Rolle prüfen.',e_limit:'Die Höchstzahl an Zugängen ist erreicht.',e_offline:'Keine Verbindung. Bitte gleich noch einmal versuchen.',e_not_found:'Zugang nicht gefunden.',
    e_inactive:'Der Zugang ist gesperrt.',e_auth:'Bitte neu anmelden.',e_any:'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    r_office:'Büro',r_mechanic:'Mechaniker',r_accountant:'Buchhaltung',r_warehouse:'Lager',r_manager:'Inhaber',r_developer:'Inhaber',
    d_office:'Kunden, Fahrzeuge, Aufträge, Termine, Kostenvoranschläge, Rechnungen, Einkauf, Lager und Kasse. Keine Ausgaben, Steuerbuchhaltung, Löhne und Einstellungen.',
    d_mechanic:'Nur Aufträge, Fahrzeuge, Kunden und Termine. Keine Preise, Rechnungen und Kasse.',
    d_accountant:'Nur Buchhaltung: liest Rechnungen und Kassenbuch, erfasst Ausgaben und Einkaufsbelege. Sieht keine Kunden, Fahrzeuge oder Aufträge.',d_warehouse:'Nur Einkauf und Lager.',
    stLog:'Aktivitäten',stTimeAct:'Arbeitszeit aktivieren',stTimeOn:'Arbeitszeit aktiv',stTimeDone:'Aktiviert: Das Arbeitszeit-Menü erscheint beim Öffnen der App.',stTimeMiss:'Arbeitszeit nicht aktiviert: bitte „Arbeitszeit aktivieren“ neben dem Namen drücken.',
    stBy:'Angelegt von',stChanged:'Zuletzt geändert von'};
  const ar=()=>{ try{ return ((db.settings||{}).uiLang)==='ar'; }catch(e){ return false; } };
  const L=k=>(ar()?AR[k]:DE[k])||DE[k]||k;
  const roleName=r=>L('r_'+r)||r;
  const errText=e=>DE['e_'+e]?L('e_'+e):L('e_any');
  const dt=s=>{ if(!s) return L('stNever'); try{ return new Date(s).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch(e){ return String(s); } };
  const state={cid:null,list:null,loading:false,error:'',busy:false,msg:'',linked:{}};

  async function call(body){
    try{
      const sb=window.supabaseClient; if(!sb) return {error:'offline'};
      const r=await sb.functions.invoke('workshop-staff',{body});
      if(r.error){ let err='offline'; try{ const j=await r.error.context.json(); err=j.error||err; }catch(e){} return {error:err}; }
      return r.data||{error:'offline'};
    }catch(e){ return {error:'offline'}; }
  }
  const cidNow=()=>{ try{ return session&&session.company&&session.company.id; }catch(e){ return null; } };
  const host=()=>document.getElementById('staffAccess');

  async function load(){
    const cid=cidNow(); if(!cid) return;
    state.cid=cid; state.loading=true; state.error=''; draw();
    const r=await call({action:'list', companyId:cid});
    state.loading=false;
    if(r.error){ state.error=r.error; state.list=null; } else { state.list=r.staff||[]; rememberNames(cid, state.list); await loadLinked(cid); }
    draw();
  }

  // Which logins already have working-hours tracking (wp_employees.user_id, js/team.js).
  async function loadLinked(cid){
    state.linked={};
    try{
      const sb=window.supabaseClient; if(!sb) return;
      const {data,error}=await sb.from('wp_employees').select('id,user_id,active').eq('company_id',cid);
      if(!error && Array.isArray(data)) data.forEach(e=>{ if(e.user_id && e.active) state.linked[e.user_id]=e.id; });
    }catch(e){}
  }
  // Owner 10.12.2026: one green button next to "Sperren" turns on Kommen/Gehen for this login.
  // Working hours for one login: links the employee already kept under this e-mail, otherwise adds one (repeat-safe).
  async function linkTime(m){
    try{
      const sb=window.supabaseClient; if(!sb) return L('e_offline');
      const mail=String(m.email||'').trim().toLowerCase();
      const {data,error:readErr}=await sb.from('wp_employees').select('id,email,user_id').eq('company_id',state.cid);
      if(readErr) return readErr.message||L('e_any');
      const mine=(data||[]).find(e=>e.user_id===m.userId) || (data||[]).find(e=>!e.user_id && mail && String(e.email||'').trim().toLowerCase()===mail);
      if(mine){ const {error}=await sb.from('wp_employees').update({user_id:m.userId, active:true}).eq('company_id',state.cid).eq('id',mine.id); return error?(error.message||L('e_any')):''; }
      let rules={}; if(window.WP&&WP.Leave){ await WP.Leave.loadRules(); rules=WP.Leave.defaults(); }        // leave and hours of the workshop
      const row={company_id:state.cid, id:'u-'+m.userId, name:m.name||m.email||'', email:m.email||'', job:roleName(m.role), user_id:m.userId, active:true, ...rules};
      const {error}=await sb.from('wp_employees').upsert(row,{onConflict:'company_id,id'});
      return error?(error.message||L('e_any')):'';
    }catch(e){ return L('e_offline'); }
  }
  async function activateTime(m){
    state.busy=true; draw();
    const err=await linkTime(m);
    state.busy=false;
    if(err){ toast(err); return draw(); }
    if(typeof audit==='function') audit('staff.time_on', m.name||m.email||'');
    state.msg=L('stTimeDone'); await load();
    if(window.WP&&WP.Team&&session&&session.page==='employees') WP.Team.page();
  }

  function row(m){
    const status=!m.active?`<span class="status bad">${L('stOff')}</span>`:(m.pending?`<span class="status warn">${L('stPending')}</span>`:`<span class="status ok">${L('stActive')}</span>`);
    const roleCell=m.owner||m.self?esc(roleName(m.role))+(m.self?` · ${L('stYou')}`:'')
      :`<select class="st-role" data-uid="${esc(m.userId)}" ${m.active?'':'disabled'}>${ROLES.map(r=>`<option value="${r}" ${r===m.role?'selected':''}>${esc(roleName(r))}</option>`).join('')}</select>`;
    const acts=m.owner||m.self?'':
      `${m.active?`<button class="btn small" data-act="resend" data-uid="${esc(m.userId)}">${L('stResend')}</button> <button class="btn small" data-act="rename" data-uid="${esc(m.userId)}">${L('stRename')}</button> ${state.linked[m.userId]?`<span class="status ok">✓ ${L('stTimeOn')}</span>`:`<button class="btn small ok" data-act="time" data-uid="${esc(m.userId)}" ${state.busy?'disabled':''}>${L('stTimeAct')}</button>`} <button class="btn small bad" data-act="off" data-uid="${esc(m.userId)}">${L('stDisable')}</button>`
        :`<button class="btn small" data-act="on" data-uid="${esc(m.userId)}">${L('stEnable')}</button>`}`;
    const logBtn=(window.WP&&WP.Activity)?` <button class="btn small" data-act="log" data-uid="${esc(m.userId)}">📋 ${L('stLog')}</button>`:'';
    return `<tr><td><b>${esc(m.name||'—')}</b>${logBtn}<div class="muted">${esc(m.email)}</div></td><td>${roleCell}</td><td>${status}</td><td>${esc(m.pending?L('stNever'):dt(m.lastSignInAt))}</td><td style="white-space:nowrap">${acts}</td></tr>`;
  }

  function draw(){
    const el=host(); if(!el) return;
    const roleHelp=ROLES.map(r=>`<li><b>${esc(roleName(r))}:</b> ${esc(L('d_'+r))}</li>`).join('');
    let body='';
    if(state.loading && !state.list) body=`<p class="muted">${L('stLoading')}</p>`;
    else if(state.error) body=`<div class="alert">${esc(errText(state.error))}</div>`;
    else if(state.list){
      body=`<div class="table-wrap"><table class="table st-table"><thead><tr><th>${L('stName')}</th><th>${L('stRole')}</th><th>${L('stStatus')}</th><th>${L('stLast')}</th><th></th></tr></thead><tbody>${state.list.map(row).join('')}</tbody></table></div>`+
        (state.list.some(m=>!m.owner)?'':`<p class="muted">${L('stNone')}</p>`);
    }
    el.innerHTML=`<div class="card st-card" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0">${L('stTitle')}</h2>
        <button class="btn small" id="stReload" ${state.loading?'disabled':''}>↻ ${L('stReload')}</button></div>
      <p class="muted">${L('stHint')}</p>
      ${state.msg?`<div class="alert ok">${esc(state.msg)}</div>`:''}
      ${body}
      <details class="st-invite" style="margin-top:12px" ${state.list&&!state.list.some(m=>!m.owner)?'open':''}><summary class="btn primary" style="display:inline-block">+ ${L('stInvite')}</summary>
        <div class="st-form">
          <div class="field"><label>${L('stName')}</label><input id="stName" maxlength="80" autocomplete="off"></div>
          <div class="field"><label>${L('stMail')}</label><input id="stMail" type="email" maxlength="254" autocomplete="off" dir="ltr"></div>
          <div class="field"><label>${L('stRole')}</label><select id="stRoleNew">${ROLES.map(r=>`<option value="${r}">${esc(roleName(r))}</option>`).join('')}</select></div>
        </div>
        <ul class="muted" style="margin:6px 0 10px;padding-inline-start:18px">${roleHelp}</ul>
        <button class="btn primary" id="stSend" ${state.busy?'disabled':''}>${L('stSend')}</button>
      </details>
    </div>`;
    const q=s=>el.querySelector(s);
    if(q('#stReload')) q('#stReload').onclick=()=>{ state.msg=''; load(); };
    if(q('#stSend')) q('#stSend').onclick=invite;
    el.querySelectorAll('.st-role').forEach(sel=>sel.onchange=()=>{
      const uid=sel.dataset.uid, role=sel.value, prev=(state.list.find(m=>m.userId===uid)||{}).role;
      if(role===prev) return;
      askConfirm(L('stRoleAsk'), roleName(role)+': '+L('d_'+role), ()=>act({action:'set_role', userId:uid, role}));
      const box=document.querySelector('.ask-overlay');                  // "No" or a click beside the box: back to the old role
      if(box) box.addEventListener('click',e=>{ if(e.target===box || e.target.id==='askNo') sel.value=prev; });
    });
    el.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{
      const uid=b.dataset.uid, m=state.list.find(x=>x.userId===uid)||{};
      if(b.dataset.act==='off') askConfirm(L('stDisable')+': '+(m.name||m.email), L('stDisableAsk'), ()=>act({action:'set_active', userId:uid, active:false}));
      else if(b.dataset.act==='on') askConfirm(L('stEnable')+': '+(m.name||m.email), L('stEnableAsk'), ()=>act({action:'set_active', userId:uid, active:true}));
      else if(b.dataset.act==='resend') act({action:'resend', userId:uid}, L('stSent'));
      else if(b.dataset.act==='time') activateTime(m);
      else if(b.dataset.act==='log') WP.Activity.openFor(uid);
      else if(b.dataset.act==='rename'){
        const done=n=>{ n=String(n||'').trim(); if(n.length>=2) act({action:'rename', userId:uid, name:n}); else toast(L('e_input')); };
        if(typeof simpleModal==='function'){ simpleModal(L('stRename'), [['stNewName', L('stName')]], o=>done(o.stNewName)); const f=document.getElementById('f_stNewName'); if(f) f.value=m.name||''; }
        else done(prompt(L('stRename'), m.name||''));
      }
    });
  }

  async function act(body, okMsg){
    state.busy=true; state.msg='';
    const r=await call(Object.assign({companyId:state.cid}, body));
    state.busy=false;
    if(r.error){ toast(errText(r.error)); return draw(); }
    if(body.action==='resend' && r.mailed===false){ toast(L('e_any')); return draw(); }
    if(typeof audit==='function') audit('staff.'+body.action, body.role||String(body.active===undefined?'':body.active));
    state.msg=okMsg||''; load();
  }

  async function invite(){
    const el=host(); if(!el) return;
    const name=(el.querySelector('#stName').value||'').trim(), email=(el.querySelector('#stMail').value||'').trim().toLowerCase(), role=el.querySelector('#stRoleNew').value;
    if(name.length<2 || !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(email) || !ROLES.includes(role)) return toast(L('e_input'));
    state.busy=true; draw();
    const r=await call({action:'invite', companyId:state.cid, name, email, role});
    if(r.error){ state.busy=false; toast(errText(r.error)); return draw(); }
    // Owner 31.12.2026: every new employee gets the working-hours menu without another click.
    // Not the bookkeeping login: that is usually the tax advisor, who has neither working hours nor leave here.
    const timeErr=role==='accountant'?'':r.userId?await linkTime({userId:r.userId, name, email, role}):L('e_any');
    state.busy=false;
    if(typeof audit==='function') audit('staff.invite', role);
    state.msg=L('stInvited')+' '+email+(timeErr?' · '+L('stTimeMiss'):''); await load();
    if(window.WP&&WP.Team&&session&&session.page==='employees') WP.Team.page();
  }

  // ---- "who made this": names of the workshop's logins, for documents that carry created_by / updated_by ----
  const names={}; const asked={};
  function rememberNames(cid, list){ names[cid]=names[cid]||{}; (list||[]).forEach(m=>{ names[cid][m.userId||m.user_id]=m.name||m.display_name||m.email||''; }); }
  async function loadDirectory(cid){
    if(asked[cid]) return; asked[cid]=true;
    try{
      const sb=window.supabaseClient; if(!sb) return;
      const {data,error}=await sb.rpc('wp_staff_directory',{p_company:cid});
      if(error||!Array.isArray(data)) return;
      rememberNames(cid, data);
      if(data.length && typeof render==='function') render();
    }catch(e){}
  }
  function actorLine(rec){
    try{
      if(!rec || (!rec.createdBy && !rec.updatedBy)) return '';
      const cid=rec.companyId||cidNow(); const map=names[cid];
      if(!map){ loadDirectory(cid); return ''; }
      const a=map[rec.createdBy], b=map[rec.updatedBy];
      const parts=[]; if(a) parts.push(L('stBy')+': '+a); if(b && rec.updatedBy!==rec.createdBy) parts.push(L('stChanged')+': '+b);
      return parts.length?`<div class="muted st-actor" style="font-size:12px">${esc(parts.join(' · '))}</div>`:'';
    }catch(e){ return ''; }
  }

  function panel(){ if(typeof isWorkshopOwner==='function' && !isWorkshopOwner()) return ''; const cid=cidNow(); if(state.cid!==cid){ state.list=null; state.error=''; state.msg=''; } setTimeout(()=>{ if(host() && (!state.list||state.cid!==cid) && !state.loading) load(); else draw(); },0); return '<div id="staffAccess"></div>'; }

  window.WP=window.WP||{}; WP.Staff={panel, actorLine, ROLES, roleName, _state:state};
})();
