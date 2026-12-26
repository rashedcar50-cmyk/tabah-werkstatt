// Tyre storage (owner 26.12.2026 18:43): customers leave their winter or summer tyres with the workshop. Each set has its
// kind, brand, size, tread depth, year of manufacture and its place (warehouse and shelf, both a letter, number or name),
// belongs to a customer and a vehicle, and is signed for when it comes and when it goes: on paper or on the screen with
// finger, mouse, pen or a signature tablet that works as a pen. Everything is kept in the account (js/doc-sync.js, kind
// tyres). A signature carries what stood on the sheet when it was given: later changes never get under it.
(function (W) {
  const WP = W.WP = W.WP || {}, D = W.document;
  const ar = () => db.settings.uiLang === 'ar';
  const L = (de, a) => (ar() ? a : de);
  const s = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const plain = (v) => s(v).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]/gu, '');
  const tight = (v) => s(v).toUpperCase().replace(/[^0-9A-ZÄÖÜ]/g, '');
  const ltr = (x) => '<bdi dir="ltr">' + esc(x) + '</bdi>';
  const day = (d) => String(d || '').slice(0, 10).split('-').reverse().join('.');
  const num = (v) => { const n = parseFloat(s(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 && n < 30 ? Math.round(n * 10) / 10 : null; };
  const mm = (n) => (n === null || n === undefined || n === '' ? '' : String(n).replace('.', ','));
  const by = (a, b) => s(a).localeCompare(s(b), 'de', { numeric: true });
  const WHEELS = [['VL', 'vorne links', 'قدّام يسار'], ['VR', 'vorne rechts', 'قدّام يمين'], ['HL', 'hinten links', 'ورا يسار'], ['HR', 'hinten rechts', 'ورا يمين']];
  const SEASON = { w: ['Winterreifen', 'شتوي', '❄️'], s: ['Sommerreifen', 'صيفي', '☀️'], a: ['Ganzjahresreifen', 'كل المواسم', '🌦️'] };
  const RIM = { '': ['–', '–'], alu: ['auf Alufelge', 'مع جنط ألمنيوم'], stahl: ['auf Stahlfelge', 'مع جنط حديد'], ohne: ['ohne Felge', 'بدون جنط'] };
  const BOX = [['depth', 'Profiltiefe mm', 'عمق المداس مم', 'inputmode="decimal" dir="ltr" placeholder="6,5"'], ['size', 'Größe', 'القياس', 'dir="ltr" placeholder="205/55 R16 91H"'], ['brand', 'Marke', 'الماركة', 'list="tyBrands"'], ['profile', 'Profilname', 'موديل الإطار', ''],
    ['dot', 'DOT / Baujahr', 'DOT / سنة الصنع', 'dir="ltr" placeholder="2319"'], ['note', 'Zustand', 'الحالة', '']];
  const may = () => roleCan('tyres') === true;
  const all = () => (may() ? companyRows('tyreSets') : []);
  const sets = () => all().filter((x) => x.type !== 'lager');
  const halls = () => all().filter((x) => x.type === 'lager').sort((a, b) => by(a.name, b.name));
  const stored = () => sets().filter((x) => x.status !== 'out');
  const find = (id) => all().find((x) => x.id === id);
  const carOf = (x) => companyRows('vehicles').find((v) => v.id === x.vehicleId), ownerOf = (x) => {
    const people = companyRows('customers'), mine = people.find((c) => c.id === x.customerId);
    if (mine) return mine;
    // Only the name was kept (two customers of one name in a list): the owner of the car is the one that is meant.
    const c = people.find((k) => k.id === carOf(x)?.customerId);
    return c && (!s(x.customerName) || [c.name, c.companyName, c.contact].some((n) => plain(n) === plain(x.customerName))) ? c : undefined;
  };
  const nameOf = (c) => c.companyName || c.name || '';
  const who = (x) => (ownerOf(x) ? nameOf(ownerOf(x)) : s(x.customerName)), plateOf = (x) => carOf(x)?.plate || s(x.plate);
  const place = (x) => [s(x.warehouse), s(x.shelf)].filter(Boolean).join(' / ');
  // What is on the wheel itself counts; what was said once for the whole set (a list read by Maxi) stands in for the rest.
  const OWN = ['brand', 'profile', 'size', 'dot'];
  const wheels = (x) => WHEELS.map(([pos]) => ({ pos, ...(x.wheels || []).find((w) => w.pos === pos) })).map((w) => ({ ...w, ...Object.fromEntries(OWN.map((k) => [k, s(w[k]) || s(x[k])])) }));
  const one = (w) => [w.brand, w.profile, w.size].filter(Boolean).join(' ');
  const label = (x) => [...new Set(wheels(x).map(one).filter(Boolean))].join(' | '); // front and rear may differ
  // Year of manufacture: "2319" on the tyre is week 23 of 2019, a plain year counts as well.
  const yearOf = (dot) => { const t = s(dot).match(/(\d{4})\D*$/)?.[1]; return !t ? null : +t > 1980 && +t < 2100 ? +t : +t.slice(0, 2) >= 1 && +t.slice(0, 2) <= 53 ? 2000 + +t.slice(2) : null; };
  const least = (x) => { const d = (x.wheels || []).map((w) => w.depth).filter((n) => typeof n === 'number'); return d.length ? Math.min(...d) : null; };
  // 1.6 mm is the legal limit in Germany; winter tyres are commonly replaced below 4 mm, summer tyres below 3 mm.
  const worn = (x) => { const d = least(x); return d === null ? '' : d < 1.6 ? 'bad' : d < (x.season === 's' ? 3 : 4) ? 'warn' : ''; };
  const old = (x) => { const y = wheels(x).map((w) => yearOf(w.dot)).filter(Boolean); return y.length && +todayISO().slice(0, 4) - Math.min(...y) >= 10; };
  function nextNo() {
    const y = todayISO().slice(2, 4), pre = 'RL-' + y + '-', used = sets().map((x) => (s(x.number).startsWith(pre) ? parseInt(s(x.number).slice(pre.length), 10) || 0 : 0));
    return pre + String(Math.max(0, ...used) + 1).padStart(4, '0');
  }
  function put(x) {
    x.updatedAt = new Date().toISOString();
    if (!db.tyreSets) db.tyreSets = [];
    if (!db.tyreSets.includes(x)) db.tyreSets.push(x);
    save(); // js/doc-sync.js sends it
  }

  // ---- costs ---- (owner 26.12.2026 19:47) Two prices including VAT that the user sets: storage, and mounting when the
  // tyres are fetched. Whether they are paid is never typed: it is what the invoice says that was written for them
  // (invoice.tyreSet = "<set>|fee+mount"), so a cancelled invoice opens the cost again by itself.
  const COST = [['fee', 'Einlagerung', 'التخزين'], ['mount', 'Montage bei Abholung', 'التركيب عند الاستلام']];
  const price = (v) => { const t = s(v); if (!t) return null; const n = Number(W.latNum(t)); return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : NaN; };
  const eur = (n) => Number(n).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const mayBill = () => roleCan('invoices') === true && W.canEdit() === true;
  function bill(x, k) {
    if (roleCan('invoices') !== true) return x.bills?.[k] || null; // a mechanic sees what the office last knew
    const C = WP.InvoiceLifecycle, inv = companyRows('invoices').find((i) => { const [set, what] = String(i.tyreSet || '').split('|'); return set === x.id && String(what).split('+').includes(k) && C.isIssued(i) && !C.isCancelled(i) && !C.isStornoDoc(i); });
    if (!inv) return null;
    const open = WP.Payments.balance(inv).openAmount, last = WP.Payments.history(inv).at(-1);
    return { number: inv.number, paid: !(open > 0), date: String(last?.date || inv.date || '').slice(0, 10), method: last?.method || inv.payment || '' };
  }
  const due = (x) => COST.filter(([k]) => x[k] > 0 && !bill(x, k)?.paid);
  const owed = (x) => due(x).reduce((n, [k]) => n + x[k], 0);
  // Kept at the set for the roles that do not see invoices.
  function noteBills(x) {
    if (roleCan('invoices') !== true) return;
    const now = Object.fromEntries(COST.map(([k]) => [k, bill(x, k)]).filter(([, b]) => b));
    if (JSON.stringify(now) !== JSON.stringify(x.bills || {})) { x.bills = now; put(x); }
  }
  const billed = (inv) => { const x = find(String(inv.tyreSet).split('|')[0]); if (x) noteBills(x); if (session.page === 'tyres') page(); };
  // Net prices of the lines so that the invoice ends exactly at the sum that was agreed.
  function lines(x, items) {
    const text = [s(x.number), plateOf(x), SEASON[x.season]?.[0]].filter(Boolean).join(', '), want = Math.round(items.reduce((n, [, g]) => n + g, 0) * 100), rows = items.map(([k, g]) => ({ sku: '', name: (k === 'fee' ? 'Einlagerung Reifen' : 'Montage Reifen') + ' (' + text + ')', qty: 1, price: Math.round(g / 1.19 * 100) / 100, tax: 19, kind: 'labor' }));
    const total = () => Math.round(W.computeInvoiceTotals(rows, 0, undefined, true).total * 100), start = Math.round(rows[0].price * 100);
    // Some sums cannot be reached from net prices and 19 % (45,00 € gives 44,99 or 45,01): then the cent is the customer's.
    let best = null;
    for (const step of [0, -1, 1, -2, 2]) {
      rows[0].price = (start + step) / 100;
      const gap = want - total();
      if (gap >= 0 && (!best || gap < best.gap)) best = { gap, price: rows[0].price };
    }
    if (best) rows[0].price = best.price;
    return rows;
  }
  // The price as an invoice can say it.
  const exact = (g) => (g > 0 ? Math.round(W.computeInvoiceTotals(lines({}, [['fee', g]]), 0, undefined, true).total * 100) / 100 : g);
  const told = (g, e) => { if (g !== e) toast(L('Wegen der MwSt-Rundung: ', 'بسبب تقريب الضريبة صار: ') + eur(e)); return e; };
  function pay(x) {
    if (!mayBill()) return toast(L('Dafür fehlt die Berechtigung für Rechnungen', 'ما عندك صلاحية الفواتير'));
    const cash = roleCan('cashbook') && W.cashStatus?.().enabled, first = due(x).length ? due(x).map(([k]) => k) : COST.filter(([k]) => !bill(x, k)).map(([k]) => k);
    modal(L('Bezahlen und Rechnung schreiben', 'دفع وكتابة فاتورة') + ' · ' + esc(x.number), `<p><b>${esc(who(x))}</b> · ${ltr(plateOf(x))}</p>${COST.map(([k, de, a]) => { const b = bill(x, k); return `<div class="toolbar" style="align-items:center"><label style="display:flex;gap:8px;align-items:center;flex:1;min-width:190px"><input type="checkbox" id="tp_${k}" style="width:auto;min-height:0" ${b ? 'disabled' : first.includes(k) && (x.status === 'out' || k === 'fee' || x[k] > 0 && x.status === 'out') ? 'checked' : ''}>${L(de, a)}</label>${b ? `<span class="status ${b.paid ? 'ok' : 'warn'}">${L('Rechnung', 'فاتورة')} ${ltr(b.number)} · ${b.paid ? L('bezahlt', 'مدفوعة') : L('offen', 'مفتوحة')}</span>` : `<input id="tp_${k}v" inputmode="decimal" dir="ltr" style="max-width:130px" value="${x[k] > 0 ? esc(Number(x[k]).toFixed(2).replace('.', ',')) : ''}" aria-label="${L(de, a)} €"> €`}</div>`; }).join('')}
      <p class="hint">${L('Preise inklusive 19 % MwSt. Es öffnet sich die fertige Rechnung, ausgestellt wird sie mit Ihrem Tippen.', 'الأسعار مع ضريبة 19%. بتنفتح الفاتورة جاهزة، وبتصدر لما تضغط إنت.')}</p>
      <div class="toolbar"><button type="button" class="btn primary" data-pay="cash" ${cash ? '' : 'disabled style="opacity:.45"'}>💶 ${L('Bar', 'كاش')}</button><button type="button" class="btn primary" data-pay="card">💳 ${L('Karte', 'بطاقة')}</button><button type="button" class="btn" data-pay="bank">🏦 ${L('Überweisung', 'تحويل بنكي')}</button></div>${cash ? '' : `<p class="hint">⚠ ${L('Barzahlung geht erst, wenn Kasse und TSE in den Einstellungen aktiv sind.', 'الدفع الكاش بيشتغل بس لما يتفعّل الصندوق وجهاز TSE بالإعدادات.')}</p>`}`);
    for (const b of D.querySelectorAll('#modalRoot [data-pay]')) b.onclick = () => {
      const items = [];
      for (const [k] of COST) {
        if (!$('#tp_' + k)?.checked) continue;
        const g = price($('#tp_' + k + 'v').value);
        if (!(g > 0)) return toast(L('Betrag prüfen', 'راجع المبلغ'));
        items.push([k, g]);
      }
      if (!items.length) return toast(L('Bitte auswählen, was bezahlt wird', 'اختار شو عم يندفع'));
      for (const it of items) x[it[0]] = it[1] = told(it[1], exact(it[1]));
      put(x);
      closeModal();
      W.invoiceDesigner('invoice', ownerOf(x)?.id || '', null, x.vehicleId || '', { lines: lines(x, items), tax: 19, discount: 0, tyreSet: x.id + '|' + items.map(([k]) => k).join('+'), serviceDate: todayISO() });
      if ($('#pay')) $('#pay').value = b.dataset.pay;
      if (!ownerOf(x) && $('#fcustName') && who(x)) { $('#fcustName').value = who(x); $('#fcustName').dispatchEvent(new W.Event('input')); }
    };
  }
  // In the window of the invoice: invoice and sheet on paper together.
  const invoiceBar = (inv) => { const x = find(String(inv.tyreSet).split('|')[0]); return x ? `<div class="toolbar" style="margin:0 0 8px"><button type="button" class="btn small primary" data-tyre-both="${esc(inv.id)}">🖨️ ${x.status === 'out' ? L('Rechnung und Abholschein', 'الفاتورة مع ورقة الاستلام') : L('Rechnung und Annahmeschein', 'الفاتورة مع ورقة الإيداع')}</button></div>` : ''; };
  const both = (inv, x) => W.printDocMarkup('invoices', inv.id, W.buildDocHTML('invoices', inv.id) + `<div style="break-before:page">${sheet(x, x.status === 'out')}</div>`);
  function printBoth(id) { const inv = companyRows('invoices').find((i) => i.id === id), x = inv && find(String(inv.tyreSet).split('|')[0]); if (x) W.printPage(both(inv, x)); }

  // ---- places ----
  // "1-20", "A1-A12", "01-10", "A, B, Fenster": one entry for every shelf.
  function spread(text) {
    const out = [];
    for (const part of s(text).split(/[,;]/).map(s).filter(Boolean)) {
      const m = part.match(/^(\D*?)(\d+)\s*[-–]\s*(\D*?)(\d+)$/);
      if (m && (!m[3] || plain(m[3]) === plain(m[1])) && +m[4] >= +m[2] && +m[4] - +m[2] < 500) for (let i = +m[2]; i <= +m[4]; i++) out.push(m[1] + String(i).padStart(m[2].length, '0'));
      else out.push(part);
    }
    return [...new Set(out)];
  }
  // Every warehouse with its shelves and what lies there. A place that was only typed at a set is shown too.
  function plan() {
    const out = halls().map((h) => ({ hall: h, name: s(h.name), shelves: (h.shelves || []).map((r) => ({ name: s(r.name), cap: Number(r.cap) || 0, sets: [] })) }));
    for (const x of stored()) {
      let h = out.find((o) => plain(o.name) === plain(x.warehouse) && o.name !== '');
      if (!h) {
        h = out.find((o) => !o.hall && plain(o.name) === plain(x.warehouse));
        if (!h) out.push(h = { hall: null, name: s(x.warehouse), shelves: [] });
      }
      let r = h.shelves.find((o) => plain(o.name) === plain(x.shelf));
      if (!r) h.shelves.push(r = { name: s(x.shelf), cap: 0, sets: [] });
      r.sets.push(x);
    }
    for (const h of out) h.shelves.sort((a, b) => by(a.name, b.name));
    return out;
  }
  const free = () => plan().reduce((n, h) => n + h.shelves.reduce((m, r) => m + Math.max(0, r.cap - r.sets.length), 0), 0);
  function firstFree() {
    for (const h of plan()) for (const r of h.shelves) if (r.cap > r.sets.length) return [h.name, r.name];
    return ['', ''];
  }

  // ---- the page ----
  const view = { tab: 'in', q: '', season: '', customer: '', vehicle: '' };
  function hits() {
    const want = plain(view.q);
    return sets().filter((x) => (view.tab === 'out' ? x.status === 'out' : x.status !== 'out') && (!view.season || x.season === view.season) && (!view.customer || ownerOf(x)?.id === view.customer) && (!view.vehicle || x.vehicleId === view.vehicle) &&
      (!want || plain([x.number, who(x), plateOf(x), label(x), x.warehouse, x.shelf, place(x), wheels(x).map((w) => w.dot).join(' '), x.note, ownerOf(x)?.phone].join(' ')).includes(want)))
      .sort((a, b) => (view.tab === 'out' ? by(b.outDate, a.outDate) : by(a.warehouse, b.warehouse) || by(a.shelf, b.shelf)) || by(a.number, b.number));
  }
  function page() {
    if (!may()) return;
    const inside = stored(), tab = (k, text) => `<button type="button" class="btn small ${view.tab === k ? 'primary' : ''}" data-ty-tab="${k}">${text}</button>`;
    $('#content').innerHTML = head(L('Reifenlager', 'مستودع الإطارات (Reifenlager)'), `<div class="toolbar"><button class="btn primary" id="tyNew">${L('Reifen einlagern', 'إيداع إطارات')}</button><button class="btn" id="tyHalls">${L('Lager und Regale', 'المستودعات والرفوف')}</button><button class="btn" id="tyPad">✍ ${L('Dieses Gerät zum Unterschreiben', 'خلّي هالجهاز للتوقيع')}</button></div>`) +
      `<div class="share-bar"><button class="btn small" onclick="exportPrint('tyres','')">🖨️ ${L('Ganze Liste drucken', 'طباعة القائمة الكاملة')}</button><button class="btn small" id="tyPrintOne">🖨️ ${L('Liste eines Kunden', 'قائمة زبون واحد')}</button></div>
      <p class="muted">${inside.length} ${L('Sätze eingelagert', 'طقم محفوظ')}${halls().length ? ' · ' + free() + ' ' + L('Plätze frei', 'مكان فاضي') : ''}</p>
      <div class="steps">${tab('in', L('Eingelagert', 'محفوظة') + ' (' + inside.length + ')')}${tab('out', L('Abgeholt', 'مستلَمة') + ' (' + (sets().length - inside.length) + ')')}${tab('plan', L('Lagerplan', 'مخطط المستودع'))}</div>
      <div id="tyBody"></div>`;
    $('#tyNew').onclick = () => tyreModal(null, view.vehicle ? { vehicleId: view.vehicle } : view.customer ? { customerId: view.customer } : {});
    $('#tyHalls').onclick = () => tyreHallModal();
    $('#tyPrintOne').onclick = () => printOne();
    $('#tyPad').onclick = () => pad();
    try { if (W.sessionStorage.getItem('tabahPad') === session.company.id) pad(); } catch { /* no storage */ }
    for (const b of D.querySelectorAll('[data-ty-tab]')) b.onclick = () => { view.tab = b.dataset.tyTab; page(); };
    if (view.tab === 'plan') return drawPlan();
    const filter = view.vehicle ? companyRows('vehicles').find((v) => v.id === view.vehicle)?.plate : view.customer ? nameOf(companyRows('customers').find((c) => c.id === view.customer) || {}) : '';
    $('#tyBody').innerHTML = `<div class="toolbar"><input class="searchbox" id="tyQ" value="${esc(view.q)}" placeholder="${esc(L('Kunde, Kennzeichen, Größe, Regal, Nummer', 'زبون، لوحة، قياس، رف، رقم'))}"><select id="tyS" style="width:auto"><option value="">${L('Alle Arten', 'كل الأنواع')}</option>${Object.entries(SEASON).map(([k, x]) => `<option value="${k}" ${view.season === k ? 'selected' : ''}>${L(x[0], x[1])}</option>`).join('')}</select>${filter ? `<button type="button" class="btn small" id="tyAll">✕ ${esc(filter)}</button>` : ''}</div><div id="tyList"></div>`;
    const draw = () => { $('#tyList').innerHTML = list(); };
    $('#tyQ').oninput = () => { view.q = $('#tyQ').value; (W._tblPage ||= {}).tyres = 0; draw(); };
    $('#tyS').onchange = () => { view.season = $('#tyS').value; (W._tblPage ||= {}).tyres = 0; draw(); };
    if ($('#tyAll')) $('#tyAll').onclick = () => { view.customer = view.vehicle = ''; page(); };
    draw();
  }
  const tread = (x) => { const d = least(x), k = worn(x); return d === null ? '–' : `<span class="${k ? 'status ' + (k === 'bad' ? 'bad' : 'warn') : ''}">${ltr(mm(d) + ' mm')}</span>`; };
  function list() {
    const rows = hits();
    if (!rows.length) return `<div class="card muted">${view.q || view.season || view.customer || view.vehicle ? L('Nichts gefunden', 'ما في نتيجة') : L('Noch keine Reifen eingelagert.', 'لسا ما في إطارات محفوظة.')}</div>`;
    return table([L('Nummer', 'الرقم'), L('Lager / Regal', 'المستودع / الرف'), L('Kunde', 'الزبون'), L('Fahrzeug', 'السيارة'), L('Reifen', 'الإطارات'), L('Profil (min.)', 'المداس (الأقل)'), L('Baujahr', 'سنة الصنع'), view.tab === 'out' ? L('Abgeholt', 'الاستلام') : L('Seit', 'من تاريخ'), ''], rows.map((x) => [
      `<button type="button" class="btn small ty-one" data-tyre="${esc(x.id)}">${ltr(x.number)}</button>`, '<b class="ty-one">' + ltr(place(x) || '–') + '</b>', esc(who(x) || '–'), '<span class="ty-one">' + ltr(plateOf(x) || '–') + '</span>',
      (SEASON[x.season]?.[2] || '') + ' ' + esc(SEASON[x.season] ? L(SEASON[x.season][0], SEASON[x.season][1]) : '') + '<br>' + ltr(label(x) || '–'), tread(x), ltr([...new Set(wheels(x).map((w) => yearOf(w.dot)).filter(Boolean))].join(', ') || '–') + (old(x) ? ' ⚠' : ''),
      ltr(day(view.tab === 'out' ? x.outDate : x.date)), (view.tab === 'in' ? `<button type="button" class="btn small ok" data-tyre-out="${esc(x.id)}">${L('Ausgeben', 'تسليم')}</button>` : '') + (x.signIn || x.signOut ? ' ✍' : '') + (owed(x) ? `<div class="status warn ty-one">${ltr(eur(owed(x)))} ${L('offen', 'غير مدفوع')}</div>` : '') + (x.due && view.tab === 'in' ? `<div class="muted ty-one">📅 ${ltr(day(x.due))}</div>` : ''),
    ]), 'tyres');
  }
  function drawPlan() {
    const p = plan();
    $('#tyBody').innerHTML = p.length ? p.map((h) => {
      const cap = h.shelves.reduce((n, r) => n + r.cap, 0), used = h.shelves.reduce((n, r) => n + r.sets.length, 0);
      return `<div class="card" style="margin-top:12px"><div class="row" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>🏬 ${esc(h.name || L('ohne Lager', 'بدون مستودع'))}</b><span class="muted">${ltr(used + (cap ? ' / ' + cap : ''))}</span></div>
        <div class="ty-plan">${h.shelves.map((r) => `<div class="ty-shelf ${r.cap && r.sets.length > r.cap ? 'over' : r.cap && r.sets.length === r.cap ? 'full' : r.sets.length ? 'some' : ''}"><div class="ty-name"><b>${esc(r.name || '–')}</b><span>${ltr(r.sets.length + (r.cap ? '/' + r.cap : ''))}</span></div>${r.sets.map((x) => `<button type="button" class="btn small" data-tyre="${esc(x.id)}" title="${esc(who(x) + ' · ' + label(x))}">${SEASON[x.season]?.[2] || ''} ${ltr(plateOf(x) || who(x) || x.number)}</button>`).join('')}</div>`).join('') || `<span class="muted">${L('Noch keine Regale', 'لسا ما في رفوف')}</span>`}</div></div>`;
    }).join('') : `<div class="card muted">${L('Noch kein Lager angelegt. Über «Lager und Regale» anlegen.', 'لسا ما في مستودع. ضيفه من «المستودعات والرفوف».')}</div>`;
  }
  D?.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-tyre],[data-tyre-out],[data-tyres-of],[data-tyre-both]');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.tyreBoth) return printBoth(b.dataset.tyreBoth);
    if (b.dataset.tyre) return tyreView(find(b.dataset.tyre));
    if (b.dataset.tyreOut) return handOut(find(b.dataset.tyreOut));
    const f = JSON.parse(b.dataset.tyresOf);
    if (b.dataset.tyreNew) return tyreModal(null, f);
    closeModal();
    Object.assign(view, { tab: 'in', q: '', season: '', customer: f.customerId || '', vehicle: f.vehicleId || '' });
    W.goPage('tyres');
  });
  // At a customer, a vehicle or an order: are tyres here, and where. fresh: also offers to store some.
  function button(f, fresh) {
    if (!may()) return '';
    const rows = stored().filter((x) => (f.vehicleId ? x.vehicleId === f.vehicleId : ownerOf(x)?.id === f.customerId)), data = esc(JSON.stringify(f));
    if (rows.length) return `<button type="button" class="btn small" data-tyres-of="${data}">🛞 ${L('Reifen im Lager', 'إطارات بالمستودع')} (${rows.length})${rows.length === 1 && place(rows[0]) ? ' · ' + ltr(place(rows[0])) : ''}</button>`;
    return fresh ? `<button type="button" class="btn small" data-tyre-new="1" data-tyres-of="${data}">🛞 ${L('Reifen einlagern', 'إيداع إطارات')}</button>` : '';
  }

  // ---- warehouses and shelves ----
  function tyreHallModal() {
    modal(L('Lager und Regale', 'المستودعات والرفوف'), `<p class="hint">${L('Name und Regal können Buchstabe, Zahl oder Wort sein. Mehrere Regale auf einmal: 1-20 oder A1-A12 oder A, B, Fenster.', 'اسم المستودع والرف ممكن حرف أو رقم أو كلمة. عدة رفوف مرة وحدة: 1-20 أو A1-A12 أو A, B, Fenster.')}</p>
      <div class="form-grid" style="padding-bottom:0"><div class="field"><label>${L('Lager', 'المستودع')}</label><input id="tyhName" list="tyHallList" placeholder="A"></div><div class="field"><label>${L('Regale', 'الرفوف')}</label><input id="tyhShelves" placeholder="1-20" dir="ltr"></div>
      <div class="field"><label>${L('Sätze je Regal', 'كم طقم بيسع الرف')}</label><input id="tyhCap" inputmode="numeric" class="latnum" value="1"></div><div class="field"><label>&nbsp;</label><button type="button" class="btn primary" id="tyhAdd">${L('Hinzufügen', 'إضافة')}</button></div></div><datalist id="tyHallList">${halls().map((h) => `<option value="${esc(h.name)}">`).join('')}</datalist><div id="tyhList"></div>`);
    const box = D.getElementById('tyhList');
    const draw = () => {
      const p = plan().filter((h) => h.hall);
      box.innerHTML = p.map((h) => `<div class="card" style="margin-top:10px"><div class="toolbar"><b>🏬 ${esc(h.name)}</b><button type="button" class="btn small" data-h-name="${esc(h.hall.id)}">${L('Umbenennen', 'تغيير الاسم')}</button><button type="button" class="btn small bad" data-h-del="${esc(h.hall.id)}">${L('Löschen', 'حذف')}</button></div>
        <div class="ty-plan">${h.shelves.filter((r) => (h.hall.shelves || []).some((k) => plain(k.name) === plain(r.name))).map((r) => `<div class="ty-shelf"><div class="ty-name"><b>${esc(r.name)}</b><span>${ltr(r.sets.length + '/' + r.cap)}</span></div><button type="button" class="btn small ghost" data-r-del="${esc(h.hall.id)}" data-r="${esc(r.name)}" aria-label="${esc(L('Regal löschen', 'حذف الرف') + ' ' + r.name)}" ${r.sets.length ? 'disabled' : ''}>✕</button></div>`).join('')}</div></div>`).join('');
    };
    $('#tyhAdd').onclick = () => {
      const name = s($('#tyhName').value), shelves = spread($('#tyhShelves').value), cap = Math.max(1, Math.min(200, parseInt($('#tyhCap').value, 10) || 1));
      if (!name) return toast(L('Name des Lagers fehlt', 'ناقص اسم المستودع'));
      const h = halls().find((x) => plain(x.name) === plain(name)) || { id: id('tl'), companyId: session.company.id, type: 'lager', name, shelves: [] };
      const next = [...(h.shelves || [])];
      for (const r of shelves) { const at = next.findIndex((k) => plain(k.name) === plain(r)); at < 0 ? next.push({ name: r, cap }) : next[at] = { ...next[at], cap }; }
      h.shelves = next;
      put(h);
      audit('tyres.place', h.name + ' ' + shelves.join(', ').slice(0, 80));
      $('#tyhShelves').value = '';
      draw();
      if (session.page === 'tyres') page();
    };
    box.onclick = (e) => {
      const b = e.target.closest('button'), h = b && find(b.dataset.hName || b.dataset.hDel || b.dataset.rDel);
      if (!h) return;
      const inside = stored().filter((x) => plain(x.warehouse) === plain(h.name)), after = () => { draw(); if (session.page === 'tyres') page(); };
      if (b.dataset.rDel) {
        h.shelves = (h.shelves || []).filter((r) => plain(r.name) !== plain(b.dataset.r));
        put(h);
        return after();
      }
      if (b.dataset.hDel) {
        if (inside.length) return toast(L('Dort liegen noch Reifen: ', 'لسا فيه إطارات: ') + inside.length);
        return askConfirm(L('Lager löschen?', 'حذف المستودع؟'), h.name, () => { db.tyreSets = db.tyreSets.filter((x) => x !== h); save(); after(); });
      }
      const bar = b.parentElement;
      bar.innerHTML = `<input value="${esc(h.name)}" style="max-width:220px"><button type="button" class="btn small primary">${t('save')}</button>`;
      bar.lastElementChild.onclick = (ev) => {
        ev.stopPropagation();
        const name = s(bar.firstElementChild.value);
        if (!name || halls().some((x) => x !== h && plain(x.name) === plain(name))) return toast(L('Dieser Name fehlt oder ist schon vergeben', 'الاسم ناقص أو مستعمل'));
        for (const x of inside) { x.warehouse = name; put(x); } // the sets move with the name
        h.name = name;
        put(h);
        after();
      };
    };
    draw();
  }

  // ---- one set: enter and change ----
  const carText = (v) => [v.plate || v.vin, companyRows('customers').find((c) => c.id === v.customerId) ? nameOf(companyRows('customers').find((c) => c.id === v.customerId)) : '', v.make, v.model].filter(Boolean).join(' · ');
  function carFrom(text) {
    const q = s(text), rows = companyRows('vehicles');
    if (!q) return null;
    const p = tight(q.split(' · ')[0]);
    return rows.find((v) => carText(v) === q) || (p && rows.find((v) => tight(v.plate) === p || tight(v.vin) === p)) || null;
  }
  function custFrom(text) {
    const q = s(text), rows = companyRows('customers'), hit = rows.find((c) => c.kdNr && q === c.kdNr + ' · ' + nameOf(c));
    if (hit || !q) return hit || null;
    const same = rows.filter((c) => plain(nameOf(c)) === plain(q));
    return same.length === 1 ? same[0] : null; // two of one name: chosen from the list, never guessed
  }
  const custText = (c) => (c.kdNr ? c.kdNr + ' · ' : '') + nameOf(c);
  function tyreModal(existing, start = {}) {
    if (!may()) return;
    const x = existing?.id ? existing : null, car = companyRows('vehicles').find((v) => v.id === (x || start)?.vehicleId), cust = x ? ownerOf(x) : companyRows('customers').find((c) => c.id === (start?.customerId || car?.customerId));
    const now = x || { season: +todayISO().slice(5, 7) >= 4 && +todayISO().slice(5, 7) <= 9 ? 'w' : 's', date: todayISO() }, [hall, shelf] = x ? [x.warehouse, x.shelf] : firstFree();
    const f = (name, id, value, more = '') => `<div class="field"><label for="${id}">${name}</label><input id="${id}" value="${esc(value ?? '')}" ${more}></div>`;
    modal((x ? L('Reifensatz', 'طقم إطارات') + ' ' + esc(x.number) : L('Reifen einlagern', 'إيداع إطارات')), `<div class="form-grid">
      ${f(L('Fahrzeug (Kennzeichen)', 'السيارة (اللوحة)'), 'tyCar', car ? carText(car) : x?.plate || '', 'list="tyCars" autocomplete="off"')}${f(L('Kunde', 'الزبون'), 'tyCust', cust ? custText(cust) : x?.customerName || '', 'list="tyCusts" autocomplete="off"')}
      <datalist id="tyCars">${companyRows('vehicles').map((v) => `<option value="${esc(carText(v))}">`).join('')}</datalist><datalist id="tyCusts">${companyRows('customers').map((c) => `<option value="${esc(custText(c))}">`).join('')}</datalist>
      <div class="span2" id="tyLast"></div>
      <div class="field"><label for="tySeason">${L('Reifenart', 'نوع الإطار')}</label><select id="tySeason">${Object.entries(SEASON).map(([k, v]) => `<option value="${k}" ${now.season === k ? 'selected' : ''}>${v[2]} ${L(v[0], v[1])}</option>`).join('')}</select></div>
      <div class="field"><label for="tyRim">${L('Felge', 'الجنط')}</label><select id="tyRim">${Object.entries(RIM).map(([k, v]) => `<option value="${k}" ${s(now.rim) === k ? 'selected' : ''}>${L(v[0], v[1])}</option>`).join('')}</select></div>
      <datalist id="tyBrands">${[...new Set(sets().flatMap((r) => wheels(r).map((w) => w.brand)).filter(Boolean))].sort(by).map((b) => `<option value="${esc(b)}">`).join('')}</datalist>
      <div class="span2"><div class="ty-car" dir="ltr">${wheels(now).map((w, i) => `<fieldset class="ty-wheel" dir="${ar() ? 'rtl' : 'ltr'}"><legend><b>${w.pos}</b> ${L(WHEELS[i][1], WHEELS[i][2])}</legend>${BOX.map(([k, de, a, more]) => `<div class="field"><label for="ty${w.pos}${k}">${L(de, a)}</label><input id="ty${w.pos}${k}" value="${esc(k === 'depth' ? mm(w.depth) : w[k] || '')}" ${more}></div>`).join('')}<button type="button" class="btn small" data-ty-copy="${w.pos}">${L('Für alle vier übernehmen', 'نسخ للأربعة')}</button></fieldset>`).join('')}</div><p class="hint">${L('«Übernehmen» kopiert Größe, Marke, Profil und DOT. Die Profiltiefe wird an jedem Rad gemessen.', '«نسخ» بينقل القياس والماركة والموديل وسنة الصنع. عمق المداس بينقاس لكل إطار لحاله.')}</p></div>
      ${f(L('Lager', 'المستودع'), 'tyHall', hall, 'list="tyHs" autocomplete="off"')}${f(L('Regal', 'الرف'), 'tyShelf', shelf, 'list="tyRs" autocomplete="off"')}
      <datalist id="tyHs">${[...new Set(plan().map((h) => h.name).filter(Boolean))].map((h) => `<option value="${esc(h)}">`).join('')}</datalist><datalist id="tyRs"></datalist><div class="span2 hint" id="tyFull"></div>
      ${f(L('Eingelagert am', 'تاريخ الإيداع'), 'tyDate', String(now.date || '').slice(0, 10), 'type="date"')}${f(L('Abholung geplant am', 'تاريخ التسليم المتوقع'), 'tyDue', String(now.due || '').slice(0, 10), 'type="date"')}
      ${f(L('Kosten Einlagerung € (inkl. MwSt)', 'تكلفة التخزين € (مع الضريبة)'), 'tyFee', now.fee === undefined || now.fee === null ? '' : Number(now.fee).toFixed(2).replace('.', ','), 'inputmode="decimal" dir="ltr"' + (x && bill(x, 'fee') ? ' disabled' : ''))}${f(L('Kosten Montage bei Abholung € (inkl. MwSt)', 'تكلفة التركيب عند الاستلام € (مع الضريبة)'), 'tyMount', now.mount === undefined || now.mount === null ? '' : Number(now.mount).toFixed(2).replace('.', ','), 'inputmode="decimal" dir="ltr"' + (x && bill(x, 'mount') ? ' disabled' : ''))}
      ${f(L('Bemerkung (Radschrauben, Kappen, Schäden)', 'ملاحظة (براغي، غطيان، أضرار)'), 'tyNote', now.note)}</div>`, () => {
      const v = carFrom($('#tyCar').value), typed = s($('#tyCust').value), holder = v && companyRows('customers').find((k) => k.id === v.customerId);
      const c = custFrom(typed) || (holder && (!typed || plain(typed) === plain(nameOf(holder))) ? holder : null);
      const customerName = c ? nameOf(c) : s($('#tyCust').value), plate = v ? v.plate || v.vin : s($('#tyCar').value).toUpperCase();
      if (!customerName && !plate) return toast(L('Kunde oder Kennzeichen fehlt', 'ناقص الزبون أو اللوحة'));
      const four = [];
      for (const [pos] of WHEELS) {
        const w = { pos }, raw = s($('#ty' + pos + 'depth').value), d = num(raw);
        if (raw && d === null) return toast(L('Profiltiefe prüfen: ', 'راجع عمق المداس: ') + pos);
        if (d !== null) w.depth = d;
        for (const k of [...OWN, 'note']) { const y = s($('#ty' + pos + k).value); if (y) w[k] = k === 'size' ? y.toUpperCase() : y; }
        four.push(w);
      }
      if (!four.some((w) => w.size || w.brand || w.depth !== undefined)) return toast(L('Bitte mindestens ein Rad ausfüllen', 'عبّي إطار واحد على الأقل'));
      const warehouse = s($('#tyHall').value), shelfNow = s($('#tyShelf').value);
      if (!warehouse || !shelfNow) return toast(L('Lager und Regal fehlen', 'ناقص المستودع والرف'));
      const fee = price($('#tyFee').value), mount = price($('#tyMount').value);
      if (Number.isNaN(fee) || Number.isNaN(mount)) return toast(L('Betrag prüfen', 'راجع المبلغ'));
      const row = x && find(x.id) || { id: id('ty'), companyId: session.company.id, type: 'set', number: nextNo(), status: 'in', createdAt: new Date().toISOString(), createdBy: session.user?.name || '' };
      // A link that changed takes the number of the account with it (js/doc-sync.js).
      if ((v?.id || '') !== (row.vehicleId || '') || plate !== s(row.plate)) delete row.vehicleCloud;
      if ((c?.id || '') !== (row.customerId || '') || customerName !== s(row.customerName)) delete row.customerCloud;
      Object.assign(row, { vehicleId: v?.id || '', customerId: c?.id || '', customerName, plate, season: $('#tySeason').value, rim: $('#tyRim').value, wheels: four, warehouse, shelf: shelfNow, date: $('#tyDate').value || todayISO(), due: $('#tyDue').value || '', fee: told(fee, exact(fee)), mount: told(mount, exact(mount)), note: s($('#tyNote').value) });
      for (const k of OWN) delete row[k]; // now said at each wheel
      put(row);
      audit(x ? 'tyres.update' : 'tyres.in', row.number + ' ' + place(row));
      closeModal();
      if (session.page === 'tyres') page();
      tyreView(row);
    });
    WP.Fenster?.how?.('tyreModal', [x ? { id: x.id } : null, start]);
    const room = () => {
      const h = plan().find((k) => plain(k.name) === plain($('#tyHall').value)), r = h?.shelves.find((k) => plain(k.name) === plain($('#tyShelf').value)), others = (r?.sets || []).filter((k) => k.id !== x?.id);
      D.getElementById('tyRs').innerHTML = (h?.shelves || []).map((k) => `<option value="${esc(k.name)}">${k.cap ? k.sets.length + '/' + k.cap : ''}</option>`).join('');
      $('#tyFull').textContent = r?.cap && others.length >= r.cap ? '⚠ ' + L('Dieses Regal ist voll: ', 'هالرف مليان: ') + others.map((k) => plateOf(k) || who(k)).join(', ') : '';
    };
    const last = () => {
      const v = carFrom($('#tyCar').value), seen = v ? sets().filter((k) => k.vehicleId === v.id && k.id !== x?.id).sort((a, b) => by(b.date, a.date)).filter((k, i, l) => l.findIndex((q) => label(q) === label(k) && q.season === k.season) === i).slice(0, 3) : [];
      $('#tyLast').innerHTML = seen.length && !x ? `<span class="muted">${L('Schon einmal hier, Daten übernehmen:', 'كانوا هون من قبل، خود بياناتهم:')}</span> ` + seen.map((k) => `<button type="button" class="btn small" data-last="${esc(k.id)}">${SEASON[k.season]?.[2] || ''} ${ltr(label(k))}</button>`).join(' ') : '';
    };
    $('#tyLast').onclick = (e) => {
      const k = find(e.target.closest('[data-last]')?.dataset.last);
      if (!k) return;
      $('#tySeason').value = k.season;
      $('#tyRim').value = k.rim || '';
      for (const w of wheels(k)) for (const q of OWN) $('#ty' + w.pos + q).value = w[q] || ''; // the depth is measured again
    };
    for (const b of D.querySelectorAll('#modalRoot [data-ty-copy]')) b.onclick = () => {
      for (const [pos] of WHEELS) if (pos !== b.dataset.tyCopy) for (const k of OWN) $('#ty' + pos + k).value = $('#ty' + b.dataset.tyCopy + k).value;
    };
    $('#tyCar').onchange = () => {
      const v = carFrom($('#tyCar').value), c = v && companyRows('customers').find((k) => k.id === v.customerId);
      if (c) $('#tyCust').value = custText(c);
      last();
    };
    $('#tyHall').oninput = $('#tyShelf').oninput = room;
    room();
    last();
  }

  // ---- one set: look at it, sign, print, hand out ----
  const snap = (x) => { const c = ownerOf(x), v = carOf(x); return { number: x.number, customer: who(x), address: s(c?.address), phone: s(c?.phone), plate: plateOf(x), car: [v?.make, v?.model].filter(Boolean).join(' '), season: x.season, rim: s(x.rim), wheels: wheels(x).map((w) => ({ pos: w.pos, brand: [w.brand, w.profile].filter(Boolean).join(' '), size: w.size, dot: w.dot, depth: w.depth ?? null, note: s(w.note) })), place: place(x), date: s(x.date), outDate: s(x.outDate), due: s(x.due), fee: x.fee ?? null, mount: x.mount ?? null, note: s(x.note) }; };
  const core = (d) => JSON.stringify([d.customer, d.plate, d.season, d.rim, d.wheels, d.note, d.fee ?? null, d.mount ?? null, d.due || '']); // moving to another shelf is no change of the goods
  const changed = (x, sign) => !!sign?.doc && core(sign.doc) !== core(snap(x));
  const drawing = (g) => { const n = (v) => Math.round(Number(v)) || 0, flat = (g?.strokes || []).flat(), xs = flat.filter((_, i) => i % 2 === 0).map(n), ys = flat.filter((_, i) => i % 2).map(n), x0 = Math.min(...xs) - 8, y0 = Math.min(...ys) - 8; return flat.length ? `<svg viewBox="${x0} ${y0} ${Math.max(...xs) - x0 + 8} ${Math.max(...ys) - y0 + 8}" style="width:60mm;max-width:100%;height:20mm" preserveAspectRatio="xMinYMax meet"><path d="${g.strokes.map((l) => l.reduce((o, v, i) => o + (i % 2 ? ' ' + n(v) : (i ? 'L' : 'M') + n(v)), '') + (l.length === 2 ? 'l1 1' : '')).join('')}" fill="none" stroke="#10243c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ''; };
  function tyreView(x) {
    if (!x || !may()) return;
    const line = (n, v) => (v ? `<p>${n}: <b>${v}</b></p>` : ''), signed = (g, n) => (g ? `<div class="card" style="margin-top:8px"><div class="muted">✍ ${n} · ${esc(g.name || '')} · ${ltr(day(g.at) + ' ' + new Date(g.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }))}</div>${drawing(g)}${changed(x, g) ? `<div class="status warn">${L('Danach geändert. Auf dem Blatt steht, was unterschrieben wurde.', 'تعدّل بعد التوقيع. الورقة بتضل متل ما انوقّعت.')}</div>` : ''}</div>` : '');
    const out = x.status === 'out';
    noteBills(x);
    modal('🛞 ' + esc(x.number) + ' · ' + esc(out ? L('abgeholt', 'مستلَم') : place(x)), `<div class="toolbar">
      ${out ? '' : `<button type="button" class="btn ok" id="tvOut">${L('Ausgeben', 'تسليم للزبون')}</button><button type="button" class="btn primary" id="tvSign">✍ ${L('Annahme unterschreiben', 'توقيع الإيداع')}</button><button type="button" class="btn" id="tvFar">📱 ${L('Auf anderem Gerät unterschreiben', 'توقيع على جهاز تاني')}</button>`}
      ${out && !x.signOut ? `<button type="button" class="btn primary" id="tvSignOut">✍ ${L('Empfang unterschreiben', 'توقيع الاستلام')}</button><button type="button" class="btn" id="tvFarOut">📱 ${L('Auf anderem Gerät unterschreiben', 'توقيع على جهاز تاني')}</button>` : ''}
      ${mayBill() && COST.some(([k]) => !bill(x, k)) ? `<button type="button" class="btn ${owed(x) ? 'primary' : ''}" id="tvPay">💶 ${L('Bezahlen und Rechnung', 'دفع وفاتورة')}</button>` : ''}
      <button type="button" class="btn" id="tvPrint">🖨️ ${L('Annahmeschein', 'ورقة الإيداع')}</button>${out ? `<button type="button" class="btn" id="tvPrintOut">🖨️ ${L('Abholschein', 'ورقة الاستلام')}</button>` : `<button type="button" class="btn" id="tvLabel">🏷️ ${L('Etiketten', 'لصاقات')}</button>`}
      <button type="button" class="btn" id="tvEdit">${t('edit')}</button>${out ? `<button type="button" class="btn" id="tvBack">${L('Wieder einlagern', 'رجوع للمستودع')}</button>` : ''}${(x.signIn || x.signOut) && !isWorkshopOwner() ? '' : `<button type="button" class="btn bad" id="tvDel">${t('deleteBtn')}</button>`}</div>
      ${line(L('Kunde', 'الزبون'), esc(who(x)) + (ownerOf(x) ? (ownerOf(x).phone ? ' · ' + ltr(ownerOf(x).phone) : '') : who(x) ? ` <span class="status warn">${L('nicht verknüpft', 'مو مربوط')}</span>` : ''))}${line(L('Fahrzeug', 'السيارة'), plateOf(x) ? ltr([plateOf(x), carOf(x)?.make, carOf(x)?.model].filter(Boolean).join(' ')) + (carOf(x) ? '' : ` <span class="status warn">${L('nicht verknüpft', 'مو مربوط')}</span>`) : '')}
      ${line(L('Reifen', 'الإطارات'), esc((SEASON[x.season] ? SEASON[x.season][2] + ' ' + L(SEASON[x.season][0], SEASON[x.season][1]) : '') + (x.rim ? ' ' + L(RIM[x.rim]?.[0] || '', RIM[x.rim]?.[1] || '') : '')) + ' · ' + ltr(label(x)))}${line(L('Lager / Regal', 'المستودع / الرف'), ltr(place(x)))}${line(L('Eingelagert am', 'تاريخ الإيداع'), ltr(day(x.date)))}${line(L('Abgeholt am', 'تاريخ الاستلام'), x.outDate ? ltr(day(x.outDate)) : '')}${line(L('Abholung geplant am', 'تاريخ التسليم المتوقع'), !out && x.due ? ltr(day(x.due)) : '')}${COST.map(([k, de, a]) => { const b = bill(x, k); return x[k] > 0 || b ? line(L(de, a), ltr(eur(x[k])) + ' · ' + (b ? `<span class="status ${b.paid ? 'ok' : 'warn'}">${b.paid ? L('bezahlt', 'تم الدفع') : L('noch offen', 'غير مدفوعة')} · ${ltr(b.number)}</span>` : `<span class="status warn">${L('noch nicht bezahlt', 'لم يتم الدفع')}</span>`)) : ''; }).join('')}${line(L('Bemerkung', 'ملاحظة'), esc(x.note || ''))}
      <div class="table-wrap"><table><thead><tr><th></th><th>${L('Profiltiefe', 'عمق المداس')}</th><th>${L('Größe', 'القياس')}</th><th>${L('Marke', 'الماركة')}</th><th>DOT</th><th>${L('Zustand', 'الحالة')}</th></tr></thead><tbody>${wheels(x).map((w) => `<tr><td><b>${w.pos}</b></td><td>${ltr(w.depth === undefined ? '–' : mm(w.depth) + ' mm')}</td><td>${ltr(w.size || '–')}</td><td>${ltr([w.brand, w.profile].filter(Boolean).join(' ') || '–')}</td><td>${ltr(w.dot || '–')}</td><td>${esc(w.note || '')}</td></tr>`).join('')}</tbody></table></div>
      ${worn(x) ? `<p class="status ${worn(x) === 'bad' ? 'bad' : 'warn'}">⚠ ${worn(x) === 'bad' ? L('Profil unter dem gesetzlichen Minimum von 1,6 mm.', 'المداس تحت الحد القانوني 1,6 مم.') : L('Wenig Profil: Kunden auf neue Reifen ansprechen.', 'المداس قليل: احكي مع الزبون عن إطارات جديدة.')}</p>` : ''}${old(x) ? `<p class="status warn">⚠ ${L('Reifen 10 Jahre oder älter.', 'الإطارات عمرها 10 سنين أو أكتر.')}</p>` : ''}
      ${signed(x.signIn, L('Annahme', 'الإيداع'))}${signed(x.signOut, L('Empfang', 'الاستلام'))}`);
    const on = (q, go) => { const b = D.querySelector('#modalRoot ' + q); if (b) b.onclick = go; };
    on('#tvEdit', () => tyreModal(x));
    on('#tvPay', () => pay(x));
    on('#tvOut', () => handOut(x));
    on('#tvPrint', () => W.exportPrint('tyres', 'in:' + x.id));
    on('#tvPrintOut', () => W.exportPrint('tyres', 'out:' + x.id));
    on('#tvLabel', () => W.exportPrint('tyres', 'label:' + x.id));
    on('#tvSign', () => signFor(x, 'signIn'));
    on('#tvSignOut', () => signFor(x, 'signOut'));
    on('#tvFar', () => far(x, 'signIn'));
    on('#tvFarOut', () => far(x, 'signOut'));
    on('#tvBack', () => { x.status = 'in'; delete x.outDate; delete x.signOut; put(x); audit('tyres.back', x.number); redraw(x); });
    on('#tvDel', () => askConfirm(L('Reifensatz löschen?', 'حذف الطقم؟'), x.number + ' · ' + who(x), () => { db.tyreSets = db.tyreSets.filter((k) => k !== x); save(); audit('tyres.delete', x.number); closeModal(); if (session.page === 'tyres') page(); toast(t('deleted')); }));
  }
  const redraw = (x) => { if (session.page === 'tyres') page(); tyreView(x); };
  async function signFor(x, field) {
    if (x[field]) { const ok = await new Promise((go) => askConfirm(L('Neu unterschreiben?', 'توقيع من جديد؟'), L('Die bisherige Unterschrift wird ersetzt.', 'التوقيع القديم بينشال.'), () => go(true))); if (!ok) return; }
    const g = await sign(field === 'signIn' ? L('Reifen übergeben', 'إيداع الإطارات') : L('Reifen erhalten', 'استلام الإطارات'), x);
    if (!g || !find(x.id)) return false;
    signed(x, field, g);
    redraw(x);
    return true;
  }
  // The signature takes along what it was given for. Signing for the receipt hands the set out.
  function signed(x, field, g) {
    if (field === 'signOut' && x.status !== 'out') Object.assign(x, { status: 'out', outDate: todayISO() });
    x[field] = { ...g, doc: snap(x) };
    delete x.ask;
    put(x);
    audit('tyres.' + field, x.number);
  }

  // ---- signing on another device (owner 26.12.2026 19:16: any device, iPad or tablet) ----
  // The computer asks, a tablet or phone of the same workshop that waits for signatures shows the field by itself, and the
  // signature is back at the computer a moment later. The question travels with the set in the account, nothing else is
  // opened to the outside: the other device is signed in to the same workshop.
  const LIFE = 30 * 60000, rows = () => W.supabaseClient?.from('workshop_docs').select('id,data').eq('company_id', session.company.id).eq('kind', 'tyres').eq('deleted', false);
  const sync = async (pull) => {
    let ok = true;
    for (let i = 0; i < 2; i++) ok = await WP.DocSync.run(pull); // the first may have begun before the change
    return ok !== false;
  };
  const rest = (ms) => new Promise((go) => setTimeout(go, ms));
  async function far(x, field) {
    const at = new Date().toISOString();
    x.ask = { what: field, at };
    put(x);
    const box = D.createElement('div');
    box.className = 'ask-overlay ty-wait';
    box.innerHTML = `<div class="ask-box" role="dialog"><h3>📱 ${L('Warte auf die Unterschrift …', 'ناطر التوقيع …')}</h3><p>${L('Auf dem Tablet oder Handy: Reifenlager öffnen und «Dieses Gerät zum Unterschreiben» antippen. Das Feld erscheint dort von selbst.', 'على التابلت أو الموبايل: افتح مستودع الإطارات واضغط «خلّي هالجهاز للتوقيع». المربع بيطلع هونيك لحاله.')}</p><div class="ask-actions"><button type="button" class="btn ghost">${t('cancelBtn')}</button></div></div>`;
    D.body.append(box);
    let off = false, up = false;
    box.querySelector('button').onclick = () => { off = true; box.remove(); };
    // Sent: from now on a set without the question has been answered. (Not sent while its customer is not in the account yet.)
    if (await sync(false)) up = WP.DocSync.encode('tyres', x) !== null;
    else toast(L('Keine Verbindung: es wird weiter versucht', 'ما في اتصال، عم نجرّب'));
    while (!off && box.isConnected && Date.now() - Date.parse(at) < LIFE) {
      await rest(WP.signWait ?? 2000);
      const r = await rows()?.eq('id', x.id).limit(1).then((k) => k, () => null), there = r?.data?.[0]?.data;
      if (there?.ask?.at === at) up = true;
      // Answered: signed, or the customer pressed Cancel over there.
      else if (there && (up || there[field]?.at > at)) {
        await sync(true);
        break;
      }
    }
    const now = find(x.id);
    box.remove();
    if (!now) return;
    if (now.ask?.at === at) { delete now.ask; put(now); sync(false); }
    if (!now.ask && !off && !(now[field]?.at > at)) toast(L('Dort wurde abgebrochen', 'انلغى التوقيع هونيك'));
    else if (now[field] && !now.ask && !off) { toast(L('Unterschrift ist da', 'وصل التوقيع')); redraw(now); }
  }
  // The device in front of the customer: nothing of the program is to be seen, only what he signs.
  const keep = (on) => { try { on ? W.sessionStorage.setItem('tabahPad', session.company.id) : W.sessionStorage.removeItem('tabahPad'); } catch { /* no storage */ } };
  async function pad() {
    if (D.querySelector('.ty-pad')) return;
    keep(true); // a restart of the program (a new version) leads back to this screen, never to the data in front of a customer
    const cid = session.company.id, w = workshop() || {}, box = D.createElement('div');
    box.className = 'ty-pad';
    box.dir = 'ltr';
    box.innerHTML = `<div><h1>${esc(w.workshopName || session.company.name || '')}</h1><p>✍ Bitte warten, hier wird gleich unterschrieben.</p><p class="muted" dir="auto">${ar() ? 'هالشاشة بتنطر. بس يطلب الكمبيوتر توقيع بيطلع المربع هون.' : ''}</p></div><button type="button" class="btn ghost">${L('Beenden: 2 Sekunden halten', 'للخروج: اضغط ثانيتين')}</button>`;
    D.body.append(box);
    let open = true, hold = null, lock = null;
    const awake = async () => { try { lock = await W.navigator.wakeLock?.request('screen'); } catch { /* the device decides */ } };
    const seen = () => { if (!D.hidden && open) awake(); };
    D.addEventListener('visibilitychange', seen);
    awake();
    const b = box.querySelector('button');
    b.onpointerdown = () => { hold = setTimeout(() => { open = false; keep(false); }, 2000); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(hold);
    b.oncontextmenu = (e) => e.preventDefault();
    const asked = async () => (await rows()?.not('data->ask', 'is', null).limit(20).then((r) => r, () => null))?.data?.filter((r) => r.data?.ask?.at && Math.abs(Date.now() - Date.parse(r.data.ask.at)) < LIFE).sort((p, q) => String(p.data.ask.at).localeCompare(String(q.data.ask.at)));
    const done = new Set();
    while (open && box.isConnected && session?.company?.id === cid) {
      const next = D.hidden ? null : (await asked())?.find((r) => !done.has(r.id + r.data.ask.at));
      if (next) {
        await sync(true);
        const x = find(next.id), ask = x?.ask;
        if (ask) {
          let gone = false;
          // Taken back at the computer: the field disappears.
          const watch = setInterval(async () => {
            const l = await asked();
            if (l && !l.some((r) => r.id === x.id && r.data.ask.at === ask.at)) { gone = true; D.querySelector('.ty-sign [data-k=no]')?.click(); }
          }, WP.signWait ?? 2500);
          const g = await sign(ask.what === 'signIn' ? 'Reifen übergeben' : 'Reifen erhalten', x, true);
          clearInterval(watch);
          done.add(x.id + ask.at);
          const now = find(x.id);
          if (!g && !gone && now?.ask?.at === ask.at) {
            delete now.ask;
            put(now);
            await sync(false);
          } else if (g && !gone && now?.ask?.at === ask.at) {
            signed(now, ask.what, g);
            const ok = await sync(false), p = box.querySelector('p');
            p.textContent = ok ? '✔ Vielen Dank!' : '✔ Vielen Dank! Wird gesendet, sobald die Verbindung da ist.';
            setTimeout(() => { p.textContent = '✍ Bitte warten, hier wird gleich unterschrieben.'; }, 5000);
          }
        }
      }
      await rest(WP.signWait ?? 2500);
    }
    D.removeEventListener('visibilitychange', seen);
    lock?.release?.().catch(() => {});
    D.querySelectorAll('.ty-sign').forEach((n) => n.remove());
    box.remove();
    if (session?.company && session.page === 'tyres') page();
  }
  function handOut(x) {
    if (!x) return;
    modal(L('Reifen ausgeben', 'تسليم الإطارات') + ' · ' + esc(x.number), `<p><b>${esc(who(x))}</b> · ${ltr(plateOf(x))}<br>${ltr(label(x))}<br>📍 <b>${ltr(place(x))}</b></p>${changed(x, x.signIn) ? `<p class="status warn">${L('Die Daten wurden nach der Annahme geändert.', 'البيانات تعدّلت بعد الإيداع.')}</p>` : ''}${owed(x) ? `<p class="status warn">💶 ${L('Noch nicht bezahlt: ', 'لسا ما اندفع: ')}${ltr(eur(owed(x)))}</p>` : ''}${mayBill() && COST.some(([k]) => !bill(x, k)) ? `<div class="toolbar"><button type="button" class="btn ${owed(x) ? 'primary' : ''}" id="toPay">💶 ${L('Zuerst bezahlen und Rechnung', 'أول شي دفع وفاتورة')}</button></div>` : ''}
      <div class="toolbar"><button type="button" class="btn primary" id="toSign">✍ ${L('Kunde unterschreibt hier', 'الزبون بيوقّع هون')}</button><button type="button" class="btn" id="toFar">📱 ${L('Auf anderem Gerät unterschreiben', 'توقيع على جهاز تاني')}</button><button type="button" class="btn" id="toPaper">🖨️ ${L('Auf Papier unterschreiben', 'توقيع على الورقة')}</button></div>`);
    const give = () => { x.status = 'out'; x.outDate = todayISO(); };
    $('#toSign').onclick = async () => {
      const g = await sign(L('Reifen erhalten', 'استلام الإطارات'), x);
      if (!g || !find(x.id)) return;
      signed(x, 'signOut', g);
      redraw(x);
    };
    $('#toFar').onclick = () => far(x, 'signOut');
    if ($('#toPay')) $('#toPay').onclick = () => pay(x);
    $('#toPaper').onclick = () => { give(); put(x); audit('tyres.out', x.number); redraw(x); W.exportPrint('tyres', 'out:' + x.id); };
  }
  // The field to sign in: finger, mouse, pen, pen display or a signature tablet that the computer sees as a pen or mouse.
  function sign(title, x, german) {
    const L = german ? (de) => de : (de, a) => (ar() ? a : de);
    return new Promise((done) => {
      D.querySelectorAll('.ty-sign').forEach((n) => n.remove());
      const box = D.createElement('div');
      box.className = 'ask-overlay ty-sign';
      if (german) box.dir = 'ltr';
      box.innerHTML = `<div class="ask-box" role="dialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3><p>${esc(who(x))} · ${ltr(plateOf(x))} · ${esc(SEASON[x.season] ? L(SEASON[x.season][0], SEASON[x.season][1]) : '')}</p><table class="ty-what" dir="ltr">${wheels(x).map((w) => `<tr><td><b>${w.pos}</b></td><td>${esc(one(w))}</td><td>${w.depth === undefined ? '' : esc(mm(w.depth)) + ' mm'}</td><td>${esc(w.note || '')}</td></tr>`).join('')}</table>${x.note ? `<p>${esc(x.note)}</p>` : ''}${COST.some(([k]) => x[k] > 0) ? `<p>${COST.filter(([k]) => x[k] > 0).map(([k, de, a]) => esc(L(de, a)) + ': <b>' + ltr(eur(x[k])) + '</b>').join(' · ')}</p>` : ''}<canvas aria-label="${esc(L('Unterschriftsfeld', 'مكان التوقيع'))}"></canvas>
        <div class="field"><label>${L('Name in Druckschrift', 'الاسم')}</label><input value="${esc(who(x))}" maxlength="120"></div><div class="ask-actions"><button type="button" class="btn ghost" data-k="no">${german ? 'Abbrechen' : t('cancelBtn')}</button><button type="button" class="btn" data-k="clear">${L('Löschen', 'مسح')}</button><button type="button" class="btn primary" data-k="ok">${L('Unterschrift übernehmen', 'اعتماد التوقيع')}</button></div></div>`;
      D.body.append(box);
      const c = box.querySelector('canvas'), g = c.getContext('2d'), strokes = [];
      let line = null, points = 0, pen = false;
      c.width = Math.round(c.clientWidth || 600);
      c.height = Math.round(c.clientHeight || 220);
      Object.assign(g, { lineWidth: 3, lineCap: 'round', lineJoin: 'round', strokeStyle: '#10243c' });
      const at = (e) => { const r = c.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * c.width / r.width), Math.round((e.clientY - r.top) * c.height / r.height)]; };
      c.onpointerdown = (e) => {
        if (e.pointerType === 'pen') pen = true;
        if (line || e.button > 0 || points > 6000 || pen && e.pointerType === 'touch') return; // the hand that rests beside the pen
        e.preventDefault();
        c.setPointerCapture?.(e.pointerId);
        const p = at(e);
        line = [...p];
        line.pen = e.pointerId;
        strokes.push(line);
        g.beginPath();
        g.moveTo(...p);
        g.lineTo(p[0] + 0.5, p[1]);
        g.stroke();
      };
      c.onpointermove = (e) => {
        if (!line || e.pointerId !== line.pen) return;
        for (const k of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
          const p = at(k), n = line.length;
          if (Math.abs(p[0] - line[n - 2]) + Math.abs(p[1] - line[n - 1]) < 2 || points > 6000) continue;
          line.push(...p);
          points++;
          g.lineTo(...p);
        }
        g.stroke();
      };
      c.onpointerup = c.onpointercancel = (e) => { if (line && e.pointerId === line.pen) line = null; };
      const end = (out) => { box.remove(); done(out); };
      box.onclick = (e) => {
        const k = e.target.closest('[data-k]')?.dataset.k;
        if (k === 'no') end(null);
        if (k === 'clear') { strokes.length = points = 0; g.clearRect(0, 0, c.width, c.height); }
        if (k !== 'ok') return;
        const xs = strokes.flatMap((l) => l.filter((_, i) => i % 2 === 0)), wide = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
        if (points < 8 || wide < 20) return toast(L('Bitte im Feld unterschreiben', 'وقّع جوّا المربع لو سمحت'));
        const name = s(box.querySelector('input').value);
        if (!name) return toast(L('Name fehlt', 'ناقص الاسم'));
        end({ at: new Date().toISOString(), name, w: c.width, h: c.height, strokes: strokes.map((l) => [...l]) });
      };
    });
  }

  // ---- paper ---- The sheets for the customer are German like the invoices, the lists are in the language of the program.
  function printOne() {
    const people = [...new Map(stored().map((x) => [ownerOf(x)?.id || plain(who(x)), x])).values()].sort((a, b) => by(who(a), who(b)));
    if (!people.length) return toast(L('Keine Reifen eingelagert', 'ما في إطارات محفوظة'));
    modal(L('Liste eines Kunden drucken', 'طباعة قائمة زبون'), `<div class="field"><label for="tyWho">${L('Kunde', 'الزبون')}</label><select id="tyWho">${people.map((x) => `<option value="${esc(x.id)}">${esc([who(x), plateOf(x)].filter(Boolean).join(' · '))}</option>`).join('')}</select></div>`, () => { const v = $('#tyWho').value; closeModal(); W.exportPrint('tyres', 'customer:' + v); }, '🖨️ ' + t('print'));
  }
  const grid = 'border:1px solid #99a;padding:4px 6px;text-align:start;vertical-align:top';
  const cells = (tag, a) => '<tr>' + a.map((c) => `<${tag} style="${grid}">${c}</${tag}>`).join('') + '</tr>';
  const letter = () => { const w = workshop() || {}; return `<div style="border-bottom:2px solid #0B2A4A;padding-bottom:6px;margin-bottom:10px"><b style="font-size:18px;color:#0B2A4A">${esc(w.workshopName || session.company?.name || '')}</b><br><span style="font-size:11px">${esc([w.workshopAddress, w.workshopPhone, w.workshopEmail].filter(Boolean).join(' · '))}</span></div>`; };
  // Amount, paid or paid on collection; what the user did not set stays an empty line to fill in by hand.
  // A price that came or changed after the signature is shown as such, the signature never seems to cover it.
  function costs(x, d, out, signature) {
    const box = (on) => (on ? '☒' : '☐'), rows = COST.map(([k, de]) => {
      const b = bill(x, k), sum = x[k] ?? d[k] ?? null, set = sum !== null, was = d[k] ?? null, later = signature && set && was !== sum ? `<br><small>${was === null ? 'nach der Unterschrift ergänzt' : 'unterschrieben: ' + esc(eur(was))}</small>` : '';
      return cells('td', [de, set ? `<b>${esc(eur(sum))}</b>${later}` : '<span style="display:inline-block;min-width:26mm;border-bottom:1px solid #333">&nbsp;</span> €',
        set && !(sum > 0) ? 'kostenlos' : `${box(b?.paid)} bezahlt${b?.paid ? ' am ' + esc(day(b.date)) : ''}<br>${box(set && !b?.paid)} ${b && !b.paid ? 'offen' : out ? 'noch nicht bezahlt' : 'noch nicht bezahlt, Zahlung bei Abholung'}`, b ? esc(b.number) : '']);
    });
    return `<table style="margin-top:10px">${cells('th', ['Kosten (inkl. 19 % MwSt)', 'Betrag', 'Zahlung', 'Rechnung'])}${rows.join('')}</table>${out ? '' : `<p><b>Abholung geplant am:</b> ${x.due || d.due ? esc(day(x.due || d.due)) : '<span style="display:inline-block;min-width:35mm;border-bottom:1px solid #333">&nbsp;</span>'}</p>`}`;
  }
  function sheet(x, out) {
    const g = out ? x.signOut : x.signIn, d = g?.doc || snap(x), kind = SEASON[d.season]?.[0] || '';
    return `<div class="print-doc" dir="ltr" lang="de" style="text-align:left;padding:0 1mm">${letter()}<h1 style="font-size:20px">${out ? 'Abholschein Reifen' : 'Einlagerungsschein Reifen'} ${esc(d.number)}</h1>
      <table style="margin-bottom:10px">${cells('td', ['<b>Kunde</b><br>' + [d.customer, d.address, d.phone].filter(Boolean).map(esc).join('<br>'), '<b>Fahrzeug</b><br>' + [d.plate, d.car].filter(Boolean).map(esc).join('<br>'), '<b>Eingelagert am</b><br>' + esc(day(d.date)) + (out ? '<br><b>Abgeholt am</b><br>' + esc(day(d.outDate)) : '') + '<br><b>Lager / Regal</b><br>' + esc(d.place)])}</table>
      <p><b>${esc([kind, RIM[d.rim]?.[0] !== '–' ? RIM[d.rim]?.[0] : ''].filter(Boolean).join(' '))}</b></p>
      <table>${cells('th', ['Position', 'Marke / Profil', 'Größe', 'DOT / Baujahr', 'Profiltiefe', 'Zustand'])}${d.wheels.map((w) => cells('td', [w.pos + ' · ' + ((WHEELS.find(([p]) => p === w.pos) || [])[1] || ''), esc(w.brand), esc(w.size), esc(w.dot), w.depth === null ? '' : esc(mm(w.depth)) + ' mm', esc(w.note)])).join('')}</table>
      ${d.note ? `<p><b>Bemerkung:</b> ${esc(d.note)}</p>` : ''}${costs(x, d, out, g)}<p style="margin-top:14px">${out ? 'Die oben genannten Reifen habe ich heute erhalten.' : 'Die oben genannten Reifen wurden zur Einlagerung übergeben. Zustand und Profiltiefe wie angegeben.'}</p>
      <div style="display:flex;gap:16mm;margin-top:14mm;align-items:flex-end"><div style="flex:1">${g ? drawing(g) : '<div style="height:20mm"></div>'}<div style="border-top:1px solid #333;font-size:11px;padding-top:3px">${g ? esc(g.name) + ', ' + esc(new Date(g.at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })) + ' · elektronisch unterschrieben' : 'Datum, Unterschrift Kunde'}</div></div>
      <div style="flex:1"><div style="height:20mm"></div><div style="border-top:1px solid #333;font-size:11px;padding-top:3px">Datum, Unterschrift Werkstatt</div></div></div></div>`;
  }
  function rowsPaper(rows, title, sub, one) {
    const cols = [L('Lager / Regal', 'المستودع / الرف'), L('Nummer', 'الرقم'), ...(one ? [] : [L('Kunde', 'الزبون')]), L('Fahrzeug', 'السيارة'), L('Reifen', 'الإطارات'), L('Profil mm', 'المداس مم') + ' VL/VR/HL/HR', L('Baujahr', 'سنة الصنع'), L('Seit', 'من'), '✓'];
    return `<div class="print-doc">${letter()}<h1 style="font-size:18px">${esc(title)}</h1><div class="meta">${sub ? esc(sub) + ' · ' : ''}${ltr(day(todayISO()))} · ${rows.length} ${L('Sätze', 'طقم')}</div><table style="font-size:10.5px"><thead>${cells('th', cols)}</thead><tbody>${rows.map((x) => cells('td', ['<b>' + ltr(place(x)) + '</b>', ltr(x.number), ...(one ? [] : [esc(who(x)) + (ownerOf(x)?.phone ? '<br>' + ltr(ownerOf(x).phone) : '')]), ltr([plateOf(x), carOf(x)?.make, carOf(x)?.model].filter(Boolean).join(' ')),
      esc(SEASON[x.season] ? L(SEASON[x.season][0], SEASON[x.season][1]) : '') + '<br>' + ltr(label(x)), ltr(wheels(x).map((w) => (w.depth === undefined ? '–' : mm(w.depth))).join(' / ')), ltr([...new Set(wheels(x).map((w) => yearOf(w.dot)).filter(Boolean))].join(', ')), ltr(day(x.date)), '☐'])).join('')}</tbody></table></div>`;
  }
  // '' the whole list, 'customer:<set>' all sets of its customer, 'in:<set>' and 'out:<set>' the sheets, 'label:<set>'.
  function paper(which) {
    const [what, key] = String(which || '').split(/:(.*)/), x = key && find(key);
    if (!what) return rowsPaper(stored().sort((a, b) => by(a.warehouse, b.warehouse) || by(a.shelf, b.shelf) || by(a.number, b.number)), L('Reifenlager: alle eingelagerten Reifen', 'مستودع الإطارات: كل الإطارات المحفوظة'), '');
    if (!x) return '<p>–</p>';
    if (what === 'customer') { const c = ownerOf(x); return rowsPaper(stored().filter((k) => (c ? ownerOf(k)?.id === c.id : !ownerOf(k) && plain(who(k)) === plain(who(x)))).sort((a, b) => by(a.number, b.number)), L('Eingelagerte Reifen', 'الإطارات المحفوظة') + ': ' + who(x), [c?.address, c?.phone].filter(Boolean).join(' · '), true); }
    if (what === 'label') return `<div class="print-doc" dir="ltr" style="display:grid;grid-template-columns:1fr 1fr;gap:6mm">${wheels(x).map((w) => `<div style="border:2px solid #000;border-radius:3mm;padding:5mm;text-align:center;break-inside:avoid"><div style="font-size:34px;font-weight:800">${esc(place(x))}</div><div style="font-size:11px">Lager / Regal</div><div style="font-size:26px;font-weight:700">${esc(plateOf(x) || who(x))}</div><div style="font-size:15px">${esc(who(x))}</div><div style="font-size:40px;font-weight:800">${w.pos}</div><div style="font-size:13px">${esc([SEASON[x.season]?.[0], one(w)].filter(Boolean).join(' · '))}<br>${esc(x.number)} · ${esc(day(x.date))}</div></div>`).join('')}</div>`;
    return sheet(x, what === 'out');
  }
  WP.Tyres = { page, button, paper, spread, plan, yearOf, wheels, place, stored, nextNo, free, billed, invoiceBar, both, lines, WHEELS };
  Object.assign(W, { tyreModal, tyreHallModal });
  (WP.pages ||= {}).tyres = page;
})(window);
