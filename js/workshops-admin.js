// Owner page "Werkstätten": the workshops that use Tabah Werkstatt and their own details.
// Answered by the cloud function `workshop-admin` for the platform owner only. It never returns
// customers, vehicles, orders or invoices of a workshop, no bank data and no password -- only what a
// workshop prints on its letterhead, its login e-mail, its last sign-in and the date of its last backup.
(function(){
  const AR={workshops:'الورش',wsaHint:'تفاصيل كل ورشة فقط. لا يظهر هنا زبائن الورش ولا فواتيرها ولا بياناتها البنكية.',wsaReload:'تحديث',wsaLoading:'جارٍ التحميل …',
    wsaNone:'لا توجد ورش بعد.',wsaLogin:'بريد الدخول',wsaCreated:'أُنشئت',wsaLast:'آخر دخول',wsaNever:'لم يدخل بعد',wsaActive:'فعّالة',wsaInactive:'موقوفة',
    wsaOwn:'ورشتك',wsaDetails:'التفاصيل',wsaLegal:'الاسم القانوني',wsaAddr:'العنوان',wsaPhone:'الهاتف',wsaMail:'بريد الفواتير',wsaTax:'USt-IdNr.',wsaStnr:'الرقم الضريبي',
    wsaOwner:'المالك / المدير',wsaCourt:'المحكمة',wsaHrb:'HRB',wsaSitz:'المقر',wsaLogo:'الشعار',wsaYes:'مرفوع',wsaNo:'غير مرفوع',wsaBackup:'آخر نسخة احتياطية',
    wsaNoBackup:'لا توجد بعد',wsaRows:'سجلات',wsaReset:'أرسل بريد «كلمة سر جديدة»',wsaResetAsk:'إرسال بريد تعيين كلمة سر جديدة إلى الورشة؟',wsaSent:'أُرسل البريد إلى',
    wsaNotSent:'تعذّر إرسال البريد.',wsaNewMail:'تغيير بريد الدخول',wsaNewMailHint:'فقط إذا فقدت الورشة الوصول إلى بريدها. يُرسل بريد تعيين كلمة السر إلى العنوان الجديد.',
    wsaNewMailLbl:'بريد الدخول الجديد',wsaBadMail:'البريد غير صحيح.',wsaUsed:'هذا البريد مستخدم لحساب آخر.',wsaFail:'تعذّر التنفيذ. حاول مرة أخرى.',wsaForbidden:'هذه الصفحة لمالك المنصة فقط.',
    wsaWaBtn:'دعوة عبر واتساب',wsaWaTitle:'دعوة ورشة جديدة عبر واتساب',wsaWaNum:'رقم واتساب الورشة',wsaWaOwn:'رقمك (يظهر في الرسالة)',wsaWaName:'اسم الشخص (اختياري)',wsaWaOpen:'فتح واتساب',wsaWaBad:'رقم الواتساب غير صحيح.',wsaWaHint:'يفتح واتساب والرسالة جاهزة. لا شيء يُرسل حتى تضغط أنت «إرسال» في واتساب.',wsaPend:'ورشة بانتظار التحقق',wsaPendNd:'بدون بيانات شركة',wsaPendOpen:'فتح',
    wsaEmpty:'لم تُدخل الورشة تفاصيلها بعد.',wsaSend:'إرسال',wsaNoPass:'لا أحد غير الورشة يعرف كلمة سرها أو يضعها.',
    wsaSections:'الأقسام',wsaSectionsEdit:'اختيار الأقسام',wsaSectionsAll:'كل الأقسام',wsaSectionsNone:'الرئيسية والمساعدة والإعدادات فقط',wsaSectionsFree:'بدون اختيار: كل الأقسام، وحتى الجديدة',wsaTeiltool:'حساب Teiltool',wsaNoMailbox:'هالورشة بتدخل باسم مستخدم بدون إيميل. استعمل «اسم المستخدم / كلمة السر».',wsaUser:'اسم المستخدم',wsaCred:'بيانات الدخول وإرسالها',wsaSaved:'بيانات الدخول',wsaSavedYes:'محفوظة عندك ✓',wsaSavedNo:'غير محفوظة',wsaPinNew:'كلمة سر جديدة (4 على الأقل، فاضي = بتضل متل ما هي)',wsaCredHint:'ما بينبعت أي إيميل. بتعطي الورشة البيانات بنفسك.',wsaCredNone:'اكتب اسم مستخدم أو كلمة سر جديدة.',wsaPinShort:'كلمة السر لازم تكون 4 على الأقل.',wsaUserTaken:'اسم المستخدم هاد لحساب تاني.',wsaShared:'هالحساب لأكتر من ورشة وما بيتغير من هون.',wsaMaxi:'ماكسي',wsaMaxiOff:'غير مفعّلة',wsaMaxiEnded:'انتهت',wsaMaxiTill:'حتى',wsaMaxiReq:'طلب',wsaMaxiMin:'دقيقة صوت',wsaMaxiCost:'المصروف',wsaMaxiOf:'من',wsaMaxiTest:'تجريبية',wsaMaxiStaff:'مع الموظفين',wsaMaxiBtn:'باقة ماكسي',wsaMaxiPlan:'الباقة يلي اختارها الزبون',wsaMaxiMonths:'المدة (أشهر)',wsaMaxiMore:'تمديد بأشهر إضافية (0 = بدون تمديد)',wsaMaxiStaffLbl:'الموظفين كمان بيستعملوا ماكسي (مو بس المدير)',wsaMaxiTestLbl:'ورشة تجريبية بسقف مصروف خاص',wsaMaxiCap:'السقف بالدولار (1 – 100)',wsaMaxiStop:'إيقاف ماكسي لهالورشة',wsaMaxiStopAsk:'إيقاف ماكسي لهالورشة هلأ؟ الشهر الجاري بينتهي فوراً والأشهر الجاية بتنشال. يلي انصرف بيضل محسوب.',wsaMaxiOn:'تفعيل',wsaMaxiNote:'التغيير بيمشي فوراً. هون ما في فوترة: الفاتورة للزبون بتعملها إنت.',wsaMaxiBudget:'انتبه: حد المصروف العام للمنصة مو محدد لهالأشهر، وماكسي ما بتشتغل فيها:',wsaMaxiBad:'السقف لازم يكون رقم صحيح بين 1 و 100.',wsaMaxiP1:'Text · 14,99 € · 300 طلب',wsaMaxiP2:'Pro · 24,99 € · 600 طلب مع الصور',wsaMaxiP3:'Live · 54,99 € · 600 طلب + 300 دقيقة صوت',wsaNoPass2:'كلمة السر اللي بتعطيها بتعرفها انت والورشة بس؛ ما بتنعرض ولا بتنحفظ بأي مكان.'};
  const L=(k,de)=>{ try{ const v=t(k); if(v&&v!==k) return v; if(((db.settings||{}).uiLang)==='ar'&&AR[k]) return AR[k]; }catch(e){} return de; };
  const state={list:null,loading:false,error:'',open:{},ver:null,noData:[]};
  const dt=s=>{ if(!s) return ''; try{ return new Date(s).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch(e){ return String(s); } };
  const total=c=>Object.values(c||{}).reduce((a,b)=>a+Number(b||0),0);
  async function call(body){
    try{
      const r=await window.supabaseClient.functions.invoke('workshop-admin',{body});
      if(r.error){ let err='offline'; try{ const j=await r.error.context.json(); err=j.error||err; }catch(e){} return {error:err}; }
      return r.data||{error:'offline'};
    }catch(e){ return {error:'offline'}; }
  }
  async function load(){
    state.loading=true; state.error=''; draw();
    const r=await call({action:'list'});
    try{
      const rv=await window.supabaseClient.functions.invoke('workshop-verify',{body:{action:'list'}});
      if(rv&&rv.data&&!rv.error){ state.ver=rv.data.verifications||[]; state.noData=rv.data.withoutData||[]; state.prof=rv.data.profiles||[]; }
    }catch(e){}
    state.loading=false;
    if(r.error){ state.error=r.error; state.list=null; } else state.list=(r.workshops||[]).sort((a,b)=>(a.own?0:1)-(b.own?0:1)||String(a.name).localeCompare(String(b.name)));
    draw();
  }

  // ---- Company check of self-registered workshops (workshop-verify). Only the owner marks "verified". ----
  const VT={not_given:['nicht angegeben','لم يُدخل',0],valid_name_match:['automatisch geprüft ✓','تم آلياً ✓',1],valid_name_not_published:['Nummer gültig (VIES) ✓ – Name nicht veröffentlicht','الرقم صحيح ✓ والاسم غير منشور',1],
    valid_name_differs:['gültig, Name weicht ab','صحيح لكن الاسم مختلف',0],invalid:['UNGÜLTIG','غير صحيح',0],invalid_format:['Format ungültig','صيغة خاطئة',0],unavailable:['Prüfdienst nicht erreichbar','الخدمة غير متاحة',0],
    not_checkable:['NICHT VERIFIZIERT (manuell)','غير متحقق (يدوي)',0],not_checked:['NICHT VERIFIZIERT','غير متحقق منه',0]};
  const VN={vatId:'USt-IdNr.',taxNo:'Steuernummer',register:'Handelsregister / Gewerbeanmeldung',docs:'Dokumente'};
  const vtxt=st=>{ const a=VT[st]||[st,st,0]; return L('wsaVt_'+st, (db.settings.uiLang==='ar'?a[1]:a[0])); };
  // Small icons next to each company item: they open the official place where the owner can check it himself (owner 16.12.2026).
  // The value is copied to the clipboard on click so it can be pasted there. Only public official sites, no data is sent from here.
  const VLINKS={
    name:[['https://www.unternehmensregister.de/','Unternehmensregister','السجل التجاري للشركات']],
    reg:[['https://www.handelsregister.de/','Handelsregister (Gewerbe: Ordnungsamt der Stadt)','السجل التجاري (الحرفة: مكتب النظام في البلدية)']],
    tax:[['https://www.finanzamt.de/','Finanzamt-Suche (keine öffentliche Prüfung der Steuernummer: Bescheid ansehen oder Finanzamt fragen)','بحث مكاتب الضرائب (لا يوجد فحص علني للرقم الضريبي: اطلب الإشعار أو اسأل مكتب الضرائب)']],
    vat:[['https://ec.europa.eu/taxation_customs/vies/#/vat-validation','EU-VIES','فحص VIES الأوروبي'],['https://evatr.bzst.de/','BZSt eVatR (qualifizierte Bestätigung mit Name und Adresse)','BZSt: تأكيد مؤهل بالاسم والعنوان']]
  };
  function vlinks(key,value){
    const ar=db.settings.uiLang==='ar'; const val=String(value||'');
    return (VLINKS[key]||[]).map(l=>`<a class="wsa-chk" href="${esc(l[0])}" target="_blank" rel="noopener noreferrer" title="${esc(ar?l[2]:l[1])}" data-copy="${esc(val)}" style="text-decoration:none;margin-inline-start:6px">🔎</a>`).join('');
  }
  function verCard(v){
    const ch=v.checks||{}, acc=v.access||{}, name=v.legal_name||v.profileName||v.company_id;
    const rows=Object.keys(ch).filter(k=>ch[k].state!=='not_given').map(k=>{ const ok=(VT[ch[k].state]||[0,0,0])[2]; return `<tr><td class="muted">${esc(VN[k]||k)}</td><td style="color:${ok?'#2e7d32':'#c62828'}">${esc(vtxt(ch[k].state))}${ch[k].detail?' · '+esc(ch[k].detail):''}</td></tr>`; }).join('');
    const links=(v.links||[]).map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.path)}</a>`).join(' · ');
    const trial=acc.trial_ends_at?`${esc(acc.plan)} · ${L('wsaTrialEnd','Testphase bis')} ${esc(dt(acc.trial_ends_at))}`:'';
    return `<div class="card wsa-card"><div class="wsa-head"><div><b>${esc(name)}</b> <span class="badge ${v.status==='verified'?'ok':'bad'}">${esc(v.status)}</span></div></div>
      <table class="wsa-t"><tr><td class="muted">${L('wsaLegal','Rechtsname')}</td><td>${esc(v.legal_name||'')}${vlinks('name',v.legal_name)}</td></tr>
      <tr><td class="muted">${L('wsaAddr','Adresse')}</td><td>${esc(v.street||'')}, ${esc(v.zip||'')} ${esc(v.city||'')}</td></tr>
      <tr><td class="muted">${L('wsaForm','Rechtsform')}</td><td>${esc(v.legal_form||'')}</td></tr>
      <tr><td class="muted">HRB / Gewerbe</td><td>${esc(v.register_no||'')}${vlinks('reg',v.register_no)}</td></tr><tr><td class="muted">Steuernummer</td><td>${esc(v.tax_no||'')}${vlinks('tax',v.tax_no)}</td></tr><tr><td class="muted">USt-IdNr.</td><td dir="ltr">${esc(v.vat_id||'')}${vlinks('vat',v.vat_id)}</td></tr>
      ${rows}${links?`<tr><td class="muted">${L('wsaDocs','Dokumente')}</td><td>${links}</td></tr>`:''}<tr><td class="muted">Plan</td><td>${trial}</td></tr></table>
      <div class="toolbar" style="margin-top:8px">
        <button class="btn small primary" data-ver-ok="${esc(v.company_id)}">${L('wsaVerOk','Verifiziert')}</button>
        <button class="btn small" data-ver-no="${esc(v.company_id)}">${L('wsaVerNo','Ablehnen')}</button>
        <button class="btn small" data-plan="active" data-cid="${esc(v.company_id)}">${L('wsaPlanActive','Abo aktiv')}</button>
        <button class="btn small" data-plan="trial" data-days="10" data-cid="${esc(v.company_id)}">+10 ${L('wsaDays','Tage')}</button>
        <button class="btn small" data-plan="locked" data-cid="${esc(v.company_id)}">${L('wsaPlanLock','Sperren')}</button></div></div>`;
  }
  function verSection(){
    const list=state.ver||[], nd=state.noData||[]; if(!list.length&&!nd.length) return '';
    const open=list.filter(v=>v.status!=='verified').length;
    return `<h3 style="margin:14px 0 6px">${L('wsaVerTitle','Firmenprüfung')} ${open?`<span class="badge bad">${open} ${L('wsaOpen','offen / nicht verifiziert')}</span>`:''}</h3>
      <div class="wsa-grid">${list.map(verCard).join('')}</div>
      ${nd.length?`<p class="muted">${L('wsaNoData','Noch keine Firmendaten gesendet:')} ${nd.map(x=>esc(x.profileName||x.company_id)+' ('+esc((x.access||{}).plan||'')+', '+L('wsaTrialEnd','Testphase bis')+' '+esc(dt((x.access||{}).trial_ends_at))+')').join(' · ')}</p>`:''}`;
  }
  // Details every workshop entered for its invoices: complete or what is still missing.
  const MISS={name:['Firmenname','الاسم'],address:['Adresse','العنوان'],contact:['Telefon/E-Mail','الهاتف/الإيميل'],tax:['Steuernummer/USt-IdNr.','الرقم الضريبي'],iban:['IBAN','IBAN']};
  function profSection(){
    const pr=state.prof||[]; if(!pr.length) return '';
    const ar=((db&&db.settings)||{}).uiLang==='ar', miss=k=>(MISS[k]||[k,k])[ar?1:0];
    return `<h3 style="margin:14px 0 6px">${L('wsaProfTitle','Firmendaten der Werkstätten')}</h3><p>${pr.map(x=>
      `<span class="badge ${x.missing.length?'bad':'ok'}">${x.missing.length?'✗':'✓'}</span> <b>${esc(x.name||x.company_id)}</b> ${x.missing.length?'<span class="muted">'+esc(L('wsaMissing','fehlt:'))+' '+x.missing.map(miss).map(esc).join(', ')+'</span>':'<span class="muted">'+esc(L('wsaComplete','vollständig'))+'</span>'}`).join('<br>')}</p>`;
  }
  async function verCall(body){
    try{ const r=await window.supabaseClient.functions.invoke('workshop-verify',{body}); return r.error?{error:'x'}:(r.data||{error:'x'}); }catch(e){ return {error:'x'}; }
  }
  function card(w){
    const p=w.profile||{}, lg=(w.logins||[])[0]||{}, open=!!state.open[w.id];
    const row=(k,v)=>v?`<tr><td class="muted">${esc(k)}</td><td>${esc(v)}</td></tr>`:'';
    const details=Object.keys(p).length?`<table class="wsa-t">
      ${row(L('wsaLegal','Rechtsname'),p.workshopName)}${row(L('wsaAddr','Adresse'),p.workshopAddress)}${row(L('wsaPhone','Telefon'),p.workshopPhone)}
      ${row(L('wsaMail','Rechnungs-E-Mail'),p.workshopEmail)}${row(L('wsaTax','USt-IdNr.'),p.workshopTaxId)}${row(L('wsaStnr','Steuernummer'),p.workshopSteuerNr)}
      ${row(L('wsaOwner','Inhaber / Geschäftsführer'),p.workshopOwner)}${row(L('wsaCourt','Amtsgericht'),p.workshopCourt)}${row(L('wsaHrb','HRB'),p.workshopHrb)}${row(L('wsaSitz','Sitz'),p.workshopSitz)}
      ${row(L('wsaLogo','Logo'),w.hasLogo?L('wsaYes','hochgeladen'):L('wsaNo','nicht hochgeladen'))}</table>`:`<div class="muted">${L('wsaEmpty','Die Werkstatt hat ihre Angaben noch nicht eingetragen.')}</div>`;
    return `<div class="card wsa-card">
      <div class="wsa-head"><div><b>${esc(w.name||w.id)}</b> ${w.own?`<span class="badge">${L('wsaOwn','Ihre Werkstatt')}</span>`:''}
        <span class="badge ${w.active?'ok':'bad'}">${w.active?L('wsaActive','aktiv'):L('wsaInactive','gesperrt')}</span></div>
        <button type="button" class="btn small" data-wsa-open="${esc(w.id)}">${L('wsaDetails','Details')} ${open?'▴':'▾'}</button></div>
      <table class="wsa-t">
        ${(w.logins||[]).map(l=>`${l.username?`<tr><td class="muted">${L('wsaUser','Benutzername')}</td><td><bdi>${esc(l.username)}</bdi></td></tr>`:''}${l.email||!l.username?`<tr><td class="muted">${L('wsaLogin','Anmelde-E-Mail')}</td><td><bdi dir="ltr">${esc(l.email||'–')}</bdi></td></tr>`:''}
        ${w.own?'':`<tr><td class="muted">${L('wsaSaved','Zugangsdaten')}</td><td>${w.savedLogin?L('wsaSavedYes','bei Ihnen gespeichert ✓'):L('wsaSavedNo','nicht gespeichert')}</td></tr>`}
        <tr><td class="muted">${L('wsaCreated','Angelegt')}</td><td>${esc(dt(l.createdAt))}</td></tr>
        <tr><td class="muted">${L('wsaLast','Letzte Anmeldung')}</td><td>${l.lastSignInAt?esc(dt(l.lastSignInAt)):L('wsaNever','noch nie')}</td></tr>`).join('')}
        ${w.own?'':`<tr><td class="muted">${L('wsaSections','Bereiche')}</td><td>${featText(w.features)}</td></tr>`}
        ${w.maxi===undefined?'':`<tr><td class="muted">${L('wsaMaxi','Maxi')}</td><td>${maxiText(w.maxi)} <button type="button" class="btn small" data-wsa-maxi="${esc(w.id)}">${L('wsaMaxiBtn','Maxi-Paket')}</button></td></tr>`}
        <tr><td class="muted">${L('wsaBackup','Letzte Cloud-Sicherung')}</td><td>${w.backup?esc(dt(w.backup.takenAt))+' · '+total(w.backup.counts)+' '+L('wsaRows','Datensätze'):L('wsaNoBackup','noch keine')}</td></tr>
      </table>
      ${open?`<div class="wsa-more">${details}
        ${w.own?'':`<div class="toolbar" style="margin-top:10px"><button type="button" class="btn small" data-wsa-feat="${esc(w.id)}">${L('wsaSectionsEdit','Bereiche wählen')}</button>${window.WP&&WP.TTKonto?`<button type="button" class="btn small" data-wsa-tt="${esc(w.id)}">${L('wsaTeiltool','Teiltool-Konto')}</button>`:''}<button type="button" class="btn small" data-wsa-cred="${esc(w.id)}">${L('wsaCred','Zugangsdaten senden')}</button><button type="button" class="btn small" data-wsa-reset="${esc(w.id)}">${L('wsaReset','Mail «Neues Passwort» senden')}</button>
        <button type="button" class="btn small" data-wsa-mail="${esc(w.id)}">${L('wsaNewMail','Anmelde-E-Mail ändern')}</button></div>
        <div class="hint">${L('wsaNoPass2','Ein Passwort, das Sie vergeben, kennen Sie und die Werkstatt; es wird nirgends angezeigt oder gespeichert.')}</div>`}</div>`:''}
    </div>`;
  }
  function draw(){
    const c=$('#content'); if(!c||session.page!=='workshops') return;
    let body='';
    if(state.loading) body=`<div class="card muted">${L('wsaLoading','Lädt …')}</div>`;
    else if(state.error) body=`<div class="card"><div class="alert">${state.error==='forbidden'?L('wsaForbidden','Diese Seite ist nur für den Betreiber.'):L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.')}</div></div>`;
    else if(state.list&&!state.list.length) body=`<div class="card muted">${L('wsaNone','Noch keine Werkstätten.')}</div>`;
    else if(state.list) body=`<div class="wsa-grid">${state.list.map(card).join('')}</div>`;
    c.innerHTML=head(L('workshops','Werkstätten'),`<div class="toolbar"><button class="btn small" id="wsaReload">${L('wsaReload','Aktualisieren')}</button><button class="btn small" id="wsaWa">💬 ${L('wsaWaBtn','WhatsApp-Einladung')}</button><button class="btn primary small" id="wsaNew">＋ ${t('newWorkshop')}</button></div>`)
      +`<p class="okbox">${L('wsaHint','Nur die Angaben der Werkstatt. Kunden, Rechnungen und Bankdaten der Werkstätten erscheinen hier nicht.')}</p>`+profSection()+verSection()+body;
    if($('#wsaReload')) $('#wsaReload').onclick=load;
    c.querySelectorAll('a.wsa-chk').forEach(a=>a.addEventListener('click',()=>{ try{ const x=a.dataset.copy; if(x&&navigator.clipboard) navigator.clipboard.writeText(x); }catch(e){} }));
    c.querySelectorAll('[data-ver-ok],[data-ver-no]').forEach(b=>b.onclick=async()=>{
      const ok=!!b.dataset.verOk, id=b.dataset.verOk||b.dataset.verNo;
      const r=await verCall({action:'decide',companyId:id,decision:ok?'verified':'rejected',note:''});
      toast(r.error?L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'):'✓'); if(!r.error) load();
    });
    c.querySelectorAll('[data-plan]').forEach(b=>b.onclick=async()=>{
      const r=await verCall({action:'setplan',companyId:b.dataset.cid,plan:b.dataset.plan,extendDays:Number(b.dataset.days||0)});
      toast(r.error?L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'):'✓'); if(!r.error) load();
    });
    if($('#wsaWa')) $('#wsaWa').onclick=waInvite;
    if($('#wsaNew')) $('#wsaNew').onclick=()=>{ if(typeof newWorkshopModal==='function') newWorkshopModal(); };
    c.querySelectorAll('[data-wsa-open]').forEach(b=>b.onclick=()=>{ const k=b.dataset.wsaOpen; state.open[k]=!state.open[k]; draw(); });
    c.querySelectorAll('[data-wsa-reset]').forEach(b=>b.onclick=()=>resetMail(b.dataset.wsaReset));
    c.querySelectorAll('[data-wsa-mail]').forEach(b=>b.onclick=()=>newMail(b.dataset.wsaMail));
    c.querySelectorAll('[data-wsa-feat]').forEach(b=>b.onclick=()=>editFeatures(b.dataset.wsaFeat));
    c.querySelectorAll('[data-wsa-maxi]').forEach(b=>b.onclick=()=>maxiModal(b.dataset.wsaMaxi));
    c.querySelectorAll('[data-wsa-cred]').forEach(b=>b.onclick=()=>credentials(b.dataset.wsaCred));
    c.querySelectorAll('[data-wsa-tt]').forEach(b=>b.onclick=()=>{ const w=(state.list||[]).find(x=>x.id===b.dataset.wsaTt); if(w&&WP.TTKonto) WP.TTKonto.accountModal(w); });
  }
  // ---- Maxi package of a workshop (owner 26.12.2026: "I switch Maxi on and set the package the customer chose"). ----
  // Money comes in millionths of a dollar. Nothing here bills the workshop.
  const usd=n=>(Number(n||0)/1e6).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' $';
  const day=s=>{ try{ return new Date(s).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}); }catch(e){ return ''; } };
  function maxiText(m){
    if(!m) return `<span class="badge bad">${L('wsaMaxiOff','nicht aktiv')}</span>`;
    if(!m.open) return `<span class="badge bad">${L('wsaMaxiEnded','beendet')} ${esc(day(m.to))}</span>`;
    const name={text:'Text',pro:'Pro',live:'Live'}[m.plan]||esc(m.plan);
    return `<span class="badge ok">${name}</span> ${L('wsaMaxiTill','bis')} ${esc(day(m.to))}${Number(m.months)>1?' (+'+(Number(m.months)-1)+')':''}`
      +` · ${Number(m.requests||0)}/${Number(m.request_limit||0)} ${L('wsaMaxiReq','Anfragen')}`
      +(Number(m.second_limit)>0?` · ${Math.round(Number(m.seconds||0)/60)}/${Math.round(Number(m.second_limit)/60)} ${L('wsaMaxiMin','Sprechminuten')}`:'')
      +` · ${L('wsaMaxiCost','Kosten')} ${usd(m.cost)} ${L('wsaMaxiOf','von')} ${usd(m.cap)}`
      +(m.test?` · ${L('wsaMaxiTest','Test')}`:'')+(m.staff?` · ${L('wsaMaxiStaff','mit Mitarbeitern')}`:'');
  }
  function maxiModal(cid){
    const w=(state.list||[]).find(x=>x.id===cid); if(!w) return;
    const m=w.maxi&&w.maxi.open?w.maxi:null, plan=(m||w.maxi||{}).plan||'pro';
    const chk='style="width:auto;min-height:0;margin:0"', row='style="display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:400"';
    const done=r=>{
      if(r.error) return toast(L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'));
      closeModal(); toast((r.budgetMissing||[]).length?L('wsaMaxiBudget','Achtung: Für diese Monate fehlt das Gesamtlimit der Plattform, Maxi läuft dort nicht:')+' '+r.budgetMissing.join(', '):'✓'); load();
    };
    modal(L('wsaMaxiBtn','Maxi-Paket'),`<p><b>${esc(w.name||cid)}</b><br><span class="muted">${maxiText(w.maxi)}</span></p>
      <label>${L('wsaMaxiPlan','Paket, das der Kunde gewählt hat')}</label>
      <select id="wsmPlan">${[['text',L('wsaMaxiP1','Text · 14,99 € · 300 Anfragen')],['pro',L('wsaMaxiP2','Pro · 24,99 € · 600 Anfragen mit Fotos')],['live',L('wsaMaxiP3','Live · 54,99 € · 600 Anfragen + 300 Sprechminuten')]].map(o=>`<option value="${o[0]}"${o[0]===plan?' selected':''}>${esc(o[1])}</option>`).join('')}</select>
      <label>${m?L('wsaMaxiMore','Um weitere Monate verlängern (0 = nicht verlängern)'):L('wsaMaxiMonths','Laufzeit (Monate)')}</label>
      <input id="wsmMonths" type="number" min="${m?0:1}" max="12" step="1" value="${m?0:1}">
      <label ${row}><input type="checkbox" id="wsmStaff" ${chk}${(m||{}).staff?' checked':''}> ${L('wsaMaxiStaffLbl','Auch die Mitarbeiter nutzen Maxi (nicht nur der Leiter)')}</label>
      <label ${row}><input type="checkbox" id="wsmTest" ${chk}${(m||{}).test?' checked':''}> ${L('wsaMaxiTestLbl','Test-Werkstatt mit eigenem Kostenlimit')}</label>
      <label>${L('wsaMaxiCap','Limit in Dollar (1 – 100)')}</label>
      <input id="wsmCap" type="number" min="1" max="100" step="1" value="${(m||{}).test?Math.round(Number(m.cap)/1e6):5}">
      <div class="hint">${L('wsaMaxiNote','Die Änderung gilt sofort. Hier wird nichts berechnet: die Rechnung an den Kunden stellen Sie.')}</div>
      ${m?`<div class="toolbar" style="margin-top:12px"><button type="button" class="btn small bad" id="wsmStop">${L('wsaMaxiStop','Maxi für diese Werkstatt beenden')}</button></div>`:''}`,async()=>{
      const months=Number($('#wsmMonths').value), test=$('#wsmTest').checked, cap=Number($('#wsmCap').value);
      if(!Number.isInteger(months)||months<(m?0:1)||months>12) return toast(L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'));
      if(test&&(!Number.isInteger(cap)||cap<1||cap>100)) return toast(L('wsaMaxiBad','Das Limit muss eine ganze Zahl zwischen 1 und 100 sein.'));
      const body={action:'maxi',op:'open',companyId:cid,plan:$('#wsmPlan').value,months,staff:$('#wsmStaff').checked,testDollars:test?cap:0};
      const r=await call(body);
      if(!r.error) audit('workshop.maxi',(w.name||cid)+': '+body.plan+(months?' +'+months:'')+(test?' test '+cap+'$':'')+(body.staff?' staff':''));
      done(r);
    },m?t('save'):L('wsaMaxiOn','Aktivieren'));
    if($('#wsmStop')) $('#wsmStop').onclick=async()=>{
      if(!confirm(L('wsaMaxiStopAsk','Maxi für diese Werkstatt jetzt beenden? Der laufende Monat endet sofort, kommende Monate entfallen. Verbrauchtes bleibt gezählt.'))) return;
      const r=await call({action:'maxi',op:'stop',companyId:cid});
      if(!r.error) audit('workshop.maxi',(w.name||cid)+': stop');
      done(r);
    };
  }
  // ---- Sections of a workshop (owner 20.12.2026, js/workshop-features.js). null = every section. ----
  function featText(list){
    if(!Array.isArray(list)) return L('wsaSectionsAll','alle Bereiche');
    const F=window.WP&&WP.Features; if(!F) return '';
    return esc([list.length?list.map(F.label).join(', '):L('wsaSectionsNone','nur Start, Hilfe, Einstellungen'), 'Teiltool'].join(' + '));
  }
  function editFeatures(cid){
    const w=(state.list||[]).find(x=>x.id===cid)||{}, F=window.WP&&WP.Features; if(!F) return;
    modal(L('wsaSectionsEdit','Bereiche wählen'),`<p><b>${esc(w.name||cid)}</b></p>${F.pickerHtml(Array.isArray(w.features)?w.features:null,'wsaf')}
      <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:400"><input type="checkbox" id="wsafFree" style="width:auto;min-height:0;margin:0"${Array.isArray(w.features)?'':' checked'}> ${L('wsaSectionsFree','Ohne Auswahl: alle Bereiche, auch künftige')}</label>`,async()=>{
      const free=$('#wsafFree')&&$('#wsafFree').checked;
      const r=await call({action:'features',companyId:cid,features:free?null:F.readPicker('wsaf')});
      if(r.error) return toast(L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'));
      closeModal(); audit('workshop.features',(w.name||cid)+': '+(free?'*':(r.features||[]).join(',')));
      toast('✓'); load();
    },t('save'));
    F.bindPicker('wsaf');
  }
  // Owner 20.12.2026: user name without rules (even a single dot), password at least 4 characters. No mail.
  function credentials(cid){
    const w=(state.list||[]).find(x=>x.id===cid)||{}, cur=((w.logins||[])[0]||{}).username||'';
    // Owner 21.12.2026: same dialog as after creating a workshop -- save and send the access by mail on «send».
    if(window.WP && WP.TTKonto && WP.TTKonto.accessModal){
      return WP.TTKonto.accessModal({companyId:cid, name:w.name||cid, email:((w.logins||[])[0]||{}).email||'', username:cur,
        intro:'<p><b>'+esc(w.name||cid)+'</b></p>', loadSaved:true, onDone:()=>load()});
    }
    modal(L('wsaCred','Benutzername / Passwort'),`<div class="form-grid"><div class="field span2"><b>${esc(w.name||cid)}</b></div>
      <div class="field"><label>${L('wsaUser','Benutzername')}</label><input id="wsaUn" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" value="${esc(cur)}"></div>
      <div class="field"><label>${L('wsaPinNew','Neues Passwort (mind. 4 Zeichen, leer = bleibt)')}</label><input id="wsaPw" type="text" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="field span2"><div class="hint">${L('wsaCredHint','Es wird keine E-Mail gesendet. Geben Sie der Werkstatt die Daten selbst.')}</div><div class="login-fail" id="wsaCrErr"></div></div></div>`,async()=>{
      const un=String($('#wsaUn').value||'').trim(), pw=String($('#wsaPw').value||'');
      const err=t=>{ const e=$('#wsaCrErr'); if(e) e.textContent=t; toast(t); };
      if(!un && !pw) return err(L('wsaCredNone','Bitte Benutzername oder neues Passwort eingeben.'));
      if(pw && pw.length<4) return err(L('wsaPinShort','Das Passwort braucht mindestens 4 Zeichen.'));
      const body={action:'credentials',companyId:cid}; if(un && un!==cur) body.username=un; if(pw) body.pin=pw;
      if(!body.username && !body.pin) return closeModal();
      const r=await call(body);
      if(r.error) return err(r.error==='username_taken'?L('wsaUserTaken','Dieser Benutzername gehört schon zu einem anderen Konto.'):r.error==='shared_login'?L('wsaShared','Dieser Zugang gehört zu mehreren Werkstätten und wird hier nicht geändert.'):L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'));
      closeModal(); audit('workshop.credentials',w.name||cid); toast('✓'); load();
    },t('save'));
  }
  function resetMail(cid){
    const w=(state.list||[]).find(x=>x.id===cid)||{};
    modal(L('wsaReset','Mail «Neues Passwort» senden'),`<p>${L('wsaResetAsk','Der Werkstatt eine Mail zum Festlegen eines neuen Passworts senden?')}</p><p><b>${esc(w.name||cid)}</b><br><span dir="ltr">${esc(((w.logins||[])[0]||{}).email||'')}</span></p>`,async()=>{
      const r=await call({action:'reset_mail',companyId:cid}); closeModal();
      if(r.error==='no_mail') return toast(L('wsaNoMailbox','Diese Werkstatt meldet sich mit Benutzername ohne E-Mail an. Bitte «Benutzername / Passwort» verwenden.'));
      toast(r.error||!r.mailed?L('wsaNotSent','Die Mail konnte nicht gesendet werden. Bitte eine Minute warten und erneut versuchen.'):L('wsaSent','Mail gesendet an')+' '+r.email);
      if(!r.error) audit('workshop.resetmail',w.name||cid);
    },L('wsaSend','Senden'));
  }
  function newMail(cid){
    const w=(state.list||[]).find(x=>x.id===cid)||{};
    modal(L('wsaNewMail','Anmelde-E-Mail ändern'),`<div class="form-grid"><div class="field span2"><b>${esc(w.name||cid)}</b><div class="hint">${L('wsaNewMailHint','Nur wenn die Werkstatt keinen Zugriff mehr auf ihr Postfach hat. Die Passwort-Mail geht an die neue Adresse.')}</div></div>
      <div class="field span2"><label>${L('wsaNewMailLbl','Neue Anmelde-E-Mail')}</label><input id="wsaMailIn" type="email" dir="ltr" autocomplete="off"></div></div>`,async()=>{
      const email=$('#wsaMailIn').value.trim();
      if(!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(email)) return toast(L('wsaBadMail','Die E-Mail-Adresse ist nicht gültig.'));
      const r=await call({action:'set_email',companyId:cid,email});
      if(r.error) return toast(r.error==='email_in_use'?L('wsaUsed','Diese Adresse gehört schon zu einem anderen Konto.'):L('wsaFail','Das hat nicht geklappt. Bitte erneut versuchen.'));
      closeModal(); audit('workshop.newmail',w.name||cid);
      toast(r.mailed?L('wsaSent','Mail gesendet an')+' '+r.email:L('wsaNotSent','Die Mail konnte nicht gesendet werden. Bitte eine Minute warten und erneut versuchen.')); load();
    },t('save'));
  }

  // ---- WhatsApp invitation (owner 16.12.2026): opens WhatsApp with a ready message; nothing is sent until the owner presses send there. ----
  const REG_URL='https://werkstatt.teiltool24.de/?register=1';
  function waNumber(raw){
    let n=String(raw||'').replace(/[^\d+]/g,''); if(n.startsWith('+')) n=n.slice(1); else if(n.startsWith('00')) n=n.slice(2); else if(n.startsWith('0')) n='49'+n.slice(1);
    return /^\d{8,15}$/.test(n)?n:'';
  }
  function waInvite(){
    let own=''; try{ own=localStorage.getItem('wp_owner_wa')||''; }catch(e){}
    if(!own) own=((db.settings||{}).workshopPhone)||'';
    modal(L('wsaWaTitle','Neue Werkstatt per WhatsApp einladen'),`<div class="form-grid">
      <div class="field span2"><label>${L('wsaWaNum','WhatsApp-Nummer der Werkstatt')}</label><input id="waTo" type="tel" dir="ltr" placeholder="0176 …" autocomplete="off"></div>
      <div class="field span2"><label>${L('wsaWaName','Name der Person (optional)')}</label><input id="waNm" autocomplete="off"></div>
      <div class="field span2"><label>${L('wsaWaOwn','Ihre Nummer (steht in der Nachricht)')}</label><input id="waOwn" type="tel" dir="ltr" value="${esc(own)}" autocomplete="off"></div>
      <div class="field span2"><div class="hint">${L('wsaWaHint','WhatsApp öffnet sich mit fertiger Nachricht. Gesendet wird erst, wenn Sie dort auf Senden tippen.')}</div></div></div>`,()=>{
      const to=waNumber($('#waTo').value); if(!to) return toast(L('wsaWaBad','Die WhatsApp-Nummer ist nicht gültig.'));
      const ownRaw=$('#waOwn').value.trim(); try{ localStorage.setItem('wp_owner_wa',ownRaw); }catch(e){}
      const nm=$('#waNm').value.trim();
      const msg=`Guten Tag${nm?' '+nm:''},\n\nhier ist Rashid Tabah von Teiltool24 / Tabah Werkstatt. Hier können Sie Ihre Werkstatt in unserem Werkstattprogramm registrieren (10 Tage kostenlos testen):\n\n${REG_URL}\n\nSo geht's:\n1. Werkstattname, E-Mail-Adresse und Passwort eingeben\n2. Die Bestätigungs-E-Mail öffnen und auf den Link tippen\n3. Danach mit E-Mail und Passwort anmelden und die Firmendaten eintragen\n\n${ownRaw?'Bei Fragen erreichen Sie mich unter '+ownRaw+'.\n\n':''}Freundliche Grüße\nRashid Tabah`;
      window.open('https://wa.me/'+to+'?text='+encodeURIComponent(msg),'_blank'); closeModal(); audit('workshop.wainvite',to.slice(0,4)+'…');
    },L('wsaWaOpen','WhatsApp öffnen'));
  }
  // ---- Dashboard counter for the owner: workshops whose company data is still not verified. ----
  const pend={n:0,nd:0,at:0};
  const isOwner=()=>{ try{ return typeof isDev==='function'&&isDev()&&session&&session.company&&session.company.id==='de'; }catch(e){ return false; } };
  async function paintPending(){
    if(!isOwner()||!session||session.page!=='dashboard') return;
    if(Date.now()-pend.at>60000){
      pend.at=Date.now();
      try{ const r=await verCall({action:'list'}); if(!r.error){ pend.n=(r.verifications||[]).filter(v=>v.status!=='verified'&&v.status!=='rejected').length; pend.nd=(r.withoutData||[]).length; } }catch(e){}
    }
    const c=document.getElementById('content'); if(!c||document.getElementById('wsaPend')||session.page!=='dashboard') return;
    if(!pend.n&&!pend.nd) return;
    c.insertAdjacentHTML('afterbegin',`<div class="card" id="wsaPend" style="margin-bottom:12px;border-left:4px solid #c62828;cursor:pointer"><b style="color:#c62828">${pend.n} ${L('wsaPend','Werkstätten warten auf Prüfung')}</b>${pend.nd?` · ${pend.nd} ${L('wsaPendNd','ohne Firmendaten')}`:''} <button class="btn small primary" id="wsaPendGo" style="margin-inline-start:8px">${L('wsaPendOpen','Öffnen')}</button></div>`);
    const go=()=>{ session.page='workshops'; render(); }; document.getElementById('wsaPend').onclick=go;
  }
  function pageFn(){ draw(); if(!state.list&&!state.loading) load(); }
  window.WP=window.WP||{}; WP.pages=WP.pages||{}; WP.pages.workshops=pageFn;
  WP.WorkshopsAdmin={AR,total,waNumber};
  if(WP.hook){ WP.hook('afterRender',function(){ paintPending(); }); }
})();
