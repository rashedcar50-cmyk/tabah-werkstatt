// Teiltool catalogue for workshops (owner 20.12.2026): vehicle -> category -> parts with the workshop price and
// live availability (next working day / later / not available). The public shop stays as it is; the data comes
// from the company's own server: the catalogue lists are public, prices and availability only for a signed-in,
// active workshop (POST /wp/katalog/verfuegbarkeit). Supplier names and purchase prices never reach this page.
// Until the owner opens it for all workshops (WP.KATALOG_OPEN) only the platform owner sees the page.
(function(W){
  const API='https://teiltool-fahrzeugsuche.onrender.com';
  const SHOP='https://teiltool24.de';
  const MAX=30;
  const WP=W.WP=W.WP||{};
  const state={vehicle:null, kbaHits:[], cats:null, catQ:'', cat:null, items:[], page:1, totalPages:0, mode:'',
    number:'', loading:'', error:'', note:'', avail:{}, availError:'', qty:{}, onlyAvail:false, cart:{}, info:null,
    konto:null, kontoAt:0, lieferung:'abholung', notiz:'', ordering:false, done:null, request:null};

  const lang=()=>{ try{ return (db.settings||{}).uiLang==='ar'?'ar':'de'; }catch(x){ return 'de'; } };
  const L=(de,ar)=>lang()==='ar'?ar:de;
  const e=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const eur=v=>{ const n=Number(v); return Number.isFinite(n)?n.toFixed(2).replace('.',',')+' €':''; };
  const money=v=>'<bdi dir="ltr">'+e(eur(v))+'</bdi>';     // amounts stay "36,56 €" also in Arabic

  // ---------------------------------------------------------------- pure helpers (tested in tests/run.js)
  // Availability for a quantity: steps [{tage, menge}] (menge null = no number, orderable).
  function status(v, qty){
    qty=Math.max(1, Number(qty)||1);
    const steps=(v&&Array.isArray(v.stufen)?v.stufen:[]).slice().sort((a,b)=>a.tage-b.tage);
    if(!steps.length) return {code:'nein'};
    let have=0;
    for(const s of steps){
      const day=Math.max(0, Number(s.tage)||0);
      if(s.menge==null || !Number.isFinite(Number(s.menge))) return {code:day<=1?'morgen':'spaeter', tage:day};
      have+=Number(s.menge);
      if(have>=qty) return {code:day<=1?'morgen':'spaeter', tage:day};
    }
    return {code:'teil', menge:have};
  }
  // The day a part arrives (owner 23.12.2026: "tomorrow" was wrong before Christmas). Counted in working days Monday to
  // Friday without the holidays of all German states, 24.12. and 31.12. Orders after 16:00 leave the next working day.
  function free(d){
    const y=d.getFullYear(), a=y%19, b=Math.floor(y/100), c=y%100, h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
    const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7, m=Math.floor((a+11*h+22*l)/451), n=h+l-7*m+114;
    const easter=Date.UTC(y, Math.floor(n/31)-1, n%31+1), day=Math.round((Date.UTC(y, d.getMonth(), d.getDate())-easter)/864e5);
    return d.getDay()%6===0 || [-2,1,39,50].includes(day) || ['1.1','1.5','3.10','24.12','25.12','26.12','31.12'].includes(d.getDate()+'.'+(d.getMonth()+1));
  }
  function arrival(days, now){
    const d=new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let left=Math.max(1, Number(days)||1)+(now.getHours()>=16 && !free(d) ? 1 : 0);
    if(free(d)) left++;                                     // ordered on a free day: handled on the next working day
    while(left>0){ d.setDate(d.getDate()+1); if(!free(d)) left--; }
    return d;
  }
  function statusText(st, now){
    now=now||new Date();
    if(st.code==='morgen' || st.code==='spaeter'){
      const d=arrival(st.tage, now), next=new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
      if(d.getTime()===next.getTime()) return {cls:'ok', text:L('Morgen da','تصل بكرا')};
      const on=d.toLocaleDateString(lang()==='ar'?'ar-u-nu-latn':'de-DE',{weekday:'long'})+' '+String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.';
      return {cls:st.code==='morgen'?'ok':'mid', text:L('Voraussichtlich ','متوقع توصل ')+on};
    }
    if(st.code==='teil') return {cls:'mid', text:L('Nur '+st.menge+' Stück','متوفر '+st.menge+' فقط')};
    return {cls:'no', text:L('Nicht lieferbar','غير متوفرة')};
  }
  // Category tree -> leaves with their path, without empty ones.
  function leaves(tree){
    const out=[];
    (function walk(list, path){
      (list||[]).forEach(c=>{
        if(!c || c.empty) return;
        const p=path.concat(String(c.name||''));
        if(c.children && c.children.length) walk(c.children, p); else if(/^\d{1,9}$/.test(String(c.id))) out.push({id:String(c.id), name:String(c.name||''), path:p.join(' › ')});
      });
    })(tree, []);
    return out;
  }
  function findLeaves(all, q){
    const words=String(q||'').toLowerCase().split(/\s+/).filter(Boolean);
    if(!words.length) return [];
    return all.filter(c=>words.every(w=>c.path.toLowerCase().indexOf(w)>=0)).slice(0,40);
  }
  // Cart permalink of the shop: the shop's own cart page then adds the deposit lines itself.
  function cartUrl(cart){
    const parts=Object.keys(cart||{}).filter(v=>/^\d{6,20}$/.test(v) && cart[v].qty>0).map(v=>v+':'+Math.min(99, Math.floor(cart[v].qty)));
    return parts.length ? SHOP+'/cart/'+parts.join(',')+'?storefront=true' : '';
  }
  // Quantity the shop accepts: articles sold only in pairs (answer "paar") go up to the next even number.
  function fixQty(qty, paar){
    let q=Math.min(99, Math.max(1, Math.floor(Number(qty)||1)));
    if(paar){ q=Math.max(2, q); if(q%2) q=Math.min(98, q+1); }
    return q;
  }
  // Owner 20.12.2026: brake discs always two, unless the disc fits one side only (left/right). The server decides from
  // the shop title ("paar"); the catalogue's fitting position ("Vorderachse links") can make it one side only.
  function oneSide(m){
    const words=[].concat(m&&m.side||[], (m&&m.criteria||[]).filter(c=>c&&/einbau/i.test(String(c.name))).map(c=>c.value));
    return words.some(w=>/(^|[^a-zäöüß])(links|rechts)([^a-zäöüß]|$)/i.test(String(w||'')));
  }
  const isPair=(it,a)=>!!(a&&a.paar)&&!(it&&it.oneSide);
  function cartSum(cart){
    let net=0, gross=0;
    Object.keys(cart||{}).forEach(v=>{ const c=cart[v], p=c.price||{}; net+=Number(p.netto||0)*c.qty; gross+=Number(p.brutto||0)*c.qty; });
    return {netto:Math.round(net*100)/100, brutto:Math.round(gross*100)/100};
  }

  // ---------------------------------------------------------------- server
  async function bearer(){
    try{ const sb=W.supabaseClient; if(!sb) return ''; const {data}=await sb.auth.getSession(); return (data&&data.session&&data.session.access_token)||''; }
    catch(x){ return ''; }
  }
  async function call(path, opt){
    const ctl=new AbortController(), tm=setTimeout(()=>ctl.abort(), 25000);
    try{
      const r=await fetch(API+path, Object.assign({signal:ctl.signal}, opt||{}));
      let j=null; try{ j=await r.json(); }catch(x){}
      return {ok:r.ok, status:r.status, data:j};
    }catch(x){ return {ok:false, status:0, data:null}; }
    finally{ clearTimeout(tm); }
  }
  function errorText(r){
    const code=r&&r.data&&r.data.error;
    if(r.status===401) return L('Bitte neu anmelden, dann erneut versuchen.','سجّل الدخول من جديد ثم حاول مرة ثانية.');
    if(code==='locked') return L('Die Testzeit ist abgelaufen. Preise und Verfügbarkeit gibt es nach der Freischaltung.','انتهت فترة التجربة. الأسعار والتوفر بعد تفعيل الحساب.');
    if(code==='no_workshop') return L('Kein aktiver Werkstattzugang.','لا يوجد حساب ورشة فعّال.');
    if(r.status===429){ const s=Number(r.data&&r.data.retryAfter)||60; const m=Math.ceil(s/60); return L('Zu viele Abfragen. Bitte in '+m+' Min. erneut versuchen.','طلبات كثيرة. جرّب بعد '+m+' دقيقة.'); }
    if(r.status===404) return L('Preise und Verfügbarkeit sind noch nicht freigeschaltet.','الأسعار والتوفر لسا مش مفعّلين.');
    return L('Der Teiltool-Server antwortet gerade nicht.','سيرفر Teiltool ما عم يرد هلق.');
  }
  async function loadAvailability(body){
    state.availError='';
    const tok=await bearer();
    if(!tok){ state.availError=L('Bitte anmelden, um Preise und Verfügbarkeit zu sehen.','سجّل الدخول لتشوف الأسعار والتوفر.'); return; }
    const r=await call('/wp/katalog/verfuegbarkeit', {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+tok}, body:JSON.stringify(body)});
    if(!r.ok || !r.data || !Array.isArray(r.data.artikel)){ state.availError=errorText(r); return; }
    r.data.artikel.forEach(a=>{ state.avail[a.produkt]=a; if(a.handle) state.avail['h:'+a.handle]=a; });
    state.info={werkstattkunde:!!r.data.werkstattkunde, hinweis:String(r.data.hinweis||'')};
  }

  // Order on account from the catalogue (owner 20.12.2026): the workshop signs in to the program with its user name;
  // the shop itself only knows e-mail codes. The server adds the deposit lines like the shop cart (werkstattkatalog.py).
  function orderLines(cart){
    return Object.keys(cart||{}).filter(v=>/^\d{6,20}$/.test(v) && cart[v].qty>0).map(v=>({variant:Number(v), qty:Math.min(99, Math.floor(cart[v].qty))}));
  }
  async function loadKonto(force){
    if(!force && state.konto && Date.now()-state.kontoAt<300000) return;
    const tok=await bearer(); if(!tok) return;
    const r=await call('/wp/katalog/konto', {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+tok}, body:'{}'});
    if(r.ok && r.data){ state.konto=r.data; state.kontoAt=Date.now(); if(state.konto.konto && !state.konto.adresse) state.lieferung='abholung'; draw(); }
  }
  // One id per order: the same cart sent again after a lost answer is the order that is already stored, not a second one.
  function requestId(lines){
    const key=JSON.stringify([lines,state.lieferung]);
    if(!state.request || state.request.key!==key) state.request={key, id:newId()};
    return state.request.id;
  }
  function newId(){
    if(W.crypto&&crypto.randomUUID) return crypto.randomUUID();
    const b=crypto.getRandomValues(new Uint8Array(16)); b[6]=b[6]&15|64; b[8]=b[8]&63|128;
    return [...b].map((x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('');
  }
  // Own orders (server answer "eigene"): VAT on the net sum, like the invoice.
  const own=()=>!!(state.konto&&state.konto.eigene);
  function total(){
    const s=cartSum(state.cart); if(!own()) return s;
    const netto=Math.round((s.netto+(state.konto.konto&&state.lieferung==='versand'?Number(state.konto.versand_netto)||0:0))*100)/100;
    return {netto, brutto:Math.round(netto*119+Number.EPSILON*100)/100};
  }
  function orderError(r){
    const d=r&&r.data||{};
    if(d.message && [400,409,422].includes(r.status)) return d.message;
    return errorText(r);
  }
  function confirmOrder(){
    const lines=orderLines(state.cart); if(!lines.length) return;
    const sum=total(), k=state.konto||{};
    modal(L('Auf Rechnung bestellen','اطلب على الحساب'),
      '<p>'+lines.length+' '+e(L('Artikel','قطعة'))+' · '+money(sum.netto)+' '+e(L('netto','صافي'))+' · '+money(sum.brutto)+' '+e(L('brutto','شامل الضريبة'))+'</p>'+
      '<p>'+e(state.lieferung==='versand'?L('Versand an Ihre Lieferadresse','شحن لعنوان التوصيل تبعك'):L('Abholung: Hans-Koch-Ring 12, 21493 Schwarzenbek','استلام من: Hans-Koch-Ring 12, 21493 Schwarzenbek'))+'</p>'+
      '<p class="muted">'+e(own()?L('Ein Altteilpfand kommt bei einigen Teilen dazu. Zahlbar in '+(k.zahlungsziel||7)+' Tagen.','بعض القطع بينضاف عليها عربون القطعة القديمة. الدفع خلال '+(k.zahlungsziel||7)+' أيام.'):L('Altteilpfand und Versand kommen dazu. Zahlbar in '+(k.zahlungsziel||7)+' Tagen; die Rechnung kommt per E-Mail.','بينضاف عربون القطع القديمة والشحن. الدفع خلال '+(k.zahlungsziel||7)+' أيام، والفاتورة بتوصل بالإيميل.'))+'</p>',
      ()=>{ closeModal(); placeOrder(); }, L('Jetzt bestellen','اطلب هلق'));
  }
  async function placeOrder(){
    if(state.ordering) return;
    const lines=orderLines(state.cart); if(!lines.length) return;
    const tok=await bearer(); if(!tok){ toast(L('Bitte neu anmelden.','سجّل الدخول من جديد.')); return; }
    state.ordering=true; state.done=null; draw();
    const r=await call('/wp/katalog/bestellen', {method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+tok},
      body:JSON.stringify({lines, request:requestId(lines), lieferung:state.lieferung, notiz:String(state.notiz||'').slice(0,300)})});
    state.ordering=false;
    if(r.ok && r.data && r.data.ok){
      state.done=r.data; state.cart={}; state.notiz=''; state.request=null;
      toast(L('Bestellung '+r.data.bestellung+' aufgegeben.','انطلبت الطلبية '+r.data.bestellung+'.'));
      loadKonto(true);
      if(r.data.eigene && WP.WsOrders) WP.WsOrders.loadMine();
    } else { toast(orderError(r)); state.done={error:orderError(r)}; }
    draw();
  }

  // ---------------------------------------------------------------- steps
  async function setVehicle(v){
    state.vehicle=v; state.kbaHits=[]; state.cats=null; state.cat=null; state.items=[]; state.mode=''; state.error='';
    state.loading=L('Lade Kategorien …','جارٍ تحميل الأقسام …'); draw();
    const r=await call('/fz/categories?vehicle='+encodeURIComponent(v.id));
    state.loading='';
    if(!r.ok || !r.data){ state.error=errorText(r); return draw(); }
    state.cats=leaves(r.data.categories||[]);
    draw();
    const q=document.getElementById('tkCatQ'); if(q) try{ q.focus(); }catch(x){}
  }
  function vehicleLabel(v){
    const y=x=>x?String(x).slice(0,4):'';
    return [v.make, v.model, v.engine, v.kw?Math.round(v.kw)+' kW':'', (v.from||v.to)?y(v.from)+'–'+(y(v.to)||'…'):''].filter(Boolean).join(' · ');
  }
  function clearVehicle(){ state.vehicle=null; state.kbaHits=[]; state.cats=null; state.cat=null; state.catQ=''; state.items=[]; state.mode=''; state.error=''; state.note=''; }
  async function byKba(hsn, tsn){
    if(!WP.Teiltool) return;
    clearVehicle();             // a new key number replaces the vehicle chosen before (its choices would stay hidden) state.loading=L('Suche Fahrzeug …','جارٍ البحث عن السيارة …'); draw();
    const r=await WP.Teiltool.kba(hsn, tsn);
    state.loading='';
    if(r.error){ state.error=r.error==='input'?L('HSN 4 Ziffern, TSN 3 Zeichen.','HSN أربع أرقام و TSN ثلاث خانات.'):L('Fahrzeugsuche gerade nicht erreichbar.','بحث السيارة غير متاح هلق.'); return draw(); }
    const list=(r.vehicles||[]).filter(v=>v&&v.vehicleId);
    if(!list.length){ state.error=L('Kein Fahrzeug zu dieser Schlüsselnummer.','ما في سيارة بهالرقم.'); return draw(); }
    if(list.length===1) return setVehicle({id:String(list[0].vehicleId), label:vehicleLabel(list[0])});
    state.kbaHits=list.slice(0,15); draw();
  }
  async function fromOwnVehicle(id){
    const v=(typeof companyRows==='function'?companyRows('vehicles'):[]).find(x=>String(x.id)===String(id));
    if(!v) return;
    if(/^\d{1,9}$/.test(String(v.catalogVehicleId||''))) return setVehicle({id:String(v.catalogVehicleId), label:[v.plate, v.make, v.model].filter(Boolean).join(' · ')});
    if(v.hsn && v.tsn) return byKba(v.hsn, v.tsn);
    state.error=L('Für dieses Fahrzeug fehlt die Schlüsselnummer (HSN/TSN).','هالسيارة ما إلها رقم مفتاح (HSN/TSN).'); draw();
  }
  async function loadParts(cat, page){
    state.cat=cat; state.page=page||1; state.mode='parts'; state.error=''; state.note='';
    if(state.page===1) state.items=[];
    state.loading=L('Suche passende Teile …','جارٍ البحث عن القطع المناسبة …'); draw();
    const r=await call('/fz/parts?vehicle='+encodeURIComponent(state.vehicle.id)+'&category='+encodeURIComponent(cat.id)+'&page='+state.page);
    if(!r.ok || !r.data){ state.loading=''; state.error=errorText(r); return draw(); }
    const found=(r.data.matches||[]).filter(m=>m&&/^\d{6,20}$/.test(String(m.productId)));
    state.totalPages=Number(r.data.totalPages)||1;
    state.items=state.items.concat(found.map(m=>({key:String(m.productId), id:String(m.productId), brand:m.brand, no:m.articleNo, name:m.name,
      image:m.image, oneSide:oneSide(m), side:(m.side||[]).join(', '), fit:(m.fit||[]).map(f=>f.value).slice(0,3), crit:(m.criteria||[]).filter(c=>!/Einbauposition/.test(c.name)).slice(0,4).map(c=>c.name+': '+c.value)})));
    if(!found.length && state.page<state.totalPages){ state.loading=''; return loadParts(cat, state.page+1); }
    state.loading=L('Prüfe Preise und Verfügbarkeit …','جارٍ فحص الأسعار والتوفر …'); draw();
    const ids=found.map(m=>String(m.productId)).filter(id=>!state.avail[id]);
    for(let i=0;i<ids.length;i+=MAX) await loadAvailability({produkte:ids.slice(i,i+MAX)});
    if(!state.availError) state.items=state.items.filter(it=>state.avail[it.key]);     // not on sale: left out
    state.loading=''; draw(); if(state.page===1) toResults();
  }
  async function byNumber(q){
    q=String(q||'').trim(); if(q.length<3) return;
    state.mode='number'; state.number=q; state.items=[]; state.error=''; state.note='';
    state.loading=L('Suche Nummer …','جارٍ البحث عن الرقم …'); draw();
    const r=await call('/fz/nummer?q='+encodeURIComponent(q));
    if(!r.ok || !r.data){ state.loading=''; state.error=r.status===400?L('Ungültige Nummer.','رقم غير صالح.'):errorText(r); return draw(); }
    const seen={}, hits=(r.data.results||[]).filter(x=>x&&/^[a-z0-9][a-z0-9-]{0,199}$/.test(String(x.handle))&&!seen[x.handle]&&(seen[x.handle]=1)).slice(0,MAX);
    state.items=hits.map(x=>({key:'h:'+x.handle, handle:x.handle, brand:x.brand, no:x.number, name:'', note:x.exact?'':(x.type==='OE'?L('Vergleichsnummer (OE)','رقم مقارنة (OE)'):L('Ähnliche Nummer','رقم مشابه'))}));
    if(!hits.length){ state.loading=''; state.note=L('Nichts gefunden.','ما في نتيجة.'); return draw(); }
    state.loading=L('Prüfe Preise und Verfügbarkeit …','جارٍ فحص الأسعار والتوفر …'); draw();
    const handles=hits.map(x=>x.handle).filter(h=>!state.avail['h:'+h]);
    if(handles.length) await loadAvailability({handles});
    // Numbers of articles that are not on sale are left out once the server has answered.
    if(!state.availError){ state.items=state.items.filter(it=>state.avail[it.key]); if(!state.items.length) state.note=L('Nichts gefunden.','ما في نتيجة.'); }
    state.loading=''; draw(); toResults();
  }

  // ---------------------------------------------------------------- page
  function vehicleBox(){
    const own=(typeof companyRows==='function'?companyRows('vehicles'):[]).filter(v=>v.catalogVehicleId||(v.hsn&&v.tsn)).slice(0,500);
    return '<div class="card"><h3 style="margin-top:0">1 · '+e(L('Fahrzeug','السيارة'))+'</h3>'+
      (state.vehicle?'<p><b>✓ '+e(state.vehicle.label)+'</b> <button type="button" class="btn small ghost" id="tkVehReset">'+e(L('Anderes Fahrzeug','سيارة ثانية'))+'</button></p>':
      '<div class="toolbar" style="flex-wrap:wrap;gap:8px">'+
        (own.length?'<select id="tkOwn" style="min-width:220px"><option value="">'+e(L('Fahrzeug aus der Werkstatt …','سيارة من الورشة …'))+'</option>'+
          own.map(v=>'<option value="'+e(v.id)+'">'+e([v.plate, v.make, v.model].filter(Boolean).join(' · '))+'</option>').join('')+'</select>':'')+
        '<input id="tkHsn" placeholder="HSN" maxlength="4" inputmode="numeric" style="width:80px">'+
        '<input id="tkTsn" placeholder="TSN" maxlength="3" style="width:70px;text-transform:uppercase">'+
        '<button type="button" class="btn" id="tkKba">'+e(L('Suchen','بحث'))+'</button></div>'+
      (state.kbaHits.length?'<div style="margin-top:8px">'+e(L('Bitte das Fahrzeug wählen:','اختار السيارة:'))+'<br>'+state.kbaHits.map((v,i)=>'<button type="button" class="btn small" style="margin:3px" data-tk-hit="'+i+'">'+e(vehicleLabel(v))+'</button>').join('')+'</div>':''))+
      '<div class="toolbar" style="margin-top:10px;gap:8px"><input id="tkNum" placeholder="'+e(L('Oder Teilenummer / OE-Nummer','أو رقم القطعة / رقم OE'))+'" value="'+e(state.number)+'" style="min-width:220px"><button type="button" class="btn" id="tkNumGo">'+e(L('Nummer suchen','ابحث بالرقم'))+'</button></div></div>';
  }
  function catBox(){
    if(!state.vehicle || !state.cats) return '';
    const hits=findLeaves(state.cats, state.catQ);
    return '<div class="card"><h3 style="margin-top:0">2 · '+e(L('Was wird gebraucht?','شو القطعة المطلوبة؟'))+'</h3>'+
      '<input id="tkCatQ" placeholder="'+e(L('z. B. Bremsscheibe, Ölfilter, Zündkerze','مثلاً Bremsscheibe، Ölfilter'))+'" value="'+e(state.catQ)+'" style="width:100%;max-width:420px">'+
      (state.cat?'<p class="muted" style="margin:6px 0 0">✓ '+e(state.cat.path)+'</p>':'')+
      (hits.length?'<div style="margin-top:8px">'+hits.map(c=>'<button type="button" class="btn small" style="margin:3px" data-tk-cat="'+e(c.id)+'" title="'+e(c.path)+'">'+e(c.name)+'</button>').join('')+'</div>':
        (state.catQ?'<p class="muted">'+e(L('Keine Kategorie gefunden.','ما في قسم بهالاسم.'))+'</p>':''))+'</div>';
  }
  function itemCard(it){
    const a=state.avail[it.key]||null, pair=isPair(it,a), qty=fixQty(state.qty[it.key]||(pair?2:1), pair);
    const st=a?status(a.verfuegbar, qty):null, sx=st?statusText(st):null;
    const color={ok:'#1f7a3a', mid:'#9a6b00', no:'#b3261e'}[sx&&sx.cls]||'#666';
    const own=a&&a.werkstattpreis, price=own||(a&&a.preis);
    const inCart=a&&state.cart[a.variante];
    return '<div class="card" style="display:flex;gap:12px;align-items:flex-start">'+
      (it.image?'<img src="'+e(it.image)+'" alt="" loading="lazy" style="width:84px;height:84px;object-fit:contain;flex:none;background:#fff;border-radius:6px">':'')+
      '<div style="flex:1;min-width:0">'+
        '<div><b>'+e(it.brand||(a&&a.marke)||'')+' '+e(it.no||'')+'</b>'+(it.note?' <span class="muted">· '+e(it.note)+'</span>':'')+'</div>'+
        '<div>'+e(it.name||(a&&a.titel)||'')+(it.side?' · '+e(it.side):'')+'</div>'+
        (it.fit&&it.fit.length?'<div class="muted" style="font-size:12px">'+e(it.fit.join(' · '))+'</div>':'')+
        (it.crit&&it.crit.length?'<div class="muted" style="font-size:12px">'+e(it.crit.join(' · '))+'</div>':'')+
        (a?'<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:10px;align-items:center">'+
            '<span style="font-size:1.15em"><b>'+money(price.netto)+'</b> '+e(L('netto','صافي'))+'</span>'+
            '<span class="muted">'+money(price.brutto)+' '+e(L('brutto','شامل الضريبة'))+(own?' · '+e(L('Shop','بالمتجر'))+' '+money(a.preis.brutto):'')+'</span>'+
            (pair?'<span class="muted">'+e(L('Preis pro Stück · nur paarweise','السعر للقطعة · بتنباع زوج بس'))+'</span>':'')+
            (a.pfand?'<span class="muted">+ '+e(L('Altteilpfand','عربون القطعة القديمة'))+' '+money(a.pfand)+'</span>':'')+
          '</div>'+
          '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:8px;align-items:center">'+
            '<span style="color:'+color+';font-weight:700">● '+e(sx.text)+'</span>'+
            '<span class="muted" style="font-size:12px">'+e(a.verfuegbar.quelle==='live'?L('gerade geprüft','مفحوص هلق'):L('Stand letzte Nacht','حسب بيانات الليلة'))+'</span>'+
            '<label class="muted" style="font-size:12px">'+e(L('Menge','الكمية'))+' <input type="number" min="'+(pair?2:1)+'" step="'+(pair?2:1)+'" max="99" value="'+qty+'" data-tk-qty="'+e(it.key)+'" style="width:58px"></label>'+
            (st.code!=='nein'?'<button type="button" class="btn small'+(inCart?'':' primary')+'" data-tk-add="'+e(it.key)+'">'+e(inCart?L('Im Warenkorb ('+inCart.qty+')','بالسلة ('+inCart.qty+')'):L('In den Warenkorb','أضف للسلة'))+'</button>':'')+
          '</div>':
          (state.loading?'':'<div class="muted" style="margin-top:6px">'+e(state.availError||L('Preis und Verfügbarkeit nicht geladen.','السعر والتوفر ما انحملوا.'))+'</div>'))+
      '</div></div>';
  }
  function listBox(){
    if(state.mode!=='parts' && state.mode!=='number') return '';
    let list=state.items.slice();
    const want=it=>{ const p=isPair(it,state.avail[it.key]); return fixQty(state.qty[it.key]||(p?2:1), p); };
    if(state.onlyAvail) list=list.filter(it=>{ const a=state.avail[it.key]; return a && status(a.verfuegbar, want(it)).code!=='nein'; });
    const rank={morgen:0, spaeter:1, teil:2, nein:3};
    list.sort((x,y)=>{
      const a=state.avail[x.key], b=state.avail[y.key];
      if(!a||!b) return a?-1:b?1:0;
      const sa=status(a.verfuegbar, want(x)), sb=status(b.verfuegbar, want(y));
      return (rank[sa.code]-rank[sb.code]) || ((sa.tage||0)-(sb.tage||0)) || (Number((a.werkstattpreis||a.preis).netto)-Number((b.werkstattpreis||b.preis).netto));
    });
    const title=state.mode==='parts'?(state.cat?state.cat.name:''):L('Nummer','الرقم')+' '+state.number;
    return '<div class="card" id="tkList"><h3 style="margin:0 0 6px">3 · '+e(title)+' <span class="muted">('+state.items.length+')</span></h3>'+
      '<label class="muted" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="tkOnly" style="width:auto;min-height:0;margin:0"'+(state.onlyAvail?' checked':'')+'> '+e(L('Nur lieferbare','بس المتوفر'))+'</label>'+
      (state.info&&!state.info.werkstattkunde?'<p class="muted" style="margin:6px 0 0">'+e(L('Gezeigt werden Shop-Preise. Werkstattpreise nach Freischaltung als Werkstattkunde bei Teiltool24.','الأسعار المعروضة أسعار المتجر. أسعار الورش بعد تفعيل حسابك كورشة عند Teiltool24.'))+'</p>':'')+
      (state.availError?'<p class="alert" style="margin:6px 0 0">'+e(state.availError)+'</p>':'')+
      '</div>'+list.map(itemCard).join('')+
      (state.mode==='parts' && state.page<state.totalPages && !state.loading?'<div class="card" style="text-align:center"><button type="button" class="btn" id="tkMore">'+e(L('Weitere Teile laden','حمّل قطع زيادة'))+'</button></div>':'')+
      (state.info&&state.info.hinweis?'<p class="muted" style="font-size:12px">'+e(L(state.info.hinweis,'مدة التوصيل بأيام العمل وهي تقديرية. السعر والكمية النهائيين بيظهروا بالسلة.'))+'</p>':'');
  }
  function doneBox(){
    const d=state.done; if(!d) return '';
    if(d.error) return '<div class="card alert">'+e(d.error)+'</div>';
    return '<div class="card" style="border:2px solid #1f7a3a"><b>✓ '+e(L('Bestellung','الطلبية'))+' '+e(d.bestellung)+'</b><br>'+
      e(L('Betrag','المبلغ'))+': '+money(d.betrag)+' · '+e(L('zahlbar bis','الدفع لحد'))+' <bdi dir="ltr">'+e(String(d.faellig||'').split('-').reverse().join('.'))+'</bdi><br>'+
      '<span class="muted">'+e(d.eigene?L('Sie finden die Bestellung unter «Meine Bestellungen». Noch verfügbar: ','بتلاقي الطلبية تحت «طلباتي». الباقي من الحد: '):L('Die Rechnung kommt per E-Mail. Noch verfügbar: ','الفاتورة بتوصل بالإيميل. الباقي من الحد: '))+money(d.verfuegbar)+'</span></div>';
  }
  function accountBox(){
    const k=state.konto;
    if(k && k.eigene && !k.konto) return '<div class="alert" style="margin:8px 0">'+e(L('Mit diesem Zugang ist noch keine Bestellung möglich. Bitte wenden Sie sich an Teiltool24.','هالحساب لسا ما بيقدر يطلب. تواصل مع Teiltool24.'))+'</div>';
    if(!k || !k.konto) return '';
    if(k.gesperrt) return '<div class="alert" style="margin:8px 0">'+e(k.grund||L('Kauf auf Rechnung ist gerade gesperrt.','الشراء على الحساب موقوف هلق.'))+'</div>';
    return '<div style="border-top:1px solid #eee;margin-top:8px;padding-top:8px">'+
      '<div class="form-grid"><div class="field"><label>'+e(L('Lieferung','التسليم'))+'</label><select id="tkLief" style="width:auto">'+
      '<option value="abholung"'+(state.lieferung==='abholung'?' selected':'')+'>'+e(L('Abholung','استلام من المحل'))+'</option>'+
      (k.adresse?'<option value="versand"'+(state.lieferung==='versand'?' selected':'')+'>'+e(k.eigene?L('Lieferung','توصيل')+' ('+eur(k.versand_netto)+' '+L('netto','صافي')+')':L('Versand','شحن'))+'</option>':'')+'</select></div>'+
      '<div class="field"><label>'+e(L('Notiz (z. B. Kennzeichen)','ملاحظة (مثلاً رقم السيارة)'))+'</label><input id="tkNotiz" maxlength="300" value="'+e(state.notiz)+'"></div></div>'+
      '<p class="muted" style="font-size:12px;margin:4px 0">'+e(L('Noch verfügbar auf Rechnung: ','الباقي من حد الشراء على الحساب: '))+money(k.verfuegbar)+'</p>'+
      '<button type="button" class="btn primary" id="tkOrder"'+(state.ordering?' disabled':'')+'>'+e(state.ordering?L('Wird bestellt …','عم ينطلب …'):L('Auf Rechnung bestellen','اطلب على الحساب'))+'</button></div>';
  }
  function cartBox(){
    const keys=Object.keys(state.cart); if(!keys.length) return doneBox();
    const sum=total();
    return '<div class="card" style="border:2px solid #1f7a3a"><h3 style="margin-top:0">'+e(L('Warenkorb','السلة'))+' ('+keys.length+')</h3>'+
      keys.map(v=>{ const c=state.cart[v]; return '<div style="display:flex;justify-content:space-between;gap:8px;border-top:1px solid #eee;padding:4px 0"><span>'+c.qty+' × '+e(c.title)+'</span><span>'+money(c.price.netto*c.qty)+' <button type="button" class="btn small ghost" data-tk-del="'+e(v)+'">✕</button></span></div>'; }).join('')+
      '<p><b>'+e(L('Summe','المجموع'))+': '+money(sum.netto)+' '+e(L('netto','صافي'))+'</b> <span class="muted">· '+money(sum.brutto)+' '+e(L('brutto','شامل الضريبة'))+'</span></p>'+
      accountBox()+
      '<div class="toolbar" style="gap:8px;margin-top:8px">'+(own()?'':'<button type="button" class="btn '+(state.konto&&state.konto.konto?'':'primary')+'" id="tkCartGo">'+e(L('Im Teiltool24-Shop bestellen','اطلب من متجر Teiltool24'))+'</button>')+'<button type="button" class="btn ghost" id="tkCartClear">'+e(L('Leeren','فضّي السلة'))+'</button></div>'+
      (own()?'':'<p class="muted" style="font-size:12px;margin-bottom:0">'+e(L('«Im Shop bestellen» öffnet den Teiltool24-Warenkorb mit diesen Teilen (ersetzt den bisherigen Warenkorb); dort mit der E-Mail anmelden. Das Altteilpfand ergänzt der Shop.','«اطلب من المتجر» بيفتح سلة Teiltool24 بهالقطع (بتحل محل السلة القديمة) وبتسجّل دخول هناك بالإيميل. عربون القطع القديمة بيضيفه المتجر لحاله.'))+'</p>')+'</div>';
  }
  function draw(){
    const c=document.getElementById('content'); if(!c || session.page!=='ttKatalog') return;
    c.innerHTML=head(L('Teiltool-Katalog','كتالوج Teiltool'))+
      '<div class="card muted" style="font-size:13px">'+e(L('Teile für das Fahrzeug finden, mit Werkstattpreis und Lieferzeit: grün = morgen da, gelb = später, rot = nicht lieferbar.','دوّر على قطع السيارة مع سعر الورشة ومدة التوصيل: أخضر = بتوصل بكرا، أصفر = بعدين، أحمر = غير متوفرة.'))+'</div>'+
      vehicleBox()+catBox()+cartBox()+(Object.keys(state.cart).length?doneBox():'')+
      (state.loading?'<div class="card muted">'+e(state.loading)+'</div>':'')+
      (state.error?'<div class="card alert">'+e(state.error)+'</div>':'')+
      (state.note?'<div class="card muted">'+e(state.note)+'</div>':'')+
      listBox()+(own()&&WP.WsOrders?WP.WsOrders.mineHtml():'');
    bind(c);
    if(WP.WsOrders) WP.WsOrders.bindMine();
  }
  function toResults(){ const h=document.getElementById('tkList'); if(h&&h.scrollIntoView) try{ h.scrollIntoView({behavior:'smooth', block:'start'}); }catch(x){} }
  function bind(c){
    const $=id=>document.getElementById(id);
    if($('tkOwn')) $('tkOwn').onchange=ev=>{ if(ev.target.value) fromOwnVehicle(ev.target.value); };
    if($('tkKba')) $('tkKba').onclick=()=>byKba($('tkHsn').value, $('tkTsn').value);
    if($('tkVehReset')) $('tkVehReset').onclick=()=>{ clearVehicle(); draw(); };
    if($('tkNumGo')) $('tkNumGo').onclick=()=>byNumber($('tkNum').value);
    if($('tkNum')) $('tkNum').onkeydown=ev=>{ if(ev.key==='Enter') byNumber($('tkNum').value); };
    if($('tkCatQ')) $('tkCatQ').oninput=ev=>{ state.catQ=ev.target.value; const pos=ev.target.selectionStart; draw(); const n=$('tkCatQ'); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(x){} } };
    if($('tkOnly')) $('tkOnly').onchange=ev=>{ state.onlyAvail=ev.target.checked; draw(); };
    if($('tkMore')) $('tkMore').onclick=()=>loadParts(state.cat, state.page+1);
    if($('tkCartClear')) $('tkCartClear').onclick=()=>{ state.cart={}; draw(); };
    if($('tkCartGo')) $('tkCartGo').onclick=()=>{ const u=cartUrl(state.cart); if(u) W.open(u,'_blank','noopener'); };
    if($('tkLief')) $('tkLief').onchange=ev=>{ state.lieferung=ev.target.value==='versand'?'versand':'abholung'; if(own()) draw(); };
    if($('tkNotiz')) $('tkNotiz').oninput=ev=>{ state.notiz=ev.target.value; };
    if($('tkOrder')) $('tkOrder').onclick=confirmOrder;
    c.querySelectorAll('[data-tk-hit]').forEach(b=>b.onclick=()=>{ const v=state.kbaHits[Number(b.getAttribute('data-tk-hit'))]; if(v) setVehicle({id:String(v.vehicleId), label:vehicleLabel(v)}); });
    c.querySelectorAll('[data-tk-cat]').forEach(b=>b.onclick=()=>{ const cat=state.cats.find(x=>x.id===b.getAttribute('data-tk-cat')); if(cat) loadParts(cat, 1); });
    c.querySelectorAll('[data-tk-qty]').forEach(i=>i.onchange=()=>{ const key=i.getAttribute('data-tk-qty'); state.qty[key]=fixQty(i.value, isPair(state.items.find(x=>x.key===key), state.avail[key])); draw(); });
    c.querySelectorAll('[data-tk-add]').forEach(b=>b.onclick=()=>{
      const key=b.getAttribute('data-tk-add'), a=state.avail[key]; if(!a) return;
      const it=state.items.find(x=>x.key===key)||{}, pair=isPair(it,a), qty=fixQty(state.qty[key]||(pair?2:1), pair);
      state.cart[a.variante]={qty, title:[it.brand||a.marke, it.no||a.sku, it.name||a.titel].filter(Boolean).join(' '), price:a.werkstattpreis||a.preis};
      draw();
    });
    c.querySelectorAll('[data-tk-del]').forEach(b=>b.onclick=()=>{ delete state.cart[b.getAttribute('data-tk-del')]; draw(); });
  }
  function page(){
    if(typeof roleCan==='function' && !roleCan('ttKatalog')){ session.page='dashboard'; return render(); }
    draw();
    loadKonto(false);
  }
  // Open the page on one of the workshop's vehicles (vehicle list button).
  function open(vehicleId){
    if(vehicleId) clearVehicle();
    session.page='ttKatalog';
    if(typeof render==='function') render();
    if(vehicleId) fromOwnVehicle(vehicleId);
  }

  WP.Katalog={state, status, statusText, leaves, findLeaves, cartUrl, cartSum, fixQty, oneSide, isPair, open, orderLines};
  WP.pages=WP.pages||{}; WP.pages.ttKatalog=page;
  if(typeof module!=='undefined' && module.exports) module.exports=WP.Katalog;
})(typeof window!=='undefined'?window:globalThis);
