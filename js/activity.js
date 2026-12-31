/* Activity log in the cloud (owner 10.12.2026): "every employee, everything they did".
 *
 * Data changes (customers, vehicles, orders, invoices, purchases, stock, expenses, cash, employees,
 * working hours) are recorded by the DATABASE itself (trigger wp_log_change, supabase/activity/).
 * This file adds what only the app knows: sign-in, sign-out, which page was opened, print/PDF,
 * and the app's own audit events. Who did it (name, role) is set by the server, never by the app.
 * Entries cannot be changed or deleted by anyone in the app. Only the workshop owner reads them.
 */
(function(W){
  var WP = W.WP = W.WP || {};
  var KEY = 'wp_activity_q_v1', MAX = 500;

  /* ---- pure helpers (tested in Node) ---- */
  function device(ua){
    ua = String(ua || '');
    var os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    var br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    return [os, br].filter(Boolean).join(' · ') || 'Browser';
  }
  // audit('invoice.create','RE-…') -> {action:'invoice.create', entity:'invoice', label:'RE-…'}
  function fromAudit(action, detail){
    action = String(action || ''); var dot = action.indexOf('.');
    return { action: action.slice(0, 40), entity: dot > 0 ? action.slice(0, dot) : action, label: String(detail == null ? '' : detail).slice(0, 200) };
  }
  // A page opened again within 2 minutes is not logged twice.
  function pageDue(last, page, now){ return !(last && last.page === page && now - last.at < 120000); }
  function enqueue(q, item){ q = Array.isArray(q) ? q.slice() : []; q.push(item); while(q.length > MAX) q.shift(); return q; }

  WP.ActivityCore = { device: device, fromAudit: fromAudit, pageDue: pageDue, enqueue: enqueue, MAX: MAX };
  if(typeof document === 'undefined') return;     // Node tests: pure part only

  function readQ(){ try{ return JSON.parse(localStorage.getItem(KEY) || '[]') || []; }catch(e){ return []; } }
  function writeQ(q){ try{ localStorage.setItem(KEY, JSON.stringify(q)); }catch(e){} }
  function cid(){ try{ return session && session.company && session.company.id; }catch(e){ return null; } }
  var DEV = device(navigator.userAgent);

  function log(action, entity, entityId, label){
    var c = cid(); if(!c || !W.supabaseClient) return;
    writeQ(enqueue(readQ(), { company_id: String(c), action: String(action).slice(0, 40), entity: String(entity || '').slice(0, 60),
      entity_id: String(entityId == null ? '' : entityId).slice(0, 80), label: String(label == null ? '' : label).slice(0, 200), device: DEV,
      at: new Date().toISOString() }));
    soon();
  }
  var timer = null, busy = false;
  function soon(){ if(timer) return; timer = setTimeout(function(){ timer = null; flush(); }, 3000); }
  async function flush(){
    if(busy) return false; var sb = W.supabaseClient; if(!sb || navigator.onLine === false) return false;
    var q = readQ(); if(!q.length) return true;
    busy = true;
    try{
      var batch = q.slice(0, 100).map(function(x){ return { company_id: x.company_id, action: x.action, entity: x.entity, entity_id: x.entity_id,
        label: x.label, device: x.device, changes: x.at ? { app_time: x.at } : null }; });
      var r = await sb.from('wp_activity').insert(batch, { returning: 'minimal' });
      if(r && r.error){
        // table missing / not a member any more: keep a short queue, never block the app
        if(/relation|does not exist|row-level|permission/i.test(r.error.message || '')) writeQ(q.slice(-50));
        return false;
      }
      writeQ(readQ().slice(batch.length));
      if(readQ().length) soon();
      return true;
    }catch(e){ return false; } finally { busy = false; }
  }

  // app audit events -> cloud
  var origAudit = W.audit;
  if(typeof origAudit === 'function'){
    W.audit = function(action, detail){
      var r = origAudit.apply(this, arguments);
      try{ var a = fromAudit(action, detail); log(a.action, a.entity, '', a.label); }catch(e){}
      return r;
    };
  }
  // pages opened
  var last = null;
  WP.hook('afterRender', function(s){
    try{
      if(!s || !s.user || !s.page) return;
      var now = Date.now(); if(!pageDue(last, s.page, now)) return;
      last = { page: s.page, at: now }; log('page', s.page, '', '');
    }catch(e){}
  });
  // print / PDF of documents
  ['exportPrint', 'exportPDF'].forEach(function(fn){
    var orig = W[fn]; if(typeof orig !== 'function') return;
    W[fn] = function(type, id){
      try{
        var rows = (db && db[type]) || [], rec = rows.find ? rows.find(function(x){ return x.id === id; }) : null;
        log(fn === 'exportPDF' ? 'pdf' : 'print', type, id, rec && (rec.number || rec.plate || rec.name) || '');
      }catch(e){}
      return orig.apply(this, arguments);
    };
  });
  setInterval(function(){ flush(); }, 30000);
  W.addEventListener('online', function(){ flush(); });

  /* ---- owner page: who did what ---- */
  var ar = function(){ try{ return db.settings.uiLang === 'ar'; }catch(e){ return false; } };
  var T = function(de, a){ return ar() ? a : de; };
  var ENT = { customers:['Kunden','الزبائن'], vehicles:['Fahrzeuge','السيارات'], repairs:['Aufträge','أوامر الإصلاح'], appointments:['Termine','المواعيد'],
    invoices:['Rechnungen','الفواتير'], invoice:['Rechnung','فاتورة'], purchases:['Einkauf','المشتريات'], inventory:['Lager','المخزون'], tyres:['Reifenlager','مستودع الإطارات'], expenses:['Ausgaben','المصاريف'],
    expense:['Ausgabe','مصروف'], cash_entries:['Kasse','الصندوق'], cash_closings:['Kassenabschluss','إقفال الصندوق'], cash:['Kasse','الصندوق'], workshop_profiles:['Werkstatt-Angaben','بيانات الورشة'],
    wp_employees:['Mitarbeiter','الموظفون'], wp_time_entries:['Arbeitszeit','ساعات العمل'], estimates:['Kostenvoranschläge','عروض الأسعار'], dashboard:['Startseite','الرئيسية'],
    settings:['Einstellungen','الإعدادات'], reports:['Berichte','التقارير'], employees:['Mitarbeiter','الموظفون'], taxbook:['Steuerbuchhaltung','المحاسبة الضريبية'],
    journal:['Buchungsjournal','دفتر القيود'], cashbook:['Kassenbuch','دفتر الصندوق'], audit:['Aktivitätsprotokoll','سجل النشاط'], staff:['Zugänge','حسابات الموظفين'] };
  var ACT = { insert:['angelegt','أُنشئ'], update:['geändert','عُدِّل'], delete:['gelöscht','حُذف'], page:['Seite geöffnet','فتح صفحة'], login:['Anmeldung','تسجيل دخول'],
    logout:['Abmeldung','تسجيل خروج'], print:['gedruckt','طباعة'], pdf:['PDF erstellt','PDF'] };
  function ent(k){ var e = ENT[k]; return e ? T(e[0], e[1]) : k; }
  function act(k){ var a = ACT[k]; return a ? T(a[0], a[1]) : k; }
  function short(v){ if(v === null || v === undefined || v === '') return '—'; var s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 60 ? s.slice(0, 57) + '…' : s; }
  function changesText(row){
    var c = row.changes; if(!c || typeof c !== 'object') return '';
    if(row.action === 'delete') return T('Inhalt vor dem Löschen gespeichert', 'المحتوى قبل الحذف محفوظ');
    if(c._gekuerzt) return T('große Änderung', 'تعديل كبير');
    return Object.keys(c).filter(function(k){ return k !== 'app_time'; }).slice(0, 6).map(function(k){
      var v = c[k]; return Array.isArray(v) ? k + ': ' + short(v[0]) + ' → ' + short(v[1]) : k + ': ' + short(v);
    }).join(' · ');
  }
  var st = { cid: null, staff: null, rows: [], user: '', kind: 'all', from: '', to: '', loading: false, error: '', more: false };
  function iso(d){ return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  async function loadStaff(){
    try{ var r = await W.supabaseClient.rpc('wp_staff_directory', { p_company: st.cid }); st.staff = (r && r.data) || []; }catch(e){ st.staff = []; }
  }
  async function load(append){
    var sb = W.supabaseClient; if(!sb){ st.error = 'offline'; return draw(); }
    st.loading = true; draw();
    var q = sb.from('wp_activity').select('id,at,user_id,user_name,role,source,action,entity,entity_id,label,changes,device')
      .eq('company_id', st.cid).gte('at', new Date(st.from + 'T00:00:00').toISOString()).lte('at', new Date(st.to + 'T23:59:59.999').toISOString()).order('at', { ascending: false });
    if(st.user) q = q.eq('user_id', st.user);
    if(st.kind === 'changes') q = q.eq('source', 'db');
    else if(st.kind === 'visits') q = q.in('action', ['page', 'login', 'logout', 'print', 'pdf']);
    var offset = append ? st.rows.length : 0;
    var r = await q.range(offset, offset + 299);
    st.loading = false;
    if(r.error){ st.error = r.error.message || 'error'; if(!append) st.rows = []; return draw(); }
    st.error = ''; st.rows = append ? st.rows.concat(r.data || []) : (r.data || []); st.more = (r.data || []).length === 300;
    draw();
  }
  function draw(){
    var el = document.getElementById('content'); if(!el || session.page !== 'audit') return;
    var opts = '<option value="">' + T('Alle Mitarbeiter', 'كل الموظفين') + '</option>' + (st.staff || []).map(function(m){
      return '<option value="' + esc(m.user_id) + '"' + (m.user_id === st.user ? ' selected' : '') + '>' + esc((m.display_name || '') + ' (' + ((WP.Staff && WP.Staff.roleName) ? WP.Staff.roleName(m.role) : m.role) + ')') + '</option>'; }).join('');
    var kinds = [['all', T('Alles', 'الكل')], ['changes', T('Nur Änderungen', 'التعديلات فقط')], ['visits', T('Anmeldungen und Seiten', 'الدخول والصفحات')]]
      .map(function(k){ return '<option value="' + k[0] + '"' + (k[0] === st.kind ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('');
    var rows = st.rows.map(function(x){
      var when = new Date(x.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      var who = esc(x.user_name || '—') + (x.role ? ' <span class="muted">(' + esc((WP.Staff && WP.Staff.roleName) ? WP.Staff.roleName(x.role) : x.role) + ')</span>' : '');
      var what = x.entity === 'wp_time_entries' && /^a-/.test(x.entity_id || '') ? T('Urlaub / Abwesenheit', 'إجازة / غياب') + ': ' + act(x.action) : x.entity === 'wp_time_entries' ? (x.action === 'insert' ? T('Kommen', 'حضور') : x.action === 'update' && x.changes && x.changes.end_at ? T('Gehen', 'انصراف') : act(x.action)) : act(x.action);
      return [esc(when), who, esc(what), esc(ent(x.entity)), esc(x.entity === 'wp_time_entries' ? '' : (x.label || x.entity_id || '')), '<span class="muted" style="font-size:12px">' + esc(changesText(x)) + (x.device ? ' · ' + esc(x.device) : '') + '</span>'];
    });
    el.innerHTML = head(T('Aktivitätsprotokoll', 'سجل النشاط')) +
      '<div class="card" style="padding:12px;margin:0 0 12px"><div class="toolbar" style="flex-wrap:wrap;gap:8px">' +
      '<select id="acUser">' + opts + '</select><select id="acKind">' + kinds + '</select>' +
      '<label>' + T('von', 'من') + ' <input type="date" id="acFrom" value="' + st.from + '"></label><label>' + T('bis', 'إلى') + ' <input type="date" id="acTo" value="' + st.to + '"></label>' +
      '<button class="btn primary" id="acGo">' + T('Anzeigen', 'عرض') + '</button></div>' +
      '<div class="muted" style="font-size:12px;margin-top:6px">' + T('Änderungen erfasst die Datenbank selbst; Einträge kann niemand ändern oder löschen.', 'التعديلات تسجّلها قاعدة البيانات نفسها، ولا يستطيع أحد تعديل السجل أو حذفه.') + '</div></div>' +
      (st.error ? '<div class="card" style="border-left:4px solid #c62828;padding:12px">' + esc(st.error === 'offline' ? T('Keine Verbindung.', 'لا يوجد اتصال.') : st.error) + '</div>' : '') +
      (st.loading && !st.rows.length ? '<p class="muted">' + T('Lade …', 'جارٍ التحميل …') + '</p>' :
        table([T('Zeit', 'الوقت'), T('Mitarbeiter', 'الموظف'), T('Aktion', 'الحركة'), T('Bereich', 'القسم'), T('Was', 'ماذا'), T('Details', 'التفاصيل')], rows)) +
      (st.more ? '<div class="toolbar"><button class="btn" id="acMore">' + T('Mehr laden', 'تحميل المزيد') + '</button></div>' : '');
    var g = function(id){ return document.getElementById(id); };
    g('acGo').onclick = function(){ st.user = g('acUser').value; st.kind = g('acKind').value; st.from = g('acFrom').value || st.from; st.to = g('acTo').value || st.to; load(false); };
    if(g('acMore')) g('acMore').onclick = function(){ load(true); };
  }
  // From the staff list: "Aktivitäten" next to a name.
  function openFor(userId){
    var c = cid(); var d = new Date();
    st.cid = c; st.rows = []; st.user = userId || ''; st.kind = 'all'; st.to = iso(d); d.setDate(d.getDate() - 7); st.from = iso(d);
    if(typeof goPage === 'function') goPage('audit'); else { session.page = 'audit'; render(); }
  }
  function page(){
    var c = cid();
    if(st.cid !== c){ st.cid = c; st.staff = null; st.rows = []; st.user = ''; var d = new Date(); st.to = iso(d); d.setDate(d.getDate() - 7); st.from = iso(d); }
    draw();
    (st.staff ? Promise.resolve() : loadStaff()).then(function(){ load(false); });
  }
  WP.Activity = { log: log, flush: flush, page: page, openFor: openFor, _state: st };
})(typeof window !== 'undefined' ? window : this);
