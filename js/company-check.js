// Tabah Werkstatt: 10-day trial and company data of self-registered workshops (owner 16.12.2026).
//
// A workshop that registered itself has a row in `workshop_access` (written by the server function
// workshop-signup). Workshops invited by the owner have no row and are never limited.
//   - Trial running  : a small banner on the start page shows the days left and the state of the company data.
//   - Trial over     : unless the owner has set the plan to "active", the app shows only the page "Abo / Firmendaten".
//   - Company data   : the manager enters legal name, address, register and tax numbers and uploads papers.
//                      The server function workshop-verify checks what an official source can answer (EU VIES)
//                      and tells the owner what is still NOT verified. Only the owner marks a company "verified".
// Bank details are not collected yet (decision pending: payment provider with SEPA mandate).
// The lock below is enforced in the app; a server-side rule on the data tables is still proposed, not done.
(function(){
  const DAY=86400000;
  const state={loaded:false, access:null, ver:null};
  const lang=()=>((typeof db!=='undefined'&&db&&db.settings)||{}).uiLang==='ar'?'ar':'de';
  const tx=(de,ar)=>lang()==='ar'?ar:de;
  const cid=()=>session&&session.company&&session.company.id;

  async function load(){
    state.loaded=false; state.access=null; state.ver=null;
    const sb=window.supabaseClient, id=cid();
    if(!sb||!id){ state.loaded=true; return; }
    try{
      const a=await sb.from('workshop_access').select('company_id,trial_ends_at,plan').eq('company_id',id).limit(1);
      state.access=(a.data&&a.data[0])||null;
      if(state.access){
        const v=await sb.from('workshop_verifications').select('*').eq('company_id',id).limit(1);
        state.ver=(v.data&&v.data[0])||null;
      }
    }catch(e){ state.access=null; }
    state.loaded=true;
  }
  const daysLeft=()=>state.access?Math.ceil((new Date(state.access.trial_ends_at).getTime()-Date.now())/DAY):null;
  function locked(){
    const a=state.access; if(!a) return false;                       // invited workshops and the owner: never locked
    if(a.plan==='active') return false;
    if(a.plan==='locked') return true;
    return daysLeft()<=0;
  }
  const STATE_TXT={
    not_given:['nicht angegeben','لم يُدخل'], valid_name_match:['automatisch geprüft ✓','تم التحقق آلياً ✓'],
    valid_name_not_published:['Nummer gültig (EU-VIES) ✓, Name wird vom Land nicht veröffentlicht','الرقم صحيح (VIES) ✓، والاسم غير منشور'],
    valid_name_differs:['Nummer gültig, Name weicht ab – wird geprüft','الرقم صحيح لكن الاسم مختلف – قيد المراجعة'],
    invalid:['ungültig','غير صحيح'], invalid_format:['Format ungültig','صيغة غير صحيحة'], unavailable:['Prüfdienst nicht erreichbar – wird manuell geprüft','خدمة الفحص غير متاحة – تُراجع يدوياً'],
    not_checkable:['wird manuell geprüft','تُراجع يدوياً'], not_checked:['noch nicht geprüft','لم يُتحقق منه بعد']
  };
  const stateTxt=s=>{ const p=STATE_TXT[s]||[s,s]; return tx(p[0],p[1]); };
  const itemName={vatId:['USt-IdNr.','الرقم الضريبي الأوروبي'],taxNo:['Steuernummer','الرقم الضريبي'],register:['Handelsregister / Gewerbeanmeldung','السجل التجاري'],docs:['Dokumente','المستندات']};

  function statusLine(){
    const v=state.ver;
    if(!v||v.status==='draft') return tx('Firmendaten noch nicht eingegeben.','بيانات الشركة لم تُدخل بعد.');
    if(v.status==='verified') return tx('Ihre Firma ist verifiziert ✓','تم التحقق من شركتك ✓');
    if(v.status==='rejected') return tx('Die Prüfung war nicht erfolgreich. Bitte Angaben korrigieren.','لم ينجح التحقق. صحّح البيانات.');
    return tx('Angaben eingegangen. Die Freischaltung erfolgt, sobald die Angaben geprüft sind.','وصلت البيانات. سيتم التفعيل فور التحقق منها.');
  }

  function banner(){
    const a=state.access; if(!a||a.plan==='active') return '';
    const d=daysLeft(), v=state.ver, ok=v&&v.status==='verified';
    const msg=d>0?tx(`Testphase: noch ${d} Tag${d===1?'':'e'}.`,`الفترة التجريبية: باقي ${d} يوم.`):tx('Testphase beendet.','انتهت الفترة التجريبية.');
    return `<div class="card" id="ccBanner" style="margin-bottom:12px;border-left:4px solid ${ok?'#2e7d32':'#e8590c'}"><b>${msg}</b> ${statusLine()}
      <div class="toolbar" style="margin-top:8px"><button class="btn small ${ok?'':'primary'}" id="ccOpen">${tx('Firmendaten / Abo','بيانات الشركة / الاشتراك')}</button></div></div>`;
  }
  // Every workshop except the owner's own enters its details once (owner 16.12.2026): they print on its invoices.
  // Same rule as workshop-verify `list` (what the owner sees): name, address, phone or e-mail, tax number, IBAN.
  function profileMissing(){
    const p=(typeof workshop==='function')?workshop():{}; const has=k=>String(p[k]==null?'':p[k]).trim().length>0, m=[];
    if(!has('workshopName')) m.push(tx('Firmenname','اسم الشركة'));
    if(!has('workshopAddress')) m.push(tx('Adresse','العنوان'));
    if(!has('workshopPhone')&&!has('workshopEmail')) m.push(tx('Telefon oder E-Mail','الهاتف أو الإيميل'));
    if(!has('workshopTaxId')&&!has('workshopSteuerNr')) m.push(tx('Steuernummer oder USt-IdNr.','الرقم الضريبي'));
    if(!has('workshopIban')) m.push('IBAN');
    return m;
  }
  function profileBanner(){
    const id=cid(); if(!id||id==='de') return '';
    try{ if(typeof cloudOwnerRole==='function'&&!cloudOwnerRole()) return ''; }catch(e){}
    try{ if(typeof _wpProf!=='undefined'&&!_wpProf.ready[id]) return ''; }catch(e){}   // wait until the saved details were loaded
    const m=profileMissing(); if(!m.length) return '';
    return `<div class="card" id="ccProfile" role="button" tabindex="0" style="margin-bottom:12px;border-left:4px solid #e8590c;cursor:pointer"><b>${tx('Bitte ergänzen Sie die Angaben Ihrer Firma.','يرجى إكمال بيانات شركتك.')}</b>
      ${tx('Sie erscheinen auf Ihren Rechnungen. Es fehlt:','تظهر على فواتيرك. الناقص:')} ${m.join(', ')}.
      <div class="toolbar" style="margin-top:8px"><button class="btn small primary" id="ccProfileOpen">${tx('Firmendaten ergänzen','إكمال بيانات الشركة')}</button></div></div>`;
  }
  function paint(){
    if(!session||session.page!=='dashboard') return;
    const c=document.getElementById('content'); if(!c) return;
    if(state.access && !document.getElementById('ccBanner')){
      c.insertAdjacentHTML('afterbegin',banner());
      const b=document.getElementById('ccOpen'); if(b) b.onclick=()=>{ session.page='company'; render(); };
    }
    if(!document.getElementById('ccProfile')){
      const h=profileBanner();
      if(h){
        c.insertAdjacentHTML('afterbegin',h);
        const go=()=>{ session.page='settings'; render(); };
        const box=document.getElementById('ccProfile'); box.onclick=go; box.onkeydown=(e)=>{ if(e.key==='Enter') go(); };
      }
    }
  }


  // Server answer of the scan functions during the trial (migration 0019): tell the person instead of failing silently.
  (function(){
    if(window.__wpOcrWrap||typeof window.fetch!=='function') return; window.__wpOcrWrap=true;
    const orig=window.fetch;
    window.fetch=function(u, init){
      const scan=typeof u==='string' && /\/functions\/v1\/(expense-ocr|purchase-ocr|vehicle-ocr|schein-ocr|autosiastik-scan)/.test(u);
      // The open workshop pays for the picture, not another one the person also belongs to (review A2/A3, B06).
      try{
        if(scan && init && typeof init.body==='string' && session?.company?.id){
          const b=JSON.parse(init.body);
          if(b && typeof b==='object' && !Array.isArray(b) && !b.companyId) init={...init, body:JSON.stringify({...b, companyId:session.company.id})};
        }
      }catch(e){}
      const p=scan ? orig.call(this,u,init) : orig.apply(this,arguments);
      try{
        if(scan){
          p.then(r=>{ if(r&&r.status===403) r.clone().json().then(j=>{
            if(j&&j.error==='trial_limit') toast(tx('In der Testphase sind 5 gescannte Bilder enthalten. Bitte Daten von Hand eingeben oder das Abo bestätigen.','الفترة التجريبية تشمل 5 صور مقروءة فقط. أدخل البيانات يدوياً أو أكّد الاشتراك.'));
            else if(j&&j.error==='month_limit') toast(tx('In diesem Monat wurden schon 300 Bilder gelesen. Bitte die Daten von Hand eingeben. Ab dem nächsten Monat geht es wieder.','انقرأت 300 صورة بهالشهر. دخّل البيانات بإيدك، ومن الشهر الجاي بيرجع يشتغل.'));
            else if(j&&j.error==='repeat_limit') toast(tx('Dieses Bild wurde in diesem Monat schon 5-mal gelesen. Bitte die Daten von Hand eingeben.','هالصورة انقرأت 5 مرات بهالشهر. دخّل البيانات بإيدك.'));
            else if(j&&j.error==='locked') toast(tx('Der Zugang ist pausiert, bis das Abo bestätigt ist.','الحساب متوقف حتى يتم تأكيد الاشتراك.'));
          }).catch(()=>{}); }).catch(()=>{});
        }
      }catch(e){}
      return p;
    };
  })();

  function lockedScreen(){
    const c=document.getElementById('content')||document.getElementById('app');
    c.innerHTML=`<div class="card" style="max-width:640px;margin:24px auto"><h2>${tx('Die Testphase ist beendet','انتهت الفترة التجريبية')}</h2>
      <p>${tx('Ihr Zugang ist pausiert, bis Ihr Abonnement bestätigt ist. Ihre Daten bleiben gespeichert und gehen nicht verloren.','تم إيقاف البرنامج مؤقتاً حتى يتم تأكيد الاشتراك. بياناتك محفوظة ولا تُحذف.')}</p>
      <p><b>${statusLine()}</b></p>
      <p class="muted">${tx('Zum Abo: Bitte melden Sie sich bei Teiltool24.de (Kontakt auf der Website). Die Firmenangaben können Sie hier weiter ergänzen.','للاشتراك تواصل مع Teiltool24.de. يمكنك هنا متابعة إدخال بيانات الشركة.')}</p>
      <div class="toolbar"><button class="btn primary" id="ccForm">${tx('Firmendaten eingeben','إدخال بيانات الشركة')}</button></div></div>`;
    const f=document.getElementById('ccForm'); if(f) f.onclick=()=>formPage(true);
  }

  function checksHtml(v){
    const ch=(v&&v.checks)||{}; const keys=Object.keys(ch); if(!keys.length) return '';
    return `<table class="wsa-t">${keys.map(k=>`<tr><td class="muted">${tx(itemName[k]?itemName[k][0]:k,itemName[k]?itemName[k][1]:k)}</td><td>${stateTxt(ch[k].state)}</td></tr>`).join('')}</table>`;
  }

  function formPage(inLocked){
    const v=state.ver||{}, c=document.getElementById('content')||document.getElementById('app');
    const f=(id,de,ar,val,extra='')=>`<div class="field"><label>${tx(de,ar)}</label><input id="${id}" value="${esc(val||'')}" ${extra}></div>`;
    c.innerHTML=`<div class="card" style="max-width:680px;margin:${inLocked?'24px auto':'0'}"><h2>${tx('Firmendaten','بيانات الشركة')}</h2>
      <p>${statusLine()}</p>${checksHtml(v)}
      <div class="form-grid" style="margin-top:12px">
       ${f('ccName','Firmenname (laut Handelsregister / Gewerbeanmeldung)','اسم الشركة (حسب السجل التجاري)',v.legal_name)}
       ${f('ccForm2','Rechtsform (z. B. GmbH, UG, Einzelunternehmen)','الشكل القانوني',v.legal_form)}
       ${f('ccStreet','Straße und Hausnummer','الشارع ورقم المبنى',v.street)}
       ${f('ccZip','PLZ','الرمز البريدي',v.zip)}
       ${f('ccCity','Ort','المدينة',v.city)}
       ${f('ccReg','Handelsregisternummer (z. B. HRB 12345) oder Gewerbeanmeldung','رقم السجل التجاري (HRB) أو ترخيص النشاط',v.register_no)}
       ${f('ccTax','Steuernummer','الرقم الضريبي (Steuernummer)',v.tax_no)}
       ${f('ccVat','USt-IdNr. (z. B. DE123456789)','الرقم الضريبي الأوروبي USt-IdNr',v.vat_id,'dir="ltr" autocapitalize="characters"')}
       <div class="field span2"><label>${tx('Nachweise hochladen (PDF/Foto: Handelsregisterauszug oder Gewerbeanmeldung, max. 10 MB)','رفع المستندات (PDF أو صورة، حتى 10 ميغابايت)')}</label><input id="ccFiles" type="file" accept="application/pdf,image/jpeg,image/png" multiple>
        <div class="hint">${tx('Bereits hochgeladen: ','تم رفع: ')}${(v.docs||[]).length}</div></div>
      </div>
      <p class="hint">${tx('Mit dem Absenden bestätigen Sie, dass die Angaben stimmen. Die Freischaltung erfolgt, sobald die Angaben geprüft sind. Bankdaten werden später beim Abo abgefragt.','بالإرسال تؤكد صحة البيانات. يتم التفعيل فور التحقق. بيانات الحساب البنكي تُطلب لاحقاً عند الاشتراك.')}</p>
      <div class="login-fail" id="ccErr"></div>
      <div class="toolbar"><button class="btn primary" id="ccSend">${tx('Absenden','إرسال')}</button>${inLocked?'':`<button class="btn" id="ccBack">${tx('Zurück','رجوع')}</button>`}</div></div>`;
    const back=document.getElementById('ccBack'); if(back) back.onclick=()=>{ session.page='dashboard'; render(); };
    document.getElementById('ccSend').onclick=()=>submit(inLocked);
  }

  async function submit(inLocked){
    const g=id=>document.getElementById(id).value.trim(), err=document.getElementById('ccErr'), btn=document.getElementById('ccSend');
    const fields={legalName:g('ccName'),legalForm:g('ccForm2'),street:g('ccStreet'),zip:g('ccZip'),city:g('ccCity'),registerNo:g('ccReg'),taxNo:g('ccTax'),vatId:g('ccVat'),country:'DE'};
    if(fields.legalName.length<2||fields.street.length<3||fields.zip.length<3||fields.city.length<2){ err.textContent=tx('Bitte Firmenname und vollständige Adresse eingeben.','أدخل اسم الشركة والعنوان كاملاً.'); return; }
    if(!fields.registerNo&&!fields.taxNo&&!fields.vatId){ err.textContent=tx('Bitte mindestens Handelsregisternummer, Steuernummer oder USt-IdNr. angeben.','أدخل رقم السجل أو الرقم الضريبي على الأقل.'); return; }
    btn.disabled=true; err.textContent='';
    const sb=window.supabaseClient, id=cid(), docs=(state.ver&&state.ver.docs||[]).slice();
    try{
      const files=Array.from(document.getElementById('ccFiles').files||[]).slice(0,4);
      for(const file of files){
        if(file.size>10*1024*1024||!/^(application\/pdf|image\/jpeg|image\/png)$/.test(file.type)){ err.textContent=tx('Datei zu groß oder falsches Format (PDF, JPG, PNG bis 10 MB).','الملف كبير أو صيغته غير مدعومة.'); btn.disabled=false; return; }
        const ext=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg';
        const path=id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
        const up=await sb.storage.from('company-verification').upload(path,file,{contentType:file.type,upsert:false});
        if(up.error) throw new Error('upload');
        docs.push(path);
      }
      const r=await sb.functions.invoke('workshop-verify',{body:{action:'submit',companyId:id,fields,docs:docs.slice(-6)}});
      if(r.error||!r.data||!r.data.ok) throw new Error('submit');
    }catch(e){
      btn.disabled=false; err.textContent=tx('Das Senden war nicht möglich. Bitte erneut versuchen.','تعذّر الإرسال. حاول مرة أخرى.'); return;
    }
    await load(); toast(tx('Angaben gesendet. Die Prüfung läuft.','أُرسلت البيانات. جارٍ التحقق.'));
    if(inLocked) formPage(true); else { session.page='company'; render(); }
  }

  window.WP=window.WP||{}; WP.pages=WP.pages||{}; WP.pages.company=()=>{ const c=document.getElementById('content'); if(c) formPage(false); };
  WP.CompanyCheck={profileMissing,load,locked,lockedScreen,state,daysLeft,statusLine,STATE_TXT};
  if(WP.hook){
    WP.hook('afterLogin',function(){ load().then(()=>{ if(locked()){ render(); } else paint(); }); });
    WP.hook('afterRender',function(){ paint(); });
  }
})();
