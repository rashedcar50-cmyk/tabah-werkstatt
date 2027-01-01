/* BayMeister screens */
function vehicleOf(vid){ return (typeof rowById==='function' && rowById('vehicles',vid)) || (db.vehicles||[]).find(x=>x.id===vid); }
function customerOf(cid){ return (typeof rowById==='function' && rowById('customers',cid)) || (db.customers||[]).find(c=>c.id===cid); }
function waBtn(sel, cls){
  const lab=(typeof t==='function' && t('fromWhatsApp') && t('fromWhatsApp')!=='fromWhatsApp') ? t('fromWhatsApp') : 'WhatsApp';
  return `<button type="button" class="btn btn-wa ${cls||''}" onclick="pickWhatsApp('${sel}')"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.89 14.09c-.25.7-1.45 1.29-2.02 1.37-.52.07-1.17.1-1.89-.12-.43-.13-.99-.32-1.7-.63-3-1.3-4.96-4.33-5.11-4.53-.15-.2-1.25-1.66-1.25-3.17 0-1.5.79-2.24 1.07-2.54.28-.3.61-.37.81-.37h.58c.19 0 .44-.07.69.53.25.61.85 2.08.93 2.23.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.31.38-.45.51-.15.15-.3.31-.13.6.17.3.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.36 1.46.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.28.1 1.75.83 2.05.98.3.15.5.22.57.34.07.12.07.7-.18 1.4z"/></svg> ${lab}</button>`;
}
window.waBtn=waBtn;
function customerOfVehicle(vid){
  const v = (typeof vehicleOf==='function') ? vehicleOf(vid) : ((db.vehicles||[]).find(x=>x.id===vid));
  if(v && v.customerId) return customerOf(v.customerId);
  return null;
}
function customerName(cid){ const c=customerOf(cid); return (c&&(c.companyName||c.name))||'-'; }
function vehicleName(vid){ const v=vehicleOf(vid); return v?`${v.plate||v.vin||'-'} · ${v.make||''} ${v.model||''}`:'-'; }
window.vehicleOf=vehicleOf; window.customerOf=customerOf; window.customerOfVehicle=customerOfVehicle;
window.customerName=customerName; window.vehicleName=vehicleName;
function nav(){
 return [
  ['dashboard', t('dash')],['customers', t('customers')],['vehicles', t('vehicles')],['repairs', t('repairs')],['appointments', t('appointments')],
  ['estimates', t('estimates')],['invoices', t('invoices')],['purchases', t('purchases')],
  ['ttBelege', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'مستندات تايلتول 24':'Teiltool24-Belege'],
  ['important', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'معلومات مهمة':'Wichtige Informationen'],
  ['ttKatalog', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'كتالوج Teiltool':'Teiltool-Katalog'],
  ['inventory', t('inventory')],['tyres', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'مستودع الإطارات':'Reifenlager'],['employees', t('employees')],['expenses', t('expenses')],
  ['taxbook', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'المحاسبة الضريبية':'Steuerbuchhaltung'],
  ['journal', t('journal')],['cashbook', 'Kassenbuch'],['reports', t('reports')],['integrations', t('integrations')],
  ...(WP.features?.werkstattAI===true ? [['werkstattai','Werkstatt AI']] : []),
  ['audit', t('audit')],['videos', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'فيديوهات تعليمية':'Video-Anleitungen'],['help', t('help')||'Hilfe'],['settings', t('settings')],['studio', t('studio')]
 ].concat(typeof isDev==='function'&&isDev()?[['workshops', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'الورش':'Werkstätten'],['shopAdmin', (t('shopAdmin')!=='shopAdmin'&&t('shopAdmin'))||'Shop'],['supplierOrders', (t('supplierOrders')!=='supplierOrders'&&t('supplierOrders'))||'Lieferantenbestellungen'],['wsOrders', (typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'طلبات الورش':'Werkstatt-Bestellungen']]:[]);
}

// Login-unification (2026-11-13): login is now a direct Supabase sign-in
// -- there is no separate local username/password check left to pass
// first. This is the actual fix for the original cross-device report:
// the old flow checked a LOCAL, per-device password and only tried the
// cloud as an optional, silently-tolerated afterthought, so two devices
// with two independently-set local passwords behaved like two different
// accounts even though both pointed at the same cloud identity. Now the
// same email+password genuinely has to work the same way everywhere,
// because it IS the one real account, checked against the one real
// database, every time.
// The owner's own workshop keeps its TABAH AUTO logo; every other workshop sees the program's logo.
// Owner 03.12.2026: an eye button in the account password fields shows or hides what was typed.
// Only the login and "new password" fields -- never the key fields of the developer pages.
// Owner 21.12.2026: an eye next to EVERY password or key field, for the owner and the workshops.
const PW_EYE_FIELDS='input[type="password"],input[data-pw-eye]';
function pwEyeEnhance(){
  document.querySelectorAll(PW_EYE_FIELDS).forEach(inp=>{
    if(inp.dataset.eye) return; inp.dataset.eye='1';
    const wrap=document.createElement('span'); wrap.className='pw-wrap';
    inp.parentNode.insertBefore(wrap,inp); wrap.appendChild(inp);
    const b=document.createElement('button'); b.type='button'; b.className='pw-eye'; b.textContent='👁';
    // A key field stays type=text (so browsers do not fill a saved password into it) and is masked with dots.
    const masked=inp.hasAttribute('data-pw-eye');
    const isShown=()=>masked?inp.style.webkitTextSecurity==='none':inp.type==='text';
    const label=()=>{ const shown=isShown(); b.setAttribute('aria-label',shown?'Passwort verbergen':'Passwort anzeigen'); b.title=b.getAttribute('aria-label'); b.classList.toggle('on',shown); };
    b.onclick=()=>{ if(masked) inp.style.webkitTextSecurity=isShown()?'disc':'none'; else inp.type=inp.type==='password'?'text':'password'; label(); try{ inp.focus(); }catch(e){} };
    label(); wrap.appendChild(b);
  });
}
if(typeof document!=='undefined' && typeof MutationObserver!=='undefined'){
  try{ new MutationObserver(()=>pwEyeEnhance()).observe(document.documentElement,{childList:true,subtree:true}); }catch(e){}
}
function appLogo(){
  const own=(typeof session!=='undefined'&&session&&session.company&&session.company.id)==='de';
  // A workshop that uploaded its own logo (settings) sees it in the menu and on its invoices.
  let mine=''; try{ if(typeof workshop==='function'&&session&&session.company) mine=workshop().workshopLogo||''; }catch(e){}
  if(mine) return {src:mine,alt:(session.company.name||'Logo')};
  return own?{src:'logo-app.jpg',alt:'TABAH AUTO'}:{src:'logo-tabah-werkstatt.png',alt:'Tabah Werkstatt'};
}
// Design 2026 (owner 29.11./03.12.2026): navy sidebar with icons, white cards, orange actions.
const NAV_ICONS={videos:'M4 5h16v14H4zM10 9l5 3-5 3z',werkstattai:'M4 4h16v13H9l-5 4zM8 9h8M8 13h5',dashboard:'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',customers:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
 vehicles:'M5 16l1.5-5.5A2 2 0 0 1 8.4 9h7.2a2 2 0 0 1 1.9 1.500L19 16M4 16h16v3H4zM7.5 19v1.500M16.5 19v1.500',repairs:'M4 5h16v14H4zM4 10h16M9 5v14',
 appointments:'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',estimates:'M6 3h9l4 4v14H6zM9 12h7M9 16h4',invoices:'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3',
 purchases:'M3 4h2l2.5 11h10L20 7H6.5M9 19.500h.01M17 19.500h.01',inventory:'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',tyres:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v5M12 16v5M3 12h5M16 12h5',employees:'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.500 3-5 6.500-5s6.500 1.500 6.500 5M17 11a3 3 0 1 0-1-5.800M18 15c2.200.4 3.500 1.800 3.500 4.500',
 expenses:'M4 7h16v11H4zM4 11h16M8 15h3',taxbook:'M6 3h12v18H6zM9 7h6M9 11h2M13 11h2M9 15h2M13 15h2',ttBelege:'M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21zM9.5 8h5M9.5 12h5M9.5 16h3',important:'M4 6h6l2 2h8v11H4zM12 11v4M12 17h.01',journal:'M5 4h13v16H5zM9 4v16M12 9h3M12 13h3',cashbook:'M3 6h18v13H3zM3 10h18M7 15h3',reports:'M4 20V10M10 20V4M16 20v-7M21 20H3',
 integrations:'M9 7H6a4 4 0 0 0 0 8h3M15 7h3a4 4 0 0 1 0 8h-3M8 11h8',audit:'M12 3l8 3v6c0 4.500-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6zM9 12l2 2 4-4',help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 1-1 1.700M12 17h.01',
 settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-3.500-2 .700-1.700-1L15 5h-4l-.300 2.200-1.700 1-2-.700L5 11l2 1v2l-2 1 2 3.500 2-.700 1.700 1L11 21h4l.300-2.200 1.700-1 2 .700 2-3.500-2-1z',
 studio:'M8 8l-4 4 4 4M16 8l4 4-4 4M13 5l-2 14',shopAdmin:'M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6',workshops:'M3 21V9l6-4v4l6-4v4l6-4v16zM7 21v-5h4v5M15 13h2M15 17h2',supplierOrders:'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19.500h.01M17 19.500h.01',ttKatalog:'M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM15 15l6 6M7 10h6',wsOrders:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',shop:'M14 6l4 4-9 9H5v-4zM13 7l4 4'};
function navIcon(k){ const d=NAV_ICONS[k]||'M5 12h14'; return '<svg class="nav-ico" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'; }
const D26_TEXT={de:{registerNew:'Neue Werkstatt registrieren',newJob:'Neuer Auftrag',dueToday:'heute angenommen',waitParts:'wartet auf Teile',openInv:'Offene Rechnungen',unpaidN:'Rechnungen unbezahlt',jobsToday:'Fahrzeuge in der Werkstatt',allJobs:'Alle Aufträge',veh:'FAHRZEUG',cust:'KUNDE',work:'ARBEIT',status:'STATUS',quick:'SCHNELL STARTEN',qInv:'Neue Rechnung',qCust:'Kunde anlegen',qVeh:'Fahrzeug anlegen / Fahrzeugschein scannen',qShop:'Teile bei Teiltool24 bestellen',unpaid:'UNBEZAHLTE RECHNUNGEN',noUnpaid:'Keine offenen Rechnungen.',allInv:'Alle Rechnungen'},
 ar:{registerNew:'تسجيل ورشة جديدة',newJob:'أمر جديد',dueToday:'استُلمت اليوم',waitParts:'بانتظار القطع',openInv:'فواتير مفتوحة',unpaidN:'فواتير غير مدفوعة',jobsToday:'السيارات في الورشة',allJobs:'كل الأوامر',veh:'السيارة',cust:'الزبون',work:'العمل',status:'الحالة',quick:'بدء سريع',qInv:'فاتورة جديدة',qCust:'إضافة زبون',qVeh:'إضافة سيارة / مسح الرخصة',qShop:'طلب قطع من Teiltool24',unpaid:'فواتير غير مدفوعة',noUnpaid:'لا توجد فواتير مفتوحة.',allInv:'كل الفواتير'}};
function D26(k){ const l=(db&&db.settings&&db.settings.uiLang)||'de'; return (D26_TEXT[l]&&D26_TEXT[l][k])||D26_TEXT.de[k]||k; }
// Self-registration (owner 16.12.2026): e-mail + password + confirmation + workshop name. After the
// e-mail was confirmed the person signs in like everybody else; the new workshop was created with the login.
function registerScreen(){
 applyUiLang();
 const ar=((typeof db!=='undefined'&&db&&db.settings)||{}).uiLang==='ar', tx=(de,a)=>ar?a:de;
 $('#app').innerHTML=`<div class="login-screen"><div class="login-card">
 <div class="brand-mark"><img class="app-logo login-logo" src="logo-tabah-werkstatt.png" alt="Tabah Werkstatt – Werkstattsoftware"></div>
 <h2>${tx('Neue Werkstatt registrieren','تسجيل ورشة جديدة')}</h2>
 <div class="field"><label>${tx('Name der Werkstatt','اسم الورشة')}</label><input id="rgName" autocomplete="organization"></div>
 <div class="field"><label>${t('resetPasswordEmailLabel')}</label><input id="rgMail" type="email" autocomplete="email" autocapitalize="off" spellcheck="false"></div>
 <div class="field"><label>${t('pass')}</label><input id="rgP1" type="password" autocomplete="new-password"></div>
 <div class="field"><label>${t('newPasswordConfirm')}</label><input id="rgP2" type="password" autocomplete="new-password"></div>
 <div style="position:absolute;left:-5000px" aria-hidden="true"><input id="rgWeb" tabindex="-1" autocomplete="off"></div>
 <div id="rgCaptcha" style="margin:0 0 8px"></div>
 <p class="muted" style="margin:0 0 8px;font-size:.9em">${tx('Passwort: mindestens 4 Zeichen (Ziffern oder Buchstaben, keine Pflichtzeichen).','كلمة السر: 4 أحرف أو أرقام على الأقل، بدون رموز إجبارية.')}</p>
 <div class="login-fail" id="rgErr"></div>
 <button class="btn primary full" id="rgBtn">${tx('Registrieren','تسجيل')}</button>
 <p style="margin-top:14px"><a href="#" id="rgBack">${tx('Schon registriert? Anmelden','لديك حساب؟ تسجيل الدخول')}</a></p>
 </div></div>`;
 if(typeof scrubUiLang==='function') scrubUiLang($('#app'));
 if(typeof pwEyeEnhance==='function') try{ pwEyeEnhance(); }catch(e){}
 $('#rgBack').onclick=(e)=>{ e.preventDefault(); login(); };
 // Captcha (owner 16.12.2026): shown only when a Turnstile site key is set in js/config.js (WP.TURNSTILE_SITE_KEY).
 let rgCaptchaToken='', rgCaptchaId=null;
 const tsKey=String(WP.TURNSTILE_SITE_KEY||'');
 if(/^[0-9A-Za-z_-]{8,80}$/.test(tsKey)){
  const sc=document.createElement('script'); sc.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.async=true;
  sc.onload=()=>{ try{ rgCaptchaId=window.turnstile.render('#rgCaptcha',{sitekey:tsKey, callback:(tk)=>{ rgCaptchaToken=tk; }, 'expired-callback':()=>{ rgCaptchaToken=''; }, 'error-callback':()=>{ rgCaptchaToken=''; }}); }catch(e){} };
  document.head.appendChild(sc);
 }
 $('#rgBtn').onclick=async ()=>{
  const err=$('#rgErr'), name=$('#rgName').value.trim(), mail=$('#rgMail').value.trim(), p1=$('#rgP1').value, p2=$('#rgP2').value;
  if(name.length<2){ err.textContent=tx('Bitte den Namen der Werkstatt eingeben.','أدخل اسم الورشة.'); return; }
  if(!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(mail)){ err.textContent=tx('Bitte eine gültige E-Mail-Adresse eingeben.','أدخل إيميلاً صحيحاً.'); return; }
  if(p1.length<4){ err.textContent=tx('Das Passwort muss mindestens 4 Zeichen haben.','يجب ألا تقل كلمة السر عن 4 أحرف أو أرقام.'); return; }
  if(p1!==p2){ err.textContent=t('setPasswordMismatch'); return; }
  if(/^[0-9A-Za-z_-]{8,80}$/.test(tsKey) && !rgCaptchaToken){ err.textContent=tx('Bitte bestätigen Sie, dass Sie kein Roboter sind.','يرجى تأكيد أنك لست روبوتاً.'); return; }
  $('#rgBtn').disabled=true; err.textContent='';
  const r=await WP.CloudAuth.registerWorkshop({name, email:mail, password:p1, country:'DE', website:$('#rgWeb').value, captcha:rgCaptchaToken});
  $('#rgBtn').disabled=false;
  if(!r.ok){
   if(rgCaptchaId!==null){ try{ window.turnstile.reset(rgCaptchaId); }catch(e){} rgCaptchaToken=''; }
   err.textContent = r.error==='captcha' ? tx('Die Sicherheitsprüfung ist fehlgeschlagen. Bitte erneut versuchen.','فشل التحقق الأمني. حاول مرة أخرى.')
    : r.error==='rate' ? tx('Zu viele Versuche. Bitte später erneut versuchen.','محاولات كثيرة. حاول لاحقاً.')
    : r.error==='offline' ? tx('Keine Verbindung zum Server. Bitte erneut versuchen.','لا يوجد اتصال بالخادم. حاول مرة أخرى.')
    : tx('Die Registrierung war nicht möglich. Bitte Eingaben prüfen.','تعذّر التسجيل. تحقق من البيانات.');
   return;
  }
  $('#app').innerHTML=`<div class="login-screen"><div class="login-card">
   <div class="brand-mark"><img class="app-logo login-logo" src="logo-tabah-werkstatt.png" alt="Tabah Werkstatt"></div>
   <h2>${tx('Bitte E-Mail bestätigen','يرجى تأكيد البريد الإلكتروني')}</h2>
   <p>${tx('Wir haben Ihnen eine E-Mail geschickt. Klicken Sie darin auf „E-Mail-Adresse bestätigen“. Danach melden Sie sich mit Ihrer E-Mail-Adresse und Ihrem Passwort an. Schauen Sie auch im Spam-Ordner nach.','أرسلنا لك رسالة. اضغط فيها على «E-Mail-Adresse bestätigen» ثم سجّل الدخول بإيميلك وكلمة السر. تحقق من مجلد Spam أيضاً.')}</p>
   <p style="margin-top:14px"><a href="#" id="rgDone">${t('login')}</a></p></div></div>`;
  $('#rgDone').onclick=(e)=>{ e.preventDefault(); login(); };
 };
}
window.registerScreen=registerScreen;
// Opened from the confirmation e-mail: the server checks the one-time token, then the person is signed in.
async function signupConfirmScreen(){
 applyUiLang();
 const ar=((typeof db!=='undefined'&&db&&db.settings)||{}).uiLang==='ar', tx=(de,a)=>ar?a:de;
 $('#app').innerHTML=`<div class="login-screen"><div class="login-card"><div class="brand-mark"><img class="app-logo login-logo" src="logo-tabah-werkstatt.png" alt="Tabah Werkstatt"></div><p>${tx('E-Mail-Adresse wird bestätigt …','جارٍ تأكيد البريد …')}</p></div></div>`;
 const th=WP.CloudAuth.signupLinkToken();
 const r=await WP.CloudAuth.confirmSignup(th);
 WP.CloudAuth.clearRecoveryParamsFromUrl();
 if(r.ok){ location.replace(WP.CloudAuth.redirectBase()); return; }
 $('#app').innerHTML=`<div class="login-screen"><div class="login-card"><div class="brand-mark"><img class="app-logo login-logo" src="logo-tabah-werkstatt.png" alt="Tabah Werkstatt"></div>
  <h2>${tx('Link abgelaufen oder bereits benutzt','الرابط منتهي أو استُخدم من قبل')}</h2>
  <p>${tx('Wenn Sie Ihre Adresse schon bestätigt haben, melden Sie sich einfach an. Sonst registrieren Sie sich bitte erneut.','إن كنت قد أكدت بريدك فسجّل الدخول مباشرة، وإلا فسجّل من جديد.')}</p>
  <p style="margin-top:14px"><a href="#" id="scBack">${t('login')}</a></p></div></div>`;
 $('#scBack').onclick=(e)=>{ e.preventDefault(); login(); };
}
function login(){
 applyUiLang();
 $('#app').innerHTML=`<div class="login-screen"><div class="login-card">
 <div class="brand-mark"><img class="app-logo login-logo" src="logo-tabah-werkstatt.png" alt="Tabah Werkstatt – Werkstattsoftware"></div>
 <div class="field"><label>${db.settings.uiLang==='ar'?'اسم المستخدم أو الإيميل':'Benutzername oder E-Mail'}</label><input id="lu" type="text" autocomplete="username" autocapitalize="off" spellcheck="false"></div>
 <div class="field"><label>${t('pass')}</label><input id="lp" type="password" autocomplete="current-password"></div>
 <div class="field"><label>${t('language')}</label><select id="loginLang" class="lang-sel" data-lang="${esc(db.settings.uiLang||'de')}">${langOptions(db.settings.uiLang||'de')}</select></div>
 <button class="btn primary full" id="loginBtn">${t('login')}</button>
 <p style="margin-top:10px"><a href="#" id="forgotPassLink">${t('forgotPassword')}</a></p>
 <button type="button" class="btn full" id="registerLink" style="margin-top:10px">${D26('registerNew')}</button>
 <div class="login-fail" id="loginErr"></div>
 <div class="wp-pitch"><b>Tabah Werkstatt – Werkstattsoftware</b><br>Kunden, Fahrzeuge, Aufträge, Rechnungen und E-Rechnung für Kfz-Werkstätten. Neu hier? Registrieren Sie Ihre Werkstatt mit „Neue Werkstatt registrieren“.</div>
 <p class="muted" style="margin-top:14px;font-size:.8rem"><a href="impressum.html">${t('impressum')}</a> · <a href="privacy.html">${t('privacy')}</a> · <a href="rechtliches.html">${(typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'مستندات قانونية':'Rechtliche Unterlagen'}</a></p>
 </div></div>`;
 if(typeof scrubUiLang==='function') scrubUiLang($('#app'));
 window._loginFails = window._loginFails || 0;
 const lg=$('#loginLang');
 if(lg){ lg.onchange=()=>{db.settings.uiLang=lg.value;save();login();}; }
 if($('#forgotPassLink')) $('#forgotPassLink').onclick=(e)=>{ e.preventDefault(); forgotPasswordModal(); };
 if($('#registerLink')) $('#registerLink').onclick=()=>registerScreen();
 $('#loginBtn').onclick=async ()=>{
  if(lg) {db.settings.uiLang=lg.value;save();}
  if(window._loginFails>=5) return $('#loginErr').textContent=t('loginBlocked');
  const email=$('#lu').value.trim(), pass=$('#lp').value;
  if(!email || !pass){ window._loginFails++; $('#loginErr').textContent=t('loginBad'); return toast(t('loginBad')); }
  if(!(window.WP && WP.CloudAuth && WP.CloudAuth.cloudAuthAvailable())){
    $('#loginErr').textContent=t('cloudOffline'); return toast(t('cloudOffline'));
  }
  $('#loginBtn').disabled=true;
  let r;
  try{ r=await WP.CloudAuth.signInCloud(email, pass); } finally { $('#loginBtn').disabled=false; }
  if(r && r.error && r.error.message==='locked'){
    const mins=Number(r.error.minutes)||15, msg=db.settings.uiLang==='ar'?('محاولات غلط كتير. جرّب بعد '+mins+' دقيقة.'):('Zu viele falsche Versuche. Bitte in '+mins+' Minuten erneut versuchen.');
    $('#loginErr').textContent=msg; return toast(msg);
  }
  if(!r || !r.ok){ window._loginFails++; $('#loginErr').textContent=t('loginBad'); return toast(t('loginBad')); }
  window._loginFails=0;
  completeLogin(r.user);
 };
}

// The one place a session is actually granted, now fed only by a real,
// just-verified Supabase user (see login() above) -- never a local
// record whose password could silently drift from the cloud's.
async function completeLogin(user){
  // Login button and session restore can both arrive here; only one runs.
  if(window._wpLoginBusy || session) return;
  window._wpLoginBusy=true; setTimeout(()=>{ window._wpLoginBusy=false; },8000);
  const startPage=(location.search.match(/[?&]page=([a-z]+)/)||[])[1]||(WP.Fenster&&WP.Fenster.lastPage(user.id))||'dashboard';   // where this person stopped (owner 25.12.2026 20:15)
  const profile=resolveCloudProfile(user.email);
  // Which workshops does this login belong to? (see applyCloudMemberships)
  // Only a membership the server confirmed opens a workshop (settleMemberships in core.js).
  let m=null;
  try{
    if(window.WP && WP.CloudAuth && WP.CloudAuth.loadMemberships)
      m=await Promise.race([WP.CloudAuth.loadMemberships(), new Promise(r=>setTimeout(()=>r(null),6000))]);
  }catch(e){ m=null; }
  const access=settleMemberships(profile, m, user.user_metadata);
  session={authId:user.id,user:profile, company:null, page:startPage};
  const vis=visibleCompanies();
  if(access==='none'||access==='unknown'||!vis.length){
    session=null; window._wpLoginBusy=false; save();
    try{ await WP.CloudAuth.signOutCloud(); }catch(e){}
    const ar=db.settings.uiLang==='ar';
    const msg=access==='none' ? (ar?'هذا الحساب غير مرتبط بأي ورشة فعّالة.':'Dieses Konto gehört zu keiner aktiven Werkstatt.')
                              : (ar?'تعذر التحقق من عضوية الورشة. تحقق من الإنترنت وحاول مجدداً.':'Die Werkstatt-Zugehörigkeit konnte nicht geprüft werden. Bitte Internet prüfen und erneut anmelden.');
    const le=document.getElementById('loginErr'); if(le) le.textContent=msg;
    if(typeof toast==='function') toast(msg);
    return;
  }
  // Reopen the workshop that was open last (e.g. when the Teiltool cart
  // opens the app in a new tab), not always the first one.
  session.company=vis.find(c=>c.id===db.settings.lastCompanyId)||vis[0];
  profile.role=roleForCompany(profile, session.company.id);
  window._wpLoginBusy=false;
  audit('login');
  try{ if(window.WP&&WP.Team&&WP.Team.askClock) setTimeout(()=>WP.Team.askClock(),300); if(window.WP&&WP.Leave) setTimeout(()=>WP.Leave.askRules(),2500); }catch(e){}   // menu "Kommen / Gehen / X", books nothing by itself (owner 31.12.2026)
  db.settings.cloudAuthError='';
  db.settings.cloudAuthCheckedAt=new Date().toISOString();
  save();
  // manual:true -- a fresh login is itself a deliberate re-authentication;
  // retry even records previously stuck on a company/auth error instead
  // of leaving them skipped until an extra explicit "sync now" tap.
  syncAllCloud(true).finally(async ()=>{
    WP.run("afterLogin", session);
    const shared=await consumeSharedWhatsApp();   // always emptied, also with ?share=1 (review 14.12.2026, H20)
    if(shared){
      session.page='customers';
      render();
      setTimeout(()=>{
        customerModal();
        setTimeout(()=>{
          applySharedFileTo('#doc');
          if(window._sharedWaFile) ingestScheinFile(window._sharedWaFile);
        }, 250);
      }, 200);
    } else {
      render();
      // A cart handed over from Teiltool opens as an invoice draft.
      if(window.WP && WP.TeiltoolImport) try{ WP.TeiltoolImport.consume(); }catch(e){}
    }
  });
}

// Cloud identity fix (2026-11-08): request-a-reset-link modal, reached
// from the login screen's "Forgot password?" link. Always shows the
// SAME generic message regardless of whether the typed email is
// actually linked to any account -- see js/auth.js's
// requestPasswordReset for why that's safe to do unconditionally
// (Supabase's own resetPasswordForEmail already never reveals which
// case it was).
function forgotPasswordModal(){
  applyUiLang();
  const cloudAvailable=window.WP && WP.CloudAuth && WP.CloudAuth.cloudAuthAvailable();
  $('#modalRoot').innerHTML=`<div class="modal-back"><div class="modal">
   <div class="modal-head"><h2>${t('resetPasswordTitle')}</h2><button type="button" class="btn ghost small" id="fpClose">✕</button></div>
   ${cloudAvailable?`
   <p class="muted" style="margin:0 0 12px">${t('resetPasswordHint')}</p>
   <p class="muted" style="margin:0 0 12px">${db.settings.uiLang==='ar'?'إذا دخولك باسم مستخدم بدون إيميل: اطلب كلمة سر جديدة من Teiltool.':'Anmeldung mit Benutzername ohne E-Mail: ein neues Passwort vergibt Teiltool.'}</p>
   <div class="field"><label>${t('resetPasswordEmailLabel')}</label><input id="fpEmail" type="email" autocomplete="email" placeholder="name@example.com"></div>
   <div id="fpMsg" class="muted" style="margin:8px 0"></div>
   <div class="toolbar" style="margin-top:14px"><button class="btn primary" id="fpSend">${t('resetPasswordSendBtn')}</button></div>
   `:`<p class="muted">${t('resetPasswordUnavailable')}</p>`}
  </div></div>`;
  if(typeof scrubUiLang==='function') try{ scrubUiLang($('#modalRoot')); }catch(e){}
  if($('#fpClose')) $('#fpClose').onclick=closeModal;
  if($('#fpSend')) $('#fpSend').onclick=async()=>{
    const email=$('#fpEmail').value.trim();
    const msg=$('#fpMsg');
    if(!email){ msg.textContent=t('resetPasswordEmailLabel'); return; }
    $('#fpSend').disabled=true;
    await WP.CloudAuth.requestPasswordReset(email);
    // Deliberately the SAME message whether or not this email is
    // actually registered -- never branch this on the result.
    msg.textContent=t('resetPasswordSentGeneric');
    $('#fpSend').disabled=false;
  };
}
window.forgotPasswordModal=forgotPasswordModal;

// Cloud identity fix (2026-11-08): the screen a user lands on after
// clicking the link from the password-reset email. Shown instead of
// the normal login screen whenever the URL carries Supabase's recovery
// marker (see js/auth.js's isRecoveryLink). Handles an invalid/expired
// link with one clear, combined message rather than silently failing.
function passwordResetScreen(){
  applyUiLang();
  const info=(WP.CloudAuth.linkInfo&&WP.CloudAuth.linkInfo())||{};
  const ar=((typeof db!=='undefined'&&db&&db.settings)||{}).uiLang==='ar';
  const tx=(de,a)=>ar?a:de;
  const title=info.invite?tx('Willkommen bei Tabah Werkstatt','مرحباً بك في Tabah Werkstatt'):t('resetPasswordSetTitle');
  const hint=info.invite?tx('Legen Sie jetzt Ihr eigenes Passwort fest. Danach sind Sie sofort angemeldet.','اختر الآن كلمة السر الخاصة بك، وبعدها تدخل إلى البرنامج مباشرة.'):t('resetPasswordSetHint');
  const expiredHtml=`<h2>${tx('Link abgelaufen oder bereits benutzt','الرابط منتهي الصلاحية أو استُخدم من قبل')}</h2>
   <p class="muted" style="margin:0 0 12px">${tx('Geben Sie Ihre E-Mail-Adresse ein. Sie erhalten sofort einen neuen Link zum Festlegen des Passworts.','أدخل إيميلك وسيصلك فوراً رابط جديد لتعيين كلمة السر.')}</p>
   <div class="field"><label>E-Mail</label><input id="rpMail" type="email" autocomplete="email"></div>
   <div class="login-fail" id="rpErr"></div>
   <button class="btn primary full" id="rpResend">${tx('Neuen Link senden','أرسل رابطاً جديداً')}</button>`;
  const formHtml=`<h2>${title}</h2>
   <p class="muted" style="margin:0 0 12px">${hint}</p>
   <div class="field"><label>${t('newPassword')}</label><input id="rp1" type="password" autocomplete="new-password"></div>
   <div class="field"><label>${t('newPasswordConfirm')}</label><input id="rp2" type="password" autocomplete="new-password"></div>
   <p class="muted" style="margin:0 0 8px;font-size:.9em">${tx('Mindestens 4 Zeichen.','4 أحرف أو أرقام على الأقل.')}</p>
   <div class="login-fail" id="rpErr"></div>
   <button class="btn primary full" id="rpSave">${tx('Passwort speichern und anmelden','حفظ كلمة السر والدخول')}</button>`;
  $('#app').innerHTML=`<div class="login-screen"><div class="login-card">
   <div class="brand-mark"><img class="app-logo login-logo" src="logo-tabah-werkstatt.png" alt="Tabah Werkstatt – Werkstattsoftware"></div>
   ${info.expired?expiredHtml:formHtml}
   <p style="margin-top:14px"><a href="#" id="rpBackToLogin">${t('login')}</a></p>
  </div></div>`;
  if(typeof scrubUiLang==='function') scrubUiLang($('#app'));
  if(typeof pwEyeEnhance==='function') try{ pwEyeEnhance(); }catch(e){}
  $('#rpBackToLogin').onclick=(e)=>{ e.preventDefault(); WP.CloudAuth.clearRecoveryParamsFromUrl(); login(); };
  const showExpired=()=>{ WP.CloudAuth.clearRecoveryParamsFromUrl(); history.replaceState(null,'',WP.CloudAuth.redirectBase()+'#error_code=otp_expired'); passwordResetScreen(); };
  if(info.expired){
    $('#rpResend').onclick=async()=>{
      const mail=String($('#rpMail').value||'').trim(), err=$('#rpErr');
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)){ err.textContent=tx('Bitte eine gültige E-Mail-Adresse eingeben.','أدخل إيميلاً صحيحاً.'); return; }
      await WP.CloudAuth.requestPasswordReset(mail);
      err.textContent=''; toast(t('resetPasswordSentGeneric')); WP.CloudAuth.clearRecoveryParamsFromUrl(); login();
    };
    return;
  }
  $('#rpSave').onclick=async()=>{
    const p1=$('#rp1').value, p2=$('#rp2').value, err=$('#rpErr');
    if(!p1 || p1.length<4){ err.textContent=tx('Das Passwort muss mindestens 4 Zeichen haben.','يجب ألا تقل كلمة السر عن 4 أحرف أو أرقام.'); return; }
    if(p1!==p2){ err.textContent=t('setPasswordMismatch'); return; }
    $('#rpSave').disabled=true;
    const r=await WP.CloudAuth.completePasswordReset(p1);
    $('#rpSave').disabled=false;
    if(!r.ok){
      const m=String((r.error&&(r.error.code||r.error.message))||'');
      if(/expired|invalid|otp|not.?found|no-recovery-session/i.test(m)) return showExpired();
      const ec=String((r.error&&r.error.code)||'');
      if(ec==='same_password'||/different from the old/i.test(m)){ err.textContent=tx('Das neue Passwort muss sich vom bisherigen unterscheiden. Bitte wählen Sie ein anderes.','يجب أن تختلف كلمة السر الجديدة عن القديمة. اختر كلمة سر أخرى.'); return; }
      if(ec==='weak_password'||/weak|easy to guess|at least/i.test(m)){ err.textContent=tx('Dieses Passwort ist zu schwach oder zu bekannt. Bitte wählen Sie ein längeres, weniger gebräuchliches Passwort.','كلمة السر ضعيفة أو شائعة. اختر كلمة أطول وأقل شيوعاً.'); return; }
      err.textContent=(r.error&&r.error.message)||t('resetLinkInvalid'); return;
    }
    // Owner 04.12.2026: after setting the password the workshop is in the program right away.
    WP.CloudAuth.clearRecoveryParamsFromUrl();
    toast(tx('Passwort gespeichert. Willkommen!','حُفظت كلمة السر. أهلاً بك!'));
    login();
    try{ const rs=WP.CloudAuth.restoreCloudSession&&await WP.CloudAuth.restoreCloudSession(); if(rs&&rs.ok&&!session&&document.getElementById('loginBtn')) completeLogin(rs.user); }catch(e){}
  };
}
window.passwordResetScreen=passwordResetScreen;

function boot(){
  if(window.WP && WP.CloudAuth && WP.CloudAuth.signupLinkToken && WP.CloudAuth.signupLinkToken()){ return signupConfirmScreen(); }
  if(window.WP && WP.CloudAuth && WP.CloudAuth.isRecoveryLink()){ return passwordResetScreen(); }
  if(/[?&]register=1(&|$)/.test(location.search||'')){ return registerScreen(); }   // invitation link sent by the owner
  login();
  // Still signed in on this browser (server-checked)? Then open the app
  // without asking for the password again. "Logout" ends this.
  if(window.WP && WP.CloudAuth && WP.CloudAuth.restoreCloudSession){
    WP.CloudAuth.restoreCloudSession().then(r=>{
      if(r && r.ok && !session && document.getElementById('loginBtn')) completeLogin(r.user);
    }).catch(()=>{});
  }
}
window.boot=boot;

function closeMobileMenus(){
  const side=$('#side'); if(side) side.classList.remove('open');
  const slot=$('#toolsSlot'); if(slot) slot.classList.remove('open');
  const scrim=$('#navScrim'); if(scrim) scrim.classList.remove('on');
  document.body.classList.remove('nav-open');
}
function shopUrl(){
  const w=typeof workshop==='function'?workshop():{};
  // Owner 21.12.2026: without an own link the button opens the tools at Teiltool24.
  return String(w.shopUrl||db.settings.shopUrl||'').trim() || 'https://teiltool24.de/collections/werkzeuge-und-werkstattausruestung';
}
// Opens the Teiltool parts shop. With a vehicle that has its KBA numbers
// (HSN/TSN) the shop opens directly on the parts for that vehicle.
const TEILTOOL_URL='https://teiltool24.de';
function teiltoolUrl(vehicleId){
  const w=typeof workshop==='function'?workshop():{};
  const base=String(w.teiltoolUrl||db.settings.teiltoolUrl||TEILTOOL_URL).trim().replace(/\/+$/,'');
  // vehicleId: a stored vehicle's id, or the vehicle data itself (the vehicle form before it is saved).
  const v=vehicleId && typeof vehicleId==='object' ? vehicleId : (vehicleId && typeof vehicleOf==='function' ? vehicleOf(vehicleId) : null);
  const hsn=String(v&&v.hsn||'').trim(), tsn=String(v&&v.tsn||'').trim().toUpperCase().slice(0,3);
  // wp=1 tells the shop the visitor comes from the workshop program, so the
  // cart offers "send to workshop program".
  if(/^[0-9]{4}$/.test(hsn) && /^[A-Z0-9]{3}$/.test(tsn)) return base+'/pages/fahrzeugsuche?hsn='+hsn+'&tsn='+tsn+'&wp=1';
  // A vehicle chosen from the catalogue (no KBA number): open the shop on
  // exactly this catalogue vehicle instead of whatever it showed last.
  const cid=String(v&&v.catalogVehicleId||'').trim();
  if(/^[0-9]{1,9}$/.test(cid) && v.make && v.model){
    const q=new URLSearchParams({fzv:cid, mk:String(v.make).slice(0,40), md:String(v.model).slice(0,80)});
    const kw=Number(v.engine_power_kw), cc=Number(v.engine_displacement_cm3);
    if(kw>0) q.set('kw',String(kw)); if(cc>0) q.set('cc',String(cc)); if(v.fuel_type) q.set('fu',String(v.fuel_type).slice(0,20));
    q.set('wp','1');
    return base+'/pages/fahrzeugsuche?'+q.toString();
  }
  // A vehicle the shop cannot identify (no KBA number, no catalogue id):
  // never let the shop show the vehicle it had open last. fzneu=1 clears it,
  // and make/model/year are shown as a hint so the right type can be chosen.
  if(v){
    const q=new URLSearchParams({fzneu:'1'});
    if(v.make) q.set('mk',String(v.make).slice(0,40));
    if(v.model) q.set('md',String(v.model).slice(0,80));
    if(/^(19|20)[0-9]{2}$/.test(String(v.year||'').trim())) q.set('bj',String(v.year).trim());
    q.set('wp','1');
    return base+'/pages/fahrzeugsuche?'+q.toString();
  }
  return base+'/pages/fahrzeugsuche?wp=1';
}
// The new shop design is live (theme 199720829261 published), so the shop opens normally on its own
// domain, without a theme preview (owner 04.12.2026: the preview showed the Shopify preview bar).
// A workshop can still set "teiltoolThemeId" to a theme number to open a preview theme on purpose.
const TEILTOOL_PREVIEW_THEME='';
function teiltoolOpenUrl(vehicleId, invId){
  let u=teiltoolUrl(vehicleId);
  // An open invoice draft: the shop remembers it, and "An Werkstattprogramm senden" adds the parts to this very draft.
  if(/^[A-Za-z0-9_-]{4,60}$/.test(String(invId||''))) u+=(u.indexOf('?')>=0?'&':'?')+'wpinv='+invId;
  const w=typeof workshop==='function'?workshop():{};
  const theme=String(w.teiltoolThemeId||db.settings.teiltoolThemeId||TEILTOOL_PREVIEW_THEME).trim();
  if(!/^[0-9]{6,20}$/.test(theme)) return u;
  return u+(u.indexOf('?')>=0?'&':'?')+'preview_theme_id='+theme;
}
// One number of the paper (HSN/TSN) often stands for several cars, the shop then asks which one. The workshop's car is
// usually known exactly (js/maxi-teile.js, sameCar): the shop opens on it (owner 25.12.2026). Not sure, too slow or
// not reachable: the list as before.
const TT_EXACT=new Map();
async function teiltoolExact(v){
  const key=[v.hsn,v.tsn,v.vin,v.model,v.engine_power_kw].join('|');
  if(TT_EXACT.has(key)) return TT_EXACT.get(key);
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),3500);
  try{
    const r=await fetch('https://teiltool-fahrzeugsuche.onrender.com/fz/kba?hsn='+encodeURIComponent(String(v.hsn).trim())+'&tsn='+encodeURIComponent(String(v.tsn).trim().toUpperCase().slice(0,3)),{signal:ctl.signal});
    const hits=r.ok ? ((await r.json()).vehicles||[]).filter(h=>h&&/^[0-9]{1,9}$/.test(String(h.vehicleId))) : [];
    const hit=hits.length>1 ? WP.MaxiParts.sameCar(v,hits) : null;
    const car=hit ? {catalogVehicleId:String(hit.vehicleId), make:hit.make, model:[hit.model,hit.engine].filter(Boolean).join(' '), engine_power_kw:hit.kw, engine_displacement_cm3:hit.ccm, fuel_type:hit.fuel} : null;
    if(r.ok) TT_EXACT.set(key,car);
    return car;
  }catch(e){ return null; }
  finally{ clearTimeout(timer); }
}
function openTeiltool(vehicleId, invId){
  // Owner 01.01.2027: a workshop orders with its own account inside the program, not in the public shop. With an
  // invoice open the shop stays, its cart comes back into that invoice.
  if(!invId && !(vehicleId && typeof vehicleId==='object') && !isDev() && WP.Katalog && roleCan('ttKatalog')) return WP.Katalog.open(vehicleId||'');
  const plain=teiltoolOpenUrl(vehicleId, invId);
  const v=vehicleId && typeof vehicleId==='object' ? vehicleId : (vehicleId && typeof vehicleOf==='function' ? vehicleOf(vehicleId) : null);
  // In the installed iPhone app an empty window cannot be sent on to the shop.
  const able=v && /[?&]hsn=/.test(plain) && WP.MaxiParts && (v.vin||v.model) && !window.navigator.standalone;
  const tab=able ? window.open('','_blank') : null;
  if(!tab){ window.open(plain,'_blank','noopener'); return; }
  try{ tab.opener=null; }catch(e){}
  teiltoolExact(v).then(car=>{ tab.location.replace(car ? teiltoolOpenUrl(car, invId) : plain); });
}
function openPartsShop(){
  if(!isDev() && WP.Katalog && roleCan('ttKatalog')) return WP.Katalog.open('');
  const u=shopUrl();
  if(!u){ toast('Shop-URL in Einstellungen eintragen'); return; }
  window.open(u,'_blank','noopener');
}
function bindShellEvents(){
 $$('[data-page]').forEach(b=>b.onclick=()=>{ closeMobileMenus(); goPage(b.dataset.page); });
 if($('#shopBtn')) $('#shopBtn').onclick=()=>{ closeMobileMenus(); openPartsShop(); };
 if($('#shopBtnTop')) $('#shopBtnTop').onclick=()=>{ closeMobileMenus(); openPartsShop(); };
 if($('#backBtn')) $('#backBtn').onclick=()=>{ closeMobileMenus(); goBack(); };
 const lo=$('#logout');
 if(lo) lo.onclick=()=>WP.Fenster?WP.Fenster.leaving(askSignOut):askSignOut();
 // One sign-in per tab (js/auth.js): when the same account is open in another tab, the user says whether only this
 // tab leaves or the account is signed out everywhere on this device (owner 26.12.2026).
 async function askSignOut(){
   let n=0; try{ n=WP.AuthTab?await WP.AuthTab.others():0; }catch(e){}
   if(!n) return signOut(false);
   const ar=db.settings.uiLang==='ar', tx=(de,a)=>ar?a:de;
   document.querySelectorAll('.ask-overlay').forEach(x=>x.remove());
   const box=document.createElement('div'); box.className='ask-overlay';
   box.innerHTML=`<div class="ask-box" role="dialog"><h3>${tx('Dieses Konto ist noch in einem anderen Tab offen','هالحساب مفتوح بتبويب تاني كمان')}</h3>
     <p>${tx('Nur diesen Tab abmelden: der andere Tab arbeitet weiter, und hier können Sie sich mit einem anderen Konto anmelden.','خروج من هالتبويب بس: التبويب التاني بيضل شغّال، وهون فيك تدخل بحساب تاني.')}</p>
     <div class="ask-actions" style="flex-wrap:wrap"><button type="button" class="btn ghost" id="soNo">${t('cancelBtn')}</button>
     <button type="button" class="btn bad" id="soAll">${tx('Überall abmelden','خروج من كل التبويبات')}</button>
     <button type="button" class="btn primary" id="soHere">${tx('Nur diesen Tab','هالتبويب بس')}</button></div></div>`;
   document.body.appendChild(box);
   box.querySelector('#soNo').onclick=()=>box.remove();
   box.querySelector('#soAll').onclick=()=>{ box.remove(); signOut(false); };
   box.querySelector('#soHere').onclick=()=>{ box.remove(); signOut(true); };
 }
 // onlyHere: the person stays signed in (and clocked in) in the other tab; nothing of the device is cleared.
 async function signOut(onlyHere){audit('logout'); try{ if(WP.Activity) await WP.Activity.flush(); }catch(e){} try{ if(onlyHere) WP.AuthTab.leave(); else await WP.CloudAuth.signOutCloud(); }catch(e){} try{ if(!onlyHere&&typeof clearHandovers==='function') await clearHandovers(); }catch(e){} try{ if(!onlyHere&&typeof clearOpenAI==='function'){ clearOpenAI(); await save(true); } }catch(e){} session=null; const f=$('#devFab'); if(f)f.remove(); const p=$('#devPanel'); if(p)p.remove(); login(); WP.Fenster?.draw();}
 if($('#company')) $('#company').onchange=e=>{
   const next=visibleCompanies().find(c=>c.id===e.target.value);
   if(!next) return;
   closeMobileMenus();
   try{ if(window.WP&&WP.TeiltoolImport) WP.TeiltoolImport._resume=null; }catch(e){}   // a cart waiting for a vehicle stays with its workshop
   session.company=next;
   session.user.role=roleForCompany(session.user,next.id);
   db.settings.lastCompanyId=next.id;
   save(); session.page='dashboard';
   syncAllCloud().finally(()=>render(true));
 };
 if($('#addWorkshop')) $('#addWorkshop').onclick=()=>{ closeMobileMenus(); newWorkshopModal(); };
 if($('#uiLangTop')) $('#uiLangTop').onchange=e=>{closeMobileMenus();db.settings.uiLang=e.target.value;save(true);applyUiLang();render(true);};
 if($('#menu')) $('#menu').onclick=()=>{
   const slot=$('#toolsSlot'); if(slot) slot.classList.remove('open');
   const side=$('#side');
   const open=!side.classList.contains('open');
   side.classList.toggle('open', open);
   const scrim=$('#navScrim'); if(scrim) scrim.classList.toggle('on', open);
   document.body.classList.toggle('nav-open', open);
 };
 if($('#moreBtn')) $('#moreBtn').onclick=e=>{
   e.preventDefault();
   e.stopPropagation();
   const side=$('#side'); if(side) side.classList.remove('open');
   const scrim=$('#navScrim'); if(scrim) scrim.classList.remove('on');
   document.body.classList.remove('nav-open');
   const slot=$('#toolsSlot'); if(!slot) return;
   slot.classList.toggle('open');
 };
 if($('#navScrim')) $('#navScrim').onclick=closeMobileMenus;
 if(!window._menuHideBound){
   window._menuHideBound=true;
   document.addEventListener('click', function(ev){
     const slot=$('#toolsSlot');
     if(!slot || !slot.classList.contains('open')) return;
     if(slot.contains(ev.target) || (ev.target.closest && ev.target.closest('#moreBtn'))) return;
     closeMobileMenus();
   });
 }
 const qs=$('#qsearch');
 if(qs){
  qs.onkeydown=e=>{
   if(e.key==='Enter'){
     const q=qs.value.trim();
     if(!q) return;
     showSearchResults(q);
   }
  };
 }
}
function markActivePage(){
 $$('[data-page]').forEach(b=>b.classList.toggle('active', b.dataset.page===session.page));
}
function render(force){
 applyUiLang();
 if(typeof flushRows==='function') flushRows();
 document.documentElement.style.setProperty('--font',db.settings.font+'px');
 const lang=db.settings.uiLang||'de';
 const uid=session&&session.user&&session.user.email;
 const cid=session&&session.company&&session.company.id;
 const shell=$('#app')&&$('#app').querySelector('.shell');
 // The menu depends on permissions that arrive after the first paint (workshop_features): rebuild it when they change.
 const navSig=nav().filter(([k])=>roleCan(k)).map(([k])=>k).join();
 if(!force && shell && $('#content') && WP._uiLang===lang && WP._uid===uid && WP._cid===cid && WP._navSig===navSig){
  markActivePage();
  page();
  return;
 }
 WP._uiLang=lang; WP._uid=uid; WP._cid=cid; WP._navSig=navSig;
 const allowed=nav().filter(([k])=>roleCan(k));
 $('#app').innerHTML=`<div class="shell henry-skin wp26">
 <div class="henry-top"><span class="ver">v${esc((location.search.match(/[?&]v=([^&]*)/)||[])[1]||'')}</span> ${t('loggedInAs')}: ${esc(session.user.name||'')} · ${esc(companyLabel(session.company))}
  <span class="henry-top-right"><button class="btn ghost small" id="logout">${t('logout')}</button></span>
 </div>
 <aside class="sidebar" id="side"><div class="sidebrand"><div class="brand-mark"><img class="app-logo" src="${appLogo().src}" alt="${appLogo().alt}"></div></div><div class="nav">
 ${allowed.map(([k,l])=>`<button data-page="${k}" class="${session.page===k?'active':''}">${navIcon(k)}<span>${l}</span></button>`).join('')}
 <button type="button" id="shopBtn" class="shop-link">${navIcon('shop')}<span>Handwerkzeuge</span></button>
 </div>
 <div class="side-foot"><strong>${esc(companyLabel(session.company))}</strong><span>${t('loggedInAs')}: ${esc(session.user.name||'')}</span>
  <button type="button" class="side-logout" onclick="document.getElementById('logout').click()">${t('logout')}</button></div></aside>
 <div class="nav-scrim" id="navScrim"></div>
 <main class="main">
  <div class="topbar">
   <button class="ico-btn mobile-menu" id="menu" type="button" aria-label="Menu">☰</button>
   <button class="ico-btn" id="backBtn" type="button" aria-label="${t('prev')}">←</button>
   <div class="mob-title"><img class="app-logo" src="${appLogo().src}" alt="${appLogo().alt}"></div>
   ${roleCan('werkstattai')?`<button class="maxi-btn" id="maxiBtn" type="button" title="Maxi" aria-label="Maxi" onclick="goPage('werkstattai')"><img src="img/maxi-${WP.maxiFace?.()||'frau'}.jpg" alt=""></button>`:''}
   <div class="tools-slot" id="toolsSlot">
    <select id="company">${visibleCompanies().map(c=>`<option value="${c.id}" ${c.id===session.company.id?'selected':''}>${esc(typeof companyLabel==='function'?companyLabel(c):(c.name||'TABAH AUTO'))} · ${c.country}</option>`).join('')}</select>
    <input class="searchbox" id="qsearch" placeholder="${t('search')}">
    <select id="uiLangTop" class="lang-sel" data-lang="${esc(db.settings.uiLang||'de')}" title="${t('language')}">${langOptions(db.settings.uiLang||'de')}</select>
    ${isDev()?`<button class="ico-btn" id="addWorkshop" type="button" title="${t('newWorkshop')}">＋</button>`:''}
   </div>
   ${roleCan('repairs')?`<button class="btn primary top-new" id="topNewJob" type="button" onclick="goPage('repairs')">+ ${esc(D26('newJob'))}</button>`:''}
   ${roleCan('invoices')&&pendingDrafts().length?`<button class="ico-btn drafts-btn" id="topDrafts" type="button" onclick="draftsModal()" title="${db.settings.uiLang==='ar'?'فواتير بانتظار الحفظ':'Rechnungen zum Ausstellen'}">🧾<span class="drafts-n">${pendingDrafts().length}</span></button>`:''}
   <button class="ico-btn" id="shopBtnTop" type="button" title="Handwerkzeuge">🛒</button>
   <button class="ico-btn mob-only" id="moreBtn" type="button" aria-label="More">⋯</button>
  </div>
  <div class="content" id="content"></div>
 </main>
 <nav class="bottom-nav">
  ${[['dashboard',t('todayShort')],['repairs',t('ordersShort')],['vehicles',t('carsShort')],['appointments',t('apptShort')],['invoices',t('invShort')]].filter(([k])=>roleCan(k)).map(([k,l])=>`<button data-page="${k}" class="${session.page===k?'active':''}">${l}</button>`).join('')}
 </nav>
</div>`;
 bindShellEvents();
 page();
}
function grokPosLoad(){
  try{ return JSON.parse(localStorage.getItem('werkivo_gpos')||'null'); }catch(e){ return null; }
}
function grokPosSave(x,y){
  try{ localStorage.setItem('werkivo_gpos', JSON.stringify({x,y})); }catch(e){}
}
function placeGrokFab(fab, x, y){
  const w=fab.offsetWidth||48, h=fab.offsetHeight||48;
  const maxX=Math.max(8, window.innerWidth-w-8);
  const maxY=Math.max(8, window.innerHeight-h-8);
  x=Math.min(maxX, Math.max(8, x));
  y=Math.min(maxY, Math.max(8, y));
  fab.style.left=x+'px';
  fab.style.top=y+'px';
  fab.style.right='auto';
  fab.style.bottom='auto';
  const pan=$('#devPanel');
  if(pan){
    const pw=Math.min(400, window.innerWidth-16);
    let px=x-pw+w; if(px<8) px=8;
    let py=y+h+8;
    if(py+160>window.innerHeight) py=Math.max(8, y-Math.min(pan.offsetHeight||280, window.innerHeight-16)-8);
    pan.style.left=px+'px';
    pan.style.top=py+'px';
    pan.style.right='auto';
  }
  return {x,y};
}
function mountDevDock(){
  if(typeof isDev!=='function' || !isDev()) return;
  if($('#devFab')) return;
  const fab=document.createElement('div');
  fab.id='devFab'; fab.className='dev-fab'; fab.title='Grok — lange drücken zum Verschieben'; fab.setAttribute('role','button'); fab.textContent='G';
  document.body.appendChild(fab);
  const saved=grokPosLoad();
  requestAnimationFrame(()=>{
    if(saved && typeof saved.x==='number') placeGrokFab(fab, saved.x, saved.y);
  });
  let pressTimer=null, dragging=false, moved=false, armed=false, lastToggle=0, sx=0, sy=0, ox=0, oy=0;
  const tapOpen=()=>{
    if(Date.now()-lastToggle<450) return;
    lastToggle=Date.now();
    toggleDevPanel();
  };
  const point=e=>{
    const t=e.touches&&e.touches[0] || e.changedTouches&&e.changedTouches[0] || e;
    return {x:t.clientX, y:t.clientY};
  };
  const start=e=>{
    if(e.pointerType==='mouse' && e.button!==0) return;
    armed=true;
    const p=point(e);
    sx=p.x; sy=p.y; moved=false; dragging=false;
    const r=fab.getBoundingClientRect(); ox=r.left; oy=r.top;
    if(pressTimer) clearTimeout(pressTimer);
    pressTimer=setTimeout(()=>{
      dragging=true;
      fab.classList.add('dragging');
      if(navigator.vibrate) try{ navigator.vibrate(20); }catch(err){}
    }, 380);
  };
  const move=e=>{
    if(!armed) return;
    const p=point(e);
    if(Math.abs(p.x-sx)>18 || Math.abs(p.y-sy)>18){
      moved=true;
      if(pressTimer){ clearTimeout(pressTimer); pressTimer=null; }
      dragging=true; fab.classList.add('dragging');
    }
    if(!dragging) return;
    if(e.cancelable) e.preventDefault();
    placeGrokFab(fab, ox+(p.x-sx), oy+(p.y-sy));
  };
  const end=()=>{
    if(!armed) return;
    armed=false;
    if(pressTimer){ clearTimeout(pressTimer); pressTimer=null; }
    fab.classList.remove('dragging');
    if(dragging && moved){
      const r=fab.getBoundingClientRect();
      grokPosSave(r.left, r.top);
      dragging=false;
      return;
    }
    dragging=false;
    if(!moved) tapOpen();
  };
  fab.addEventListener('click', e=>{
    e.preventDefault();
    e.stopPropagation();
    if(dragging || moved) return;
    tapOpen();
  });
  if(window.PointerEvent){
    fab.addEventListener('pointerdown', start);
    fab.addEventListener('pointerup', end);
    window.addEventListener('pointermove', move, {passive:false});
    window.addEventListener('pointercancel', end);
  }else{
    fab.addEventListener('touchstart', start, {passive:true});
    fab.addEventListener('touchend', end);
    window.addEventListener('touchmove', move, {passive:false});
    fab.addEventListener('mousedown', start);
    window.addEventListener('mouseup', end);
  }
}
function grokOut(msg){
  const el=$('#devOut'); if(el) el.textContent=String(msg||'');
  toast(String(msg||'').slice(0,80));
}
function runGrokCommand(raw){
  if(typeof isDev!=='function' || !isDev()) return grokOut('Nur Entwickler');
  const text=String(raw||'').trim();
  if(!text) return grokOut('Befehl leer');
  db.settings.devRequests=db.settings.devRequests||[];
  db.settings.devRequests.push({ts:fmtWhen(new Date()),text});
  save(true);
  const low=text.toLowerCase();
  const go=p=>{ closeModal&&closeModal(); session.page=p; render(); grokOut('→ '+p); };
  if(/^(js:|>)/i.test(text)){
    try{
      const code=text.replace(/^(js:|>)\s*/i,'');
      const res=Function('db','session','WP','goPage','save','render','toast', '"use strict"; return (async()=>('+code+'))()')(db,session,window.WP,window.goPage,save,render,toast);
      Promise.resolve(res).then(v=>grokOut(v===undefined?'OK':JSON.stringify(v))).catch(e=>grokOut(e.message));
    }catch(e){ grokOut(e.message); }
    return;
  }
  if(/kunde|customer|عميل/.test(low) && /neu|new|جديد/.test(low)){ go('customers'); setTimeout(()=>{ if(typeof customerModal==='function') customerModal(); }, 60); return; }
  if(/fahrzeug|auto|سيارة|vehicle/.test(low) && /neu|new|جديد/.test(low)){ go('vehicles'); setTimeout(()=>{ const add=$('#add'); if(add) add.click(); }, 60); return; }
  if(/rechnung|invoice|فاتورة/.test(low) && /neu|new|جديد|erstell/.test(low)){ go('invoices'); setTimeout(()=>{ if(typeof invoiceDesigner==='function') invoiceDesigner('invoice'); }, 80); return; }
  if(/termin|موعد|appointment/.test(low) && /neu|new|جديد/.test(low)){ go('appointments'); setTimeout(()=>{ const add=$('#add'); if(add) add.click(); }, 60); return; }
  if(/auftrag|repair|إصلاح/.test(low)) return go('repairs');
  if(/lager|inventory|مخزون/.test(low)) return go('inventory');
  if(/integration|openai|katy/.test(low)) return go('integrations');
  if(/einstell|settings|إعداد/.test(low)) return go('settings');
  if(/bericht|report|تقرير/.test(low)) return go('reports');
  if(/heute|dashboard|اليوم/.test(low)) return go('dashboard');
  if(/deutsch|german|\bde\b/.test(low) && /sprache|language|لغة/.test(low)){ db.settings.uiLang='de'; save(true); render(true); return grokOut('Sprache: de'); }
  if(/arab|\bar\b|عربي/.test(low) && /sprache|language|لغة/.test(low)){ db.settings.uiLang='ar'; save(true); render(true); return grokOut('Sprache: ar'); }
  if(/english|\ben\b|إنكل/.test(low) && /sprache|language|لغة/.test(low)){ db.settings.uiLang='en'; save(true); render(true); return grokOut('Sprache: en'); }
  if(/backup|export|نسخ/.test(low)){
    try{
      const blob=new Blob([JSON.stringify(db)],{type:'application/json'});
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='werkivo-backup.json'; a.click();
      return grokOut('Backup gestartet');
    }catch(e){ return grokOut(e.message); }
  }
  if(/speichern|save|حفظ/.test(low)){ save(true); return grokOut('Gespeichert'); }
  const pages='dashboard customers vehicles repairs appointments estimates invoices purchases inventory employees expenses journal reports integrations audit help settings studio'.split(' ');
  const hit=pages.find(p=>low===p || low.indexOf(p)>=0);
  if(hit) return go(hit);
  grokOut('Ausgeführt als Notiz. Beispiele: neue Rechnung · neuer Kunde · js: db.customers.length');
}
function toggleDevPanel(){
  const old=$('#devPanel');
  if(old){ old.remove(); return; }
  const box=document.createElement('div');
  box.id='devPanel'; box.className='dev-panel';
  const reqs=db.settings.devRequests||[];
  box.innerHTML=`<h3>Grok Steuerung</h3>
    <p class="muted">Volle Rechte — Seite öffnen, Beleg anlegen, oder js: Befehl.</p>
    <div class="dev-quick">
      <button type="button" class="btn small" data-g="neue Rechnung">Rechnung</button>
      <button type="button" class="btn small" data-g="neuer Kunde">Kunde</button>
      <button type="button" class="btn small" data-g="neuer Termin">Termin</button>
      <button type="button" class="btn small" data-g="repairs">Auftrag</button>
      <button type="button" class="btn small" data-g="integrations">OpenAI</button>
      <button type="button" class="btn small" data-g="settings">Settings</button>
      <button type="button" class="btn small" data-g="backup">Backup</button>
    </div>
    <textarea id="devAsk" placeholder="neue Rechnung · js: db.vehicles.length"></textarea>
    <div class="toolbar" style="margin-top:8px">
      <button type="button" class="btn primary" id="devRun">Ausführen</button>
      <button type="button" class="btn" id="devSave">${t('saveReq')||'Notiz'}</button>
      <button type="button" class="btn ghost" id="devClose">${t('closeBtn')}</button>
    </div>
    <div class="dev-out" id="devOut"></div>
    <div class="dev-req">${reqs.length?reqs.slice(-8).reverse().map(r=>`<div><b>${esc(r.ts)}</b><div>${esc(r.text)}</div></div>`).join(''):'<div class="muted">'+t('noReqs')+'</div>'}</div>`;
  document.body.appendChild(box);
  const fab=$('#devFab');
  if(fab){
    const r=fab.getBoundingClientRect();
    placeGrokFab(fab, r.left, r.top);
  }
  $('#devClose').onclick=()=>box.remove();
  const run=()=>{ const v=$('#devAsk').value.trim(); if(!v) return grokOut('Befehl leer'); runGrokCommand(v); };
  $('#devRun').onclick=run;
  $('#devAsk').addEventListener('keydown',e=>{ if(e.key==='Enter' && (e.metaKey||e.ctrlKey)){ e.preventDefault(); run(); }});
  box.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>runGrokCommand(b.getAttribute('data-g')));
  $('#devSave').onclick=()=>{
    const text=$('#devAsk').value.trim();
    if(!text) return toast(t('askWriteFirst'));
    db.settings.devRequests=db.settings.devRequests||[];
    db.settings.devRequests.push({ts:fmtWhen(new Date()),text});
    save(true); toast(t('reqSaved'));
  };
}
function page(){
 const m={dashboard,customers,vehicles,repairs,appointments,estimates,invoices,purchases,inventory,employees,expenses,journal,reports,integrations,audit:auditPage,help:helpPage,settings,studio};
 Object.keys(WP.pages||{}).forEach(k=>{ m[k]=WP.pages[k]; });
 // A page the role may not open (link, old state, typed call) falls back to the start page.
 if(session.page && session.page!=='dashboard' && typeof roleCan==='function' && !roleCan(session.page)) session.page='dashboard';
 const fn = m[session.page]||dashboard;
 // Self-registered workshop whose 10-day trial is over (and not yet an active subscription): only the notice page.
 if(WP.CompanyCheck && WP.CompanyCheck.locked()){ WP.CompanyCheck.lockedScreen(); if(typeof scrubUiLang==='function') scrubUiLang($('#app')); return; }
 WP.Fiscal?.observe();
 WP.run('beforeRender', session);
 fn();
 if(session.page==='settings') WP.DataImport?.settings();
 if(typeof scrubUiLang==='function'){ scrubUiLang($('#app')); scrubUiLang($('#modalRoot')); }
 WP.run('afterRender', session);
 WP.Fenster?.draw();                                        // icons of this workshop only
}
function head(title,action=''){return `<div class="page-title"><h1>${title}</h1>${action}</div>`}
function archiveBeleg(inv){
  if(!inv) return;
  try{
    db.archive=db.archive||[];
    const existing=db.archive.find(x=>x.invoiceId===inv.id && x.locked);
    if(existing) return existing;
    let html='';
    try{ html=typeof buildWorkshopRechnung==='function'?buildWorkshopRechnung(inv):''; }catch(e){ html=''; }
    const snap={id:id('a'),invoiceId:inv.id,number:inv.number,total:inv.total,date:inv.date,html,ts:new Date().toISOString(),companyId:session&&session.company&&session.company.id,locked:true};
    const i=db.archive.findIndex(x=>x.invoiceId===inv.id);
    if(i>=0) db.archive[i]=snap; else db.archive.unshift(snap);
  }catch(e){ console.warn('archive',e); }
}
function helpPage(){
  $('#content').innerHTML=head(t('help')||'Hilfe')+`<div class="card">
    <h2>${t('helpTitle')}</h2>
    <ol>
      <li>${t('help1')}</li>
      <li>${t('help2')}</li>
      <li>${t('help3')}</li>
      <li>${t('help4')}</li>
      <li>${t('help5')}</li>
    </ol>
    <p>${t('helpInv')}</p>
    ${roleCan('videos')?`<button type="button" class="btn primary" onclick="goPage('videos')">▶ ${db.settings.uiLang==='ar'?'فيديوهات تعليمية':'Video-Anleitungen'}</button>`:''}
    <p class="muted">${t('archive')||'Archiv'}: ${((db.archive)||[]).length}</p>
  </div>`;
}

const PAGE_SIZE = 50;
function table(headers, rows, pageKey){
  if(!rows.length) return `<div class="card muted">${t('noData')}</div>`;
  const key = pageKey || 'default';
  if(!window._tblPage) window._tblPage = {};
  if(window._tblPage[key] == null) window._tblPage[key] = 0;
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if(window._tblPage[key] >= pages) window._tblPage[key] = pages - 1;
  const page = window._tblPage[key];
  const slice = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const pager = pages > 1 ? `<div class="toolbar" style="margin-top:10px;justify-content:space-between">
    <span class="muted">${t('showing')} ${page*PAGE_SIZE+1}–${Math.min((page+1)*PAGE_SIZE,total)} ${t('of')} ${total}</span>
    <div class="toolbar">
      <button class="btn small ghost" ${page<=0?'disabled':''} onclick="window._tblPage['${key}']=${page-1};render()">${t('prev')}</button>
      <span class="muted">${page+1} / ${pages}</span>
      <button class="btn small ghost" ${page>=pages-1?'disabled':''} onclick="window._tblPage['${key}']=${page+1};render()">${t('next')}</button>
    </div>
  </div>` : `<div class="muted" style="margin-top:8px">${total} ${t('records')}</div>`;
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${slice.map(r=>`<tr>${r.map(c=>`<td>${c??''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${pager}`;
}


function modal(title,body,onSave,saveText){
 saveText=saveText||t('save');
 const preview=/معاينة|Vorschau|preview|design/i.test(title);
 WP.Fenster?.before();                                       // an invoice that is not saved is folded under, never overwritten
 $('#modalRoot').innerHTML=`<div class="modal-back"><div class="modal wide">
 <div class="modal-head"><h2>${title}</h2><button class="btn ghost small" id="xmod">✕</button></div>
 ${body}${onSave?`<div class="toolbar" style="margin-top:14px"><button class="btn primary" id="msave">${saveText}</button><button class="btn ghost" id="mcancel">${t('cancelBtn')}</button></div>`:`<div class="toolbar" style="margin-top:14px"><button class="btn ghost" id="mcancel">${t('cancelBtn')}</button></div>`}
 </div></div>`;
 if(typeof scrubUiLang==='function') try{ scrubUiLang($('#modalRoot')); }catch(e){}
 $('#xmod').onclick=closeModal;
 if($('#mcancel')) $('#mcancel').onclick=closeModal;
 if($('#msave')) $('#msave').onclick=()=>{
   if($('#msave').dataset.busy) return;                       // a second tap while a save is running does nothing
   const fail=e=>{ console.error(e); toast((e&&e.message)||'Save'); };
   try{
     const r=onSave && onSave();
     if(r && typeof r.then==='function'){ const b=$('#msave'); if(b){ b.dataset.busy='1'; b.disabled=true; } r.catch(fail).finally(()=>{ if(b && b.isConnected){ delete b.dataset.busy; b.disabled=false; } }); }   // only the button of this modal: a newer modal keeps its own state (review 14.12.2026, H02)
   }catch(e){ fail(e); }
 };
 WP.Fenster?.opened();
}
function closeModal(){$('#modalRoot').innerHTML=''; WP.Fenster?.closed();}
window.goPage=function(p){
  if(!p) return;
  closeMobileMenus();
  session.hist=session.hist||[];
  if(session.page && session.page!==p) session.hist.push(session.page);
  if(session.hist.length>20) session.hist=session.hist.slice(-20);
  session.page=p; render();
};
window.goBack=function(){
  closeMobileMenus();
  session.hist=session.hist||[];
  session.page=session.hist.pop()||'dashboard';
  render();
};

// Mobile sync-diagnosis bugfix (2026-11-12): a bare "pending" badge
// never said WHY, and every device/state looked the same. Reads
// cloud.js's cloudDiagnostics() (one structured snapshot: online/
// link/auth/company/pending/last-error, each its own signal) and shows
// a short, specific line plus a DIRECT action button -- never just "go
// check Settings" -- so a phone, with no hover/tooltip, still gets a
// one-tap path instead of a silent, perpetual wait.
function cloudSyncBannerHtml(){
  if(typeof db==='undefined' || !db.settings || typeof cloudDiagnostics!=='function') return '';
  const d=cloudDiagnostics();
  const detailsBtn=`<button class="btn small" onclick="event.stopPropagation();cloudDiagModal();">${t('cloudDetailsBtn')}</button>`;
  const row=(title,body,actionHtml)=>`<div class="alert"><b>${title}</b>${body?(': '+body):''} ${actionHtml||''} ${detailsBtn}</div>`;
  switch(d.status){
    case 'offline': return row(t('cloudOffline'), '', '');
    // Login-unification (2026-11-13): "not linked"/"auth failed" as
    // separate states are gone -- there is no local account to drift
    // from the cloud anymore, so a session existing at all already means
    // the cloud sign-in succeeded. The one real remaining failure mode is
    // the token going stale mid-session (e.g. a mobile tab backgrounded
    // long enough that its refresh timer got suspended) -- fixed the same
    // way a normal session ever starts: sign out and log back in.
    case 'session-expired': return row(t('cloudSessionExpiredTitle'), t('cloudSessionExpiredBody'), `<button class="btn small primary" onclick="event.stopPropagation();cloudForceRelogin();">${t('cloudRelinkBtn')}</button>`);
    case 'no-company-access': return row(t('cloudNoCompanyAccessTitle'), t('cloudNoCompanyAccessBody'), '');
    case 'network': return row(t('cloudNetworkTitle'), t('cloudNetworkBody'), '');
    case 'data-error': return row(t('cloudDataErrorTitle'), esc((d.lastError&&d.lastError.message)||''), '');
    case 'pending': return row(t('cloudPendingTitle'), String(d.pendingCount), `<button class="btn small primary" onclick="event.stopPropagation();cloudSyncNowBtn(this);">${t('cloudSyncNowBtn')}</button>`);
    default: return '';
  }
}
// Login-unification (2026-11-13): the only self-heal a stale cloud
// session needs now -- there is no separate "link" step to re-run, just
// a fresh, real login (same path as any other login).
async function cloudForceRelogin(){
  try{ await WP.CloudAuth.signOutCloud(); }catch(e){}
  session=null; login();
}
window.cloudForceRelogin=cloudForceRelogin;
// One-tap manual sync -- useful the moment a phone regains connectivity
// and the user doesn't want to wait for the next automatic trigger.
// manual:true so it also retries anything stuck on a company/auth error.
async function cloudSyncNowBtn(btn){
  if(btn){ btn.disabled=true; btn.textContent=t('cloudSyncingNow'); }
  try{ const ok=await syncAllCloud(true); toast(t(ok?'cloudSyncDone':'cloudDataErrorTitle')); render(); }
  catch(e){ console.warn(e); }
}
window.cloudSyncNowBtn=cloudSyncNowBtn;
// Full, plain-language diagnostic panel -- every signal cloudDiagnostics()
// tracks, shown separately (never collapsed into one generic status),
// with no key/token/password ever displayed.
function cloudDiagModal(){
  const d=(typeof cloudDiagnostics==='function')?cloudDiagnostics():{};
  modal(t('cloudDiagTitle'), `
    <div class="okbox"><b>${t('cloudDiagConnection')}:</b> ${d.online?t('cloudOnline'):t('cloudOffline')}</div>
    <div class="okbox"><b>${t('cloudDiagAccount')}:</b> ${d.status==='session-expired'?t('cloudSessionExpiredTitle'):t('cloudStatusOk')}</div>
    <div class="okbox"><b>${t('cloudDiagWorkshop')}:</b> ${esc(d.companyId||'-')}${d.status==='no-company-access'?(' -- '+t('cloudNoCompanyAccessBody')):''}</div>
    <div class="okbox"><b>${t('cloudDiagPending')}:</b> ${d.pendingCount}</div>
    <div class="okbox"><b>${t('cloudDiagLastError')}:</b> ${d.lastError?esc(d.lastError.message)+' ('+esc(d.lastError.at||'')+')':t('cloudDiagNone')}</div>
  `, null, t('closeBtn'));
}
window.cloudDiagModal=cloudDiagModal;
function dashboard(){
 const inv=issuedInvoices(),exp=companyRows('expenses'),rep=openRepairs(),veh=companyRows('vehicles');
 const sales=inv.reduce((a,x)=>a+Number(x.total||0),0),costs=exp.filter(expenseBooked).reduce((a,x)=>a+Number(x.amount||0),0);
 const low=lowStock(), due=maintenanceDue();
 const todayAp=companyRows('appointments').filter(a=>a.date===todayISO());
 const inside=rep.filter(r=>isOpenStatus(r.status));
 const unpaid=inv.filter(x=>x.lifecycle!=='draft' && x.lifecycle!=='void' && WP.Payments.balance(x).openAmount>0);
 const unpaidSum=unpaid.reduce((a,x)=>a+WP.Payments.balance(x).openAmount,0);
 const waitParts=inside.filter(r=>normStatus(r.status)==='wait_parts').length, newToday=rep.filter(r=>r.date===todayISO()).length;
 const kpi=(page,label,value,sub,dark)=>`<button type="button" class="d26-kpi${dark?' dark':''}" onclick="goPage('${page}')"><span class="k-l">${label}</span><span class="k-v">${value}</span><span class="k-s">${sub}</span></button>`;
 $('#content').innerHTML=head(t('todayBoard'))+`
 <div class="d26-kpis">
  ${roleCan('repairs')?kpi('repairs',t('openJobs'),rep.length,newToday+' '+D26('dueToday')):''}
  ${roleCan('repairs')?kpi('repairs',t('carsInShop'),inside.length,waitParts+' '+D26('waitParts')):''}
  ${roleCan('invoices')?kpi('invoices',D26('openInv'),money(unpaidSum),unpaid.length+' '+D26('unpaidN')):''}
  ${roleCan('appointments')?kpi('appointments',t('todayAppts'),todayAp.length,t('openBtn')):''}
  ${roleCan('inventory')?kpi('inventory',t('lowStock'),low.length,t('openBtn')):''}
  ${roleCan('reports')?kpi('invoices',t('sales'),money(sales),session.user.role==='manager'?t('netApprox')+': '+money(sales-costs):t('openBtn'),true):''}
 </div>
 <div class="d26-cols">
  ${roleCan('repairs')?`<section class="d26-panel d26-main">
   <div class="d26-ph"><h2>${D26('jobsToday')}</h2><a href="#" onclick="goPage('repairs');return false">${D26('allJobs')}</a></div>
   ${inside.length?`<div class="d26-scroll"><table class="d26-table"><thead><tr><th>${D26('veh')}</th><th>${D26('cust')}</th><th>${D26('work')}</th><th>${D26('status')}</th></tr></thead><tbody>
   ${inside.map(r=>`<tr class="tap" onclick="openRepair('${r.id}')"><td><strong>${esc(vehicleName(r.vehicleId))}</strong></td><td>${esc((typeof customerOfVehicle==='function'&&customerOfVehicle(r.vehicleId)||{}).name||'–')}</td><td>${esc(dLabel(r.description||r.complaint||''))}${r.tech?`<div class="muted">${esc(dLabel(r.tech))}</div>`:''}</td><td><span class="status ${repairStatusClass(r.status)}">${esc(stLabel(r.status))}</span></td></tr>`).join('')}
   </tbody></table></div>`:`<p class="muted d26-empty">${t('noCarsInShop')}</p>`}
  </section>`:''}
  <div class="d26-side">
   <section class="d26-panel"><h2 class="d26-cap">${D26('quick')}</h2>
    ${roleCan('invoices')?`<button type="button" class="d26-q" onclick="goPage('invoices')">${D26('qInv')}</button>`:''}
    ${roleCan('customers')?`<button type="button" class="d26-q" onclick="goPage('customers')">${D26('qCust')}</button>`:''}
    ${roleCan('vehicles')?`<button type="button" class="d26-q" onclick="goPage('vehicles')">${D26('qVeh')}</button>`:''}
    <button type="button" class="d26-q dark" onclick="openTeiltool('')">${D26('qShop')}</button>
   </section>
   ${roleCan('invoices')?`<section class="d26-panel"><h2 class="d26-cap">${D26('unpaid')}</h2>
    ${unpaid.length?unpaid.slice(0,6).map(x=>`<a href="#" class="d26-inv" onclick="goPage('invoices');return false"><span>${esc(x.number||'')} · ${esc((typeof customerOfVehicle==='function'&&customerOfVehicle(x.vehicleId)||{}).name||'')}</span><strong>${money(WP.Payments.balance(x).openAmount)}</strong></a>`).join(''):`<p class="muted">${D26('noUnpaid')}</p>`}
    ${unpaid.length>6?`<a href="#" onclick="goPage('invoices');return false">${D26('allInv')}</a>`:''}
   </section>`:''}
  </div>
 </div>
 ${low.length&&roleCan('inventory')?`<div class="alert tap" onclick="goPage('inventory')"><b>${t('stockAlert')}:</b> ${low.slice(0,12).map(x=>esc(dLabel(x.name))+' ('+x.qty+')').join(' · ')}${low.length>12?' · +'+(low.length-12):''}</div>`:''}
 ${due.length&&roleCan('vehicles')?`<div class="alert tap" onclick="goPage('vehicles')"><b>${t('maintDue')}:</b> ${due.map(v=>esc(v.plate||v.vin)+' '+Number(v.km)+' km').join(' · ')}</div>`:''}
 ${cloudSyncBannerHtml()}
 ${(roleCan('settings')&&window.WP&&WP.Quality&&WP.Quality.workshopLegalGaps().length)?`<div class="alert tap" onclick="goPage('settings')"><b>${t('legalGaps')}:</b> ${esc(WP.Quality.workshopLegalGaps().join(', '))}</div>`:''}
 ${!roleCan('reports')?'':(()=>{const list=issuedInvoices(); const teile=list.reduce((s,x)=>s+Number(x.parts||0),0); const leist=list.reduce((s,x)=>s+Number(x.labor||0),0); const vat=list.reduce((s,x)=>s+(Number(x.total||0)-Number(x.net||0)),0); const last=db.settings.lastBackup; const stale=!last||(Date.now()-new Date(last).getTime()>86400000);
 return `<div class="card" style="margin-top:12px"><b>${t('vatReport')}</b>
 <div class="grid" style="margin-top:8px">
  <div class="card tap" onclick="goPage('invoices')"><div class="muted">${t('netParts')}</div><div class="metric">${money(teile)}</div></div>
  <div class="card tap" onclick="goPage('invoices')"><div class="muted">${t('netLabor')}</div><div class="metric">${money(leist)}</div></div>
  <div class="card tap" onclick="goPage('invoices')"><div class="muted">${t('vat19')}</div><div class="metric">${money(vat)}</div></div>
 </div></div>`+(stale?`<div class="alert tap" onclick="goPage('settings')">${t('backupWarn')}</div>`:'');
 })()}
 ${!roleCan('appointments')?'':`<div class="card" style="margin-top:12px"><b>${t('todayApptsTitle')}</b>
 ${todayAp.length?todayAp.map(a=>`<div class="today-item tap" onclick="goPage('appointments')"><div>${esc(a.time||'')} · ${esc(vehicleName(a.vehicleId))}<div class="muted">${esc(dLabel(a.note||''))} · ${esc(dLabel(a.tech||''))}</div></div><span class="status info">${esc(stLabel(a.status))}</span></div>`).join(''):`<p class="muted">${t('noApptsToday')}</p>`}
 </div>`}`;
}
function showSearchResults(q){
  const s=globalSearch(q);
  $('#content').innerHTML=head(t('searchResults')+': '+esc(q))+`
  <div class="card"><b>${t('customers')}</b>${s.customers.length?table([t('name'),t('phone'),t('email')],s.customers.map(c=>[esc(c.name),esc(c.phone),esc(c.email)]),'s_c'):'<p class="muted">'+t('noResults')+'</p>'}</div>
  <div class="card" style="margin-top:10px"><b>${t('vehicles')}</b>${s.vehicles.length?table([t('plate'),'VIN',t('make'),t('model'),'km'],s.vehicles.map(v=>[esc(v.plate),esc(v.vin),esc(v.make),esc(v.model),v.km||'-']),'s_v'):'<p class="muted">'+t('noResults')+'</p>'}</div>
  <div class="card" style="margin-top:10px"><b>${t('repairs')}</b>${s.repairs.length?table([t('vehicle'),t('statement'),t('status')],s.repairs.map(r=>[esc(vehicleName(r.vehicleId)),esc(dLabel(r.description)),esc(stLabel(r.status))]),'s_r'):'<p class="muted">'+t('noResults')+'</p>'}</div>
  <div class="card" style="margin-top:10px"><b>${t('inventory')}</b>${s.inventory.length?table(['SKU',t('name'),t('qty')],s.inventory.map(i=>[esc(i.sku),esc(dLabel(i.name)),i.qty]),'s_i'):'<p class="muted">'+t('noResults')+'</p>'}</div>`;
}


function appointments(){
  const rows=companyRows('appointments').slice().sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.time||'').localeCompare(b.time||''));
  $('#content').innerHTML=head(t('appointmentsTitle'))+
  // Fix (audit 2026-11-08): appointments had no print/PDF/share at all.
  listShareBar('appointments')+
  table([t('date'),t('time'),t('vehicle'),t('customer'),t('tech'),t('status'),t('action')],rows.map(a=>[
    esc(a.date),esc(a.time),esc(vehicleName(a.vehicleId)),esc(customerName(a.customerId)),esc(dLabel(a.tech||'-')),esc(stLabel(a.status||'')),
    ((normStatus(a.status)==='converted')?'—':`<button class="btn small primary" onclick="appointmentToRepair('${a.id}')">${t('convertJob')}</button>`)+rowDeleteButton('appointments',a)
  ]),'appointments')+
  `<div class="bottom-action"><button class="btn primary" id="add">${t('newApptBtn')}</button></div>`;
  $('#add').onclick=()=>appointmentModal();
}
function appointmentModal(){
    modal(t('newAppt'),`<div class="form-grid">
      <div class="field"><label>${t('vehicle')}</label><select id="av">${companyRows('vehicles').map(v=>`<option value="${v.id}">${esc(v.plate||v.vin)}</option>`).join('')}</select></div>
      <div class="field"><label>${t('date')}</label><input id="ad" class="latnum" lang="de" value="${todayISO()}" placeholder="2026-09-01"></div>
      <div class="field"><label>${t('time')}</label><input id="at" class="latnum" lang="de" value="09:00" placeholder="09:00"></div>
      <div class="field"><label>${t('tech')}</label><input id="atech" value="${esc(t('mechanic'))}"></div>
      <div class="field span2"><label>${t('note')}</label><input id="an"></div>
    </div>`,()=>{
      const vid=$('#av').value; const v=vehicleOf(vid);
      const clash=companyRows('appointments').some(x=>x.date===$('#ad').value && x.time===$('#at').value && x.tech===$('#atech').value);
      if(clash) return toast(t('clash'));
      db.appointments=db.appointments||[];
      db.appointments.push({id:id('ap'),companyId:session.company.id,vehicleId:vid,customerId:v?.customerId||'',date:$('#ad').value,time:$('#at').value,tech:$('#atech').value,note:$('#an').value,status:'confirmed'});
      upsertAppointmentCloud(db.appointments[db.appointments.length-1]); save(); audit('appointment.create',$('#ad').value+' '+$('#at').value); closeModal(); render();
    });
}

function appointmentToRepair(aid){
  const a=db.appointments.find(x=>x.id===aid);
  if(!a) return toast(t('apptMissing'));
  if(normStatus(a.status)==='converted' && a.repairId){ session.repairId=a.repairId; session.page='repairs'; return render(); }
  const r={id:id('r'),companyId:session.company.id,vehicleId:a.vehicleId,complaint:a.note||t('shopAppt'),description:a.note||'',jobs:[],parts:[],photos:[],tech:a.tech||'',hours:1,status:'intake',km:'',fuel:'half',date:a.date||todayISO()};
  db.repairs.push(r); upsertRepairCloud(r);
  a.status='converted'; a.repairId=r.id; upsertAppointmentCloud(a);
  save(); audit('appointment.to_repair', a.date||''); session.repairId=r.id; session.page='repairs'; render(); toast(t('jobOpened'));
}
window.appointmentToRepair=appointmentToRepair;
function estimates(){
 const rows=companyRows('estimates'), ar=db.settings.uiLang==='ar';
 $('#content').innerHTML=head(t('estimates'),`<div class="toolbar"><button class="btn ok" id="scanEst">📷 ${t('scanSchein')}</button><button class="btn primary" id="add">${t('createQuote')}</button></div>`)+
 // Fix (audit 2026-11-08): this used to pass the invoices type here, so
 // the print/PDF/share buttons exported the unrelated invoices list, not
 // this estimates list.
 listShareBar('estimates')+
 // Owner 23.12.2026: an estimate is written and printed like an invoice, only under its own name.
 table([ar?'الرقم':'Nummer',t('date'),t('customer'),t('vehicle'),t('partsCol'),t('laborCol'),t('total'),t('action')],rows.slice().reverse().map(x=>['<span class="nw">'+esc(x.number||'—')+'</span>'+(x.copyOf?' <span class="badge" title="'+esc(x.copyOf)+'">'+(ar?'نسخة هالجهاز':'Kopie dieses Geräts')+'</span>':''),esc(deDate(x.date)),'<span class="nw">'+esc(x.customerId?customerName(x.customerId):'—')+'</span>','<span class="nw">'+esc(vehicleName(x.vehicleId))+'</span>',money(x.parts),money(x.labor),money(x.total),
  `<div class="row-acts"><button class="btn small primary" data-est="${esc(x.id)}" onclick="previewEstimate(this.dataset.est)">${t('preview')}</button>
   ${canEdit()?`<button class="btn small" data-est="${esc(x.id)}" onclick="editEstimate(this.dataset.est)">${t('edit')}</button>
   <button class="btn small ok" data-est="${esc(x.id)}" onclick="estimateToInvoice(this.dataset.est)">${t('toInvoice')}</button>
   <button class="btn small bad" data-est="${esc(x.id)}" onclick="deleteEstimate(this.dataset.est)">${t('deleteBtn')}</button>`:''}</div>`]), 'estimates');
 $('#add').onclick=()=>invoiceDesigner('estimate');
 if($('#scanEst')) $('#scanEst').onclick=()=>scanScheinStartRepair('estimate');
}
function invoices(){
 const filter=session.customerFilter||'';
 const payFilter=session.invoiceFilter||'';
 let rows=companyRows('invoices').filter(x=>!(x.lifecycle==='void'&&!x.number));   // discarded drafts without number
 if(filter) rows=rows.filter(x=>x.customerId===filter || (vehicleOf(x.vehicleId)||{}).customerId===filter);
 if(payFilter==='unpaid') rows=rows.filter(x=>x.lifecycle!=='draft' && x.lifecycle!=='void' && WP.Payments.balance(x).openAmount>0);
 const cust=filter && db.customers.find(c=>c.id===filter);
 const title=payFilter==='unpaid' ? (t('unpaidInvoices')||t('invoices')) : (cust?(t('invoicesOf')+' · '+(cust.companyName||cust.name)): t('invoices'));
 const ro=!canEdit();   // accountant: reads, prints and exports; issues or cancels nothing
 $('#content').innerHTML=head(title,ro?`<div class="toolbar">${filter||payFilter?`<button class="btn" id="clrCust">${t('allInvoices')}</button>`:''}${WP.OldInvoices?.button(filter?{customerId:filter}:{})||''}</div>`:`<div class="toolbar"><button class="btn ok" id="scanInv">📷 ${t('scanSchein')}</button><button class="btn primary" id="inv">${t('createInvoice')}</button><button class="btn" id="bar">${t('cashSale')}</button>${filter||payFilter?`<button class="btn" id="clrCust">${t('allInvoices')}</button>`:''}${WP.OldInvoices?.button(filter?{customerId:filter}:{})||''}</div>`)+
 listShareBar('invoices')+
 table([t('invoiceNo'),t('type'),t('vehicle'),t('total'),db.settings.uiLang==='ar'?'المتبقي':'Offen',t('payment'),t('design')],rows.map(x=>[
  esc(x.number||(x.lifecycle==='draft'?'—':x.id))+(x.lifecycle==='draft'?' <span class="badge bad">'+(db.settings.uiLang==='ar'?'مسودة':'ENTWURF')+'</span>':'')+(x.lifecycle==='void'?' <span class="badge">'+(db.settings.uiLang==='ar'?'ملغاة':'VERWORFEN')+'</span>':'')+(x.status==='storno'?' · STORNO'+(x.stornoBy?' ('+esc(x.stornoBy)+')':''):'')+(x.stornoOfNumber?' → '+esc(x.stornoOfNumber):'')+(x.replacedBy?' · ersetzt durch '+esc(x.replacedBy):'')+(x.replacesNumber?' · ersetzt '+esc(x.replacesNumber):''), esc(x.type||''), esc(vehicleName(x.vehicleId))||'—', money(x.total), x.number?money(WP.Payments.balance(x).openAmount):'—', esc(payLabel(x.payment||'-')),
  `<div class="row-acts"><button class="btn small primary" onclick="previewInvoice('${x.id}')">${t('preview')}</button>
   ${x.number && !x.stornoOf && x.type!=='Stornorechnung' && !['draft','void'].includes(x.lifecycle)?`<button class="btn small" data-invoice="${esc(x.id)}" onclick="paymentModal(this.dataset.invoice)">${db.settings.uiLang==='ar'?'الدفعات':'Zahlungen'}</button>`:''}
   ${!ro&&x.lifecycle==='draft'?`<button class="btn small primary" onclick="openDraft('${x.id}')">${db.settings.uiLang==='ar'?'إكمال وحفظ':'Fertigstellen'}</button><button class="btn small bad" onclick="discardDraft('${x.id}')">${db.settings.uiLang==='ar'?'إلغاء':'Verwerfen'}</button>`:''}
   ${ro||(window.WP&&WP.InvoiceLifecycle&&!WP.InvoiceLifecycle.canCancel(x))?'':`<button class="btn small" onclick="editInvoice('${x.id}')">${t('stornoNew')}</button>
   <button class="btn small bad" onclick="deleteInvoice('${x.id}')">Storno</button>`}
   <button class="btn small" onclick="exportPrint('invoices','${x.id}')">${t('print')}</button>
   <button class="btn small" onclick="exportPDF('invoices','${x.id}')">${t('pdf')}</button></div>`
 ]), 'invoices')+
 (ro?'':`<div class="bottom-action"><button class="btn primary" id="inv2">${t('createInvoice')}</button></div>`);
 if($('#inv')) $('#inv').onclick=()=>invoiceDesigner('invoice', session.customerFilter||'');
 if($('#inv2')) $('#inv2').onclick=()=>invoiceDesigner('invoice', session.customerFilter||'');
 if($('#scanInv')) $('#scanInv').onclick=()=>scanScheinStartRepair('invoice');
 if($('#bar')) $('#bar').onclick=()=>invoiceDesigner('bar', session.customerFilter||'');
 if($('#clrCust')) $('#clrCust').onclick=()=>{session.customerFilter=''; session.invoiceFilter=''; invoices();};
}
function paymentModal(iid){
 const inv=rowById('invoices',iid);
 if(!inv || !roleCan('invoices')) return;
 const P=WP.Payments, balance=P.balance(inv), records=P.history(inv);
 const L=(de,ar)=>db.settings.uiLang==='ar'?ar:de;
 const label=L('Zahlungen','الدفعات');
 const cash=roleCan('cashbook') && window.cashStatus?.().enabled;
 const edit=canEdit() && (balance.openAmount>0 || balance.paidAmount>0);
 const methods=[['bank',t('payBank')],['card',t('payCard')]];
 if(cash){
   const book=window.cashBook();
   const label=book?.info ? ' · '+book.info.name+' / '+book.info.serial : '';
   methods.push(['cash',t('payCash')+label]);
 } else methods.push(['cash',t('payCash')+' – '+L('noch nicht freigeschaltet (TSE)','غير مفعّل بعد (TSE)'),true]);   // listed, greyed out, until the register and TSE are active
 const method=methods.some(m=>m[0]===inv.payment && !m[2])?inv.payment:'';   // a disabled method is not preselected and no other one takes its place (review 14.12.2026, H01)
 const history=records.map(p=>[esc(p.date),esc(payLabel(p.method)),money(p.amount),esc(p.note||'')]);
 const review=[...records.filter(p=>p.conflict),...(inv.paymentReview||[])];
 const summary=(review.length?'<p role="alert">Zahlungskonflikt prüfen · '+review.map(p=>esc(p.date)+' '+money(p.amount)+' '+esc(p.method)).join(' / ')+'</p>':'')+`<p>${t('paid')} · ${money(balance.paidAmount)} &nbsp; ${L('Offen','المتبقي')} · ${money(balance.openAmount)}</p>`+
   (records.length?table([t('date'),t('payment'),L('Betrag','المبلغ'),L('Notiz','ملاحظة')],history):'');
 if(!edit) return modal(label,summary);
 modal(label+' · '+esc(inv.number),summary+`<div class="form-grid">
   <div class="field"><label>${L('Buchung','الحركة')}</label><select id="pmKind">
   ${balance.openAmount>0?`<option value="1">${L('Zahlung','دفعة')}</option>`:''}
   ${balance.paidAmount>0?`<option value="-1">${L('Erstattung','استرداد')}</option>`:''}</select></div>
   <div class="field"><label>${L('Betrag EUR','المبلغ باليورو')}</label><input id="pmAmount" inputmode="decimal" value="${balance.openAmount||balance.paidAmount}"></div>
   <div class="field"><label>${t('date')}</label><input id="pmDate" type="date" max="${P.today()}" value="${P.today()}"></div>
   <div class="field"><label>${t('payment')}</label><select id="pmMethod"><option value="" disabled ${method?'':'selected'}>—</option>${methods.map(([key,text,off])=>`<option value="${key}" ${off?'disabled':''} ${key===method&&!off?'selected':''}>${esc(text)}</option>`).join('')}</select></div>
   <div class="field full"><label>${L('Notiz','ملاحظة')}</label><input id="pmNote" maxlength="500"></div>
   ${cash?'':`<p class="hint">${L('Barbuchungen erfordern eine aktive TSE.','الدفع النقدي يتطلب TSE مفعّلاً.')}</p>`}
 </div>`,async ()=>{
   const amount=WP.Cash.parseAmount($('#pmAmount').value);
   if(!amount.ok || !amount.cents) return toast(L('Betrag prüfen','تحقق من المبلغ'));
   const method=$('#pmMethod').value;
   const updated=await P.record(inv,{amount:amount.value*Number($('#pmKind').value),date:$('#pmDate').value,method,note:$('#pmNote').value});
   audit('invoice.payment',updated.number);
   const saved=await save(true);
   closeModal(); render();
   if(!saved || session?.company?.id!==updated.companyId) return;
   if(updated.paymentLedger){
     if(method==='cash' && WP.Fiscal){
       const entry=window.cashBook()?.entries.slice().reverse().find(e=>e.operationId && e.invoiceId===updated.cloudId &&
         updated.payments.some(p=>p.operationId===e.operationId));
       if(entry) WP.Fiscal.print(entry);
     }
     return;
   }
   if(method==='cash') window.cashPushCloud();
   await upsertInvoiceCloud(updated);
 });
 $('#pmKind').onchange=()=>{ $('#pmAmount').value=$('#pmKind').value==='1'?balance.openAmount:balance.paidAmount; };
}
function invoiceForCustomer(cid){ invoiceDesigner('invoice', cid); }
function invoicesForCustomer(cid){ session.customerFilter=cid; session.page='invoices'; render(); }
function editInvoice(iid){
  const inv=db.invoices.find(x=>x.id===iid);
  if(!inv) return toast(t('invMissing'));
  const L=window.WP&&WP.InvoiceLifecycle;
  // An issued invoice is never overwritten (see js/invoice-lifecycle.js).
  // "Edit" on it means: cancel it with a cancellation document of its own
  // and open a NEW invoice with the same items.
  if(L && L.isIssued(inv)){
    if(!canEdit()) return;
    if(!L.canCancel(inv)) return toast(t('invLocked'));
    return askConfirm(
      t('stornoNew')+'  '+(inv.number||''),
      t('stornoNewHint'),
      async ()=>{
        const res=await stornoInvoice(iid), doc=res.doc;
        if(!doc){ render(); return toast(stornoError(res.error)); }
        render();
        toast(t('stornoDone')+'\n'+doc.number);
        invoiceDesigner(inv.type==='Barverkauf'?'bar':'invoice', inv.customerId||'', null, inv.vehicleId||'', inv);
      }
    );
  }
  invoiceDesigner(inv.type==='Barverkauf'?'bar':'invoice', inv.customerId||'', inv);
}
function stornoError(code){
  const ar=db.settings&&db.settings.uiLang==='ar';
  if(code==='OFFLINE') return ar?'لا يوجد اتصال بالخادم: لم يُنفَّذ الإلغاء ولم يتغيّر شيء. حاول مرة أخرى عند عودة الاتصال.':'Keine Verbindung zum Server: Die Stornierung wurde nicht ausgeführt, nichts wurde geändert. Bitte erneut versuchen.';
  if(code==='ALREADY') return ar?'هذه الفاتورة أُلغيت مسبقاً من جهاز آخر. حدّث الصفحة.':'Diese Rechnung wurde bereits von einem anderen Gerät storniert. Bitte aktualisieren.';
  if(code==='BUSY') return ar?'الإلغاء قيد التنفيذ…':'Stornierung läuft bereits …';
  if(code==='DENIED') return ar?'لا صلاحية للإلغاء.':'Keine Berechtigung zum Stornieren.';
  return t('stornoNotPossible');
}
function deleteInvoice(iid){
  if(!canEdit()) return;
  const inv=db.invoices.find(x=>x.id===iid);
  if(!inv) return;
  const L=window.WP&&WP.InvoiceLifecycle;
  if(L && !L.canCancel(inv)) return toast(t('stornoNotPossible'));
  askConfirm(
    (t('confirmDelInv')||'Storno')+'  '+ (inv.number||''),
    t('stornoHint')||'',
    async ()=>{
      const res=await stornoInvoice(iid), doc=res.doc;
      render();
      if(!doc) return toast(stornoError(res.error));
      toast(t('stornoDone')+'\n'+doc.number+' → '+(inv.number||''));
      // A cancelled invoice that was paid still holds the money: open the payments dialog so the refund is booked
      // (cash through the signed cash book) instead of being forgotten.
      const now=db.invoices.find(x=>x.id===iid);
      if(now && WP.Payments.balance(now).paidAmount>0 && roleCan('invoices')){
        toast(db.settings.uiLang==='ar'?'الفاتورة كانت مدفوعة. سجّل استرداد المبلغ الآن.':'Die Rechnung war bezahlt. Bitte jetzt die Erstattung buchen.');
        paymentModal(iid);
      }
    }
  );
}
function financeModal(type, vehicleId='', customerId=''){
 if(type==='estimate' && typeof invoiceDesigner==='function') return invoiceDesigner('estimate', customerId, null, vehicleId);
 const title=type==='estimate'?t('estimates'):type==='bar'?t('cashSale'):t('newInv');
 modal(title,`<div class="form-grid">
 <div class="field"><label>${t('vehicle')}</label><select id="fv"><option value="">${t('noCar')}</option>${companyRows('vehicles').map(v=>`<option value="${v.id}" ${v.id===vehicleId?'selected':''}>${esc(v.plate||v.vin)} · ${esc(v.make)} ${esc(v.model)}</option>`).join('')}</select></div>
 <div class="field"><label>${t('partsEuro')}</label><input id="fp" class="latnum" inputmode="decimal" lang="de" step=".01" value="0"></div>
 <div class="field"><label>${t('laborEuro')}</label><input id="fl" class="latnum" inputmode="decimal" lang="de" step=".01" value="0"></div>
 <div class="field"><label>${t('discEuro')}</label><input id="fd" class="latnum" inputmode="decimal" lang="de" step=".01" value="0"></div>
 <div class="field"><label>${t('taxPct2')}</label><input id="ft" class="latnum" inputmode="decimal" lang="de" step=".01" value="19"></div>
 ${type==='estimate'?`<div class="field"><label>${t('quoteFee2')}</label><input id="ff" class="latnum" inputmode="decimal" lang="de" step=".01" value="0"></div>`:`<div class="field"><label>${t('payMethod')}</label><select id="pay"><option value="open">${t('payOpen')}</option><option value="cash">${t('payCash')}</option><option value="card">${t('payCard')}</option><option value="bank">${t('payBank')}</option></select></div>`}
 </div>`,async()=>{
  // 100,50 as typed in Germany: the plain + read it as nothing, the estimate lost its parts (review 23.12.2026).
  const parts=latNum($('#fp').value),labor=latNum($('#fl').value),discount=latNum($('#fd').value),tax=latNum($('#ft').value),net=Math.max(0,Math.round((parts+labor-discount)*100)/100),total=Math.round(net*(100+tax))/100;
  const obj={id:id(type[0]),companyId:session.company.id,vehicleId:$('#fv').value,parts,labor,discount,tax,net,total,date:new Date().toISOString()};
  if(type==='estimate'){obj.fee=latNum($('#ff').value);db.estimates.push(obj);audit('estimate.create',money(total))}
  else{
    obj.type=type==='bar'?'Barverkauf':'Rechnung';
    obj.payment=payCode($('#pay').value);
    obj.paid=obj.payment==='card';
    obj.number=await reserveInvoiceNumber(obj);
    obj.lines=[{name:'Teile',qty:1,price:parts,kind:'parts'},{name:'Arbeitswert',qty:1,price:labor,kind:'labor'}];
    if(!obj.number){
      obj.lifecycle='draft'; obj.draftAt=obj.date; obj.paid=false;
      db.invoices.push(obj); save(); closeModal(); render(); toast('Als Entwurf ohne Nummer gespeichert.'); return;
    }
    WP.Payments.initialize(obj);
    db.invoices.push(obj);
    upsertInvoiceCloud(obj);
    if(obj.payment==='cash') toast('Barzahlung separat unter Zahlungen buchen.');
    db.journal.push({id:id('j'),companyId:session.company.id,date:todayISO(),account:t('sales'),debit:0,credit:total,note:obj.number});
    audit('invoice.create',obj.number);
  }
  save();closeModal();render();
 });
}

function rowDeleteButton(table,row){
  if(!canEdit() || !cloudTableAllowed(table)) return '';
  return `<button type="button" class="btn small bad" data-row="${esc(row.id)}" onclick="event.stopPropagation();confirmRowDelete('${table}',this.dataset.row)">${t('deleteBtn')}</button>`;
}
function confirmRowDelete(table,id){
  const cid=session.company.id;
  const row=companyRows(table).find(x=>String(x.id)===String(id));
  if(!row || !deletableTables.has(table) || !canEdit() || !cloudTableAllowed(table)) return;
  const label=row.plate || row.vin || row.name || row.complaint || row.description || [row.date,row.time].filter(Boolean).join(' ');
  askConfirm(t('deleteBtn')+' · '+t(table),label||id,()=>{
    if(session?.company?.id!==cid || !canEdit() || !db[table].includes(row)) return;
    deleteCloudRow(table,row);
    audit(table+'.delete',id); render(); toast(t('deleted'));
  });
}
function inventory(){
 const L=(de,ar)=>db.settings.uiLang==='ar'?ar:de;
 const low=lowStock(), f=(window._stock=window._stock||{q:'',low:false});
 $('#content').innerHTML=head(t('inventoryTitle'),`<button class="btn primary" id="add">${t('newPart')}</button>`)+
 listShareBar('inventory')+
 (low.length?`<div class="alert"><b>${t('underMin')}:</b> ${low.slice(0,12).map(x=>esc(dLabel(x.name))+' ('+x.qty+' / '+t('limit')+' '+ minStock(x)+')').join(' · ')}${low.length>12?' · +'+(low.length-12):''}</div>`:'')+
 `<div class="toolbar"><input class="searchbox" id="stQ" value="${esc(f.q)}" placeholder="${esc(L('Nummer, Name, EAN, Hersteller, Lagerplatz','رقم، اسم، EAN، شركة، مكان الرف'))}"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="stLow" style="width:auto;min-height:0" ${f.low?'checked':''}>${L('Nur knapper Bestand','القليل بس')} (${low.length})</label></div><div id="stList"></div>`;
 const draw=()=>{ $('#stList').innerHTML=stockTable(f); };
 // A barcode scanner types the number and presses Enter: exactly one hit is opened.
 $('#stQ').oninput=()=>{ f.q=$('#stQ').value; (window._tblPage=window._tblPage||{}).inventory=0; draw(); };
 $('#stQ').onkeydown=e=>{ if(e.key!=='Enter') return; const hit=stockHits(f); if(hit.length===1 && canEdit()) partModal(hit[0]); };
 $('#stLow').onchange=()=>{ f.low=$('#stLow').checked; (window._tblPage=window._tblPage||{}).inventory=0; draw(); };
 $('#add').onclick=()=>partModal();
 draw();
}
function stockHits(f){
 // "Ölfilter A-12": every word must be found somewhere in the article.
 const words=String(f.q||'').toLowerCase().split(/\s+/).filter(Boolean);
 return companyRows('inventory').filter(x=>(!f.low||isLowStock(x)) && (!words.length || (h=>words.every(w=>h.includes(w)))([x.sku,x.name,dLabel(x.name),x.ean,x.maker,x.loc].join(' ').toLowerCase())));
}
function stockTable(f){
 const L=(de,ar)=>db.settings.uiLang==='ar'?ar:de, rows=stockHits(f);
 return table([t('skuCol'),t('colDesc')||'Bezeichnung',L('Lagerplatz','مكان الرف'),t('qty'),t('minQty'),t('buy'),t('sell'),t('status'),t('action')],rows.map(x=>{
   const more=[x.maker,x.ean?'EAN '+x.ean:''].filter(Boolean).map(esc).join(' · ');
   return [esc(x.sku),esc(dLabel(x.name))+(more?`<div class="muted">${more}</div>`:''),`<bdi dir="ltr"><b>${esc(x.loc||'–')}</b></bdi>`,x.qty,minStock(x),money(x.buy),money(x.sell), isLowStock(x)?`<span class="status warn">${t('shortStock')}</span>`:`<span class="status ok">${t('inStock')}</span>`,
    (canEdit()||session.user.role==='warehouse'?`<button class="btn small" data-part="${esc(x.id)}" onclick="partModal(companyRows('inventory').find(x=>x.id===this.dataset.part))">${t('edit')}</button>`:'')+rowDeleteButton('inventory',x)];
 }), 'inventory');
}
function partModal(existing){
 const L=(de,ar)=>db.settings.uiLang==='ar'?ar:de, x=existing&&existing.id?existing:null, v=x||{};
 const f=(k,l,num,more='')=>`<div class="field"><label for="pt_${k}">${l}</label><input id="pt_${k}" value="${esc(v[k]===undefined||v[k]===null?'':num?String(v[k]).replace('.',','):v[k])}" ${num?'class="latnum" lang="de" inputmode="decimal"':''} ${more}></div>`;
 const known=k=>[...new Set(companyRows('inventory').map(r=>String(r[k]||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de',{numeric:true})).slice(0,500).map(r=>`<option value="${esc(r)}">`).join('');
 modal(x?t('edit')+' · '+esc(x.sku||x.name):t('newPart'),`<div class="form-grid">${f('sku',t('skuCol'))}${f('name',t('colDesc')||'Bezeichnung')}${f('maker',L('Hersteller','الشركة الصانعة'),0,'list="ptMakers"')}${f('ean','EAN / Barcode',0,'dir="ltr" inputmode="numeric"')}
  ${f('loc',L('Lagerplatz (Lager / Regal)','المكان (المستودع / الرف)'),0,'list="ptLocs" placeholder="A / 12"')}${f('qty',t('qty'),1)}${f('minQty',t('minQty'),1)}${f('buy',t('buy'),1)}${f('sell',t('sell'),1)}<datalist id="ptMakers">${known('maker')}</datalist><datalist id="ptLocs">${known('loc')}</datalist></div>`,()=>{
  const text=k=>$('#pt_'+k).value.trim(), n=k=>{ const s=text(k); return s===''?null:Number(latNum(s)); };
  const o={sku:text('sku'),name:text('name'),maker:text('maker'),ean:text('ean').replace(/\s/g,''),loc:text('loc')};
  if(!o.name) return toast(L('Bezeichnung fehlt','ناقص الاسم'));
  for(const k of ['qty','minQty','buy','sell']){ const z=n(k); if(z!==null && !(Number.isFinite(z)&&z>=0)) return toast(L('Zahl prüfen','راجع الرقم')+': '+text(k)); o[k]=z===null?(k==='minQty'?3:0):z; }
  if(o.sku && companyRows('inventory').some(r=>r!==x && String(r.sku||'').toUpperCase()===o.sku.toUpperCase())) return toast(L('Diese Artikelnummer gibt es schon','رقم القطعة موجود من قبل'));
  const row=x?companyRows('inventory').find(r=>r.id===x.id):{id:id('i'),companyId:session.company.id};
  if(!row) return toast(t('deleted'));
  Object.assign(row,o,{updatedAt:new Date().toISOString()});
  if(!x) db.inventory.push(row);
  closeModal(); save(); upsertInventoryCloud(row); audit(x?'inventory.update':'inventory.create',row.name); render();
 });
 WP.Fenster?.how?.('partModal',[x?{id:x.id}:null]);
}
function employees(){
 if(window.WP&&WP.Team) return WP.Team.page();   // cloud list and working hours (js/team.js)
 const rows=companyRows('employees');
 $('#content').innerHTML=head(t('employeesTitle'),`<button class="btn primary" id="add">${t('newEmployee')}</button>`)+
 ((window.WP&&WP.Staff)?WP.Staff.panel():'')+
 table([t('name'),t('roleJob'),t('phone'),t('salary')],rows.map(x=>[esc(x.name),esc(x.role),esc(x.phone||'-'),money(x.salary)]));
 $('#add').onclick=()=>simpleModal(t('newEmployee'),[['name',t('name')],['role',t('roleJob')],['phone',t('phone')],['salary',t('salary'),'number']],o=>{o.companyId=session.company.id;o.id=id('e');db.employees.push(o);save();audit('employee.create',o.name);render()});
}
function journal(){
 const rows=companyRows('journal');
 $('#content').innerHTML=head(t('journalTitle'),`<button class="btn primary" id="add">${t('newEntry')}</button>`)+
 table([t('date'),t('account'),t('debit'),t('credit'),t('statement')],rows.map(x=>[esc(x.date),esc(x.account),money(x.debit),money(x.credit),esc(x.note)]));
 $('#add').onclick=()=>journalModal();
}
function journalModal(){ simpleModal(t('newEntry'),[['date',t('date'),'date'],['account',t('account')],['debit',t('debit'),'number'],['credit',t('credit'),'number'],['note',t('statement')]],o=>{o.companyId=session.company.id;o.id=id('j');db.journal.push(o);save();audit('journal.create',o.account);render()}); }
function reports(){
 const inv=issuedInvoices(),exp=companyRows('expenses'),pur=companyRows('purchases').filter(purchaseBooked);
 const sales=inv.reduce((a,x)=>a+Number(x.total||0),0);
 const purCost=pur.reduce((a,x)=>a+Number(x.total_amount||(x.qty||0)*(x.price||0)||0),0);
 // The same rule as the tax book: a cash expense that the till has not signed yet is not booked (review 23.12.2026).
 const pendingExp=exp.filter(x=>x.cashPending), pendingSum=pendingExp.reduce((a,x)=>a+Number(x.amount||0),0);
 const costs=exp.filter(expenseBooked).reduce((a,x)=>a+Number(x.amount||0),0)+purCost;
 const unpaid=inv.filter(x=>x.lifecycle!=='draft' && x.lifecycle!=='void' && WP.Payments.balance(x).openAmount>0);
 const hours=companyRows('repairs').reduce((a,x)=>a+Number(x.hours||0),0);
 const topParts={};
 companyRows('repairs').forEach(r=>(r.parts||[]).forEach(p=>{topParts[p.name]=(topParts[p.name]||0)+Number(p.qty||0)}));
 const top=Object.entries(topParts).sort((a,b)=>b[1]-a[1]).slice(0,5);
 $('#content').innerHTML=head(t('reportsTitle'))+`<div class="grid">
 <div class="card tap" onclick="session.invoiceFilter='';goPage('invoices')"><div class="muted">${t('sales')}</div><div class="metric">${money(sales)}</div><div class="hint">${t('openBtn')}</div></div>
 <div class="card tap" onclick="goPage('expenses')"><div class="muted">${t('costsPurch')}</div><div class="metric">${money(costs)}</div><div class="hint">${pendingExp.length?esc((db.settings.uiLang==='ar'?'غير مسجّل بالصندوق بعد: ':'Noch nicht in der Kasse gebucht: ')+pendingExp.length+' · '+money(pendingSum)):t('openBtn')}</div></div>
 <div class="card tap" onclick="goPage('journal')"><div class="muted">${t('approxDiff')}</div><div class="metric">${money(sales-costs)}</div><div class="hint">${t('openBtn')}</div></div>
 <div class="card tap" onclick="session.invoiceFilter='unpaid';goPage('invoices')"><div class="muted">${t('unpaidInvoices')}</div><div class="metric">${unpaid.length}</div><div class="hint">${t('openBtn')}</div></div>
 <div class="card tap" onclick="goPage('repairs')"><div class="muted">${t('hoursLogged')}</div><div class="metric">${hours}</div><div class="hint">${t('openBtn')}</div></div>
 <div class="card tap" onclick="goPage('repairs')"><div class="muted">${t('openJobs')}</div><div class="metric">${openRepairs().length}</div><div class="hint">${t('openBtn')}</div></div>
 </div>
 <div class="card tap" style="margin-top:12px" onclick="goPage('inventory')"><b>${t('topParts')}</b>
 ${top.length?table([t('parts'),t('qty')],top.map(([n,q])=>[esc(dLabel(n)),q]),'top_parts'):`<p class="muted">${t('noData')}</p>`}
 </div>
 <div class="card" style="margin-top:12px"><b>${t('customerDebts')}</b>
 ${unpaid.length?table([t('invoiceNo'),t('vehicle'),t('total')],unpaid.map(x=>[`<button class="btn small" onclick="previewInvoice('${x.id}')">${esc(x.number||x.id)}</button>`,esc(vehicleName(x.vehicleId)),money(WP.Payments.balance(x).openAmount)]),'unpaid'):`<p class="muted">${t('noDebts')}</p>`}
 </div>`;
}
function integrations(){
 const cars=companyRows('vehicles');
 $('#content').innerHTML=head(t('integrationsTitle'))+`<div class="grid">
 <div class="card"><b>PartsLink24</b><p class="muted">${t('plHint')}</p>
  <select id="plCar">${cars.map(v=>`<option value="${v.id}">${esc(v.plate||'')} · ${esc(v.vin||'')}</option>`).join('')}</select>
  <button class="btn primary" style="margin-top:8px" id="plOpen">${t('plOpen')}</button>
 </div>
 <div class="card"><b>${t('waTitle')}</b><p class="muted">${t('waHint')}</p></div>
 <div class="card"><b>TSE / Kasse</b><p class="muted">${t('tseHint')}</p></div>
 ${isDev()?`<div class="card"><b>OpenAI / Schlüssel-Server</b>
  <p class="muted">Der Schlüssel liegt auf dem Supabase-Server (Funktion schein-ocr). Das Handy schickt nur das Bild, nicht den Schlüssel. Notfall-Schlüssel nur für den Entwickler:</p>
  <div class="field"><label>Notfall-Schlüssel (Gerät)</label><input id="oaKey" type="text" name="oa-notfall-key" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-pw-eye style="-webkit-text-security:disc" value="" placeholder="sk-… nur falls Server fehlt"></div>
  <p class="hint" id="oaState">${(function(){ const k=typeof readOpenAI==='function'?readOpenAI():(db.settings.openaiKey||''); return k?('Gerät · …'+k.slice(-4)):'Server zuerst — Gerät leer'; })()}</p>
  <button type="button" class="btn primary full" id="oaSave">Notfall-Schlüssel speichern</button>
  <button type="button" class="btn ghost full" id="oaDel" style="margin-top:6px">Notfall-Schlüssel vom Gerät löschen</button>
  <p class="hint">Der gespeicherte Schlüssel wird hier nicht angezeigt und beim Abmelden vom Gerät gelöscht.</p>
 </div>`:''}
 ${isDev()?`<div class="card"><b>Autosiastik Fahrzeugschein-Scanner</b>
  <p class="muted">Primäre Dokumenten-Erkennung für Fahrzeugschein-Scans (<a href="https://api.fahrzeugschein-scanner.de/redoc" target="_blank" rel="noopener">api.fahrzeugschein-scanner.de</a>). Der Zugangsschlüssel liegt ausschließlich als Supabase-Secret <code>AUTOSIASTIK_ACCESS_KEY</code> auf dem Server (Funktion <code>autosiastik-scan</code>) — er wird nie im Browser, im Code oder in Git gespeichert. Kein Schlüsselfeld hier, bewusst.</p>
  <p class="hint">Ohne konfigurierten Server-Schlüssel wird automatisch mit der bisherigen OpenAI-Erkennung weitergearbeitet (Fallback). KBA-Anreicherung (<code>get_kba_data</code>) bleibt deaktiviert, solange sie nicht ausdrücklich über das Secret <code>AUTOSIASTIK_ALLOW_KBA=true</code> freigegeben ist.</p>
 </div>`:`<div class="card"><b>Fahrzeugschein-Scanner</b><p class="muted">${db.settings.uiLang==='ar'?'صوّر ورقة السيارة، والبرنامج بيقرأ بيانات الزبون والسيارة. ما بدها إعداد.':'Fahrzeugschein fotografieren, das Programm liest Kunde und Fahrzeug aus. Keine Einrichtung nötig.'}</p></div>`}
 <div class="card"><b>Matthies Katy</b>
  <p class="muted">${t('katyHintInt')}</p>
  <div class="field"><label>Vincario API Key</label><input id="vinKey" value="${esc(db.settings.vincarioKey||'')}"></div>
  <div class="field"><label>Vincario Secret</label><input id="vinSec" value="${esc(db.settings.vincarioSecret||'')}" type="password"></div>
  <div class="field"><label>${t('katyUser')}</label><input id="katyU" value="${esc(db.settings.katyUser||'')}"></div>
  <div class="field"><label>${t('katyPass')}</label><input id="katyP" type="password" value="${esc(db.settings.katyPass||'')}"></div>
  <div class="toolbar"><button type="button" class="btn primary" id="katySave">${t('saveLogin')}</button>
  <button type="button" class="btn" id="katyGo">${t('openKaty')}</button>
  <button type="button" class="btn" id="teiltoolGo">🛒 Teiltool24</button>
  <button type="button" class="btn" id="ttCustomer">${t('ttCustBtn')}</button></div>
  <p class="hint" id="ttCustomerOut">${(typeof workshop==='function'&&workshop().teiltoolCustomerId)||db.settings.teiltoolCustomerId?t('ttCustOld'):t('ttCustHint')}</p>
  <p class="hint">${t('henryImportHint')}</p>
  <input id="henryFile" type="file" accept=".csv,.txt,.tsv" class="hidden">
  <button type="button" class="btn" id="henryPick">${t('pickFile')}</button>
  ${waBtn("#henryFile")}
 </div>
 </div>`;
 const btn=$('#plOpen');
 if(btn) btn.onclick=()=>openPartsLink($('#plCar').value);
 function persistIntegrations(){
   try{
     db.settings=db.settings||{};
     if($('#oaKey')){
       const typed=$('#oaKey').value.trim();
       // Owner 21.12.2026: the browser filled a saved password into this field. Only a real OpenAI key is kept.
       if(typed && /^sk-[A-Za-z0-9_-]{20,}$/.test(typed)) writeOpenAI(typed);
       else { if(typed){ $('#oaKey').value=''; toast('Kein OpenAI-Schlüssel (beginnt mit sk-) – nicht gespeichert.'); } restoreOpenAI(db); }
     }
     if($('#vinKey')) db.settings.vincarioKey=$('#vinKey').value.trim();
     if($('#vinSec')) db.settings.vincarioSecret=$('#vinSec').value.trim();
     if($('#katyU')) db.settings.katyUser=$('#katyU').value.trim();
     if($('#katyP')) db.settings.katyPass=$('#katyP').value;
     db.settings.katyLogged=true;
     save(true);
     const now=typeof readOpenAI==='function'?readOpenAI():(db.settings.openaiKey||'');
     if($('#oaState')) $('#oaState').textContent=now?('Dauerhaft gespeichert · …'+now.slice(-4)):'Kein Schlüssel';
     toast(now?'OpenAI dauerhaft gespeichert':(t('katySaved')||'Gespeichert'));
     return true;
   }catch(e){
     console.error(e);
     toast(t('saveFail')||'Speichern fehlgeschlagen');
     return false;
   }
 }
 if($('#oaSave')) $('#oaSave').onclick=e=>{ e.preventDefault(); persistIntegrations(); };
 if($('#oaDel')) $('#oaDel').onclick=async e=>{ e.preventDefault(); clearOpenAI(); if($('#oaKey')) $('#oaKey').value=''; await save(true); if($('#oaState')) $('#oaState').textContent='Server zuerst — Gerät leer'; toast('Notfall-Schlüssel gelöscht'); };
 if($('#oaKey')){
   const keep=()=>{ const v=$('#oaKey').value.trim(); if(v.indexOf('sk-')===0){ writeOpenAI(v); if($('#oaState')) $('#oaState').textContent='Dauerhaft gespeichert · …'+v.slice(-4); } };
   $('#oaKey').addEventListener('change', keep);
   $('#oaKey').addEventListener('blur', keep);
   $('#oaKey').addEventListener('paste', ()=>setTimeout(keep, 80));
 }
 if($('#katySave')) $('#katySave').onclick=e=>{ e.preventDefault(); persistIntegrations(); };
 if($('#katyGo')) $('#katyGo').onclick=()=>{
   db.settings.katyLogged=true; save();
   openKatySearch('');
 };
 if($('#teiltoolGo')) $('#teiltoolGo').onclick=()=>openTeiltool('');
 if($('#henryPick')) $('#henryPick').onclick=()=>$('#henryFile').click();
 if($('#henryWa')) $('#henryWa').onclick=()=>pickWhatsApp('#henryFile');
 if($('#henryFile')) $('#henryFile').onchange=e=>{
   const f=e.target.files[0]; if(!f) return;
   const r=new FileReader();
   r.onload=()=>{ const n=importHenryArticles(r.result); toast(t('imported')+' '+n); };
   r.readAsText(f);
 };
}
function auditPage(){
 if(window.WP&&WP.Activity&&typeof isWorkshopOwner==='function'&&isWorkshopOwner()) return WP.Activity.page();   // every employee, from the cloud (js/activity.js)
 const rows=db.audit.filter(a=>!session.company||a.company===session.company.id||!a.company).slice(0,200);
 const act=s=>({login:t('login'),logout:t('logout'),'invoice.create':t('invoices'),'invoice.update':t('editInvoice'),'invoice.storno':t('del')}[s]||s);
 $('#content').innerHTML=head(t('auditTitle'))+table([t('when'),t('userCol'),t('actionCol'),t('detailCol')],rows.map(a=>[fmtWhen(a.ts),esc(typeof dLabel==='function'?dLabel(a.user):a.user),esc(act(a.action)),esc(a.detail)]));
}
function studio(){
  if(!isDev()){ toast(t('ownerOnly')); session.page='dashboard'; return render(); }
  const reqs=db.settings.devRequests||[];
  $('#content').innerHTML=head(t('devStudio'))+`
  <div class="alert">${t('ownerOnly')}</div>
  <div class="card">
    <p class="muted">${t('devHint')}</p>
    <p>${reqs.length?reqs.slice().reverse().map(r=>`<div class="muted">${esc(r.ts)} — ${esc(r.text)}</div>`).join(''):t('noReqs')}</p>
    <div class="toolbar">
      <button class="btn" id="expRaw">${t('exportFull')}</button>
      <button class="btn" id="impRaw">${t('importJson')}</button>
      <button class="btn primary" id="seedAgain">${t('reseed')}</button>
    </div>
    <div class="field" style="margin-top:12px"><label>${t('devNotesLbl')}</label><textarea id="devNotes">${esc(db.settings.devNotes||'')}</textarea></div>
    <button class="btn primary" id="saveNotes">${t('save')}</button>
    <input id="jsonFile" type="file" accept="application/json" class="hidden">
  </div>`;
  $('#saveNotes').onclick=()=>{db.settings.devNotes=$('#devNotes').value;save();toast(t('notesSaved'))};
  $('#expRaw').onclick=()=>{
    const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='baymeister-full.json'; a.click();
  };
  $('#seedAgain').onclick=()=>{askConfirm(t('resetConfirm'),'',()=>{db=clone(seed);save();render();});};
  $('#impRaw').onclick=()=>$('#jsonFile').click();
  $('#jsonFile').onchange=e=>{
    const f=e.target.files[0]; if(!f) return;
    const r=new FileReader();
    r.onload=()=>{try{db=JSON.parse(r.result);save();toast(t('imported'));render()}catch{toast(t('invalidFile'))}};
    r.readAsText(f);
  };
}

function simpleModal(title,fields,onSave){
 modal(title,`<div class="form-grid">${fields.map(([k,l,typ='text'])=>{
   const num=typ==='number';
   const dat=typ==='date';
   const extra=(num||dat)?'class="latnum" lang="de" inputmode="'+(dat?'numeric':'decimal')+'"':'';
   const val=dat?` value="${todayISO()}" placeholder="2026-09-01"`:'';   // the day here, not the UTC day: after midnight it was yesterday
   return `<div class="field"><label>${l}</label><input id="f_${k}" type="${(num||dat)?'text':typ}" ${extra}${val}></div>`;
 }).join('')}</div>`,()=>{
  // Amounts and quantities as numbers: 12,50 stayed a text and counted as nothing (review 23.12.2026).
  const o={};fields.forEach(([k,,typ])=>{ const v=$('#f_'+k).value; o[k]=typ==='number'&&String(v).trim()!==''?latNum(v):v; });closeModal();onSave(o);
 });
}

  try{
    if(window.supabase && window.SUPABASE_URL && window.SUPABASE_KEY){
      window._wpInviteHash = /type=invite/.test(location.hash||'');
      // One sign-in per tab (js/auth.js, WP.AuthTab): a tab never follows the account of another tab.
      window.supabaseClient = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY, window.WP&&WP.AuthTab?WP.AuthTab.options():undefined);
      // Cloud identity fix (2026-11-08): the SDK fires this event only
      // after it has itself validated a recovery link's token against
      // the server (signature + expiry) -- never for an ordinary
      // sign-in. js/auth.js's completePasswordReset checks this flag so
      // an invalid/expired/tampered recovery link can never "succeed"
      // just because this browser happens to already have an unrelated
      // valid session open in another tab.
      window.supabaseClient.auth.onAuthStateChange((event)=>{
        if(event==='PASSWORD_RECOVERY') window._wpRecoveryConfirmed=true;
        // An old-style invitation link (#...type=invite): the SDK signs in only after the server accepted the token.
        if(event==='SIGNED_IN' && window._wpInviteHash){ window._wpRecoveryConfirmed=true; window._wpInviteHash=false; }
      });
    }
  }catch(e){ console.warn('supabase init', e); }

  // تعريض الدوال المستخدمة من onclick
  window.viewReceipt = typeof viewReceipt !== 'undefined' ? viewReceipt : null;
  window.viewReceiptPDF = typeof viewReceiptPDF !== 'undefined' ? viewReceiptPDF : null;
  window.deletePurchase = typeof deletePurchase !== 'undefined' ? deletePurchase : null;
  window.openCameraForPurchase = typeof openCameraForPurchase !== 'undefined' ? openCameraForPurchase : null;
  window.convertRepairToInvoice = convertRepairToInvoice;
  window.whatsappReady = whatsappReady;
  window.openRepair = function(rid){ openRepairDesk(rid); };
  window.openPartsLink = openPartsLink;


window.storageReady.then(ready=>{ if(ready) boot(); });

// A file that is dropped beside its place would replace the whole program with the file.
for(const ev of ['dragover','drop']) window.addEventListener(ev,e=>{ if([...(e.dataTransfer?.types||[])].includes('Files') && !e.target.closest?.('input[type=file]') && !e.defaultPrevented){ e.preventDefault(); e.dataTransfer.dropEffect='none'; } });
