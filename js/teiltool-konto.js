// Teiltool account of a workshop and the owner's page "Werkstatt-Bestellungen" (owner 20.12.2026).
// When the platform owner creates a workshop he can open its Teiltool shop account in the same dialog, with the
// margin he chooses: the shop customer gets the tag ws-m<margin> (code WS-M<margin>), and its cart then shows only
// "Auf Rechnung bestellen" (no address or payment form). The orders of all workshops are listed here for the owner,
// with supplier and purchase price; nothing is ever ordered from a supplier automatically.
// Server: fahrzeugsuche/werkstattkonto.py (/wp/ws-konto, /wp/ws-bestellungen), platform owner only.
(function(W){
  const WP=W.WP=W.WP||{};
  const API='https://teiltool-fahrzeugsuche.onrender.com';
  const MIN=0, MAX=999;  // owner 20.12.2026: no limit, also above the shop price (from 35 % the order sets the price)
  const SEEN_KEY='tt_ws_orders_seen';
  const state={days:30,list:null,notes:[],loading:false,error:'',count:0,checked:0,timer:null};
  const ar=()=>{ try{ return ((db.settings||{}).uiLang)==='ar'; }catch(e){ return false; } };
  const T=(de,a)=>ar()?a:de;
  const dev=()=>{ try{ return typeof isDev==='function'&&isDev(); }catch(e){ return false; } };
  const e=s=>(typeof esc==='function'?esc(s):String(s==null?'':s));

  async function api(path,body){
    let tok='';
    try{ const s=await W.supabaseClient.auth.getSession(); tok=(s.data&&s.data.session&&s.data.session.access_token)||''; }catch(x){}
    if(!tok) return {ok:false,status:401,data:null};
    const ctl=new AbortController(); const tm=setTimeout(()=>ctl.abort(),45000);
    try{
      const opt={headers:{Authorization:'Bearer '+tok},signal:ctl.signal};
      if(body){ opt.method='POST'; opt.headers['Content-Type']='application/json'; opt.body=JSON.stringify(body); }
      const r=await fetch(API+path,opt); let j=null; try{ j=await r.json(); }catch(x){}
      return {ok:r.ok,status:r.status,data:j};
    }catch(x){ return {ok:false,status:0,data:null}; }
    finally{ clearTimeout(tm); }
  }
  function errText(r){
    if(r.status===401) return T('Bitte mit dem Cloud-Konto anmelden.','سجّل الدخول بحساب السحابة أولاً.');
    if(r.status===403) return T('Nur für den Inhaber.','للمالك فقط.');
    if(r.status===503) return T('Die Verbindung zum Shop ist noch nicht eingerichtet.','الاتصال بالمتجر غير مُعدّ بعد.');
    if(r.data&&r.data.error==='scope') return T('Dem Shop-Zugang fehlt dafür noch eine Berechtigung.','تطبيق المتجر يحتاج صلاحية إضافية لهذا.');
    if(r.data&&r.data.message&&[400,404,409,422].includes(r.status)) return r.data.message;
    return T('Der Server antwortet nicht. Bitte in einer Minute erneut versuchen.','الخادم لا يرد. حاول بعد دقيقة.');
  }

  // ---- account fields (dialog "Neue Werkstatt" and the workshops page)
  function fieldsHtml(idp,opts){
    const p=idp||'tk', o=opts||{};
    return `<div class="tk-box" id="${p}Box" style="border:1px solid #e3e8ee;border-radius:10px;padding:10px 12px">
      <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="${p}On" style="width:auto;min-height:0;margin:0"${o.on===false?'':' checked'}> ${T('Teiltool-Konto anlegen (Einkauf auf Rechnung)','افتح حساب Teiltool للورشة (شراء على الحساب)')}</label>
      <div id="${p}More" class="form-grid" style="margin-top:8px">
        <div class="field"><label>${T('Marge der Werkstatt in %','نسبة الربح للورشة %')}</label><input id="${p}Marge" inputmode="numeric" dir="ltr" maxlength="3" placeholder="${T('z. B. 15','مثلاً 15')}" value="${e(o.marge==null?'':o.marge)}"><div class="hint">${T('Ganze Zahl ohne Grenze. Ab etwa 35 % liegt der Werkstattpreis über dem normalen Shop-Preis.','رقم صحيح بدون حد. من حوالي 35 % وطالع بيصير سعر الورشة أغلى من سعر المتجر العادي.')}</div></div>
        <div class="field"><label>${T('Telefon (optional)','الهاتف (اختياري)')}</label><input id="${p}Tel" inputmode="tel" dir="ltr" value="${e(o.telefon||'')}"></div>
        <div class="field span2"><label>${T('Lieferadresse: Straße und Nr.','عنوان التوصيل: الشارع والرقم')}</label><input id="${p}Str" value="${e(o.strasse||'')}"></div>
        <div class="field"><label>${T('PLZ','الرمز البريدي')}</label><input id="${p}Plz" inputmode="numeric" dir="ltr" value="${e(o.plz||'')}"></div>
        <div class="field"><label>${T('Ort','المدينة')}</label><input id="${p}Ort" value="${e(o.ort||'')}"></div>
        <div class="field span2"><div class="hint">${T('Im Warenkorb sieht die Werkstatt dann nur «Auf Rechnung bestellen» – ohne Adresse und Zahlung. Ohne Lieferadresse nur Abholung. Der Shop sendet dabei keine E-Mail.','بالسلة بيظهر للورشة بس «اطلب على الحساب» بدون عنوان ولا دفع. بدون عنوان توصيل بيكون استلام من المحل بس. المتجر ما بيبعت أي إيميل.')}</div></div>
      </div></div>`;
  }
  function bindFields(idp){
    const p=idp||'tk', on=document.getElementById(p+'On'), more=document.getElementById(p+'More');
    if(!on||!more) return;
    const sync=()=>{ more.style.display=on.checked?'':'none'; };
    on.onchange=sync; sync();
  }
  // -> {on:false} | {on:true, marge, adresse, telefon} | {error: text}
  function readFields(idp){
    const p=idp||'tk', g=id=>{ const x=document.getElementById(p+id); return x?String(x.value||'').trim():''; };
    const on=document.getElementById(p+'On');
    if(!on||!on.checked) return {on:false};
    const raw=g('Marge').replace(/\s*%$/,'');
    const marge=/^\d{1,3}$/.test(raw)?parseInt(raw,10):NaN;
    if(!(marge>=MIN&&marge<=MAX)) return {error:T('Bitte die Marge der Werkstatt als ganze Zahl eingeben.','اكتب نسبة الربح للورشة كرقم صحيح.')};
    const str=g('Str'), plz=g('Plz'), ort=g('Ort'), tel=g('Tel');
    if((str||plz||ort)&&(str.length<3||!/^[A-Za-z0-9 -]{3,10}$/.test(plz)||ort.length<2))
      return {error:T('Bitte die Lieferadresse vollständig angeben (Straße, PLZ, Ort) oder leer lassen.','اكتب عنوان التوصيل كامل (الشارع، الرمز، المدينة) أو اتركه فاضي.')};
    if(tel&&!/^[0-9+ ()\/-]{5,30}$/.test(tel)) return {error:T('Die Telefonnummer ist nicht gültig.','رقم الهاتف غير صحيح.')};
    return {on:true,marge,telefon:tel,adresse:(str||plz||ort)?{strasse:str,plz,ort,land:'DE'}:null};
  }
  async function createAccount(email,firma,f){
    const body={email,firma,marge:f.marge};
    if(f.adresse) body.adresse=f.adresse;
    if(f.telefon) body.telefon=f.telefon;
    const r=await api('/wp/ws-konto',body);
    return r.ok?{ok:true,data:r.data}:{ok:false,text:errText(r)};
  }
  // One line for the confirmation after creating.
  function resultText(res){
    if(!res) return '';
    if(!res.ok) return T('Teiltool-Konto: nicht angelegt – ','حساب Teiltool: لم يُفتح – ')+res.text+' '+T('(Unter „Werkstätten“ erneut versuchen.)','(جرّب مرة ثانية من صفحة «الورش».)');
    const d=res.data||{};
    const addr=d.adresse==='neu'?T('Lieferadresse gespeichert.','انحفظ عنوان التوصيل.'):d.adresse==='vorhanden'?T('Vorhandene Adresse bleibt.','العنوان الموجود بقي كما هو.'):T('Ohne Lieferadresse: nur Abholung.','بدون عنوان توصيل: استلام من المحل بس.');
    return (d.neu?T('Teiltool-Konto angelegt','انفتح حساب Teiltool'):T('Vorhandenes Teiltool-Konto verknüpft','انربط حساب Teiltool الموجود'))+' · '+T('Marge','الربح')+' '+d.marge+' %'+(d.code?' ('+e(d.code)+')':d.aufschlag?T(' (über dem Shop-Preis)',' (فوق سعر المتجر)'):'')+'. '+addr;
  }
  // Workshops page: open or repair the account of an existing workshop.
  function accountModal(w){
    const email=((w.logins||[])[0]||{}).email||'';
    modal(T('Teiltool-Konto','حساب Teiltool'),`<p><b>${e(w.name||w.id)}</b></p>
      <div class="field"><label>${T('E-Mail des Kontos','إيميل الحساب')}</label><input id="tkwMail" type="email" dir="ltr" autocomplete="off" value="${e(email)}"></div>
      <div class="field"><label>${T('Name im Shop','الاسم بالمتجر')}</label><input id="tkwName" value="${e(w.name||'')}"></div>
      ${fieldsHtml('tkw')}<div class="login-fail" id="tkwErr" role="alert"></div>`,async()=>{
      const err=document.getElementById('tkwErr'), show=t=>{ if(err) err.textContent=t; toast(t); };
      const mail=String(document.getElementById('tkwMail').value||'').trim(), name=String(document.getElementById('tkwName').value||'').trim();
      if(!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(mail)) return show(T('Die E-Mail-Adresse ist nicht gültig.','الإيميل غير صحيح.'));
      if(name.length<2) return show(T('Bitte den Namen angeben.','اكتب الاسم.'));
      const f=readFields('tkw'); if(f.error) return show(f.error);
      if(!f.on) return closeModal();
      const btn=document.getElementById('msave'); if(btn) btn.disabled=true;
      const res=await createAccount(mail,name,f);
      if(btn) btn.disabled=false;
      if(!res.ok) return show(res.text);
      try{ audit('workshop.teiltool', name); }catch(x){}
      closeModal(); toast(resultText(res));
    },T('Speichern','حفظ'));
    bindFields('tkw');
  }

  // ---- orders of workshops
  const seen=()=>{ try{ return localStorage.getItem(SEEN_KEY)||''; }catch(x){ return ''; } };
  const markSeen=stamp=>{ try{ if(stamp) localStorage.setItem(SEEN_KEY,stamp); }catch(x){} };
  const isNew=(o,since)=>!o.storniert&&(!since||String(o.datum)>since);
  async function loadOrders(){
    state.loading=true; state.error=''; draw();
    const r=await api('/wp/ws-bestellungen?tage='+state.days);
    state.loading=false;
    if(r.ok&&r.data){ state.list=r.data.bestellungen||[]; state.notes=r.data.hinweise||[]; }
    else state.error=errText(r);
    draw();
  }
  const eur=v=>{ const n=Number(v); return isFinite(n)?n.toLocaleString('de-DE',{style:'currency',currency:'EUR'}):'–'; };
  const when=s=>{ try{ return new Date(s).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch(x){ return ''; } };
  function status(map,k){ try{ return WP.ShopAdmin?WP.ShopAdmin.lab(WP.ShopAdmin[map],k):String(k||''); }catch(x){ return String(k||''); } }
  function draw(){
    const host=document.getElementById('content'); if(!host||session.page!=='wsOrders') return;
    const since=state.since||'';
    const sel=`<select id="wsoDays" style="width:auto">${[7,30,90].map(d=>`<option value="${d}"${state.days===d?' selected':''}>${d} ${T('Tage','يوم')}</option>`).join('')}</select>`;
    let body='';
    if(state.error) body=`<div class="alert">${e(state.error)}</div>`;
    else if(!state.list) body=`<div class="muted">${T('Lädt …','جارٍ التحميل …')}</div>`;
    else if(!state.list.length) body=`<div class="muted">${T('Keine Bestellungen von Werkstätten in diesem Zeitraum.','ما في طلبات ورش بهالفترة.')}</div>`;
    else body=state.list.map(o=>{
      const fresh=isNew(o,since);
      const rows=(o.positionen||[]).map(p=>`<tr><td>${e(p.titel)}<div class="muted" dir="ltr" style="font-size:.82rem">${e(p.artikel||p.sku)}${p.marke?' · '+e(p.marke):''}</div></td>
        <td class="latnum">${p.menge}${p.offen!==p.menge?` <span class="muted">(${T('offen','متبقٍ')} ${p.offen})</span>`:''}</td>
        <td><b>${e(p.lieferant_name||p.lieferant)}</b></td><td class="latnum">${p.ek_netto?eur(p.ek_netto):'–'}</td></tr>`).join('');
      return `<div class="card" style="margin-bottom:10px${o.storniert?';opacity:.55':''}">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>${e(o.nr)}</b> · ${e(o.werkstatt||o.email)}${fresh?` <span class="badge" style="background:#d93636;color:#fff;border-radius:9px;padding:1px 7px;font-size:.78rem">${T('neu','جديد')}</span>`:''}${o.storniert?` <span class="muted">${T('storniert','ملغى')}</span>`:''}</div>
        <div class="muted">${e(when(o.datum))}</div></div>
        <div class="muted" style="margin:4px 0">${eur(o.summe)} · ${e(status('PAY',o.zahlung))} · ${e(status('FUL',o.versand))}${o.lieferart?' · '+e(o.lieferart):''}</div>
        ${o.notiz?`<div class="hint">${e(o.notiz)}</div>`:''}
        <table class="table" style="width:100%;font-size:.92rem"><thead><tr><th>${T('Artikel','القطعة')}</th><th>${T('Menge','العدد')}</th><th>${T('Lieferant (intern)','المورد (داخلي)')}</th><th>${T('EK netto','سعر الشراء صافي')}</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="toolbar" style="margin-top:6px"><a class="btn small" target="_blank" rel="noopener" href="https://admin.shopify.com/store/kfcjjs-ri/orders/${encodeURIComponent(o.id)}">${T('In Shopify öffnen','افتح في Shopify')}</a></div></div>`;
    }).join('');
    const notes=(state.notes||[]).length?`<div class="alert">${state.notes.map(e).join('<br>')}</div>`:'';
    host.innerHTML=head(T('Werkstatt-Bestellungen','طلبات الورش'),`<div class="toolbar">${sel}<button class="btn" id="wsoReload" ${state.loading?'disabled':''}>↻ ${T('Aktualisieren','تحديث')}</button></div>`)+
      `<p class="hint">${T('Bestellungen der Werkstätten aus dem Shop (auf Rechnung). Lieferant und Einkaufspreis sieht nur der Inhaber. Beim Lieferanten wird nie automatisch bestellt: Claude meldet neue Bestellungen, und Sie sagen, bei wem bestellt wird.','طلبات الورش من المتجر (على الحساب). المورد وسعر الشراء بيشوفهم المالك بس. ما بينطلب شي من المورد تلقائياً: Claude بيبعتلك تنبيه بالطلب الجديد وانت بتقلّه من أي مورد يطلب.')}</p>`+notes+body;
    const d=document.getElementById('wsoDays'); if(d) d.onchange=()=>{ state.days=parseInt(d.value,10)||30; loadOrders(); };
    const re=document.getElementById('wsoReload'); if(re) re.onclick=loadOrders;
  }
  function pageFn(){
    if(!dev()){ toast(T('Nur für den Inhaber.','للمالك فقط.')); session.page='dashboard'; return render(); }
    state.since=seen();                       // what was new when the page opened stays marked until it is left
    markSeen(new Date().toISOString().replace(/\.\d+Z$/,'Z'));
    state.count=0;
    draw();
    if(!state.loading) loadOrders();
  }

  // ---- badge: workshop orders since the owner last opened the page (checked every 10 minutes while open)
  async function check(){
    if(!dev()) return;
    state.checked=Date.now();
    const r=await api('/wp/ws-bestellungen?tage=14');
    if(!r.ok||!r.data) return;
    const since=seen();
    state.count=(r.data.bestellungen||[]).filter(o=>isNew(o,since)).length;
    paint();
  }
  function paint(){
    if(!dev()) return;
    const n=session.page==='wsOrders'?0:state.count;
    document.querySelectorAll('[data-page="wsOrders"]').forEach(b=>{
      let s=b.querySelector('.ws-badge');
      if(!n){ if(s) s.remove(); return; }
      if(!s){ s=document.createElement('span'); s.className='ws-badge'; s.style.cssText='background:#d93636;color:#fff;border-radius:9px;padding:0 7px;font-size:.75rem;margin-inline-start:6px'; b.appendChild(s); }
      s.textContent=String(n);
    });
    if(session.page==='dashboard'&&n){
      const c=document.getElementById('content');
      if(c&&!document.getElementById('wsoDash')){
        const a=document.createElement('div'); a.id='wsoDash'; a.className='alert'; a.style.cssText='margin:0 0 10px;cursor:pointer';
        a.innerHTML=`<b>${T('Neue Werkstatt-Bestellungen','طلبات ورش جديدة')}: ${n}</b> › ${T('ansehen','عرض')}`;
        a.onclick=()=>{ session.page='wsOrders'; render(); };
        c.insertBefore(a,c.firstChild);
      }
    }
  }
  W.WP.pages=W.WP.pages||{}; W.WP.pages.wsOrders=pageFn;
  if(WP.hook){
    WP.hook('afterLogin',function(){ if(!dev()) return; check(); if(!state.timer) state.timer=setInterval(()=>{ if(document.visibilityState!=='hidden') check(); },600000); });
    WP.hook('afterRender',function(){ paint(); });
  }
  WP.TTKonto={fieldsHtml,bindFields,readFields,createAccount,resultText,accountModal,isNew,MIN,MAX,state};
  if(typeof module!=='undefined' && module.exports) module.exports=WP.TTKonto;
})(typeof window!=='undefined'?window:globalThis);
