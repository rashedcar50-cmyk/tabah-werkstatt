// Workshop orders in our own database (owner 01.01.2027: "the workshop order does not enter Shopify, I see what every
// workshop ordered and order it from the supplier myself"). Tables and functions: supabase/migrations/0057 and 0058.
// Platform owner, page "Werkstatt-Bestellungen": orders, what is still to be ordered per supplier, accounts (margin,
// trade limit, block, address, payments). Nothing is ordered from a supplier by itself.
// Workshop, in the Teiltool catalogue: its own orders and payments (mine). Margin, supplier and purchase price never
// reach a workshop: the database leaves them out.
(function(W){
  const WP=W.WP=W.WP||{};
  const state={tab:'orders', days:30, list:null, accounts:null, names:{}, loading:false, error:'', since:''};
  const ar=()=>{ try{ return (db.settings||{}).uiLang==='ar'; }catch(e){ return false; } };
  const T=(de,a)=>ar()?a:de;
  const e=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const eur=v=>{ const n=Number(v); return '<bdi dir="ltr">'+(Number.isFinite(n)?n.toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')+' €':'–')+'</bdi>'; };
  const day=s=>/^\d{4}-\d{2}-\d{2}/.test(String(s||''))?'<bdi dir="ltr">'+String(s).slice(0,10).split('-').reverse().join('.')+'</bdi>':'';
  const when=s=>{ try{ return '<bdi dir="ltr">'+e(new Date(s).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}))+'</bdi>'; }catch(x){ return ''; } };
  const today=()=>{ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
  const ORDER=['neu','bestellt','da','uebergeben','storniert'];
  const LINE=['offen','bestellt','da','nicht_lieferbar'];
  const WAYS=['ueberweisung','lastschrift','karte','gutschrift','korrektur'];
  const label=k=>({neu:T('Neu','جديدة'),bestellt:T('Beim Lieferanten bestellt','انطلبت من المورد'),da:T('Eingetroffen','وصلت'),uebergeben:T('Übergeben','انسلّمت'),
    storniert:T('Storniert','ملغية'),offen:T('Noch zu bestellen','لسا ما انطلبت'),nicht_lieferbar:T('Nicht lieferbar','غير متوفرة'),
    ueberweisung:T('Überweisung','تحويل'),lastschrift:T('Lastschrift','سحب مباشر'),karte:T('Karte','كرت'),gutschrift:T('Gutschrift','رصيد دائن'),korrektur:T('Korrektur','تصحيح')}[k]||String(k||''));

  // ---- pure helpers (tests/run.js)
  // What is still to be ordered, per supplier; the same article of several orders is one row with the sum.
  function toBuy(list){
    const out=new Map();
    (list||[]).forEach(o=>{ if(o.status==='storniert') return;
      (o.positionen||[]).forEach(p=>{ if(p.art!=='artikel' || p.stand!=='offen') return;
        const s=p.lieferant||'–', nr=p.lieferant_nr||p.sku||'', rows=out.get(s)||out.set(s,new Map()).get(s), key=nr+'|'+p.marke;
        const r=rows.get(key)||rows.set(key,{nr, titel:p.titel, marke:p.marke, menge:0, ek:p.ek_netto, zeilen:[], fuer:[]}).get(key);
        r.menge+=Number(p.menge)||0; r.zeilen.push(p.zeile); r.fuer.push(o.nummer); }); });
    return [...out].map(([lieferant,rows])=>({lieferant, rows:[...rows.values()]})).sort((a,b)=>a.lieferant.localeCompare(b.lieferant));
  }
  const isNew=(o,since)=>o.status!=='storniert' && (!since || new Date(o.datum)>new Date(since));
  // "12,50" and "1.250,00" as typed in German; NaN when it is no amount.
  function amount(v){
    let s=String(v==null?'':v).replace(/[€\s]/g,'');
    if(/^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s=s.replace(/\./g,'');
    s=s.replace(',','.');
    return /^-?\d+(\.\d{1,2})?$/.test(s)?Number(s):NaN;
  }
  function errText(er){
    const code=er&&er.code, msg=String(er&&er.message||'');
    if(code==='42501') return T('Dieser Zugang darf das nicht.','هالحساب ما بيقدر يعمل هيك.');
    if(code==='PGRST202') return T('Diese Funktion ist in der Datenbank noch nicht eingerichtet.','هالوظيفة لسا ما انضافت لقاعدة البيانات.');
    if(code==='P0002') return T('Nicht gefunden. Bitte neu laden.','مو موجود. حدّث الصفحة.');
    if(code==='55000' && /invoice: credit/.test(msg)) return T('Zu dieser Bestellung gibt es schon eine Rechnung: bitte eine Gutschrift schreiben.','هالطلبية إلها فاتورة: لازم فاتورة تصحيح (Gutschrift).');
    if(code==='55000' && /already has/.test(msg)) return T('Diese Bestellung hat schon eine andere Rechnungsnummer.','هالطلبية إلها رقم فاتورة تاني.');
    if(code==='55000') return T('Diese Bestellung ist storniert.','هالطلبية ملغية.');
    if(code==='22023'||code==='23514'||code==='23505') return T('Bitte die Angaben prüfen.','راجع البيانات يلي كتبتها.');
    return T('Die Datenbank antwortet nicht. Bitte erneut versuchen.','قاعدة البيانات ما عم ترد. جرّب مرة تانية.');
  }
  async function rpc(name,args){
    if(!W.supabaseClient) return {error:{code:'offline'}};
    try{ const r=await W.supabaseClient.rpc(name,args||{}); return r.error?{error:r.error}:{data:r.data}; }catch(x){ return {error:{code:'offline'}}; }
  }
  WP.WsOrders={toBuy, isNew, amount, errText, rpc, state, ORDER, LINE, WAYS};
  if(typeof module!=='undefined' && module.exports) module.exports=WP.WsOrders;
  if(typeof document==='undefined') return;

  const dev=()=>{ try{ return typeof isDev==='function'&&isDev(); }catch(x){ return false; } };
  const nameOf=id=>state.names[id]||id;
  const options=(keys,sel)=>keys.map(k=>'<option value="'+k+'"'+(k===sel?' selected':'')+'>'+e(label(k))+'</option>').join('');
  async function names(){
    try{ (db.companies||[]).forEach(c=>{ if(c&&c.id) state.names[c.id]=c.name||c.id; }); }catch(x){}
    try{ const r=await W.supabaseClient.functions.invoke('workshop-admin',{body:{action:'list'}});
      ((r.data||{}).workshops||[]).forEach(w=>{ if(w&&w.id) state.names[w.id]=w.name||w.id; }); }catch(x){}
  }
  async function load(){
    state.loading=true; state.error=''; draw();
    const [o,a]=await Promise.all([rpc('tt_owner_orders',{p_days:state.days}), rpc('tt_owner_accounts'), names()]);
    state.loading=false;
    if(o.error||a.error) state.error=errText(o.error||a.error); else { state.list=o.data||[]; state.accounts=a.data||[]; }
    draw();
  }
  // Runs one change, then reads everything again: what is shown is what is stored.
  async function change(name,args,done){
    const r=await rpc(name,args);
    if(r.error){ toast(errText(r.error)); await load(); return false; }
    if(done) toast(done);
    await load(); return true;
  }
  function tabs(active){
    const t=[['orders',T('Bestellungen','الطلبات')],['buy',T('Zu bestellen','للطلب من المورد')],['accounts',T('Konten','الحسابات')],['shop',T('Aus dem Shop','من المتجر')]];
    return '<div class="toolbar" style="gap:6px;margin-bottom:10px;flex-wrap:wrap">'+t.map(([k,x])=>'<button type="button" class="btn small'+(k===active?' primary':'')+'" data-wso-tab="'+k+'"'+(k===active?' aria-current="page"':'')+'>'+e(x)+'</button>').join('')+'</div>';
  }
  function bindTabs(c){ c.querySelectorAll('[data-wso-tab]').forEach(b=>b.onclick=()=>{ state.tab=b.getAttribute('data-wso-tab'); if(state.tab==='shop') WP.TTKonto.shopPage(); else { draw(); if(!state.list&&!state.loading) load(); } }); }
  function lineHtml(p){
    const extra=p.art!=='artikel';
    return '<div style="border-top:1px solid #eee;padding:6px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span style="min-width:0;overflow-wrap:anywhere">'+p.menge+' × '+e(p.titel)+(p.marke?' <span class="muted">· '+e(p.marke)+'</span>':'')+'</span><span style="white-space:nowrap">'+eur(p.summe)+'</span></div>'+
      (extra?'':'<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px"><span class="muted" style="min-width:0;overflow-wrap:anywhere"><b>'+e(p.lieferant||'–')+'</b> <bdi dir="ltr">'+e(p.lieferant_nr||p.sku)+'</bdi> · '+e(T('EK','شراء'))+' '+(p.ek_netto==null?'–':eur(p.ek_netto))+(p.lieferant_bestellung?' · <bdi dir="ltr">'+e(p.lieferant_bestellung)+'</bdi>':'')+'</span>'+
      '<select data-wso-line="'+Number(p.zeile)+'" aria-label="'+e(T('Stand','الحالة'))+'" style="width:auto">'+options(LINE,p.stand)+'</select></div>')+'</div>';
  }
  function orderHtml(o){
    const gone=o.status==='storniert', a=o.adresse||{};
    return '<div class="card" style="margin-bottom:10px'+(gone?';opacity:.6':'')+'"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b><bdi dir="ltr">'+e(o.nummer)+'</bdi></b> · '+e(nameOf(o.werkstatt))+
      (isNew(o,state.since)?' <span class="badge" style="background:#d93636;color:#fff;border-radius:9px;padding:1px 7px;font-size:.78rem">'+e(T('neu','جديد'))+'</span>':'')+'</div><div class="muted">'+when(o.datum)+'</div></div>'+
      '<div class="muted" style="margin:4px 0">'+eur(o.netto)+' '+e(T('netto','صافي'))+' · '+eur(o.betrag)+' '+e(T('brutto','شامل'))+' · '+e(T('fällig','استحقاق'))+' '+day(o.faellig)+'</div>'+
      '<div>'+(o.lieferung==='versand'?'🚚 '+e(T('Lieferung an','توصيل لـ'))+' '+e([a.strasse,[a.plz,a.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')):'🏠 '+e(T('Abholung','استلام من المحل')))+'</div>'+
      (o.notiz?'<div class="hint">'+e(o.notiz)+'</div>':'')+(o.positionen||[]).map(lineHtml).join('')+
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-top:1px solid #eee;padding-top:8px;margin-top:4px">'+(gone?'<b>'+e(label('storniert'))+'</b>':'<select data-wso-order="'+e(o.id)+'" aria-label="'+e(T('Stand der Bestellung','حالة الطلبية'))+'" style="width:auto">'+options(ORDER,o.status)+'</select>'+
      (o.rechnung?'<span>'+e(T('Rechnung','فاتورة'))+' <b><bdi dir="ltr">'+e(o.rechnung)+'</bdi></b></span>':'<button type="button" class="btn small" data-wso-inv="'+e(o.id)+'">'+e(T('Rechnungsnummer eintragen','سجّل رقم الفاتورة'))+'</button>'))+'</div></div>';
  }
  function buyHtml(){
    const groups=toBuy(state.list);
    if(!groups.length) return '<div class="card muted">'+e(T('Alles bestellt: keine offenen Teile in diesem Zeitraum.','كل شي انطلب: ما في قطع مفتوحة بهالفترة.'))+'</div>';
    return groups.map((g,i)=>'<div class="card" style="margin-bottom:10px"><h3 style="margin:0 0 6px">'+e(g.lieferant)+' <span class="muted">('+g.rows.length+')</span></h3>'+
      g.rows.map(r=>'<div style="border-top:1px solid #eee;padding:6px 0"><b>'+r.menge+' × <bdi dir="ltr">'+e(r.nr)+'</bdi></b>'+(r.ek==null?'':' · '+e(T('EK','شراء'))+' '+eur(r.ek))+'<div class="muted" style="overflow-wrap:anywhere">'+e(r.titel)+' · <bdi dir="ltr">'+e([...new Set(r.fuer)].join(', '))+'</bdi></div></div>').join('')+
      '<div class="toolbar" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button type="button" class="btn small" data-wso-copy="'+i+'">'+e(T('Nummern kopieren','انسخ الأرقام'))+'</button><button type="button" class="btn small primary" data-wso-bought="'+i+'">'+e(T('Als bestellt markieren','علّمها: انطلبت'))+'</button></div></div>').join('');
  }
  function accountsHtml(){
    const have=new Set((state.accounts||[]).map(a=>a.werkstatt)), rest=Object.keys(state.names).filter(id=>!have.has(id));
    return (state.accounts||[]).map(a=>'<div class="card" style="margin-bottom:10px"><b>'+e(nameOf(a.werkstatt))+'</b>'+(a.grund?' <span style="color:#a80d15">· '+e(a.sperre?T('gesperrt','موقوفة'):a.ueberfaellig>0?T('überfällig','متأخرة بالدفع'):T('Limit erreicht','وصلت للحد'))+'</span>':'')+
      '<div class="muted" style="margin:4px 0">'+e(T('Marge','الهامش'))+' '+Number(a.marge)+' % · '+e(T('Limit','الحد'))+' '+eur(a.limit)+'</div><div>'+e(T('Offen','مفتوح'))+': <b>'+eur(a.offen)+'</b>'+(a.ueberfaellig>0?' · '+e(T('davon überfällig','منه متأخر'))+': <b style="color:#a80d15">'+eur(a.ueberfaellig)+'</b>':'')+(a.guthaben>0?' · '+e(T('Guthaben','رصيد'))+': '+eur(a.guthaben):'')+'</div>'+
      '<div class="muted">'+e(a.adresse?[a.adresse.strasse,[a.adresse.plz,a.adresse.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '):T('Ohne Lieferadresse: nur Abholung','بلا عنوان: استلام من المحل بس'))+'</div>'+
      '<div class="toolbar" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button type="button" class="btn small" data-wso-acc="'+e(a.werkstatt)+'">'+e(T('Ändern','تعديل'))+'</button><button type="button" class="btn small" data-wso-pay="'+e(a.werkstatt)+'">'+e(T('Zahlung eintragen','سجّل دفعة'))+'</button></div></div>').join('')+
      (rest.length?'<div class="card"><b>'+e(T('Noch ohne Teiltool-Konto','لسا بلا حساب Teiltool'))+'</b>'+rest.map(id=>'<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;border-top:1px solid #eee;padding:6px 0"><span>'+e(nameOf(id))+'</span><button type="button" class="btn small" data-wso-acc="'+e(id)+'">'+e(T('Konto öffnen','افتح حساب'))+'</button></div>').join('')+'</div>':'')+
      '<div class="card"><b>'+e(T('Verbindung zum Teiltool-Server','الربط مع سيرفر Teiltool'))+'</b><p class="muted" style="margin:4px 0 8px">'+e(T('Einmal nötig, damit Bestellungen der Werkstätten hier ankommen.','لازم مرة وحدة، حتى توصل طلبات الورش لهون.'))+'</p><button type="button" class="btn small" id="wsoKey">'+e(T('Verbindung einrichten','جهّز الربط'))+'</button></div>';
  }
  function accountModal(id){
    const a=(state.accounts||[]).find(x=>x.werkstatt===id)||{}, ad=a.adresse||{}, v=x=>e(x==null?'':x), old=!!a.werkstatt;
    modal(T('Teiltool-Konto','حساب Teiltool')+' · '+e(nameOf(id)),'<div class="form-grid"><div class="field"><label>'+e(T('Marge in %','الهامش %'))+'</label><input id="wsaM" inputmode="numeric" dir="ltr" maxlength="3" value="'+v(a.marge)+'"></div>'+
      '<div class="field"><label>'+e(T('Limit in € (brutto)','حد الدين € (شامل)'))+'</label><input id="wsaL" inputmode="decimal" dir="ltr" value="'+v(a.limit==null?1000:a.limit).replace('.',',')+'"></div>'+
      '<div class="field span2"><label>'+e(T('Lieferadresse: Straße und Nr.','عنوان التوصيل: الشارع والرقم'))+'</label><input id="wsaS" value="'+v(ad.strasse)+'"></div><div class="field"><label>'+e(T('PLZ','الرمز البريدي'))+'</label><input id="wsaP" inputmode="numeric" dir="ltr" value="'+v(ad.plz)+'"></div><div class="field"><label>'+e(T('Ort','المدينة'))+'</label><input id="wsaO" value="'+v(ad.ort)+'"></div>'+
      '<div class="field span2"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="wsaB" style="width:auto;min-height:0;margin:0"'+(a.sperre?' checked':'')+'> '+e(T('Bestellen gesperrt','الطلب موقوف'))+'</label></div></div><div class="login-fail" id="wsaE" role="alert"></div>',async()=>{
      const g=k=>String(document.getElementById(k).value||'').trim(), fail=t=>{ document.getElementById('wsaE').textContent=t; };
      const m=g('wsaM').replace(/\s*%$/,''), l=amount(g('wsaL')), s=g('wsaS'), p=g('wsaP'), o=g('wsaO');
      if(!/^\d{1,3}$/.test(m)) return fail(T('Bitte die Marge als ganze Zahl eingeben.','اكتب الهامش كرقم صحيح.'));
      if(!(l>=0&&l<=50000)) return fail(T('Limit zwischen 0 und 50.000 €.','الحد بين 0 و 50.000 €.'));
      if((s||p||o||old&&a.adresse)&&(s.length<3||p.length<3||o.length<2)) return fail(T('Bitte die Lieferadresse vollständig angeben.','اكتب عنوان التوصيل كامل.'));
      const r=await rpc('tt_owner_account_set',{p_company:id,p_margin:Number(m),p_limit:l,p_blocked:document.getElementById('wsaB').checked,p_address:s?{strasse:s,plz:p,ort:o,land:'DE'}:null});
      if(r.error) return fail(errText(r.error));
      try{ audit('workshop.teiltool', nameOf(id)); }catch(x){}
      closeModal(); toast(T('Gespeichert.','انحفظ.')); load();
    },T('Speichern','حفظ'));
  }
  function payModal(id){
    const op=(W.crypto&&crypto.randomUUID)?crypto.randomUUID():uuid(), a=(state.accounts||[]).find(x=>x.werkstatt===id)||{};
    modal(T('Zahlung eintragen','سجّل دفعة')+' · '+e(nameOf(id)),'<p class="muted">'+e(T('Offen','مفتوح'))+': '+eur(a.offen)+'</p><div class="form-grid"><div class="field"><label>'+e(T('Betrag in €','المبلغ €'))+'</label><input id="wspA" inputmode="decimal" dir="ltr"></div><div class="field"><label>'+e(T('Art','الطريقة'))+'</label><select id="wspW">'+options(WAYS,'ueberweisung')+'</select></div>'+
      '<div class="field"><label>'+e(T('Datum','التاريخ'))+'</label><input id="wspD" type="date" max="'+today()+'" value="'+today()+'"></div><div class="field"><label>'+e(T('Notiz','ملاحظة'))+'</label><input id="wspN" maxlength="300"></div></div><p class="hint">'+e(T('Bar geht hier nicht: dafür braucht es den Beleg der Kasse. Eine zurückgegebene Lastschrift mit Minus eintragen.','الكاش ما بيتسجل هون: لازم وصل الصندوق. إذا رجع سحب مباشر، سجّله بالناقص.'))+'</p><div class="login-fail" id="wspE" role="alert"></div>',async()=>{
      const x=amount(document.getElementById('wspA').value), way=document.getElementById('wspW').value, fail=t=>{ document.getElementById('wspE').textContent=t; };
      if(!x) return fail(T('Bitte einen Betrag eingeben, z. B. 120,50.','اكتب مبلغ، مثلاً 120,50.'));
      if(x<0&&!['lastschrift','korrektur'].includes(way)) return fail(T('Minus nur bei Lastschrift oder Korrektur.','الناقص بس مع سحب مباشر أو تصحيح.'));
      const r=await rpc('tt_owner_payment',{p_company:id,p_op:op,p_amount:x,p_way:way,p_paid_on:document.getElementById('wspD').value,p_note:document.getElementById('wspN').value});
      if(r.error) return fail(errText(r.error));
      closeModal(); toast(T('Gebucht.','انسجلت.')); load();
    },T('Buchen','سجّل'));
  }
  const uuid=()=>'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));
  function invoiceModal(id){
    const o=(state.list||[]).find(x=>x.id===id); if(!o) return;
    modal(T('Rechnungsnummer','رقم الفاتورة')+' · '+e(o.nummer),'<div class="field"><label>'+e(T('Nummer der Rechnung zu dieser Bestellung','رقم الفاتورة تبع هالطلبية'))+'</label><input id="wsiN" dir="ltr" maxlength="60"></div><p class="hint">'+e(T('Danach kann die Bestellung nicht mehr storniert werden und die Nummer bleibt.','بعدها ما بتنلغى الطلبية، والرقم ما بيتغير.'))+'</p><div class="login-fail" id="wsiE" role="alert"></div>',async()=>{
      const n=String(document.getElementById('wsiN').value||'').trim(), fail=t=>{ document.getElementById('wsiE').textContent=t; };
      if(!n) return fail(T('Bitte die Nummer eingeben.','اكتب الرقم.'));
      const r=await rpc('tt_owner_order_set',{p_order:id,p_invoice:n}); if(r.error) return fail(errText(r.error));
      closeModal(); load();
    },T('Speichern','حفظ'));
  }
  async function setUp(btn){
    btn.disabled=true;
    const r=await WP.TTKonto.api('/wp/ws-schluessel',{});
    btn.disabled=false;
    toast(r.ok?(r.data&&r.data.aktiv?T('Verbunden. Bestellungen der Werkstätten kommen jetzt hier an.','تم الربط. طلبات الورش صارت توصل لهون.'):T('Schlüssel gespeichert. Auf dem Server ist die neue Bestellung noch ausgeschaltet.','انحفظ المفتاح. الطلب الجديد لسا مطفي عالسيرفر.')):WP.TTKonto.errText(r));
  }
  function draw(){
    const c=document.getElementById('content'); if(!c||session.page!=='wsOrders'||state.tab==='shop') return;
    const sel='<select id="wsoDays2" style="width:auto">'+[7,30,90,365].map(d=>'<option value="'+d+'"'+(state.days===d?' selected':'')+'>'+d+' '+e(T('Tage','يوم'))+'</option>').join('')+'</select>';
    const body=state.error?'<div class="alert">'+e(state.error)+'</div>':!state.list?'<div class="muted">'+e(T('Lädt …','جارٍ التحميل …'))+'</div>':
      state.tab==='accounts'?accountsHtml():state.tab==='buy'?buyHtml():state.list.length?state.list.map(orderHtml).join(''):'<div class="card muted">'+e(T('Keine Bestellungen von Werkstätten in diesem Zeitraum.','ما في طلبات ورش بهالفترة.'))+'</div>';
    c.innerHTML=head(T('Werkstatt-Bestellungen','طلبات الورش'),'<div class="toolbar">'+(state.tab==='accounts'?'':sel)+'<button class="btn" id="wsoReload2"'+(state.loading?' disabled':'')+'>↻ '+e(T('Aktualisieren','تحديث'))+'</button></div>')+tabs(state.tab)+body;
    bindTabs(c);
    const $=id=>document.getElementById(id), all=(q,f)=>c.querySelectorAll(q).forEach(f);
    if($('wsoDays2')) $('wsoDays2').onchange=ev=>{ state.days=Number(ev.target.value)||30; load(); };
    $('wsoReload2').onclick=load;
    if($('wsoKey')) $('wsoKey').onclick=ev=>setUp(ev.currentTarget);
    all('[data-wso-line]',x=>x.onchange=()=>change('tt_owner_line_set',{p_line:Number(x.getAttribute('data-wso-line')),p_state:x.value}));
    all('[data-wso-order]',x=>x.onchange=()=>{ const id=x.getAttribute('data-wso-order'), o=state.list.find(y=>y.id===id), to=x.value, go=()=>change('tt_owner_order_set',{p_order:id,p_status:to});
      if(to!=='storniert') return go();
      x.value=o.status; askConfirm(T('Bestellung stornieren?','تلغي الطلبية؟'),[o.nummer,nameOf(o.werkstatt),T('Das kann nicht zurückgenommen werden.','ما فيك ترجع عن هالخطوة.')].join('\n'),go); });
    all('[data-wso-inv]',x=>x.onclick=()=>invoiceModal(x.getAttribute('data-wso-inv')));
    all('[data-wso-acc]',x=>x.onclick=()=>accountModal(x.getAttribute('data-wso-acc')));
    all('[data-wso-pay]',x=>x.onclick=()=>payModal(x.getAttribute('data-wso-pay')));
    all('[data-wso-copy]',x=>x.onclick=async()=>{ const g=toBuy(state.list)[Number(x.getAttribute('data-wso-copy'))]; try{ await navigator.clipboard.writeText(g.rows.map(r=>r.nr+'\t'+r.menge).join('\n')); toast(T('Kopiert.','انتسخت.')); }catch(y){ toast(T('Kopieren nicht möglich.','ما زبط النسخ.')); } });
    all('[data-wso-bought]',x=>x.onclick=()=>{ const g=toBuy(state.list)[Number(x.getAttribute('data-wso-bought'))];
      askConfirm(T('Als bestellt markieren?','تعلّمها إنها انطلبت؟'),[g.lieferant,g.rows.length+' '+T('Artikel','قطعة'),T('Hier wird nichts bestellt, nur der Stand geändert.','هون ما بينطلب شي، بس بتتغير الحالة.')].join('\n'),async()=>{
        for(const z of g.rows.flatMap(r=>r.zeilen)){ const r=await rpc('tt_owner_line_set',{p_line:z,p_state:'bestellt'}); if(r.error){ toast(errText(r.error)); break; } }
        load(); }); });
  }
  function page(){
    if(!dev()){ toast(T('Nur für den Inhaber.','للمالك فقط.')); session.page='dashboard'; return render(); }
    state.since=WP.TTKonto.opened();
    if(state.tab==='shop') return WP.TTKonto.shopPage();
    draw(); if(!state.loading) load();
  }

  // ---- the workshop's own orders (Teiltool catalogue)
  const mine={data:null, open:false, error:'', busy:false};
  async function loadMine(){
    mine.busy=true; mine.error='';
    const r=await rpc('tt_my_orders',{p_company:session.company.id,p_days:365});
    mine.busy=false; if(r.error) mine.error=errText(r.error); else mine.data=r.data;
    const box=document.getElementById('tkMine'); if(box) box.innerHTML=mineInner();
  }
  function mineInner(){
    if(mine.error) return '<div class="alert">'+e(mine.error)+'</div>';
    if(!mine.data) return '<div class="muted">'+e(T('Lädt …','جارٍ التحميل …'))+'</div>';
    const list=mine.data.bestellungen||[], paid=mine.data.zahlungen||[];
    return (list.length?list.map(o=>'<details style="border-top:1px solid #eee;padding:8px 0"><summary><b><bdi dir="ltr">'+e(o.nummer)+'</bdi></b> · '+day(o.datum)+' · '+eur(o.betrag)+' · '+e(o.status==='bestellt'?T('In Arbeit','قيد التجهيز'):label(o.status))+'</summary>'+
      (o.positionen||[]).map(p=>'<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0"><span style="min-width:0;overflow-wrap:anywhere">'+p.menge+' × '+e(p.titel)+(p.marke?' · '+e(p.marke):'')+'</span><span style="white-space:nowrap">'+eur(p.summe)+'</span></div>').join('')+
      '<div class="muted">'+eur(o.netto)+' '+e(T('netto','صافي'))+' · '+e(T('zahlbar bis','الدفع لحد'))+' '+day(o.faellig)+(o.rechnung?' · '+e(T('Rechnung','فاتورة'))+' <bdi dir="ltr">'+e(o.rechnung)+'</bdi>':'')+(o.notiz?'<br>'+e(o.notiz):'')+'</div></details>').join(''):'<div class="muted">'+e(T('Noch keine Bestellungen.','لسا ما في طلبات.'))+'</div>')+
      (paid.length?'<p style="margin:8px 0 0"><b>'+e(T('Zahlungen','الدفعات'))+'</b></p>'+paid.map(z=>'<div class="muted">'+day(z.datum)+' · '+eur(z.betrag)+' · '+e(label(z.art))+'</div>').join(''):'');
  }
  function mineHtml(){ return '<details class="card" id="tkMineBox"'+(mine.open?' open':'')+'><summary><b>'+e(T('Meine Bestellungen','طلباتي'))+'</b></summary><div id="tkMine">'+(mine.open?mineInner():'')+'</div></details>'; }
  function bindMine(){ const d=document.getElementById('tkMineBox'); if(d) d.ontoggle=()=>{ const was=mine.open; mine.open=d.open; if(d.open&&!was){ document.getElementById('tkMine').innerHTML=mineInner(); loadMine(); } }; }
  // Workshops page: the account of one workshop, read fresh before it is changed.
  async function editAccount(id,name){
    if(name) state.names[id]=name;
    const r=await rpc('tt_owner_accounts'); if(r.error) return toast(errText(r.error));
    state.accounts=r.data||[]; accountModal(id);
  }
  async function openAccount(companyId,f){
    return rpc('tt_owner_account_set',{p_company:companyId,p_margin:f.marge,p_address:f.adresse?Object.assign({},f.adresse,f.telefon?{telefon:f.telefon}:{}):null});
  }
  if(WP.hook) WP.hook('afterLogin',()=>{ mine.data=null; mine.open=false; state.list=null; state.accounts=null; state.tab='orders'; });
  Object.assign(WP.WsOrders,{tabs, bindTabs, mineHtml, bindMine, loadMine, openAccount, editAccount});
  WP.pages=WP.pages||{}; WP.pages.wsOrders=page;
})(typeof window!=='undefined'?window:globalThis);
