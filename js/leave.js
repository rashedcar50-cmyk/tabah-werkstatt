/* Leave and hours balance per employee (owner 31.12.2026).
 *
 *  - Every workshop has its rules (workshop_work_rules): closing time, hours of a working day, leave per year.
 *    The hours of a working day are also what one day of leave is worth (owner's workshop: 16:00, 5 hours, 30 days).
 *  - At closing time the server clocks out whoever is still clocked in (migration 0056); from then on today counts.
 *  - More hours than the contract day raise the balance; fewer hours are taken from the extra hours first, then from leave.
 *  - The statutory minimum leave (20 days in a 5-day week, §§ 3, 13 BUrlG) is never reduced by missing hours:
 *    what goes beyond stays visible as "open minus hours".
 *  - A workday without any booking costs one day of leave by itself, without a question (owner 31.12.2026, 17:34).
 *    Entering leave, sick, closed or the forgotten hours for that day afterwards gives the day back.
 *  - Counting starts for each employee on leave_from, so nobody loses days from before he was switched on.
 *  - A sick note is photographed once: it counts the days and lies in the archive (krankmeldungen), from where the
 *    package for the tax advisor takes it. Only owner and accountant can open it (migration 0020).
 *  - Public holidays, weekends, leave, sick days and closed days require no hours.
 */
(function(W){
  var WP = W.WP = W.WP || {};
  var START = '2027-01-01', MIN_DAYS = 20;
  var KINDS = ['vacation', 'sick', 'closed', 'absent'];
  var DAY = 86400000;
  var r2 = function(n){ return Math.round(n * 100) / 100; };
  var utc = function(d){ return Date.parse(d + 'T00:00:00Z'); };
  var iso = function(ms){ return new Date(ms).toISOString().slice(0, 10); };
  function easter(y){ var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1); }
  // Nationwide holidays; `north` adds 31 October (Schleswig-Holstein, among others).
  function isHoliday(day, north){
    var md = day.slice(5);
    if(['01-01', '05-01', '10-03', '12-25', '12-26'].indexOf(md) >= 0 || (north && md === '10-31')) return true;
    return [-2, 1, 39, 50].indexOf(Math.round((utc(day) - easter(Number(day.slice(0, 4)))) / DAY)) >= 0;
  }
  function isWorkday(day, north){ var w = new Date(utc(day)).getUTCDay(); return w > 0 && w < 6 && !isHoliday(day, north); }
  function isAbsence(x){ return !!x && KINDS.indexOf(x.kind) >= 0; }
  function hours(x){ return x.start_at && x.end_at ? Math.max(0, (Date.parse(x.end_at) - Date.parse(x.start_at)) / 3600000 - Number(x.break_min || 0) / 60) : 0; }
  // Share of the yearly leave: joined in the second half of the year = one twelfth per full month.
  function share(y, hire){
    if(!hire || Number(hire.slice(0, 4)) < y) return 1;
    if(Number(hire.slice(0, 4)) > y) return 0;
    var m = Number(hire.slice(5, 7)); if(m < 7) return 1;
    return (12 - m + (hire.slice(8, 10) === '01' ? 1 : 0)) / 12;
  }
  var halfUp = function(n){ var f = n - Math.floor(n); return f >= 0.5 - 1e-9 ? Math.ceil(n - 1e-9) : r2(n); };
  // o.closed = the workshop has closed: today counts. Before that the shift may still run. o.day = hours of one day of leave.
  function balance(emp, entries, today, north, o){
    o = o || {}; var LEAVE_DAY = Number(o.day) || Number(emp.day_hours) || 5, end = utc(today) + (o.closed ? DAY : 0);
    var from = [START, emp.hire_date || '', emp.leave_from || ''].sort().pop(), target = Number(emp.day_hours) || 0;
    var y1 = Math.max(Number(START.slice(0, 4)), Number(today.slice(0, 4))), grant = 0, floor = 0;
    for(var y = Number(START.slice(0, 4)); y <= y1; y++){ var s = share(y, emp.hire_date), g = halfUp((Number(emp.leave_days) || 0) * s); grant += g; floor += Math.min(g, halfUp(MIN_DAYS * s)); }
    var by = {}; (entries || []).forEach(function(x){ if(x.employee_id === emp.id) (by[x.work_date] = by[x.work_date] || []).push(x); });
    var diff = 0, open = [], unfinished = [], taken = 0;
    Object.keys(by).forEach(function(d){ if(d >= from && isWorkday(d, north) && by[d].some(function(x){ return x.kind === 'vacation'; })) taken++; });   // booked leave counts at once, also in the future
    if(target) for(var t = utc(from); t < end; t += DAY){
      var d = iso(t), list = by[d] || [], abs = list.filter(isAbsence)[0], shifts = list.filter(function(x){ return !isAbsence(x); }), need = isWorkday(d, north) ? target : 0;
      if(shifts.some(function(x){ return !x.start_at || !x.end_at; })){ if(d !== today) unfinished.push(d); continue; }
      if(abs && abs.kind !== 'absent') need = 0;
      if(abs && abs.kind === 'sick') continue;               // also when he went home ill during the day: neither plus nor minus
      if(!shifts.length && (!abs || abs.kind === 'absent')){ if(need){ open.push(d); diff -= LEAVE_DAY; } continue; }      // one whole day of leave
      diff += shifts.reduce(function(a, x){ return a + hours(x); }, 0) - need;
    }
    diff = r2(diff);
    var minus = diff < 0 ? Math.min(-diff / LEAVE_DAY, Math.max(0, grant - floor)) : 0;
    return { grant: grant, taken: taken, diff: diff, plusDays: r2(diff > 0 ? diff / LEAVE_DAY : 0), minusDays: r2(minus),
      left: r2(grant - taken + (diff > 0 ? diff / LEAVE_DAY : -minus)), rest: r2(diff < 0 ? -diff - minus * LEAVE_DAY : 0), open: open, unfinished: unfinished };
  }
  // A new employee starts with the rules of his workshop; a workshop without rules counts nothing.
  function defaults(rules, today){ return rules ? { leave_days: Number(rules.leave_days), day_hours: Number(rules.day_hours), leave_from: today } : {}; }
  // Workshop time is German time, whatever the device is set to.
  function berlin(ms){ var s = new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }); return { day: s.slice(0, 10), time: s.slice(11, 16) }; }
  function isClosed(rules, now){ return !!(rules && rules.closes) && now.time >= String(rules.closes).slice(0, 5); }
  function rangeDays(from, to, north){ var out = []; if(!from || !to || to < from) return out; for(var t = utc(from); t <= utc(to) && out.length < 400; t += DAY){ if(isWorkday(iso(t), north)) out.push(iso(t)); } return out; }
  // Sick periods of one or all employees. Rows with the same note belong together; without a note, neighbouring days do.
  function sickPeriods(entries, north){
    var out = [];
    (entries || []).filter(function(x){ return x.kind === 'sick'; }).sort(function(a, b){ return (a.employee_id + a.work_date).localeCompare(b.employee_id + b.work_date); }).forEach(function(x){
      var last = out[out.length - 1], same = last && last.employee_id === x.employee_id && last.file === (x.note || '');
      var near = same && (last.file || rangeDays(last.to, x.work_date, north).length <= 2);
      if(near){ last.to = x.work_date; last.days++; } else out.push({ employee_id: x.employee_id, from: x.work_date, to: x.work_date, days: 1, file: x.note || '' });
    });
    return out;
  }
  function docName(from, to, name, ext, rnd){
    var n = String(name || '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'Mitarbeiter';
    return from + '_Krankmeldung_' + n + '_bis_' + to + '_' + rnd + '.' + ext;
  }
  WP.LeaveCore = { sickPeriods: sickPeriods, docName: docName,  START: START, isHoliday: isHoliday, isWorkday: isWorkday, isAbsence: isAbsence, balance: balance, defaults: defaults, berlin: berlin, isClosed: isClosed, rangeDays: rangeDays };
  if(typeof document === 'undefined') return;

  var ar = function(){ try{ return db.settings.uiLang === 'ar'; }catch(e){ return false; } };
  var T = function(de, a){ return ar() ? a : de; };
  var cid = function(){ try{ return session && session.company && session.company.id; }catch(e){ return null; } };
  var owner = function(){ return typeof isWorkshopOwner === 'function' && isWorkshopOwner(); };
  var north = function(){ return cid() === 'de'; };          // the owner's workshop is in Schwarzenbek (Schleswig-Holstein)
  var today = function(){ return berlin(Date.now()).day; };
  var bal = function(e){ return balance(e, st.rows, today(), north(), { closed: isClosed(st.rules, berlin(Date.now())), day: st.rules && st.rules.day_hours }); };
  var de = function(d){ return d.split('-').reverse().join('.'); };
  var num = function(n){ return String(r2(n)).replace('.', ','); };
  var ltr = function(s){ return '<span dir="ltr">' + s + '</span>'; };
  var kindName = function(k){ return ({ vacation: T('Urlaub', 'إجازة'), sick: T('Krank', 'مرض'), closed: T('Betrieb geschlossen / frei', 'الورشة مغلقة / عطلة'), absent: T('Unentschuldigt gefehlt', 'غياب بدون إذن') })[k] || k; };
  var st = { cid: null, rows: null, rules: null, rulesFor: null, error: '', busy: false };
  // -> the rules or null; undefined when they could not be read.
  async function loadRules(){
    var c = cid(), sb = W.supabaseClient; if(!c || !sb) return undefined;
    var r = await sb.from('workshop_work_rules').select('closes,day_hours,leave_days').eq('company_id', c).limit(1);
    if(r.error || c !== cid()) return undefined;
    st.rulesFor = c; st.rules = (r.data && r.data[0]) || null; return st.rules;
  }

  async function load(){
    var c = cid(), sb = W.supabaseClient; if(!c || !sb) return;
    if((await loadRules()) === undefined){ if(c === cid()){ st.cid = c; st.rows = null; st.error = T('Keine Verbindung.', 'لا يوجد اتصال.'); } return; }
    var all = [], size = 1000;
    for(var i = 0; ; i += size){                            // the server returns at most 1000 rows per answer
      var r = await sb.from('wp_time_entries').select('id,employee_id,work_date,start_at,end_at,break_min,kind,note').eq('company_id', c).gte('work_date', START).order('work_date').order('id').range(i, i + size - 1);
      if(r.error){ st.cid = c; st.rows = null; st.error = r.error.message || 'error'; return; }
      all = all.concat(r.data || []); if((r.data || []).length < size) break;
    }
    if(c !== cid()) return;
    st.cid = c; st.rows = all; st.error = '';
  }
  function rulesCard(){
    if(st.rulesFor !== cid()) return '';
    var r = st.rules, w = owner(); if(!r && !w) return '';
    return '<div class="card lv-card" style="margin-top:18px"><div class="lv-head"><b>' + T('Arbeitszeiten der Werkstatt', 'ساعات عمل الورشة') + '</b>' + (w ? '<button class="btn small" id="lvRules">' + (r ? T('Ändern', 'تعديل') : T('Eintragen', 'تحديد')) + '</button>' : '') + '</div>' +
      (r ? '<div class="lv-line"><span>' + T('Schließt um', 'تُغلق الساعة') + '</span><b>' + ltr(esc(String(r.closes).slice(0, 5))) + '</b></div><div class="lv-line"><span>' + T('Arbeitstag', 'يوم العمل') + '</span><b>' + ltr(num(r.day_hours)) + ' ' + T('Std.', 'ساعة') + '</b></div><div class="lv-line"><span>' + T('Urlaub für neue Mitarbeiter', 'إجازة الموظف الجديد بالسنة') + '</span><b>' + ltr(num(r.leave_days)) + ' ' + T('Tage', 'يوم') + '</b></div>'
         : '<p class="muted">' + T('Noch nicht eingetragen: ohne Schließzeit wird niemand automatisch abgemeldet und kein Urlaub berechnet.', 'لم تُحدَّد بعد: بدونها لا يُسجَّل خروج تلقائي ولا تُحسب الإجازات.') + '</p>') + '</div>';
  }
  function rulesForm(done){
    var r = st.rules || {}, f = function(id, label, type, val, extra, hint){ return '<div class="field"><label>' + label + '</label><input id="' + id + '" type="' + type + '" value="' + esc(val == null ? '' : val) + '" ' + (extra || '') + '><div class="hint">' + hint + '</div></div>'; };
    modal(T('Arbeitszeiten der Werkstatt', 'ساعات عمل الورشة'), '<div class="form-grid">' +
      f('lrClose', T('Die Werkstatt schließt um', 'الورشة تُغلق الساعة'), 'time', r.closes ? String(r.closes).slice(0, 5) : '', '', T('Deutsche Zeit. Wer dann noch angemeldet ist, wird automatisch abgemeldet.', 'بتوقيت ألمانيا. من لم يسجّل خروجه حتى هذا الوقت يُسجَّل خروجه تلقائياً.')) +
      f('lrDay', T('Stunden pro Arbeitstag', 'ساعات يوم العمل'), 'number', r.day_hours, 'step="0.01" min="0.5" max="24"', T('So viele Stunden zählen auch als ein Urlaubstag.', 'وهذا أيضاً عدد الساعات التي تساوي يوم إجازة.')) +
      f('lrLeave', T('Urlaubstage pro Jahr', 'أيام الإجازة بالسنة'), 'number', r.leave_days, 'step="0.5" min="20" max="366"', T('Für jeden neuen Mitarbeiter, mindestens 20 bei einer 5-Tage-Woche.', 'لكل موظف جديد، 20 يوماً على الأقل لأسبوع من 5 أيام.')) + '</div>', async function(){
      var v = function(i){ return document.getElementById(i).value.trim().replace(',', '.'); }, d = Number(v('lrDay')), l = Number(v('lrLeave')), c = cid();
      if(!/^\d{2}:\d{2}/.test(v('lrClose')) || !(d >= 0.5 && d <= 24)) return toast(T('Bitte Schließzeit und Stunden eintragen.', 'أدخل وقت الإغلاق وساعات يوم العمل.'));
      if(!(l >= 20 && l <= 366)) return toast(T('Urlaub: mindestens 20 Tage (gesetzliches Minimum).', 'الإجازة: 20 يوماً على الأقل (الحد القانوني).'));
      if(st.busy) return; st.busy = 'rules';
      var x; try{ x = await W.supabaseClient.from('workshop_work_rules').upsert({ company_id: c, closes: v('lrClose').slice(0, 5), day_hours: d, leave_days: l, updated_at: new Date().toISOString() }, { onConflict: 'company_id' }); }catch(e){ x = { error: { message: T('Keine Verbindung.', 'لا يوجد اتصال.') } }; }
      st.busy = false; if(x.error) return toast(x.error.message);
      await loadRules(); closeModal(); toast(T('Gespeichert', 'تم الحفظ')); if(typeof audit === 'function') audit('rules.save', v('lrClose')); if(done) done();
    });
  }
  // A newly registered workshop is asked at its first sign-in; it can also be entered later on the employees page.
  async function askRules(){
    try{
      if(!owner() || (typeof roleCan === 'function' && !roleCan('employees'))) return false;
      if((await loadRules()) !== null || document.querySelector('.modal-back,.ask-overlay')) return false;
      rulesForm(); return true;
    }catch(e){ return false; }
  }
  function panel(emps){
    var list = (emps || []).filter(function(e){ return e.active && e.leave_days != null; });
    if(!list.length) return rulesCard();
    var title = '<h3 style="margin-top:18px">' + T('Urlaub und Stundenkonto', 'رصيد الإجازات والساعات') + '</h3>';
    if(st.cid !== cid() || !st.rows) return rulesCard() + title + '<p class="muted">' + (st.cid === cid() && st.error ? esc(st.error) : T('Lade …', 'جارٍ التحميل …')) + '</p>';
    var w = owner();
    return rulesCard() + title + (w ? '<div class="toolbar"><button class="btn" id="lvAdd">' + T('Urlaub / Abwesenheit eintragen', 'تسجيل إجازة أو غياب') + '</button></div>' : '') +
      '<div class="lv-list">' + list.map(function(e){
        var b = bal(e);
        var line = function(k, v){ return '<div class="lv-line"><span>' + k + '</span><b>' + v + '</b></div>'; }, days = T('Tage', 'يوم'), hrs = T('Std.', 'ساعة');
        return '<div class="card lv-card"><div class="lv-head"><b>' + esc(e.name) + '</b><span class="lv-left">' + ltr(num(b.left)) + ' ' + days + '</span></div>' +
          '<div class="muted">' + T('Resturlaub', 'رصيد الإجازة الباقي') + '</div>' +
          line(T('Jahresurlaub', 'الإجازة السنوية'), ltr(num(b.grant)) + ' ' + days) + line(T('Genommen / geplant', 'أخذ أو محجوز'), ltr(num(b.taken)) + ' ' + days) +
          (e.day_hours ? line(T('Stunden pro Arbeitstag', 'ساعات يوم العمل'), ltr(num(e.day_hours))) +
            line(b.diff < 0 ? T('Minusstunden', 'ساعات ناقصة') : T('Überstunden', 'ساعات زيادة'), ltr(num(Math.abs(b.diff))) + ' ' + hrs + (b.plusDays ? ' = +' + num(b.plusDays) + ' ' + days : b.minusDays ? ' = −' + num(b.minusDays) + ' ' + days : ''))
            : '<div class="lv-warn">' + T('Stunden pro Arbeitstag fehlen: bitte unter „Bearbeiten“ eintragen.', 'ناقص ساعات يوم العمل: اكتبها من زر «تعديل».') + '</div>') +
          (b.rest ? '<div class="lv-warn">' + num(b.rest) + ' ' + T('Minusstunden bleiben offen: der gesetzliche Mindesturlaub (20 Tage) wird nicht gekürzt.', 'ساعة ناقصة بقيت بدون خصم: الحد القانوني للإجازة (20 يوماً) لا يُخصم منه.') + '</div>' : '') +
          sickPeriods(st.rows.filter(function(x){ return x.employee_id === e.id; }), north()).filter(function(p){ return !p.file; }).map(function(p){
            return '<div class="lv-warn">' + T('Krank', 'مرض') + ' ' + de(p.from) + (p.to !== p.from ? ' – ' + de(p.to) : '') + ': ' + T('Foto der Krankmeldung fehlt', 'ناقص صورة المرضية') + (w ? ' <button class="btn small" data-lvphoto="' + esc(e.id + '|' + p.from + '|' + p.to) + '">' + T('Foto hinzufügen', 'إضافة الصورة') + '</button>' : '') + '</div>'; }).join('') +
          (b.unfinished.length ? '<div class="lv-warn">' + T('Arbeitsende fehlt am', 'ناقص تسجيل خروج يوم') + ' ' + b.unfinished.slice(0, 5).map(de).join('، ') + '</div>' : '') +
          (b.open.length ? line(T('Tage ohne Anmeldung (abgezogen)', 'أيام بدون تسجيل دخول (انخصمت)'), ltr(String(b.open.length)) + (w ? ' <button class="btn small" data-lvopen="' + esc(e.id) + '">' + T('Ansehen', 'عرض') + '</button>' : '')) : '') + '</div>';
      }).join('') + '</div>';
  }
  function row(emp, day, kind, note){ return { company_id: cid(), id: 'a-' + emp + '-' + day, employee_id: emp, work_date: day, start_at: null, end_at: null, break_min: 0, note: note || '', kind: kind }; }
  async function store(rows, done){
    if(st.busy === 'rows') return; st.busy = 'rows';
    var r; try{ r = await W.supabaseClient.from('wp_time_entries').upsert(rows, { onConflict: 'company_id,id' }); }catch(e){ r = { error: { message: T('Keine Verbindung.', 'لا يوجد اتصال.') } }; }
    st.busy = false;
    if(r.error) return toast(r.error.message);
    closeModal(); toast(T('Gespeichert', 'تم الحفظ')); done();
  }
  var BUCKET = 'workshop-receipts', folder = function(){ return cid() + '/archiv/krankmeldungen/'; };
  // Photo -> upright JPEG, at most 2000 px, without place and device data. PDF stays as it is.
  async function prepare(file){
    var head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if(head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46){ if(file.size > 10485760) throw new Error(T('PDF größer als 10 MB', 'حجم ملف PDF أكبر من 10 ميغا')); return { blob: file, ext: 'pdf', type: 'application/pdf' }; }
    var pic; try{ pic = await createImageBitmap(file, { imageOrientation: 'from-image' }); }catch(x){ throw new Error(T('Das ist kein lesbares Bild oder PDF.', 'هذا الملف ليس صورة أو PDF صالحاً.')); }
    var f = Math.min(1, 2000 / Math.max(pic.width, pic.height)), c = document.createElement('canvas'); c.width = Math.round(pic.width * f); c.height = Math.round(pic.height * f);
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(pic, 0, 0, c.width, c.height);
    var blob = await new Promise(function(ok){ c.toBlob(ok, 'image/jpeg', 0.85); }); if(!blob) throw new Error(T('Bild nicht lesbar', 'الصورة غير مقروءة'));
    return { blob: blob, ext: 'jpg', type: 'image/jpeg' };
  }
  async function putDoc(file, emp, from, to, name, sent){
    var key = [emp, from, to, file.name, file.size, file.lastModified].join('|'); if(sent[key]) return sent[key];
    var p = await prepare(file), n = docName(from, to, name, p.ext, Math.random().toString(36).slice(2, 6));
    var r = await W.supabaseClient.storage.from(BUCKET).upload(folder() + n, p.blob, { contentType: p.type, upsert: false });
    if(r.error) throw r.error;
    if(WP.ImportantInfo && WP.ImportantInfo.refresh) WP.ImportantInfo.refresh();      // the archive page reads its list again
    return (sent[key] = n);
  }
  var options = function(first){ return first + KINDS.filter(function(k){ return k !== 'absent'; }).map(function(k){ return '<option value="' + k + '">' + esc(kindName(k)) + '</option>'; }).join(''); };
  function bind(el, emps, done){
    var rb = el.querySelector('#lvRules'); if(rb) rb.onclick = function(){ rulesForm(done); };
    var add = el.querySelector('#lvAdd');
    if(add) add.onclick = function(){ form({}); };
    el.querySelectorAll('[data-lvphoto]').forEach(function(b){ b.onclick = function(){ var p = b.dataset.lvphoto.split('|'); form({ emp: p[0], from: p[1], to: p[2], kind: 'sick' }); }; });
    el.querySelectorAll('[data-lvdoc]').forEach(function(b){ b.onclick = async function(){
      var win = W.open('', '_blank'), r = await W.supabaseClient.storage.from(BUCKET).createSignedUrl(folder() + b.dataset.lvdoc, 300);
      if(r.error || !r.data){ if(win) win.close(); return toast(T('Datei nicht erreichbar', 'الملف غير متاح')); }
      if(win) win.location = r.data.signedUrl; else W.location = r.data.signedUrl;
    }; });
    function form(pre){
      var list = emps.filter(function(e){ return e.active && e.leave_days != null; });
      modal(T('Urlaub / Abwesenheit', 'إجازة أو غياب'), '<div class="form-grid"><div class="field"><label>' + T('Mitarbeiter', 'الموظف') + '</label><select id="lvEmp">' + list.map(function(e){ return '<option value="' + esc(e.id) + '"' + (e.id === pre.emp ? ' selected' : '') + '>' + esc(e.name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>' + T('Art', 'النوع') + '</label><select id="lvKind">' + options('') + '</select></div>' +
        '<div class="field"><label>' + T('Von', 'من') + '</label><input type="date" id="lvFrom" min="' + START + '" value="' + (pre.from || '') + '"></div><div class="field"><label>' + T('Bis (einschließlich)', 'إلى (ضمناً)') + '</label><input type="date" id="lvTo" min="' + START + '" value="' + (pre.to || '') + '"></div></div>' +
        '<p id="lvSpan" aria-live="polite" style="font-weight:700"></p>' +
        '<div id="lvDocBox" hidden><div class="field"><label>' + T('Foto der Krankmeldung (Bild oder PDF)', 'صورة المرضية (صورة أو PDF)') + '</label><input type="file" id="lvDoc" accept="image/*,application/pdf"><button type="button" class="btn primary" id="lvPick">📷 ' + T('Foto aufnehmen oder wählen', 'صوّر المرضية أو اختر ملفاً') + '</button><div id="lvPicked" aria-live="polite" style="margin-top:6px;font-weight:600"></div></div>' +
        '<p class="lv-warn">' + T('Nur das Blatt für den Arbeitgeber, ohne Diagnose. Ohne Foto wird gespeichert, aber als fehlend angezeigt.', 'صوّر فقط الورقة المخصصة لصاحب العمل، بدون التشخيص. بدون صورة تُحفظ المرضية وتظهر ناقصة.') + '</p></div>' +
        '<p class="muted">' + T('Wochenenden und Feiertage werden nicht gezählt.', 'السبت والأحد والعطل الرسمية لا تُحسب.') + '</p>', function(){
        var v = function(i){ return document.getElementById(i).value; }, from = v('lvFrom'), to = v('lvTo') || from, emp = v('lvEmp');
        if(!from || from < START || to < from) return toast(T('Bitte Datum prüfen (ab 01.01.2027).', 'تحقق من التاريخ (من 01.01.2027).'));
        var days = rangeDays(from, to, north()), worked = {};
        (st.rows || []).forEach(function(x){ if(x.employee_id === emp && !isAbsence(x)) worked[x.work_date] = 1; });
        if(!days.length) return toast(T('In diesem Zeitraum liegt kein Arbeitstag.', 'لا يوجد يوم عمل في هذه الفترة.'));
        if(v('lvKind') !== 'sick' && days.some(function(d){ return worked[d]; })) return toast(T('An einem dieser Tage wurde gearbeitet: ', 'في هذه الفترة يوم مسجّل فيه عمل: ') + de(days.filter(function(d){ return worked[d]; })[0]));
        var kind = v('lvKind'), file = kind === 'sick' && document.getElementById('lvDoc').files[0];
        if(!file) return store(days.map(function(d){ return row(emp, d, kind); }), done);
        if(st.busy) return; st.busy = 'photo'; toast(T('Foto wird gespeichert …', 'جارٍ حفظ الصورة …'));
        // The photo goes first: days never point to a photo that is not there. A second try does not store it twice.
        putDoc(file, emp, from, to, (list.find(function(e){ return e.id === emp; }) || {}).name, sent).then(function(name){ st.busy = false; return store(days.map(function(d){ return row(emp, d, kind, name); }), done); })
          .catch(function(x){ st.busy = false; toast(T('Foto nicht gespeichert: ', 'لم تُحفظ الصورة: ') + (x && x.message || x)); });
      });
      var sent = {}, k = document.getElementById('lvKind'), show = function(){ document.getElementById('lvDocBox').hidden = k.value !== 'sick'; };
      var doc = document.getElementById('lvDoc');
      document.getElementById('lvPick').onclick = function(){ doc.click(); };
      doc.onchange = function(){ document.getElementById('lvPicked').textContent = doc.files[0] ? '✓ ' + doc.files[0].name : ''; };
      // The date fields follow the language of the phone; this line always reads day.month.year.
      var f1 = document.getElementById('lvFrom'), f2 = document.getElementById('lvTo'), span = function(){
        var a = f1.value, z = f2.value || a, n = rangeDays(a, z, north()).length;
        document.getElementById('lvSpan').innerHTML = !a || z < a ? '' : ltr(de(a)) + (z !== a ? ' ' + T('bis', 'إلى') + ' ' + ltr(de(z)) : '') + ' · ' + T('Arbeitstage', 'أيام العمل') + ': ' + n;
      };
      f1.onchange = f1.oninput = f2.onchange = f2.oninput = span; span();
      if(pre.kind) k.value = pre.kind; k.onchange = show; show();
    }
    el.querySelectorAll('[data-lvopen]').forEach(function(b){ b.onclick = function(){
      var e = emps.find(function(x){ return x.id === b.dataset.lvopen; }), open = bal(e).open.slice(0, 60);
      modal(esc(e.name) + ' · ' + T('Tage ohne Anmeldung', 'أيام بدون تسجيل دخول'), '<p class="muted">' + T('Jeder dieser Tage kostet einen Urlaubstag. War er krank oder die Werkstatt geschlossen, hier auswählen, dann kommt der Tag zurück. Hat er gearbeitet und das Anmelden vergessen, die Zeit unter „Einträge“ nachtragen.', 'كل يوم منها انخصم يوم إجازة. إذا كان مريضاً أو الورشة مغلقة، اختر السبب هنا فيرجع اليوم. وإذا اشتغل ونسي يسجّل، أضف ساعاته من «التفاصيل».') + '</p>' +
        open.map(function(d){ return '<div class="lv-line"><span>' + de(d) + '</span><select data-lvday="' + d + '">' + options('<option value="">—</option>') + '</select></div>'; }).join(''), function(){
        var rows = Array.prototype.slice.call(document.querySelectorAll('[data-lvday]')).filter(function(s){ return s.value; }).map(function(s){ return row(e.id, s.dataset.lvday, s.value); });
        if(!rows.length) return toast(T('Bitte mindestens einen Tag wählen.', 'اختر سبب يوم واحد على الأقل.'));
        store(rows, done);
      });
    }; });
  }
  WP.Leave = { loadRules: loadRules, askRules: askRules, defaults: function(){ return st.rulesFor === cid() ? defaults(st.rules, today()) : {}; }, load: load, panel: panel, bind: bind, kindName: kindName, _state: st };
})(typeof window !== 'undefined' ? window : this);
