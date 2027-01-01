// Video instructions (owner 01.01.2027 22:00): one short film per section, for customers of the program who want to know
// what a section does. The films show an invented workshop only. They lie in videos/<section>.mp4 with a picture
// videos/<section>.jpg; the same films are meant for YouTube. Nothing is loaded from other servers.
(function (W) {
  const WP = W.WP = W.WP || {};
  // key = page id of nav() in js/app.js, so that the names are always those of the menu. Length in seconds.
  const FILMS = [
    ['ueberblick', 68, 'Alle Bereiche in einer Minute', 'كل الأقسام بدقيقة وحدة'],
    ['dashboard', 40, 'Was heute ansteht, auf einen Blick', 'كل شي مهم لليوم بنظرة وحدة'],
    ['customers', 37, 'Kunden anlegen und finden', 'إضافة الزبائن والبحث عنهم'],
    ['vehicles', 40, 'Jedes Auto mit allen Daten', 'كل سيارة مع كل بياناتها'],
    ['repairs', 44, 'Von der Annahme bis zur Übergabe', 'من استلام السيارة لتسليمها'],
    ['appointments', 34, 'Termine planen, Auftrag daraus machen', 'تخطيط المواعيد وتحويلها لأمر'],
    ['estimates', 34, 'Angebot schreiben, in Rechnung wandeln', 'كتابة عرض سعر وتحويله لفاتورة'],
    ['invoices', 57, 'Schreiben, senden, Zahlung eintragen', 'كتابة الفاتورة وإرسالها وتسجيل الدفع'],
    ['purchases', 35, 'Rechnungen Ihrer Lieferanten', 'فواتير الموردين'],
    ['ttBelege', 29, 'Bestellungen und Rechnungen von Teiltool24', 'طلبات وفواتير تايلتول'],
    ['important', 42, 'Archiv und Paket für den Steuerberater', 'الأرشيف وملف المحاسب'],
    ['inventory', 32, 'Bestand, Regal und Mindestmenge', 'الكمية والرف والحد الأدنى'],
    ['tyres', 38, 'Kundenreifen einlagern und finden', 'تخزين إطارات الزبائن وإيجادها'],
    ['employees', 36, 'Zugänge, Rollen und Arbeitszeit', 'حسابات الدخول والصلاحيات والدوام'],
    ['expenses', 34, 'Miete, Strom, Werkzeug und mehr', 'إيجار وكهربا وعدة وغيرها'],
    ['taxbook', 36, 'Alles vorbereitet für die Steuerberatung', 'كل شي جاهز للمحاسب'],
    ['journal', 29, 'Jede Buchung der Reihe nach', 'كل الحركات بالترتيب'],
    ['cashbook', 37, 'Bargeld und Tagesabschluss', 'الكاش وإقفال اليوم'],
    ['reports', 27, 'Umsatz, Kosten, offene Beträge', 'المبيعات والتكاليف والمبالغ المفتوحة'],
    ['integrations', 28, 'Verbindung mit anderen Diensten', 'الربط مع خدمات تانية'],
    ['audit', 25, 'Wer hat was gemacht?', 'مين عمل شو؟'],
    ['settings', 37, 'Ihre Angaben, Logo und Sicherung', 'بيانات ورشتك والشعار والنسخ الاحتياطي'],
  ];
  const ar = () => db.settings.uiLang === 'ar';
  const clock = (n) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  const src = (key, ext) => 'videos/' + key + '.' + ext + '?v=1';
  // Everybody sees the overview and the films of the sections that are open to them.
  function list() {
    const names = Object.fromEntries(W.nav());
    return FILMS.filter(([k]) => k === 'ueberblick' || W.roleCan(k)).map(([k, len, de, a]) => ({ key: k, len, name: k === 'ueberblick' ? (ar() ? 'نظرة عامة على البرنامج' : 'Das Programm im Überblick') : names[k] || k, text: ar() ? a : de }));
  }
  WP.Lernvideos = { FILMS, list, src };
  if (typeof document === 'undefined') return;
  let open = '';
  function page() {
    const c = document.getElementById('content');
    if (!c || session.page !== 'videos') return;
    if (!c.querySelector('.lv-grid')) open = '';                 // coming from another section: no film starts by itself
    const films = list(), now = films.find((f) => f.key === open), sig = db.settings.uiLang + '|' + open + '|' + films.map((f) => f.key + f.name).join();
    if (c.querySelector('.lv-grid')?.dataset.sig === sig) return;  // the program draws itself again after a sync: a running film goes on
    c.innerHTML = head(ar() ? 'فيديوهات تعليمية' : 'Video-Anleitungen') +
      `<p class="muted">${ar() ? 'فيديو قصير لكل قسم: شو وظيفته وكيف بتشتغل فيه. الكلام بالألماني، وكل البيانات بالفيديوهات وهمية.' : 'Zu jedem Bereich ein kurzes Video: wofür er da ist und wie Sie damit arbeiten. Alle Daten in den Videos sind erfunden.'}</p>` +
      (now ? `<div class="card lv-now"><video controls autoplay playsinline poster="${src(now.key, 'jpg')}" src="${src(now.key, 'mp4')}"></video>
        <div class="toolbar"><b style="flex:1">${esc(now.name)}</b>${now.key !== 'ueberblick' ? `<button type="button" class="btn small primary" data-lv-go="${now.key}">${ar() ? 'افتح القسم' : 'Bereich öffnen'}</button>` : ''}<button type="button" class="btn small" data-lv="">${ar() ? 'إغلاق' : 'Schließen'}</button></div></div>` : '') +
      `<div class="lv-grid" data-sig="${esc(sig)}">${films.map((f) => `<button type="button" class="card lv-film${f.key === open ? ' on' : ''}" data-lv="${f.key}"><span class="lv-pic"><img loading="lazy" src="${src(f.key, 'jpg')}" alt=""><span class="lv-len" dir="ltr">▶ ${clock(f.len)}</span></span><b>${esc(f.name)}</b><span class="muted">${esc(f.text)}</span></button>`).join('')}</div>`;
    const v = c.querySelector('video');
    if (v) v.onerror = () => toast(ar() ? 'الفيديو ما عم يتحمّل. تأكد من الإنترنت.' : 'Das Video lädt nicht. Bitte Internetverbindung prüfen.');
    c.onclick = (e) => {
      const go = e.target.closest('[data-lv-go]'), b = e.target.closest('[data-lv]');
      if (go) return W.goPage(go.dataset.lvGo);
      if (!b || session.page !== 'videos') return;
      open = b.dataset.lv;
      page();
      if (open) c.querySelector('.lv-now')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
  }
  WP.pages = WP.pages || {};
  WP.pages.videos = page;
})(typeof window !== 'undefined' ? window : this);
