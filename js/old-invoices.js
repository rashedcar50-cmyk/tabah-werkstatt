// Invoices that the workshop wrote with an earlier program (owner 26.12.2026): an archive to read. They keep their own
// numbers and are never part of this program's invoices, claims, journal or tax book. They come with the import
// (js/maxi-datei.js, js/werkstatt-ai.js), are kept in the account (js/doc-sync.js, kind oldinv) and cannot be changed.
(function (W) {
  const WP = W.WP = W.WP || {};
  const ar = () => db.settings.uiLang === 'ar';
  const L = (de, a) => (ar() ? a : de);
  const plain = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '');
  const may = () => typeof roleCan !== 'function' || roleCan('invoices') === true;
  const all = () => (may() ? companyRows('oldInvoices') : []);
  const ltr = (x) => '<bdi dir="ltr">' + esc(x) + '</bdi>';
  const day = (d) => String(d || '').split('-').reverse().join('.');
  const eur = (n) => (n === null || n === undefined ? '–' : money(n));
  const state = (x) => ({ paid: L('bezahlt', 'مدفوعة'), open: L('offen (früher)', 'كانت مفتوحة'), storno: L('storniert', 'ملغاة') }[x.status] || x.statusText || '–');
  // filter: { customerId } or { vehicleId } of a window it was opened from.
  function rows(filter = {}, q = '', year = '') {
    const cars = filter.customerId ? new Set(companyRows('vehicles').filter((v) => v.customerId === filter.customerId).map((v) => v.id)) : null, want = plain(q);
    return all().filter((x) => (!filter.customerId || x.customerId === filter.customerId || !x.customerId && cars.has(x.vehicleId)) && (!filter.vehicleId || x.vehicleId === filter.vehicleId) &&
      (!year || String(x.date).slice(0, 4) === year) && (!want || plain([x.number, x.customerName, x.custNo, x.plate, day(x.date), x.note, (x.lines || []).map((l) => l.text).join(' ')].join(' ')).includes(want)))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number).localeCompare(String(a.number), 'de', { numeric: true }));
  }
  const PER = 50;
  function list(filter = {}) {
    if (!may()) return;
    const years = [...new Set(rows(filter).map((x) => String(x.date).slice(0, 4)))];
    let page = 0;
    modal(L('Archiv: Rechnungen aus dem früheren Programm', 'الأرشيف: فواتير البرنامج القديم'), `<p class="hint">${L('Nur zum Nachlesen. Diese Rechnungen zählen hier nicht zu Umsatz, offenen Posten oder Steuer.', 'للقراءة بس. هالفواتير ما بتدخل هون بالمبيعات ولا بالمبالغ المفتوحة ولا بالضريبة.')}</p>
      <div class="toolbar"><input class="searchbox" id="oiQ" placeholder="${esc(L('Nummer, Kunde, Kennzeichen, Text', 'رقم، زبون، لوحة، نص'))}"><select id="oiY"><option value="">${L('Alle Jahre', 'كل السنين')}</option>${years.map((y) => `<option>${esc(y)}</option>`).join('')}</select></div><div id="oiList"></div>`);
    const box = W.document.getElementById('oiList'), q = W.document.getElementById('oiQ'), y = W.document.getElementById('oiY');
    const draw = () => {
      const hits = rows(filter, q.value, y.value), pages = Math.max(1, Math.ceil(hits.length / PER));
      page = Math.min(page, pages - 1);
      const sum = hits.reduce((s, x) => s + (Number(x.gross) || 0), 0), open = hits.filter((x) => x.status === 'open');
      box.innerHTML = `<p class="muted">${hits.length} ${L('Rechnungen', 'فاتورة')} · ${L('brutto', 'المجموع')} ${ltr(money(sum))}${open.length ? ' · ' + open.length + ' ' + L('damals offen', 'كانت مفتوحة') + ' ' + ltr(money(open.reduce((s, x) => s + (Number(x.gross) || 0), 0))) : ''}</p>
        <div class="table-wrap"><table><thead><tr><th>${L('Nummer', 'الرقم')}</th><th>${L('Datum', 'التاريخ')}</th><th>${L('Kunde', 'الزبون')}</th><th>${L('Fahrzeug', 'السيارة')}</th><th>${L('Brutto', 'المجموع')}</th><th>${L('Status', 'الحالة')}</th></tr></thead><tbody>
        ${hits.slice(page * PER, (page + 1) * PER).map((x) => `<tr><td><button type="button" class="btn small" data-oi="${esc(x.id)}">${ltr(x.number)}</button></td><td>${ltr(day(x.date))}</td><td>${esc(x.customerName || '–')}</td><td>${ltr(x.plate || '–')}</td><td>${ltr(eur(x.gross))}</td><td>${esc(state(x))}</td></tr>`).join('') || `<tr><td colspan="6">${L('Nichts gefunden', 'ما في نتيجة')}</td></tr>`}
        </tbody></table></div>${pages > 1 ? `<div class="toolbar"><button type="button" class="btn small ghost" data-oi-go="-1" ${page ? '' : 'disabled'}>${L('Zurück', 'السابق')}</button><span class="muted">${ltr((page + 1) + ' / ' + pages)}</span><button type="button" class="btn small ghost" data-oi-go="1" ${page < pages - 1 ? '' : 'disabled'}>${L('Weiter', 'التالي')}</button></div>` : ''}`;
    };
    box.onclick = (e) => {
      const go = e.target.closest('[data-oi-go]'), one = e.target.closest('[data-oi]'), back = e.target.closest('[data-oi-back]');
      if (go) page += +go.dataset.oiGo;
      if (go || back) return draw();
      const x = one && all().find((r) => r.id === one.dataset.oi);
      if (x) box.innerHTML = detail(x);
    };
    q.oninput = y.onchange = () => {
      page = 0;
      draw();
    };
    draw();
  }
  function detail(x) {
    const c = companyRows('customers').find((r) => r.id === x.customerId), v = companyRows('vehicles').find((r) => r.id === x.vehicleId);
    const line = (name, value) => (value ? `<p>${name}: <b>${value}</b></p>` : '');
    return `<div class="toolbar"><button type="button" class="btn small" data-oi-back>← ${L('Zur Liste', 'رجوع للقائمة')}</button></div><h3>${L('Rechnung', 'فاتورة')} ${ltr(x.number)}</h3>
      ${line(L('Datum', 'التاريخ'), ltr(day(x.date)))}${line(L('Kunde', 'الزبون'), esc(x.customerName || c?.name || '') + (x.custNo ? ' (' + ltr(x.custNo) + ')' : ''))}${line(L('Fahrzeug', 'السيارة'), x.plate || v ? ltr([x.plate || v.plate, v?.make, v?.model].filter(Boolean).join(' ')) : '')}${line(L('Kilometerstand', 'العداد'), x.km ? ltr(Number(x.km).toLocaleString('de-DE') + ' km') : '')}
      ${line(L('Netto', 'قبل الضريبة'), x.net === null || x.net === undefined ? '' : ltr(money(x.net)))}${line(L('MwSt', 'الضريبة'), x.tax === null || x.tax === undefined ? '' : ltr(money(x.tax)))}${line(L('Brutto', 'المجموع'), ltr(eur(x.gross)))}${line(L('Status', 'الحالة'), esc(state(x)))}${line(L('Bemerkung', 'ملاحظة'), esc(x.note || ''))}
      ${x.lines?.length ? `<div class="table-wrap"><table><thead><tr><th>${L('Position', 'البند')}</th><th>${L('Menge', 'الكمية')}</th><th>${L('Preis', 'السعر')}</th></tr></thead><tbody>${x.lines.map((l) => `<tr><td>${esc(l.text)}</td><td>${l.qty === undefined ? '' : ltr(Number(l.qty).toLocaleString('de-DE'))}</td><td>${l.price === undefined ? '' : ltr(money(l.price))}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }
  // The button that leads here, only where there is something to read.
  function button(filter = {}) {
    const n = rows(filter).length;
    return n ? `<button type="button" class="btn" data-old-invoices="${esc(JSON.stringify(filter))}">🗄 ${L('Archiv alter Rechnungen', 'أرشيف الفواتير القديمة')} (${n})</button>` : '';
  }
  W.document?.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-old-invoices]');
    if (b) list(JSON.parse(b.dataset.oldInvoices));
  });
  WP.OldInvoices = { rows, list, button };
})(window);
