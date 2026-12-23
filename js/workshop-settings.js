function newWorkshopModal(){
  modal(t('newWorkshop'), `<div class="form-grid">
    <div class="field"><label>${t('wsTrade')}</label><input id="nwBrand" placeholder="TABAH AUTO"></div>
    <div class="field"><label>${t('wsLegal')}</label><input id="nwName" placeholder="Firma UG"></div>
    <div class="field"><label>${t('country')}</label><select id="nwCountry"><option value="DE">Deutschland</option><option value="AT">Österreich</option><option value="CH">Schweiz</option><option value="ES">España</option><option value="NL">Nederland</option></select></div>
    <div class="field"><label>${t('currency')}</label><input id="nwCur" value="EUR"></div>
    <div class="field span2"><label>${t('address')}</label><input id="nwAddr"></div>
    <div class="field span2"><label>${t('wsEmail')}</label><input id="nwEmail" type="email" dir="ltr" autocomplete="off" placeholder="werkstatt@example.de"><div class="hint">${((db.settings||{}).uiLang==='ar')?'بعد «حفظ» بتكتب اسم المستخدم وكلمة السر وبتبعتهم للورشة على هالإيميل. هون ما بينبعت شي. عليه كمان بتوصل فواتير Teiltool.':'Nach «Speichern» tragen Sie Benutzername und Passwort ein und senden sie an diese E-Mail. Hier wird noch nichts gesendet. Dorthin gehen auch die Teiltool-Rechnungen.'}</div></div>
    ${window.WP&&WP.Features?`<div class="field span2"><label>${((db.settings||{}).uiLang==='ar')?'أقسام البرنامج لهالورشة':'Bereiche dieser Werkstatt'}</label>${WP.Features.pickerHtml([],'nwf')}</div>`:''}
    ${window.WP&&WP.TTKonto?`<div class="field span2">${WP.TTKonto.fieldsHtml('nwtk')}<div class="hint">${((db.settings||{}).uiLang==='ar')?'بيُفتح بإيميل الورشة فوق، بس لما يكون في إيميل.':'Wird mit der E-Mail der Werkstatt oben angelegt (nur mit E-Mail).'}</div></div>`:''}
    <div class="field span2"><div class="login-fail" id="nwErr" role="alert"></div></div>
  </div>`, async ()=>{
    const showErr=(k)=>{ const e=$('#nwErr'); if(e) e.textContent=t(k); toast(t(k)); };
    const showText=(s)=>{ const e=$('#nwErr'); if(e){ e.textContent=s; if(e.scrollIntoView) e.scrollIntoView({block:'center'}); } toast(s); };
    const brand=$('#nwBrand').value.trim(), name=$('#nwName').value.trim();
    if(!brand && !name) return showErr('enterWsName');
    const email=$('#nwEmail').value.trim();
    const uname=($('#nwUser')?$('#nwUser').value:'').trim(), upin=$('#nwPin')?$('#nwPin').value:'';
    const arL=((db.settings||{}).uiLang==='ar');
    if(email || uname || upin){
      // Real workshop: registered in the cloud with its own login.
      if(email && !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(email)) return showErr('wsEmailBad');
      // Owner 20.12.2026: user name without rules (even a single dot), password at least 4 characters.
      if((uname||upin) && !uname) return showText(arL?'اكتب اسم المستخدم للورشة.':'Bitte den Benutzernamen eingeben.');
      if((uname||upin) && upin.length<4) return showText(arL?'كلمة السر لازم تكون 4 أحرف أو أرقام على الأقل.':'Das Passwort braucht mindestens 4 Zeichen.');
      if(uname.length>60) return showText(arL?'اسم المستخدم طويل كتير (60 حد أقصى).':'Der Benutzername ist zu lang (höchstens 60 Zeichen).');
      // Owner 20.12.2026: the Teiltool account is checked before anything is created, opened right after.
      const tk=(window.WP&&WP.TTKonto)?WP.TTKonto.readFields('nwtk'):{on:false};
      if(tk.error) return showText(tk.error);
      if(tk.on && !email) return showText(arL?'حساب Teiltool بدّه إيميل الورشة (عليه بتوصل الفواتير). اكتب الإيميل أو شيل علامة حساب Teiltool.':'Das Teiltool-Konto braucht die E-Mail der Werkstatt (dorthin gehen die Rechnungen). Bitte E-Mail eingeben oder das Teiltool-Konto abwählen.');
      const btn=$('#msave'); if(btn) btn.disabled=true;
      { const e=$('#nwErr'); if(e) e.textContent=''; }
      let res=null, err='';
      try{
        // Owner 20.12.2026: the sections the owner ticked (js/workshop-features.js); Teiltool is always there.
        const features=(window.WP&&WP.Features)?WP.Features.readPicker('nwf'):null;
        // Owner 21.12.2026: no invitation mail; user name and password come in the next dialog (WP.TTKonto.accessModal).
        const body={name:brand||name,email,country:$('#nwCountry').value,currency:$('#nwCur').value.trim()||'EUR',features,invite:false};
        if(uname){ body.username=uname; body.pin=upin; }
        const r=await window.supabaseClient.functions.invoke('workshop-admin',{body});
        res=r.data; if(r.error){ err='offline'; try{ const j=await r.error.context.json(); err=j.error||err; }catch(e){} }
      }catch(e){ err='offline'; }
      let shop=null;
      if(res && res.companyId && !res.kept && tk.on){
        try{ shop=await WP.TTKonto.createAccount(email,brand||name,tk); }catch(e){ shop={ok:false,text:String(e&&e.message||e)}; }
      }
      if(btn) btn.disabled=false;
      if(!res || !res.companyId){
        if(err==='username_taken') return showText(arL?'اسم المستخدم هاد مستعمل لحساب تاني. اختار اسم تاني.':'Dieser Benutzername gehört schon zu einem anderen Konto. Bitte einen anderen wählen.');
        if(err==='username'||err==='pin') return showText(arL?'اسم المستخدم أو كلمة السر غير صالحين.':'Benutzername oder Passwort ist nicht gültig.');
        showErr(err==='email_in_use'?'wsEmailUsed':err==='forbidden'?'wsNotAllowed':'wsCloudFail'); const e=$('#nwErr'); if(e&&e.scrollIntoView) e.scrollIntoView({block:'center'}); return; }
      audit('workshop.create', brand||name);
      closeModal();
      if(res.needsCredentials && window.WP && WP.TTKonto && WP.TTKonto.accessModal){
        const arN=((db.settings||{}).uiLang==='ar'), who=esc(brand||name);
        const tt=shop?`<div class="${shop.ok?'alert ok':'alert'}" style="margin:8px 0"><b>${shop.ok?'✓ ':'⚠ '}</b>${WP.TTKonto.resultText(shop)}</div>`:'';
        WP.TTKonto.accessModal({title:arN?'ورشة جديدة':'Neue Werkstatt', companyId:res.companyId, name:brand||name, email,
          intro:`<div class="alert ok" style="margin:8px 0"><b>✓ </b>${arN?'انعملت ورشة جديدة «'+who+'». ما انبعت شي لسا.':'Neue Werkstatt „'+who+'“ angelegt. Es wurde noch nichts gesendet.'}</div>${tt}`,
          onDone:()=>{ if(typeof render==='function') try{ render(); }catch(e){} }});
        return;
      }
      { const ar=((db.settings||{}).uiLang==='ar'), T=(de,a)=>ar?a:de, who=esc(brand||name), em=esc(email);
        // Owner 17.12.2026: the dialog closes and a clear confirmation says whether the mail went out.
        const msg=res.credentials?T('Werkstatt „'+who+'“ angelegt. Anmeldung mit Benutzername „'+esc(res.username||uname)+'“ und dem Passwort, das Sie eingegeben haben. Es wurde keine E-Mail gesendet.','انعملت الورشة «'+who+'». الدخول باسم المستخدم «'+esc(res.username||uname)+'» وكلمة السر اللي كتبتها. ما انبعت أي إيميل.')
          :res.kept?T('Diese E-Mail gehört einer Testwerkstatt. Ihr Zugang bleibt unverändert (gleicher Link, E-Mail, Passwort und Daten); es wurde keine neue Werkstatt angelegt.','هذا الإيميل لورشة تجريبية. حسابها يبقى كما هو (نفس الرابط والإيميل وكلمة السر والبيانات) ولم تُنشأ ورشة جديدة.')
          :res.existing?(res.mailed?T('Werkstatt angelegt. Der bisherige Zugang dieser E-Mail wurde beendet. Eine Mail mit dem Link zum Festlegen eines neuen Passworts wurde an '+em+' gesendet.','تم إنشاء الورشة. أُنهي الحساب السابق لهذا الإيميل، وأُرسل رابط تعيين كلمة سر جديدة إلى '+em+'.')
            :T('Werkstatt angelegt, aber die Mail an '+em+' konnte nicht gesendet werden. Bitte unter „Werkstätten“ auf „Neues Passwort senden“ drücken (nach einer Minute).','تم إنشاء الورشة لكن تعذّر إرسال الإيميل إلى '+em+'. اضغط «أرسل كلمة سر جديدة» في صفحة الورش بعد دقيقة.'))
          :(res.mailed?T('Werkstatt „'+who+'“ angelegt. Die Einladung mit dem Link zum Festlegen des Passworts wurde an '+em+' gesendet.','تم إنشاء الورشة «'+who+'». أُرسلت دعوة تعيين كلمة السر إلى '+em+'.')
            :T('Werkstatt „'+who+'“ angelegt, aber die Mail an '+em+' konnte nicht gesendet werden. Bitte unter „Werkstätten“ auf „Neues Passwort senden“ drücken.','تم إنشاء الورشة «'+who+'» لكن تعذّر إرسال الإيميل إلى '+em+'. اضغط «أرسل كلمة سر جديدة» في صفحة الورش.'));
        const ok=res.credentials?true:res.kept?false:!!res.mailed;
        const tt=shop?`<div class="${shop.ok?'alert ok':'alert'}" style="margin:8px 0"><b>${shop.ok?'✓ ':'⚠ '}</b>${WP.TTKonto.resultText(shop)}</div>`:'';
        modal(T('Neue Werkstatt','ورشة جديدة'),`<div class="${ok?'alert ok':'alert'}" style="margin:8px 0"><b>${ok?'✓ ':'⚠ '}</b>${msg}</div>${tt}`,()=>{ closeModal(); if(typeof render==='function') try{ render(); }catch(e){} },'OK');
        const mc=$('#mcancel'); if(mc) mc.style.display='none';
      }
      return;
    }
    const co={id:id('ws'), name:brand||name, country:$('#nwCountry').value, currency:$('#nwCur').value.trim()||'EUR', docLang:$('#nwCountry').value==='DE'?'de':'de'};
    co.profile=defaultWorkshopProfile(co, db.settings);
    co.profile.workshopBrand=brand||name;
    co.profile.workshopName=name||brand;
    co.profile.workshopCountry=co.country;
    co.profile.workshopAccountHolder=name||brand;
    co.profile.workshopAddress=$('#nwAddr').value.trim();
    co.profile.invoiceSeq=0; co.profile.auftragSeq=0;
    db.companies.push(co); db.settings.lastCompanyId=co.id; save();
    session.company=co; closeModal(); render(); toast(t('wsAdded'));
  });
  if(window.WP&&WP.Features) WP.Features.bindPicker('nwf');
  if(window.WP&&WP.TTKonto) WP.TTKonto.bindFields('nwtk');
}
window.newWorkshopModal=newWorkshopModal;
// Everything of one workshop as a file on this device (also taken automatically before a restore).
function downloadWorkshopFile(cid, tag){
  const pack=workshopPack(cid);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}));
  a.download='tabah-werkstatt-'+cid+'-'+(tag?tag+'-':'')+new Date().toISOString().slice(0,10)+'.json';
  a.click();
}
// Settings > "Cloud-Sicherungen": the daily snapshots of this workshop, save now, restore one.
async function cloudBackupsModal(){
  const ar=db.settings.uiLang==='ar', T=(de,a)=>ar?a:de;
  const cid=session.company.id;
  modal(T('Cloud-Sicherungen','النسخ الاحتياطية السحابية'),`<p class="hint">${T('Jeden Tag wird die ganze Werkstatt (Kunden, Fahrzeuge, Aufträge, Rechnungen, Einstellungen) automatisch in der Cloud gesichert. 30 Tage bleiben erhalten.','كل يوم تُحفظ الورشة كاملة (الزبائن، السيارات، الطلبات، الفواتير، الإعدادات) تلقائياً في السحابة. تبقى 30 يوماً.')}</p>
    <div class="toolbar"><button type="button" class="btn primary small" id="cbNow">${T('Jetzt sichern','احفظ الآن')}</button></div>
    <div id="cbList" class="muted" style="margin-top:10px">${T('Lädt …','جارٍ التحميل …')}</div>`,()=>closeModal(),t('closeBtn'));
  const fill=async()=>{
    const list=await listWorkshopBackups(cid), box=$('#cbList'); if(!box) return;
    if(!list){ box.textContent=T('Die Sicherungen konnten nicht geladen werden.','تعذّر تحميل النسخ.'); return; }
    if(!list.length){ box.textContent=T('Noch keine Sicherung.','لا توجد نسخة بعد.'); return; }
    box.classList.remove('muted');
    box.innerHTML='<table class="wsa-t">'+list.map(b=>`<tr><td>${esc(new Date(b.taken_at).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}))}</td>
      <td class="muted">${backupCountsTotal(b.counts)} ${T('Datensätze','سجلات')}</td>
      <td><button type="button" class="btn small" data-cb="${b.id}">${T('Wiederherstellen','استرجاع')}</button></td></tr>`).join('')+'</table>';
    box.querySelectorAll('[data-cb]').forEach(btn=>btn.onclick=()=>{
      const b=list.find(x=>String(x.id)===btn.dataset.cb);
      modal(T('Sicherung wiederherstellen','استرجاع النسخة'),`<div class="alert">${T('Alle Daten dieser Werkstatt auf diesem Gerät werden durch den Stand der Sicherung ersetzt. Der jetzige Stand wird vorher als Datei heruntergeladen.','كل بيانات هذه الورشة على هذا الجهاز ستُستبدل بحالة النسخة. الحالة الحالية تُنزَّل كملف قبل ذلك.')}</div>
        <p><b>${esc(new Date(b.taken_at).toLocaleString('de-DE'))}</b> · ${backupCountsTotal(b.counts)} ${T('Datensätze','سجلات')}</p>`,async()=>{
        const ok=await restoreWorkshopBackup(cid,b.id); closeModal();
        toast(ok&&ok.partial?T('Daten wiederhergestellt, aber '+ok.problems.length+' Dokument(e)/Bild(er) konnten nicht zurückgeholt werden.','تم استرجاع البيانات، لكن تعذر استرجاع '+ok.problems.length+' مستند/صورة.'):ok?T('Wiederhergestellt.','تم الاسترجاع.'):T('Die Wiederherstellung hat nicht geklappt. Es wurde nichts geändert.','فشل الاسترجاع. لم يتغير شيء.'));
        if(ok) render();
      },T('Wiederherstellen','استرجاع'));
    });
  };
  if($('#cbNow')) $('#cbNow').onclick=async()=>{ const b=$('#cbNow'); b.disabled=true; const ok=await backupWorkshopToCloud(true); b.disabled=false; toast(ok?t('saved'):T('Die Sicherung hat nicht geklappt.','فشل الحفظ.')); fill(); };
  fill();
}
// Logo files are scaled down in the browser (never uploaded anywhere): at most 900 x 360 px,
// PNG keeps its transparent background, everything else becomes JPEG.
function logoFit(w,h,maxW,maxH){ const k=Math.min(1,maxW/w,maxH/h); return {w:Math.max(1,Math.round(w*k)),h:Math.max(1,Math.round(h*k))}; }
function shrinkLogo(file){
  return new Promise((res,rej)=>{
    if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>8*1024*1024) return rej(new Error('type'));
    const img=new Image(), u=URL.createObjectURL(file);
    img.onload=()=>{ try{
      let out='', max=900;
      for(let i=0;i<4;i++){
        const d=logoFit(img.naturalWidth,img.naturalHeight,max,max*0.4), c=document.createElement('canvas'); c.width=d.w; c.height=d.h;
        const g=c.getContext('2d'); if(file.type!=='image/png'){ g.fillStyle='#fff'; g.fillRect(0,0,d.w,d.h); }
        g.drawImage(img,0,0,d.w,d.h);
        out=file.type==='image/png'?c.toDataURL('image/png'):c.toDataURL('image/jpeg',0.9);
        if(out.length<400000) break; max=Math.round(max*0.7);
      }
      URL.revokeObjectURL(u); out.length<400000?res(out):rej(new Error('size'));
    }catch(e){ URL.revokeObjectURL(u); rej(e); } };
    img.onerror=()=>{ URL.revokeObjectURL(u); rej(new Error('image')); };
    img.src=u;
  });
}
function settings(){
 const w=workshop();
 const conf=(db.conflicts||[]).slice(0,8).map(c=>`${esc(c.ts)} · ${esc(c.key)} · ${esc(c.winner)}`).join('<br>')||'—';
 const arch=(db.archive||[]).slice(0,8).map(a=>`${esc(a.number||'')} · ${money(a.total)}`).join('<br>')||'—';
 $('#content').innerHTML=head(t('settings'))+`<div class="grid"><div class="card"><b>${t('archive')}</b><div class="muted">${arch}</div></div><div class="card"><b>${t('conflicts')}</b><div class="muted">${conf}</div></div></div><div class="card"><div class="form-grid">
 <div class="field span2"><div class="alert">${t('activeWs')}: <b>${esc(session.company.name)}</b> · ${esc(session.company.country)}. ${t('wsOnly')}</div></div>
 <div class="field span2"><label>${t('language')}</label><select id="lang" class="lang-sel" data-lang="${esc(db.settings.uiLang||'de')}">${langOptions(db.settings.uiLang||'de')}</select>
 <div class="hint">${t('langHint')}</div></div>
 <div class="field"><label>${t('font')}</label><input id="font" class="latnum" inputmode="decimal" lang="de" min="13" max="22" value="${db.settings.font}"></div>
 <div class="field"><label>${t('hourly')}</label><input id="hrate" class="latnum" inputmode="decimal" lang="de" step="0.01" value="${w.hourlyRate||85}"></div>
 <div class="field span2"><label>${t('laborTextLbl')}</label><input id="wlabortext" maxlength="200" placeholder="Arbeitswert: Aus- und Einbau, Funktionsprüfung" value="${esc(w.laborText||'')}"><div class="hint">${t('laborTextHint')}</div></div>
 <div class="field"><label>${t('wsPhone')}</label><input id="wphone" value="${esc(w.workshopPhone||'')}"></div>
 <div class="field"><label>${((db.settings||{}).uiLang==='ar')?'بلد الفاتورة (DE = ألمانيا)':'Rechnungsland (DE = Deutschland)'}</label><input id="wcountry" maxlength="2" value="${esc(w.workshopCountry||'DE')}"></div>
 <div class="field span2"><label>${t('invAddr')}</label><input id="waddr" value="${esc(w.workshopAddress||'')}"></div>
 <div class="field span2"><label>${t('invTpl')}</label><div class="tpl-row" style="display:flex;gap:8px;align-items:center"><select id="itpl" style="flex:1">
  ${(window.WP&&WP.InvoiceLayouts?WP.InvoiceLayouts.list:[]).map(l=>`<option value="${l.id}" ${(w.invoiceLayout||'werkstatt')===l.id?'selected':''}>${esc(((db.settings||{}).uiLang==='ar')?l.ar:l.de)}</option>`).join('')}
 </select><button type="button" class="btn small" id="itplPrev">${((db.settings||{}).uiLang==='ar')?'معاينة':'Vorschau'}</button></div>
 <div class="hint">${((db.settings||{}).uiLang==='ar')?'«معاينة» بتفرجيك فاتورة تجريبية بالقالب المختار قبل الحفظ.':'«Vorschau» zeigt eine Musterrechnung im gewählten Design, bevor Sie speichern.'}</div></div>
 <div class="field span2"><label>${t('wsLogo')}</label>
  <div class="ws-logo-row">
   <div class="ws-logo-prev" id="wlogoPrev">${w.workshopLogo?`<img src="${w.workshopLogo}" alt="Logo">`:`<span class="muted">${t('wsLogoNone')}</span>`}</div>
   <div class="ws-logo-btns">
    <button type="button" class="btn small" id="wlogoPick">${t('wsLogoPick')}</button>
    ${w.workshopLogo?`<button type="button" class="btn small bad" id="wlogoDel">${t('wsLogoDel')}</button>`:''}
    <input type="file" id="wlogoFile" accept="image/*,application/pdf,.pdf" hidden>
   </div>
  </div>
  <div class="hint">${t('wsLogoHint')}</div></div>
 <div class="field span2"><label>${t('brandName')}</label><input id="wbrand" value="${esc(w.workshopBrand||'TABAH AUTO')}"></div>
 ${isDev()?`<div class="field span2"><label>${((db.settings||{}).uiLang==='ar')?'رابط زر «Handwerkzeuge» (متجر العدّة)':'Link für den Button «Handwerkzeuge» (Werkzeug-Shop)'}</label><input id="wshop" placeholder="https://teiltool24.de/collections/werkzeuge-und-werkstattausruestung" value="${esc(w.shopUrl||'')}"><div class="hint">${((db.settings||{}).uiLang==='ar')?'مش موقع الشركة. فاضي = قسم العدّة بـ Teiltool24.':'Nicht die eigene Webseite. Leer = Werkzeuge bei Teiltool24.'}</div></div>`:''}
 <div class="field span2"><label>${t('legalName')}</label><input id="wname" value="${esc(w.workshopName||'')}"></div>
 <div class="field"><label>USt-IdNr.</label><input id="wtax" value="${esc(w.workshopTaxId||'')}"></div>
 <div class="field"><label>Steuernummer</label><input id="wstnr" value="${esc(w.workshopSteuerNr||'')}"></div>
 <div class="field span2"><label>${t('bank')}</label><input id="wbank" value="${esc(w.workshopBank||'')}"></div>
 <div class="field"><label>IBAN</label><input id="wiban" value="${esc(w.workshopIban||'')}"></div>
 <div class="field"><label>BIC</label><input id="wbic" value="${esc(w.workshopBic||'')}" placeholder="GENODEF1RLB"></div>
 <div class="field"><label>HRB</label><input id="whrb" value="${esc(w.workshopHrb||'')}" placeholder="25248 HL"></div>
 <div class="field"><label>Sitz</label><input id="wsitz" value="${esc(w.workshopSitz||'')}"></div>
 <div class="field"><label>${t('payDays')}</label><input id="pdays" class="latnum" inputmode="decimal" lang="de" value="${w.paymentDays||0}"></div>
 <div class="field"><label>${db.settings.uiLang==='ar'?'شكل رقم الفاتورة':'Rechnungsnummern'}</label><select id="wnumstyle">
  <option value="" ${w.invoiceNumberStyle!=='yy'?'selected':''}>RE-${esc(typeof invoicePrefix==='function'?invoicePrefix():'DE')}-${new Date().getFullYear()}-0001</option>
  <option value="yy" ${w.invoiceNumberStyle==='yy'?'selected':''}>${String(new Date().getFullYear()).slice(-2)}0001 (${db.settings.uiLang==='ar'?'السنة + رقم متسلسل':'Jahr + laufende Nummer'})</option>
 </select></div>
 <div class="field"><label>${t('paper')}</label><select id="ppaper">
  <option value="A4" ${(w.printPaper||'A4')==='A4'?'selected':''}>A4</option>
  <option value="A5" ${w.printPaper==='A5'?'selected':''}>A5</option>
 </select></div>
 <div class="field"><label>${t('margins')}</label><select id="pmargin">
  <option value="6mm" ${w.printMargin==='6mm'?'selected':''}>${t('marginTight')}</option>
  <option value="8mm" ${(w.printMargin||'8mm')==='8mm'?'selected':''}>${t('marginDef')}</option>
  <option value="12mm" ${w.printMargin==='12mm'?'selected':''}>${t('marginNorm')}</option>
 </select></div>
 <div class="field"><label>${t('printColors')}</label><select id="pcolor">
  <option value="1" ${w.printColor!==false?'selected':''}>${t('colorYes')}</option>
  <option value="0" ${w.printColor===false?'selected':''}>${t('colorNo')}</option>
 </select></div>
 <div class="field"><label>${t('invEmail')}</label><input id="wmail" value="${esc(w.workshopEmail||'')}"></div>
 <div class="field"><label>Amtsgericht</label><input id="wcourt" value="${esc(w.workshopCourt||'')}"></div>
 <div class="field"><label>${t('ownerGf')}</label><input id="wowner" value="${esc(w.workshopOwner||'')}"></div>
 <div class="field span2" style="margin-top:8px"><b>${((db.settings||{}).uiLang==='ar')?'بيانات الدخول لحسابك':'Anmeldedaten Ihres Kontos'}</b><div class="hint">${((db.settings||{}).uiLang==='ar')?'لتغيير اسم المستخدم أو كلمة السر اكتب كلمة السر الحالية أول.':'Zum Ändern von Benutzername oder Passwort zuerst das aktuelle Passwort eingeben.'}</div></div>
 <div class="field"><label>${((db.settings||{}).uiLang==='ar')?'اسم المستخدم':'Benutzername'}</label><div style="display:flex;gap:6px"><input id="loginUser" name="ws-login-name" autocomplete="off" data-lpignore="true" data-1p-ignore="true" readonly autocapitalize="off" spellcheck="false" maxlength="60" style="flex:1" placeholder="${((db.settings||{}).uiLang==='ar')?'عم يتحمّل …':'wird geladen …'}"><button type="button" class="btn small" id="loginUserEdit">${((db.settings||{}).uiLang==='ar')?'تعديل':'Ändern'}</button></div></div>
 <div class="field"><label>${((db.settings||{}).uiLang==='ar')?'كلمة السر الحالية':'Aktuelles Passwort'}</label><input id="curpass" type="password" name="ws-current-pass" autocomplete="current-password" readonly placeholder="${((db.settings||{}).uiLang==='ar')?'لازمة لأي تغيير – اكبس هون':'nötig für jede Änderung – hier tippen'}"></div>
 <div class="field"><label>${t('newPass')}</label><input id="newpass" type="password" autocomplete="new-password" placeholder="${t('passUnchanged')}"></div>
 <div class="field"><label>&nbsp;</label><button type="button" class="btn" id="loginSave">${((db.settings||{}).uiLang==='ar')?'تغيير بيانات الدخول':'Anmeldedaten ändern'}</button></div>
 <div class="field span2"><div class="login-fail" id="newpassMsg" role="alert"></div></div>
 </div>
 <p class="okbox">${t('invoiceNote')}</p>
 <div class="toolbar" style="margin-top:12px">
  <button class="btn primary" id="saveset">${t('save')}</button>
  ${isDev()?`<button class="btn" id="addWsSet">＋ ${t('newWorkshop')}</button>`:''}
  <button class="btn" id="exportData">${t('backup')}</button>
  <button class="btn" id="exportCo">${t('exportWs')||t('backup')}</button>
  ${window.WP?.Diagnostics?.allowed()?'<button class="btn" id="diagnosticsBtn" onclick="WP.Diagnostics.open()">Diagnostics</button>':''}
  <button class="btn" id="syncCloud">${t('sync')}</button>
  ${canEdit()?`<button class="btn" id="cloudBackups">${(db.settings.uiLang==='ar')?'النسخ الاحتياطية السحابية':'Cloud-Sicherungen'}</button>`:''}
  <button class="btn bad" id="reset">${t('reset')}</button>
 </div>
 </div>`;
 if($('#lang')) $('#lang').onchange=()=>{db.settings.uiLang=$('#lang').value;save();applyUiLang();render();};
 // Own logo of the workshop (owner 03.12.2026): stored with the workshop's profile, shown in the menu and on its invoices.
 if($('#wlogoPick')) $('#wlogoPick').onclick=()=>$('#wlogoFile').click();
 if($('#wlogoFile')) $('#wlogoFile').onchange=async e=>{
   let f=e.target.files&&e.target.files[0]; if(!f) return;
   try{ f=await WP.pdfToImage(f); const url=await shrinkLogo(f); patchWorkshop({workshopLogo:url}); audit('workshop.logo','set'); toast(t('saved')); render(); }
   catch(x){ toast(t('wsLogoBad')); }
 };
 if($('#wlogoDel')) $('#wlogoDel').onclick=()=>{ patchWorkshop({workshopLogo:''}); audit('workshop.logo','removed'); toast(t('saved')); render(); };
 // ---- «Anmeldedaten»: user name, current password, new password (owner 21.12.2026) ----
 const LT=(de,ar)=>(((db.settings||{}).uiLang==='ar')?ar:de);
 const lmsg=(m)=>{ const x=$('#newpassMsg'); if(x){ x.textContent=m; if(x.scrollIntoView) x.scrollIntoView({block:'center'}); } toast(m); };
 if($('#loginUser') && window.WP && WP.CloudAuth && WP.CloudAuth.myLogin){
   WP.CloudAuth.myLogin().then(r=>{
     const x=$('#loginUser'); if(!x) return;
     const v=(r&&r.ok)?String(r.username||''):'';
     x.placeholder=v?'':LT('noch keiner – «Ändern» drücken','ما في لسا – اكبس «تعديل»');
     // Owner 21.12.2026: Chrome had put the owner's own saved e-mail here. The field shows only what the server says.
     if(x.readOnly){ x.value=v; x.defaultValue=v; }
   });
 }
 function loginChanged(){
   const u=$('#loginUser'), n=$('#newpass');
   return !!((n&&n.value) || (u && u.value.trim() && u.value.trim()!==u.defaultValue.trim()));
 }
 async function changeLoginNow(){
   const u=$('#loginUser'), c=$('#curpass'), n=$('#newpass');
   const user=u?u.value.trim():'', uChanged=!!(u && user && user!==u.defaultValue.trim()), np=n?n.value:'', cur=c?c.value:'';
   if(!uChanged && !np) return lmsg(LT('Es wurde nichts geändert: neuen Benutzernamen oder neues Passwort eintragen.','ما تغيّر شي: اكتب اسم مستخدم جديد أو كلمة سر جديدة.'));
   if(np && np.length<4) return lmsg(LT('Das neue Passwort braucht mindestens 4 Zeichen. Nichts wurde geändert.','كلمة السر الجديدة لازم تكون 4 أحرف أو أرقام على الأقل. ما تغيّر شي.'));
   if(!cur){ if(c) c.focus(); return lmsg(LT('Bitte zuerst das aktuelle Passwort eingeben. Nichts wurde geändert.','اكتب كلمة السر الحالية أول. ما تغيّر شي.')); }
   if(!(window.WP && WP.CloudAuth && WP.CloudAuth.changeLogin)) return lmsg(LT('Nur mit Anmeldung in der Cloud möglich.','بيمشي بس مع الدخول على السحابة.'));
   const btns=[$('#loginSave'),$('#saveset')]; btns.forEach(b=>{ if(b) b.disabled=true; });
   lmsg(LT('Wird geändert …','عم يتغيّر …'));
   let r={ok:false,error:'offline'};
   try{ r=await WP.CloudAuth.changeLogin({username:uChanged?user:'', current:cur, pin:np}); }catch(e){}
   btns.forEach(b=>{ if(b) b.disabled=false; });
   if(!r.ok){
     const m={current:LT('Das aktuelle Passwort stimmt nicht. Nichts wurde geändert.','كلمة السر الحالية غلط. ما تغيّر شي.'),
       locked:LT('Zu viele falsche Versuche. Bitte in '+(r.minutes||15)+' Minuten erneut.','محاولات غلط كتير. جرّب بعد '+(r.minutes||15)+' دقيقة.'),
       username_taken:LT('Dieser Benutzername gehört schon einem anderen Konto. Nichts wurde geändert.','اسم المستخدم هاد لحساب تاني. ما تغيّر شي.'),
       username:LT('Der Benutzername ist nicht gültig.','اسم المستخدم غير صالح.'), pin:LT('Das neue Passwort ist nicht gültig.','كلمة السر الجديدة غير صالحة.')};
     return lmsg(m[r.error]||LT('Nicht geändert (keine Verbindung oder abgelehnt). Bitte erneut versuchen.','ما تغيّر شي (ما في اتصال أو انرفض). جرّب مرة تانية.'));
   }
   try{ audit('settings.login',(uChanged?'name ':'')+(np?'password':'')); }catch(e){}
   render();
   const lines=[];
   if(uChanged) lines.push(LT('Neuer Benutzername: ','اسم المستخدم الجديد: ')+'<b>'+esc(user)+'</b>');
   if(np) lines.push(LT('Das neue Passwort gilt ab sofort.','كلمة السر الجديدة شغّالة من هلق.'));
   if(r.relogin) lines.push(LT('Bitte melden Sie sich neu an.','لازم تدخل من جديد.'));
   modal(LT('Anmeldedaten geändert','تغيّرت بيانات الدخول'),`<div class="alert ok" style="margin:8px 0"><b>✓ </b>${lines.join('<br>')}</div>`,()=>closeModal(),'OK');
   const mc=$('#mcancel'); if(mc) mc.style.display='none';
 }
 if($('#loginSave')) $('#loginSave').onclick=()=>changeLoginNow();
 if($('#loginUserEdit')) $('#loginUserEdit').onclick=()=>{ const x=$('#loginUser'); if(!x) return; x.readOnly=false; x.focus(); try{ x.select(); }catch(e){} };
 if($('#curpass')){ const cp=$('#curpass'); const open=()=>{ if(cp.readOnly){ cp.readOnly=false; cp.value=''; } }; cp.addEventListener('focus',open); cp.addEventListener('pointerdown',open); }
 if($('#itplPrev')) $('#itplPrev').onclick=()=>{ if(window.WP && WP.InvoiceLayouts) WP.InvoiceLayouts.preview($('#itpl').value); };
 $('#saveset').onclick=()=>{
  try{
   db.settings.font=latNum($('#font').value)||16;
   db.settings.uiLang=$('#lang').value;
   if(typeof restoreOpenAI==='function') restoreOpenAI(db);
   patchWorkshop({
     hourlyRate:(()=>{ const n=latNum($('#hrate').value); return Number.isFinite(n)&&n>0?Math.round(n*100)/100:85; })(),   // 92,50 as typed in German (was read as 85)
     laborText:$('#wlabortext')?$('#wlabortext').value.trim().slice(0,200):'',
     workshopPhone:$('#wphone').value,
     workshopAddress:$('#waddr').value,
     workshopCountry:($('#wcountry').value.trim().toUpperCase()||'DE'),
     workshopTaxId:$('#wtax').value,
     workshopIban:$('#wiban').value,
     invoiceLayout:$('#itpl')?$('#itpl').value:'werkstatt',
     workshopBrand:$('#wbrand')?$('#wbrand').value:'',
     shopUrl:$('#wshop')?$('#wshop').value.trim():(w.shopUrl||''),
     workshopName:$('#wname')?$('#wname').value:'',
     workshopSteuerNr:$('#wstnr')?$('#wstnr').value:'',
     workshopBank:$('#wbank')?$('#wbank').value:'',
     workshopEmail:$('#wmail')?$('#wmail').value:'',
     workshopCourt:$('#wcourt')?$('#wcourt').value:'',
     workshopOwner:$('#wowner')?$('#wowner').value:'',
     workshopBic:$('#wbic')?$('#wbic').value:'',
     workshopHrb:$('#whrb')?$('#whrb').value:'',
     workshopSitz:$('#wsitz')?$('#wsitz').value:'',
     workshopAccountHolder:($('#wname')?$('#wname').value:'')||workshop().workshopAccountHolder,
     paymentDays:$('#pdays')?Math.round(latNum($('#pdays').value)):0,
     invoiceNumberStyle:$('#wnumstyle')?($('#wnumstyle').value==='yy'?'yy':''):(workshop().invoiceNumberStyle||''),
     printPaper:$('#ppaper')?$('#ppaper').value:'A4',
     printMargin:$('#pmargin')?$('#pmargin').value:'8mm',
     printColor:$('#pcolor')?$('#pcolor').value!=='0':true
   });
   // Owner 21.12.2026: user name and password change together, only after the current password was checked.
   if(loginChanged()){ save(true); return changeLoginNow(); }
   save(true);
   if(typeof restoreOpenAI==='function') restoreOpenAI(db);
   applyUiLang();toast(t('saved'));render();
  }catch(e){ console.error(e); toast((e&&e.message)||t('saveFail')||'Save failed'); }
 };
 if($('#addWsSet')) $('#addWsSet').onclick=newWorkshopModal;
 if($('#cloudBackups')) $('#cloudBackups').onclick=()=>cloudBackupsModal();
 if($('#exportCo')) $('#exportCo').onclick=()=>{ downloadWorkshopFile(session.company.id); toast(t('exported')+' '+session.company.id); };
 $('#exportData').onclick=()=>{
  const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  db.settings.lastBackup=new Date().toISOString(); save();
  a.download='tabah-werkstatt-backup-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();
  toast(t('exported'));
 };
 $('#syncCloud').onclick=async()=>{
  toast(t('syncing'));
  const ok=await syncAllCloud(true); // explicit user action -- also retries anything stuck on a company/auth error
  render();
  toast(t(ok?'synced':'cloudDataErrorTitle'));
 };
 WP.Fiscal?.mount();
 $('#reset').onclick=()=>{askConfirm(t('resetConfirm'),'',()=>{db=clone(seed);save();toast(t('resetDone'));render()});};
}
