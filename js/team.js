/* Employees and working hours in the cloud (owner 10.12.2026).
 *
 * wp_employees / wp_time_entries (supabase/activity/migration-activity.sql):
 *  - the owner keeps the list and corrects hours; the accountant reads both (payroll);
 *  - every person whose login is linked to an employee clocks in and out for themselves
 *    ("Kommen" / "Gehen" on the start page). The server sets the clock times itself.
 *  - opening the app only ASKS (owner 31.12.2026): menu with "Kommen", "Gehen" and X. Nothing is booked by itself.
 * The old employee list on the owner's device is copied into the cloud once.
 */
(function(W){
  var WP = W.WP = W.WP || {};

  /* ---- pure helpers (tested in Node) ---- */
  function entryHours(e, nowMs){
    if(!e || !e.start_at) return 0;
    var s = Date.parse(e.start_at), en = e.end_at ? Date.parse(e.end_at) : null;
    if(!en) return 0;                                  // still running: not counted yet
    var h = (en - s) / 3600000 - Number(e.break_min || 0) / 60;
    return h > 0 ? Math.round(h * 100) / 100 : 0;
  }
  function monthRange(ym){
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from: ym + '-01', to: ym + '-' + String(last).padStart(2, '0') };
  }
  function summary(employees, entries){
    return (employees || []).map(function(emp){
      var mine = (entries || []).filter(function(x){ return x.employee_id === emp.id && x.start_at; });   // leave and sick days are not days at work
      var days = {}; mine.forEach(function(x){ days[x.work_date] = 1; });
      return { id: emp.id, name: emp.name, days: Object.keys(days).length,
        hours: Math.round(mine.reduce(function(a, x){ return a + entryHours(x); }, 0) * 100) / 100,
        open: mine.some(function(x){ return x.start_at && !x.end_at; }) };
    });
  }
  function csv(employees, entries){
    var byId = {}; (employees || []).forEach(function(e){ byId[e.id] = e.name; });
    var q = function(v){ v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var t = function(iso){ if(!iso) return ''; var d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    var lines = ['Mitarbeiter;Datum;Beginn;Ende;Pause (Min.);Stunden;Art;Notiz'];
    (entries || []).slice().sort(function(a, b){ return (byId[a.employee_id] || '').localeCompare(byId[b.employee_id] || '') || String(a.work_date).localeCompare(String(b.work_date)) || String(a.start_at).localeCompare(String(b.start_at)); })
      .forEach(function(x){ lines.push([byId[x.employee_id] || x.employee_id, x.work_date, t(x.start_at), t(x.end_at), x.break_min || 0, String(entryHours(x)).replace('.', ','), x.kind === 'clock' ? 'Stempel' : x.kind === 'auto' ? 'Stempel, Ende automatisch (Betriebsschluss)' : ({ vacation: 'Urlaub', sick: 'Krank', closed: 'Betrieb geschlossen', absent: 'Unentschuldigt' })[x.kind] || 'nachgetragen', x.note || ''].map(q).join(';')); });
    return lines.join('\r\n');
  }
  function fromLocal(list, cid){
    return (list || []).filter(function(e){ return e && e.companyId === cid && e.name; }).map(function(e){
      var sal = Number(e.salary); return { company_id: cid, id: String(e.id), name: String(e.name), job: String(e.role || ''), phone: String(e.phone || ''), salary: isFinite(sal) && e.salary !== '' ? sal : null };
    });
  }
  // A shift left open longer than this was forgotten: it no longer counts as "at work", the owner adds the end.
  var MAX_SHIFT = 16 * 3600000;
  function clockState(entries, nowMs){
    var open = null, stale = null;
    (entries || []).forEach(function(x){
      if(!x.start_at || x.end_at) return;
      var fresh = Date.parse(x.start_at) > nowMs - MAX_SHIFT;
      if(fresh){ if(!open || x.start_at > open.start_at) open = x; }
      else if(!stale || x.start_at > stale.start_at) stale = x;
    });
    return { open: open, stale: stale };
  }
  WP.TeamCore = { entryHours: entryHours, monthRange: monthRange, summary: summary, csv: csv, fromLocal: fromLocal, clockState: clockState };
  if(typeof document === 'undefined') return;

  var ar = function(){ try{ return db.settings.uiLang === 'ar'; }catch(e){ return false; } };
  var T = function(de, a){ return ar() ? a : de; };
  var sb = function(){ return W.supabaseClient; };
  var cid = function(){ try{ return session && session.company && session.company.id; }catch(e){ return null; } };
  var owner = function(){ return typeof isWorkshopOwner === 'function' && isWorkshopOwner(); };
  var uidCache = null;
  async function myUid(){ if(uidCache) return uidCache; try{ var r = await sb().auth.getSession(); uidCache = r && r.data && r.data.session && r.data.session.user && r.data.session.user.id; }catch(e){} return uidCache; }
  function newId(p){ return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function hm(iso){ if(!iso) return '—'; var d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function ymNow(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function todayLocal(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  var st = { cid: null, emps: null, entries: [], staff: [], month: ymNow(), sel: '', error: '', loading: false, migrated: {} };

  async function loadAll(){
    var c = cid(); if(!sb() || !c){ st.error = 'offline'; return draw(); }
    st.loading = true; draw();
    var e = await sb().from('wp_employees').select('*').eq('company_id', c).order('name');
    if(e.error){ st.loading = false; st.error = /relation|does not exist/i.test(e.error.message || '') ? 'setup' : (e.error.message || 'error'); return draw(); }
    st.emps = e.data || [];
    if(owner() && !st.emps.length && !st.migrated[c]){                    // old list on this device -> cloud, once
      st.migrated[c] = true;
      var rows = fromLocal(db.employees, c);
      if(rows.length){ var up = await sb().from('wp_employees').upsert(rows, { onConflict: 'company_id,id' }); if(!up.error) st.emps = rows.map(function(r){ return Object.assign({ active: true, hourly_rate: null, email: '', note: '', user_id: null, hire_date: null }, r); }); }
    }
    if(owner()){ try{ var d = await sb().rpc('wp_staff_directory', { p_company: c }); st.staff = (d && d.data) || []; }catch(x){ st.staff = []; } }
    var mr = monthRange(st.month);
    var t = await sb().from('wp_time_entries').select('*').eq('company_id', c).gte('work_date', mr.from).lte('work_date', mr.to).order('work_date').order('start_at');
    st.entries = t.error ? [] : (t.data || []);
    if(WP.Leave) try{ await WP.Leave.load(); }catch(x){}
    st.loading = false; st.error = ''; draw();
  }

  function draw(){
    var el = document.getElementById('content'); if(!el || session.page !== 'employees') return;
    var canW = owner();
    var top = head(T('Mitarbeiter & Lohn', 'الموظفون والرواتب'), canW ? '<button class="btn primary" id="tmAdd">' + T('Neuer Mitarbeiter', 'موظف جديد') + '</button>' : '') +
      ((WP.Staff && canW) ? WP.Staff.panel() : '');
    if(st.error){
      el.innerHTML = top + '<div class="card" style="padding:12px;border-left:4px solid #c62828">' + esc(st.error === 'setup' ? T('Die Datenbank ist für Mitarbeiter noch nicht eingerichtet.', 'قاعدة البيانات لم تُجهَّز للموظفين بعد.') : st.error === 'offline' ? T('Keine Verbindung.', 'لا يوجد اتصال.') : st.error) + '</div>';
      return bind(el);
    }
    if(!st.emps){ el.innerHTML = top + '<p class="muted">' + T('Lade …', 'جارٍ التحميل …') + '</p>'; return bind(el); }
    var staffName = function(u){ var m = (st.staff || []).find(function(x){ return x.user_id === u; }); return m ? (m.display_name || '✓') : (u ? '✓' : '—'); };
    var list = table([T('Name', 'الاسم'), T('Tätigkeit', 'الوظيفة'), T('Telefon', 'الهاتف'), T('Gehalt', 'الراتب'), T('Stundenlohn', 'أجر الساعة'), T('Zugang', 'حساب الدخول'), T('Status', 'الحالة'), ''],
      st.emps.map(function(x){ return [esc(x.name), esc(x.job || ''), esc(x.phone || '—'), x.salary == null ? '—' : money(x.salary), x.hourly_rate == null ? '—' : money(x.hourly_rate),
        esc(staffName(x.user_id)), x.active ? T('aktiv', 'فعّال') : T('ausgeschieden', 'غير فعّال'),
        canW ? '<button class="btn small" data-edit="' + esc(x.id) + '">' + T('Bearbeiten', 'تعديل') + '</button>' : '']; }));
    var sum = summary(st.emps, st.entries);
    var hours = table([T('Mitarbeiter', 'الموظف'), T('Arbeitstage', 'أيام العمل'), T('Stunden', 'الساعات'), ''],
      sum.map(function(s){ return [esc(s.name) + (function(){ var c = clockState(st.entries.filter(function(x){ return x.employee_id === s.id; }), Date.now());
          return (c.open ? ' <span class="badge">' + T('im Dienst', 'في الدوام') + '</span>' : '') + (c.stale ? ' <span class="status bad">' + T('Gehen fehlt', 'ناقص تسجيل خروج') + '</span>' : ''); })(), String(s.days), String(s.hours).replace('.', ','),
        '<button class="btn small" data-sel="' + esc(s.id) + '">' + T('Einträge', 'التفاصيل') + '</button>']; }));
    var detail = '';
    if(st.sel){
      var emp = st.emps.find(function(x){ return x.id === st.sel; }) || {};
      var mine = st.entries.filter(function(x){ return x.employee_id === st.sel; });
      detail = '<h3>' + esc(emp.name || '') + ' · ' + esc(st.month) + '</h3>' +
        (canW ? '<div class="toolbar"><button class="btn" id="tmAddTime">' + T('Zeit nachtragen', 'إضافة ساعات') + '</button></div>' : '') +
        table([T('Datum', 'التاريخ'), T('Beginn', 'البداية'), T('Ende', 'النهاية'), T('Pause', 'الاستراحة'), T('Stunden', 'الساعات'), T('Art', 'النوع'), T('Notiz', 'ملاحظة'), ''],
          mine.map(function(x){ if(!x.start_at) return [esc(x.work_date), '—', '—', '—', '—', esc(WP.Leave ? WP.Leave.kindName(x.kind) : x.kind), x.kind === 'sick' && x.note ? '<button class="btn small" data-lvdoc="' + esc(x.note) + '">📄 ' + T('Krankmeldung', 'المرضية') + '</button>' : esc(x.note || ''), canW ? '<button class="btn small bad" data-tdel="' + esc(x.id) + '">✕</button>' : ''];
            return [esc(x.work_date), hm(x.start_at), x.end_at ? hm(x.end_at) : clockState([x], Date.now()).open ? T('läuft', 'جارٍ') : '<span class="status bad">' + T('fehlt', 'ناقص') + '</span>', (x.break_min || 0) + ' min', String(entryHours(x)).replace('.', ','),
            x.kind === 'clock' ? T('Stempel', 'بصمة') : x.kind === 'auto' ? T('Ende automatisch', 'خروج تلقائي') : T('nachgetragen', 'يدوي'), esc(x.note || ''),
            canW ? '<button class="btn small" data-tedit="' + esc(x.id) + '">' + T('Ändern', 'تعديل') + '</button> <button class="btn small bad" data-tdel="' + esc(x.id) + '">✕</button>' : '']; }));
    }
    el.innerHTML = top + '<h3>' + T('Mitarbeiter', 'الموظفون') + '</h3>' + list + (WP.Leave ? WP.Leave.panel(st.emps) : '') +
      '<h3 style="margin-top:18px">' + T('Arbeitszeiten', 'ساعات العمل') + '</h3>' +
      '<div class="toolbar"><input type="month" id="tmMonth" value="' + st.month + '"><button class="btn" id="tmCsv">CSV ' + T('für die Lohnabrechnung', 'لكشف الرواتب') + '</button></div>' +
      hours + detail + (st.loading ? '<p class="muted">' + T('Lade …', 'جارٍ التحميل …') + '</p>' : '');
    bind(el);
  }

  function bind(el){
    if(WP.Leave) WP.Leave.bind(el, st.emps || [], loadAll);
    var g = function(id){ return document.getElementById(id); };
    if(g('tmAdd')) g('tmAdd').onclick = function(){ W.teamModal('emp', null); };
    if(g('tmMonth')) g('tmMonth').onchange = function(){ st.month = g('tmMonth').value || ymNow(); loadAll(); };
    if(g('tmCsv')) g('tmCsv').onclick = function(){
      var blob = new Blob(['﻿' + csv(st.emps, st.entries)], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Arbeitszeiten-' + st.month + '.csv'; document.body.appendChild(a); a.click(); a.remove();
      if(typeof audit === 'function') audit('time.export', st.month);
    };
    if(g('tmAddTime')) g('tmAddTime').onclick = function(){ W.teamModal('time', { employee_id: st.sel, work_date: todayLocal(), break_min: 0 }); };
    el.querySelectorAll('[data-edit]').forEach(function(b){ b.onclick = function(){ W.teamModal('emp', st.emps.find(function(x){ return x.id === b.dataset.edit; })); }; });
    el.querySelectorAll('[data-sel]').forEach(function(b){ b.onclick = function(){ st.sel = st.sel === b.dataset.sel ? '' : b.dataset.sel; draw(); }; });
    el.querySelectorAll('[data-tedit]').forEach(function(b){ b.onclick = function(){ W.teamModal('time', st.entries.find(function(x){ return x.id === b.dataset.tedit; })); }; });
    el.querySelectorAll('[data-tdel]').forEach(function(b){ b.onclick = function(){
      var x = st.entries.find(function(e){ return e.id === b.dataset.tdel; }); if(!x) return;
      askConfirm(T('Eintrag löschen?', 'حذف هذا السجل؟'), x.work_date + ' ' + hm(x.start_at) + '–' + hm(x.end_at), async function(){
        var r = await sb().from('wp_time_entries').delete().eq('company_id', x.company_id).eq('id', x.id);
        if(r.error) return toast(r.error.message); loadAll();
      });
    }; });
  }

  // One entry for both windows, by name, so that they come back after a restart (js/fenster-merk.js).
  W.teamModal = function(kind, x){ return kind === 'time' ? timeModal(x) : empModal(x); };
  function field(id, label, value, type, extra){ return '<div class="field"><label>' + label + '</label><input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value == null ? '' : value) + '" ' + (extra || '') + '></div>'; }
  function empModal(x){
    x = x || Object.assign({}, WP.Leave ? WP.Leave.defaults() : {});
    var opts = '<option value="">' + T('— kein Zugang —', '— بدون حساب —') + '</option>' + (st.staff || []).map(function(m){ return '<option value="' + esc(m.user_id) + '"' + (m.user_id === x.user_id ? ' selected' : '') + '>' + esc(m.display_name || m.user_id) + '</option>'; }).join('');
    modal(x.id ? T('Mitarbeiter bearbeiten', 'تعديل موظف') : T('Neuer Mitarbeiter', 'موظف جديد'),
      '<div class="form-grid">' + field('tmName', T('Name', 'الاسم'), x.name) + field('tmJob', T('Tätigkeit', 'الوظيفة'), x.job) + field('tmPhone', T('Telefon', 'الهاتف'), x.phone) +
      field('tmMail', T('E-Mail', 'البريد'), x.email, 'email') + field('tmSalary', T('Monatsgehalt (€)', 'الراتب الشهري (€)'), x.salary, 'number', 'step="0.01"') +
      field('tmRate', T('Stundenlohn (€)', 'أجر الساعة (€)'), x.hourly_rate, 'number', 'step="0.01"') + field('tmHire', T('Eintritt', 'تاريخ التعيين'), x.hire_date, 'date') +
      field('tmLeave', T('Urlaubstage pro Jahr', 'أيام الإجازة بالسنة'), x.leave_days, 'number', 'step="0.5" min="0" max="366"') + field('tmDay', T('Stunden pro Arbeitstag', 'ساعات يوم العمل'), x.day_hours, 'number', 'step="0.01" min="0.1" max="24"') +
      field('tmFrom', T('Stundenkonto zählt ab', 'حساب الساعات يبدأ من'), x.leave_from, 'date') +
      '<div class="field"><label>' + T('Zugang (für Kommen/Gehen)', 'حساب الدخول (للبصمة)') + '</label><select id="tmUser">' + opts + '</select></div>' +
      '<div class="field"><label><input type="checkbox" id="tmActive"' + (x.active === false ? '' : ' checked') + '> ' + T('aktiv', 'فعّال') + '</label></div>' +
      field('tmNote', T('Notiz', 'ملاحظة'), x.note) + '</div>',
      async function(){
        var v = function(id){ return (document.getElementById(id).value || '').trim(); };
        var num = function(id){ var s = v(id).replace(',', '.'); return s === '' ? null : Number(s); };
        if(v('tmName').length < 2) return toast(T('Bitte Namen eingeben.', 'اكتب الاسم.'));
        var row = { company_id: cid(), id: x.id || newId('e'), name: v('tmName'), job: v('tmJob'), phone: v('tmPhone'), email: v('tmMail'),
          salary: num('tmSalary'), hourly_rate: num('tmRate'), hire_date: v('tmHire') || null, leave_days: num('tmLeave'), day_hours: num('tmDay'),
          leave_from: v('tmFrom') || (num('tmLeave') == null ? null : todayLocal()), user_id: v('tmUser') || null,
          active: document.getElementById('tmActive').checked, note: v('tmNote') };
        var r = await sb().from('wp_employees').upsert(row, { onConflict: 'company_id,id' });
        if(r.error) return toast(r.error.message);
        closeModal(); loadAll();
      });
  }
  function timeModal(x){
    x = x || { employee_id: st.sel, work_date: todayLocal(), break_min: 0 };
    var tm = function(iso){ return iso ? hm(iso) : ''; };
    modal(x.id ? T('Arbeitszeit ändern', 'تعديل ساعات العمل') : T('Arbeitszeit nachtragen', 'إضافة ساعات عمل'),
      '<div class="form-grid">' + field('tiDate', T('Datum', 'التاريخ'), x.work_date, 'date') + field('tiStart', T('Beginn', 'البداية'), tm(x.start_at), 'time') +
      field('tiEnd', T('Ende', 'النهاية'), tm(x.end_at), 'time') + field('tiBreak', T('Pause (Minuten)', 'الاستراحة (دقائق)'), x.break_min || 0, 'number', 'min="0" max="600"') +
      field('tiNote', T('Notiz', 'ملاحظة'), x.note) + '</div>',
      async function(){
        var v = function(id){ return (document.getElementById(id).value || '').trim(); };
        var d = v('tiDate'), s = v('tiStart'), e = v('tiEnd');
        if(!d || !s) return toast(T('Datum und Beginn angeben.', 'أدخل التاريخ ووقت البداية.'));
        var sIso = new Date(d + 'T' + s).toISOString(), eIso = e ? new Date(d + 'T' + e).toISOString() : null;
        if(eIso && eIso < sIso) return toast(T('Ende liegt vor dem Beginn.', 'النهاية قبل البداية.'));
        var row = { company_id: cid(), id: x.id || newId('t'), employee_id: x.employee_id, work_date: d, start_at: sIso, end_at: eIso,
          break_min: Math.max(0, Math.min(600, Number(v('tiBreak')) || 0)), note: v('tiNote'), kind: x.id && x.kind !== 'auto' ? (x.kind || 'manual') : 'manual' };
        var r = await sb().from('wp_time_entries').upsert(row, { onConflict: 'company_id,id' });
        if(r.error) return toast(r.error.message);
        closeModal(); loadAll();
      });
  }

  function page(){
    var c = cid();
    if(st.cid !== c){ st.cid = c; st.emps = null; st.entries = []; st.sel = ''; st.error = ''; }
    draw(); loadAll();
  }

  /* ---- "Kommen / Gehen" on the start page for everyone whose login is linked to an employee ---- */
  var clock = { cid: null, emp: null, open: null, stale: null, loaded: false, busy: false, asked: '' };
  // -> true when the state is known (employee or not), false when it could not be read.
  async function readClock(){
    var c = cid(), u = await myUid(); if(!sb() || !c || !u) return false;
    var e = await sb().from('wp_employees').select('id,name,active').eq('company_id', c).eq('user_id', u).eq('active', true).limit(1);
    if(e.error) return false;
    var emp = (e.data && e.data[0]) || null, state = { open: null, stale: null };
    if(emp){
      var t = await sb().from('wp_time_entries').select('*').eq('company_id', c).eq('employee_id', emp.id).is('end_at', null).not('start_at', 'is', null).order('start_at', { ascending: false }).limit(5);
      if(t.error) return false;
      state = clockState(t.data, Date.now());
    }
    if(c !== cid()) return false;                        // workshop changed meanwhile
    clock.cid = c; clock.loaded = true; clock.emp = emp; clock.open = state.open; clock.stale = state.stale;
    return true;
  }
  async function loadClock(){ await readClock(); drawClock(); }
  // Books and reads back. The server sets the time (wp_time_clock_guard). Returns true when it is stored.
  async function book(kind){
    if(clock.busy || !clock.emp) return false;
    clock.busy = true; drawClock();
    var err = null;
    try{
      if(!(await readClock())) err = T('Keine Verbindung. Bitte noch einmal versuchen.', 'لا يوجد اتصال. حاول مرة أخرى.');
      else if(kind === 'in' && !clock.open){
        var r = await sb().from('wp_time_entries').insert({ company_id: cid(), id: newId('t'), employee_id: clock.emp.id, work_date: todayLocal(), start_at: new Date().toISOString(), kind: 'clock' });
        if(r.error) err = r.error.message;
      } else if(kind === 'out' && clock.open){
        var g = await sb().from('wp_time_entries').update({ end_at: new Date().toISOString() }).eq('company_id', cid()).eq('id', clock.open.id);
        if(g.error) err = g.error.message;
      }
      if(!err && (!(await readClock()) || !!clock.open !== (kind === 'in'))) err = T('Nicht gespeichert. Bitte noch einmal versuchen.', 'لم يُحفظ. حاول مرة أخرى.');
    }catch(x){ err = T('Keine Verbindung. Bitte noch einmal versuchen.', 'لا يوجد اتصال. حاول مرة أخرى.'); }
    clock.busy = false; drawClock();
    toast(err || (kind === 'in' ? T('Arbeitsbeginn gespeichert', 'تم تسجيل الدخول للعمل') : T('Arbeitsende gespeichert', 'تم تسجيل الخروج من العمل')));
    return !err;
  }
  function drawClock(){
    if(session.page !== 'dashboard') return;
    var host = document.getElementById('tmClock');
    if(!clock.emp){ if(host) host.remove(); return; }
    var content = document.getElementById('content'); if(!content) return;
    if(!host){ host = document.createElement('div'); host.id = 'tmClock'; host.className = 'card'; host.style.cssText = 'padding:12px;margin:0 0 12px;display:flex;gap:12px;align-items:center;flex-wrap:wrap'; var h1 = content.querySelector('.page-title'); if(h1 && h1.nextSibling) content.insertBefore(host, h1.nextSibling); else content.prepend(host); }
    host.innerHTML = '<b>' + T('Arbeitszeit', 'ساعات العمل') + ' · ' + esc(clock.emp.name) + '</b>' +
      (clock.open ? '<span>' + T('im Dienst seit', 'في الدوام منذ') + ' ' + hm(clock.open.start_at) + '</span><button class="btn bad" id="tmGo"' + (clock.busy ? ' disabled' : '') + '>' + T('Gehen', 'انصراف') + '</button>'
                  : '<span class="muted">' + T('nicht eingestempelt', 'لم تسجّل الحضور') + '</span><button class="btn primary" id="tmCome"' + (clock.busy ? ' disabled' : '') + '>' + T('Kommen', 'حضور') + '</button>');
    var come = document.getElementById('tmCome'), go = document.getElementById('tmGo');
    if(come) come.onclick = function(){ book('in'); };
    if(go) go.onclick = function(){ book('out'); };
  }
  /* ---- the menu: "Kommen", "Gehen" or X (owner 31.12.2026) ---- */
  // Resolves 'in' | 'out' | 'x'.
  function menu(){
    return new Promise(function(done){
      document.querySelectorAll('.tm-ask').forEach(function(n){ n.remove(); });
      var box = document.createElement('div'); box.className = 'ask-overlay tm-ask';
      var close = function(v){ box.remove(); done(v); };
      var paint = function(){
        var on = clock.open, dis = clock.busy ? ' disabled' : '';
        box.innerHTML = '<div class="ask-box" role="dialog" aria-modal="true" aria-labelledby="tmAskT">' +
          '<div class="tm-ask-head"><h3 id="tmAskT">' + T('Arbeitszeit', 'ساعات العمل') + ' · ' + esc(clock.emp.name) + '</h3><button type="button" class="btn ghost" id="tmX" aria-label="' + T('Schließen', 'إغلاق') + '"' + dis + '>✕</button></div>' +
          '<p>' + (on ? T('Im Dienst seit', 'أنت في الدوام منذ') + ' ' + hm(on.start_at) : T('Sie sind gerade nicht zur Arbeit angemeldet.', 'أنت غير مسجّل بالدوام الآن.')) + '</p>' +
          (clock.stale ? '<p class="tm-ask-warn">' + T('Am', 'يوم') + ' ' + esc(String(clock.stale.work_date).split('-').reverse().join('.')) + ' ' + T('fehlt das Arbeitsende. Bitte dem Inhaber sagen.', 'لم يُسجَّل خروجك من العمل. أخبر صاحب الورشة.') + '</p>' : '') +
          '<button type="button" class="btn ok tm-ask-b" id="tmIn"' + (on || clock.busy ? ' disabled' : '') + '>' + T('Arbeit beginnen', 'تسجيل دخول للعمل') + '</button>' +
          '<button type="button" class="btn bad tm-ask-b" id="tmOut"' + (!on || clock.busy ? ' disabled' : '') + '>' + T('Arbeit beenden', 'تسجيل خروج من العمل') + '</button></div>';
        var q = function(i){ return box.querySelector('#' + i); };
        var go = function(k){ return async function(){ var p = book(k); paint(); if(await p) close(k); else paint(); }; };
        q('tmX').onclick = function(){ close('x'); };
        q('tmIn').onclick = go('in');
        q('tmOut').onclick = go('out');
      };
      paint(); document.body.appendChild(box);
    });
  }
  // Called from completeLogin (js/app.js): every sign-in / opening of the app. Books nothing by itself.
  async function askClock(){
    try{
      if(!(await readClock())) return false;             // no connection: asked again when it is back
      clock.asked = todayLocal(); drawClock();
      if(!clock.emp || !session || !session.user) return false;
      return await menu();
    }catch(x){ return false; }
  }
  // The app stays open on the phone over night: ask on the first look of the new day, or once the connection is back.
  function askIfNewDay(){
    try{ if(document.visibilityState === 'visible' && session && session.user && clock.asked !== todayLocal() && !document.querySelector('.tm-ask')) askClock(); }catch(e){}
  }
  document.addEventListener('visibilitychange', askIfNewDay);
  W.addEventListener('online', askIfNewDay);
  WP.hook('afterRender', function(s){
    try{
      if(!s || s.page !== 'dashboard' || !s.user) return;
      if(clock.loaded && clock.cid === cid()) drawClock(); else loadClock();
    }catch(e){}
  });

  WP.Team = { page: page, askClock: askClock, _state: st, _clock: clock };
})(typeof window !== 'undefined' ? window : this);
