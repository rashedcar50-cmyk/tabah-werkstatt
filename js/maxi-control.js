// Maxi operates the program (owner 23.12.2026: every command of the program, except its secrets, design and basics).
// screen() describes what is open: labels, the values of the fields and what stands on the page, as the user reads it
// (owner 24.12.2026: Maxi must read any page it opened, in every workshop). Never passwords or keys, and nothing of the
// pages the user alone may operate. step() carries out one step with the rights of the user. Whatever is not plainly opening,
// searching or filling in is asked first (o.ask), so nothing is saved, deleted, sent or paid without a tap.
(function (W) {
  const WP = W.WP = W.WP || {}, D = W.document;
  // Owner 25.12.2026: Maxi operates the whole program, everything a workshop itself can reach, settings and company
  // data included. Closed stay the secrets (keys, passwords, access data, connections) and the tools of the platform
  // that no workshop can enter. Two things that cannot be taken back stay with the user: restoring a backup over the
  // data and deleting the account or the workshop.
  const CLOSED = new Set(['studio', 'integrations', 'workshops', 'shopAdmin', 'supplierOrders', 'werkstattai']), LOOK = new Set();
  const SECRET = /api|token|passwor|kennwort|zugang|schlüssel|\bkey\b|\bsql\b|\bpin\b|wiederherstell|restore|konto löschen|werkstatt löschen|كلمة|سر\b|مفتاح|استرجاع|استعادة|حذف الحساب|حذف الورشة/i;
  const SAFE = /^(?:[+＋]|neue?[rs]?\b|new\b|öffnen|open|bearbeiten|edit|vorschau|preview|details|suche|search|anzeigen|show|weiter|zurück|next|back|جديد|فتح|افتح|تعديل|معاينة|تفاصيل|بحث|عرض$|التالي|السابق)/i;
  // On a page these open a form, a list or the camera. In a form the same words may already save.
  const OPENS = /\bneue?[rs]?\b|\bnew\b|جديد|anlegen|hinzufügen|manuell|scannen|erstellen|katalog|teiltool|rechnungen$|aufträge|suchen|aktualisieren|neu laden|add|create|scan|refresh|إضافة|إنشاء|يدوي|تصوير|ابحث|تحديث|كل ال|فواتير|طلب قطع/i;
  const RISK = /speicher|save|lösch|delete|send|storn|ausstell|bezahl|حفظ|حذف|إرسال|ارسال|إصدار|دفع|إلغاء/i;
  // First words of a wish to operate the program. "How do I change ..." is a question and does not match.
  const POLITE = '(?:(?:hey|hallo|ok|maxi|ماكسي|bitte|please|لو سمحت|ممكن|بليز|فيك|فيكي|بدي|بدك|ich möchte|kannst du|can you|dann|und|و)[\\s,،!]+)*';
  const FIRST = new RegExp('^\\s*' + POLITE + '(?:öffne|geh|änder|bearbeite|lösch|entfern|druck|schick|send|speicher|storn|markier|füll|klick|drück|export|schließ|open|go to|change|edit|delete|remove|print|save|cancel|close|aç|sil|değiştir|yazdır|otvori|obriši|promeni|štampaj|открой|удали|измени|распечатай|otwórz|usuń|zmień|wydrukuj|abre|borra|cambia|imprime|(?:[اأإبنت]?)(?:فتح|روح|رجع|عدّ?ل|غيّ?ر|حذف|محي|مسح|طبع|بعت|رسل|حفظ|نقل|حوّ?ل|ضغط|كبس|عبّ?ي|ملأ|لغي|سكّ?ر|صدّ?ر))', 'i');
  const LATER = new RegExp('^\\s*' + POLITE + '(?:zeig|trag|buche|erstell|leg|mach|schreib|erfass|such|find|show|add|create|make|write|book|göster|ekle|prikaži|dodaj|покажи|добавь|создай|pokaż|muestra|añade|crea|(?:[اأإبنت]?)(?:عرض|ورجي|فرجي|سجّ?ل|ضيف|ضف|عمل|كتب|جهّ?ز|بحث|لاقي|دوّ?ر|حجز|دفّ?ع))', 'i');
  const plain = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[\u064b-\u0652\p{Cf}]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const ICONS = { '🖨': 'Drucken', '✉': 'E-Mail', '💬': 'WhatsApp', '📄': 'Dokument', '⏳': 'Entwurf', '📷': 'Kamera', '✕': 'Schließen', '🗑': 'Löschen', '✏': 'Bearbeiten' };
  const seen = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && W.getComputedStyle(el).visibility !== 'hidden';
  const read = (fn) => {
    try {
      return fn();
    } catch {
      return undefined;
    }
  };
  // Names and plates of the workshop. A label that contains one is part of a list, never told.
  function people() {
    const rows = (key) => read(() => db[key]) || [];
    return new Set([...rows('customers').map((c) => plain(c.name)), ...rows('vehicles').map((v) => plain(v.plate)), ...rows('employees').map((e) => plain(e.name))].filter((x) => x.length > 2));
  }
  const personal = (text, names) => {
    const p = ' ' + plain(text) + ' ';
    // A vehicle without a plate stands in lists with its identification number.
    if (/(?<![\p{L}\p{N}])(?=[A-HJ-NPR-Z]*\d)[A-HJ-NPR-Z0-9]{17}(?![\p{L}\p{N}])/iu.test(text)) return true;
    if (/\S@\S|\d[\d ./-]{5,}\d|\d,\d\d/.test(text)) return true;
    for (const n of names) if (p.includes(' ' + n + ' ')) return true;
    return false;
  };
  const dialog = () => [...D.querySelectorAll('#modalRoot .modal')].at(-1);
  const place = () => dialog() || D.getElementById('content');
  // A field in a table without a name of its own carries the name of its column.
  function column(el) {
    const cell = el.closest('td');
    return cell?.dataset.l || cell?.closest('table')?.tHead?.rows[0]?.cells[cell.cellIndex]?.textContent || '';
  }
  function labelOf(el) {
    if (el.matches('input,select,textarea')) {
      const own = el.id && D.querySelector('label[for="' + W.CSS.escape(el.id) + '"]');
      const text = own?.textContent || el.closest('label')?.firstChild?.textContent || el.closest('.field')?.querySelector('label')?.textContent || el.getAttribute('aria-label') || el.placeholder || el.title || column(el);
      return text.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const word = /[\p{L}\p{N}+＋]/u.test(text) ? text : el.getAttribute('aria-label') || el.title || ICONS[text.replace(/\uFE0F/g, '')] || text;
    return word.slice(0, 80);
  }
  const lineOf = (el, root) => {
    const line = el.closest('tbody tr, .row, .tap');
    return line && root.contains(line) && line !== root ? line : null;
  };
  // What stands in a line of a list, the values of its fields included: the lines of an invoice are fields.
  const inLine = (line) => [line.textContent, ...[...line.querySelectorAll('input:not([type=password]):not([type=hidden]), textarea')].filter((x) => !/^(?:checkbox|radio|file)$/.test(x.type)).map((x) => x.value)].join(' ');
  // Everything that can be used now, with its place in a list.
  function controls() {
    const root = place(), names = people(), out = [];
    if (!root) return out;
    for (const el of root.querySelectorAll('button, a[href], input, select, textarea, [onclick], [role=button]')) {
      if (el.closest('.wai') || el.disabled || el.dataset.pwEye !== undefined || /^(?:hidden|file|password)$/.test(el.type) || el.closest('.pw-wrap') || !seen(el)) continue;
      const field = el.matches('input:not([type=button]):not([type=submit]), select, textarea'), line = lineOf(el, root);
      const label = labelOf(el), open = line === el || (!field && personal(label, names));
      if (!label && !open) continue;
      if (!open && SECRET.test(label)) continue;
      out.push({ el, field, line: line || (open ? el : null), label: open ? 'Zeile öffnen' : label });
    }
    return out;
  }
  function pages() {
    const list = read(() => nav().filter(([k]) => roleCan(k))) || [];
    return list.filter(([k]) => !CLOSED.has(k));
  }
  const here = () => read(() => session.page) || '';
  function state(el, names) {
    if (/^(?:checkbox|radio)$/.test(el.type)) return el.checked ? 'an' : 'aus';
    if (el.tagName === 'SELECT') {
      const options = [...el.options].map((x) => x.textContent.trim()).filter(Boolean);
      const chosen = el.selectedOptions?.[0]?.textContent.trim().slice(0, 80) || '';
      return (options.length <= 20 ? 'Auswahl: ' + options.map((x) => x.slice(0, 40)).join(' / ') : 'Auswahl aus ' + options.length + ' Einträgen, Name oder Kennzeichen nennen') + (chosen ? '. Gewählt: ' + chosen : '');
    }
    // Owner 24.12.2026: Maxi reads what the user sees, so it can check and work like the user. Never a password.
    const secret = /key|schl[üu]ssel|token|passwor|secret|kennwort|(?:^|[^a-z])pin(?:$|[^a-z])/i.test([el.id, el.name, labelOf(el)].join(' '));
    const value = secret ? '' : String(el.value || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    return (el.readOnly ? 'nur Anzeige' : value ? 'ausgefüllt' : 'leer') + (value ? ': ' + value : '');
  }
  // What stands on the open page or window, as the user reads it (owner 24.12.2026: Maxi must be able to read any page
  // it opened, to compare a vehicle, check an invoice or go on working). Without Maxi's own panel, without anything
  // hidden, and never from the pages the user alone may operate.
  function content(root, room) {
    if (!root || room < 200) return '';
    const copy = root.cloneNode(true);
    for (const x of copy.querySelectorAll('.wai, .maxi-dock, script, style, input, select, textarea, [type=password], .pw-wrap, [hidden]')) x.remove();
    const text = String(copy.innerText ?? copy.textContent ?? '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    return text ? '\nInhalt der Seite:\n' + text.slice(0, room) : '';
  }
  function screen() {
    const names = people(), box = dialog(), root = place(), lines = ['Heute: ' + new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })];
    lines.push('Seiten: ' + pages().map(([k, l]) => k + ' (' + l + ')').join(', '));
    lines.push('Offene Seite: ' + here());
    if (LOOK.has(here())) return lines.concat('Diese Seite darf der Nutzer nur selbst bedienen.').join('\n');
    if (here() === 'werkstattai' && !box) return lines.concat('Das ist die Seite von Maxi. Für alles andere erst eine Seite öffnen.').join('\n');
    const title = root?.querySelector('h1,h2')?.textContent.trim() || '';
    if (box) lines.push('Offenes Fenster: ' + title.slice(0, 80) + '. Alles andere geht trotzdem: der Schritt page klappt es zu einem Symbol ein, nichts geht verloren.');
    for (const w of WP.Fenster?.list() || []) lines.push('Eingeklapptes Fenster: "' + w.title + '"' + (w.sub ? ' (' + w.sub + ')' : '') + ', wieder öffnen mit unfold');
    if (box?._back || WP.Fenster?.returned?.()) lines.push('Fenster sind nach einem Neustart zurückgekommen und noch nicht gespeichert. Der Nutzer entscheidet: weiterarbeiten, Entwurf, speichern oder schließen. Sagt er es dir, führst du es aus (eingeklappte erst mit unfold öffnen).');
    const all = controls(), rows = new Map(), counted = new Set();
    for (const c of all) {
      if (c.line) {
        counted.add(c.line);
        const key = (c.field ? 'Feld ' : '') + '"' + c.label + '"';
        rows.set(key, (rows.get(key) || 0) + 1);
      } else if (c.field) lines.push('Feld "' + c.label + '": ' + state(c.el, names));
      else lines.push('Knopf "' + c.label + '"');
    }
    // Lines made of fields (an invoice): number and content of each, otherwise nobody can tell them apart (owner 25.12.2026).
    const filled = [...counted].map((line) => all.filter((c) => c.line === line && c.field).map((c) => c.label + ' = ' + (c.el.tagName === 'SELECT' ? c.el.selectedOptions?.[0]?.textContent.trim() || '' : state(c.el, names).replace(/^(?:ausgefüllt|nur Anzeige): /, '')))).filter((x) => x.length);
    if (filled.length) lines.push('Zeilen mit Feldern:', ...filled.slice(0, 40).map((x, i) => (i + 1) + ') ' + x.join(' | ')));
    if (rows.size) lines.push('Liste mit ' + counted.size + ' Zeilen, je Zeile: ' + [...rows].slice(0, 40).map(([k, n]) => k + (n > 1 ? '' : ' (einmal)')).join(', '));
    if (!all.length) lines.push('Nichts zu bedienen.');
    const head = [...new Set(lines)].join('\n').slice(0, 7000);
    return (head + content(root, 15000 - head.length - 40)).slice(0, 15000);
  }
  // One control for a step, or the reason why there is none.
  function find(target, row, field) {
    let list = controls().filter((c) => c.field === field);
    const want = plain(target), words = plain(row).split(' ').filter(Boolean);
    const exact = list.filter((c) => plain(c.label) === want || (!want && c.label === String(target).trim()));
    list = exact.length ? exact : want ? list.filter((c) => plain(c.label).startsWith(want)) : [];
    if (!list.length) return { why: 'not on the screen: ' + target };
    if (words.length) {
      const full = words.join('');
      const fits = (c) => {
        const text = plain(inLine(c.line || c.el));
        return words.every((w) => text.split(' ').includes(w)) || (full.length > 3 && text.replace(/ /g, '').includes(full));
      };
      list = list.filter((c) => c.line && fits(c));
      if (!list.length) return { why: 'no line with these words is visible, search for it or ask the user' };
    }
    const lines = new Set(list.map((c) => c.line || c.el));
    // The same button above the list and in the empty list is one button for the user (owner 25.12.2026).
    if (lines.size > 1 && !field && !words.length && !RISK.test(target) && list.every((c) => !c.line && c.label === list[0].label)) return list[0];
    if (lines.size > 1) return { why: lines.size + ' lines or fields fit, ask the user which one' };
    return list[0];
  }
  const changed = (el) => {
    for (const type of ['input', 'change']) el.dispatchEvent(new W.Event(type, { bubbles: true }));
  };
  const needsYes = (text, el) => {
    const label = String(text).replace(/^[^\p{L}\p{N}+＋]+/u, '');
    if (el.id === 'msave' || el.type === 'submit' && !!el.closest('form')) return true;
    if (label === 'Zeile öffnen') return false;
    // Taking a line out of a form that is not saved changes no record.
    if (el.matches('.c-del') && el.closest('#invRows')) return false;
    // Inside the invoice and estimate form: adding a line, the quick entry, the web search. Nothing of it saves; the
    // shop button does (it keeps a draft first), and so does everything in the row of buttons below the form.
    if (el.closest('.hy-main') && !el.matches('#teiltoolOpen') && !RISK.test(label)) return false;
    if (RISK.test(label)) return true;
    return !SAFE.test(label) && !(!el.closest('#modalRoot') && (OPENS.test(label) || here() === 'dashboard'));
  };
  // Fields that save as soon as they change, without a button: they are asked first like a button that saves.
  // tests/wai/control.cjs fills every field of every page and fails when one is missing here.
  const DIRECT = '#fmk, #cashRegister, #tbForm, #tbVa, #tbMethod, #tbMail, .st-role, [onchange], [onclick], [data-direct]';
  // The settings and the company data have no save button: what is typed there counts at once, so it is asked first.
  const AT_ONCE = new Set(['settings', 'company']);
  const asksFirst = (el) => el.matches(DIRECT) || (AT_ONCE.has(here()) && !el.closest('#modalRoot'));
  // Leaves a window the way the user does: an invoice that is not saved asks first. False: it stays open.
  async function shut() {
    const box = dialog();
    if (!box) return true;
    const out = box.querySelector('#invRows') && box.querySelector('#mcancel, #xmod');
    if (out) {
      out.click();
      await answered();
    } else W.closeModal?.();
    return dialog() !== box;
  }
  // Owner 25.12.2026 19:51: Maxi carries out every wish, whatever window is open. The window is folded to an icon with
  // everything typed in it. Only a window that Maxi opened itself and nobody changed is simply closed.
  async function aside() {
    const box = dialog();
    if (!box) return true;
    if (!WP.Fenster) return shut();
    if (box._maxi && !WP.Fenster.dirty(box)) W.closeModal?.();
    else await WP.Fenster.fold();
    return dialog() !== box;
  }
  const BUSY = { ok: false, text: 'the open window is still saving or reading a photo, try again in a moment' };
  const STAYS = { ok: false, stop: true, text: 'the user keeps the open invoice, it is not saved yet' };
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const settled = () => pause(350);
  // The program's own questions belong to the user. Its short messages tell why a save was refused.
  async function answered() {
    for (let i = 0; i < 240 && D.querySelector('.ask-overlay'); i++) await pause(500);
    const names = people(), told = [...D.querySelectorAll('.toast')].map((x) => x.textContent.trim()).filter(Boolean);
    return told.length ? '. The program says: ' + told.at(-1).slice(0, 200) : '';
  }
  // o.leave(): keep Maxi beside the page. o.ask(label, act): resolves true after the user's tap ran act(), else false.
  async function step(s, o) {
    if (s.do === 'page') {
      const page = pages().find(([k, l]) => k === s.target || plain(l) === plain(s.target));
      if (!page) return { ok: false, text: 'this page is not available' };
      o.leave();
      if (!await aside()) return BUSY;
      W.goPage(page[0]);
      await settled();
      return { ok: here() === page[0], text: 'open' };
    }
    if (s.do === 'close') {
      return await shut() ? { ok: true, text: 'closed' } : STAYS;
    }
    if (s.do === 'fold') {
      if (!dialog()) return { ok: true, text: 'no window is open' };
      o.leave();
      return await WP.Fenster?.fold() ? { ok: true, text: 'folded to an icon, nothing is lost' } : BUSY;
    }
    if (s.do === 'unfold') {
      const all = WP.Fenster?.list() || [], want = plain([s.target, s.row].join(' ')).split(' ').filter(Boolean);
      const hits = want.length ? all.filter((w) => want.every((x) => plain(w.title + ' ' + w.sub).replace(/ /g, '').includes(x))) : all;
      const one = hits.length ? hits : all.length === 1 ? all : [];
      if (one.length !== 1) return { ok: false, text: all.length ? 'which window? folded are: ' + all.map((w) => w.title + ' ' + w.sub).join(' | ') : 'no window is folded' };
      o.leave();
      return await WP.Fenster.open(one[0].id) ? { ok: true, text: 'open again' } : BUSY;
    }
    if (s.do === 'back') {
      o.leave();
      if (!await aside()) return BUSY;
      W.goBack();
      await settled();
      return { ok: true, text: 'back' };
    }
    if (LOOK.has(here()) || CLOSED.has(here()) && !dialog()) return { ok: false, text: 'this page is operated by the user only' };
    if (SECRET.test(s.target)) return { ok: false, text: 'not allowed for Maxi' };
    const hit = find(s.target, s.row, s.do !== 'press');
    if (!hit.el) return { ok: false, text: hit.why };
    const el = hit.el;
    const was = dialog();
    if (s.do === 'press') {
      // A file of the workshop is never opened on the screen by Maxi (owner 25.12.2026 23:04): it reads the file itself.
      if (el.dataset.rc) return { ok: false, text: 'not opened: you never open a file on the screen of the user. To read it, all pages, use the command "Datei fragen KENNZEICHEN: FRAGE". If the user himself wants to look at the file, tell him to tap "' + hit.label + '" in the card of the vehicle.' };
      if (needsYes(hit.label, el)) {
        const yes = await o.ask(hit.label + (s.row ? ' · ' + s.row : ''), () => {
          if (!el.isConnected) return false;
          el.click();
          return true;
        });
        // In a voice conversation the card waits and Maxi asks aloud (owner 25.12.2026 21:51).
        if (yes === 'later' || yes === 'tap') return { ok: false, stop: true, text: 'waits: ' + yes };
        if (yes !== true) return { ok: false, stop: true, text: yes === false ? 'the user said no' : 'practice mode, nothing was done' };
      } else {
        if (el.tagName === 'A' && !/^(?:#|javascript:)/.test(el.getAttribute('href') || '#')) return { ok: false, text: 'a link to the outside, the user opens it' };
        o.leave();
        el.click();
      }
      await settled();
      if (dialog() && dialog() !== was) dialog()._maxi = true;
      // A file of the workshop opens for the user. Maxi cannot read it there and must not open it to answer a question.
      if (0) return { ok: true, text: 'the file is shown to the user inside the program now, he closes it with ✕. You cannot read it there and must not open it again. What the file says stands in MEMORY: answer from it, and say plainly when a value is not in the file. To take data of the file into the records use the command "Datei einlesen".' };
      if (/teiltool/i.test(hit.label) && !dialog()?.querySelector('#ttCatId')) return { ok: true, text: 'the shop opened in another tab. You cannot see or operate it. For offers and prices use the command "Ich brauche TEIL für KENNZEICHEN" instead, they appear here' };
      return { ok: true, text: 'pressed' + await answered() };
    }
    if (el.readOnly) return { ok: false, text: 'this field only shows something' };
    if (asksFirst(el)) {
      const yes = await o.ask(hit.label + (s.row ? ' · ' + s.row : '') + ': ' + s.value, () => el.isConnected);
      if (yes !== true) return { ok: false, stop: true, text: yes === false ? 'the user said no' : 'practice mode, nothing was done' };
    }
    if (/^(?:checkbox|radio)$/.test(el.type)) {
      const on = !/^(?:aus|off|nein|no|false|0)$/i.test(s.value.trim());
      if (el.checked !== on) el.click();
    } else if (el.tagName === 'SELECT') {
      const want = plain(s.value), tight = want.replace(/ /g, '');
      const all = [...el.options].filter((x) => !x.disabled);
      let options = all.filter((x) => plain(x.textContent) === want || x.value === s.value);
      if (!options.length && want) options = all.filter((x) => plain(x.textContent).replace(/ /g, '').includes(tight));
      if (options.length !== 1) return { ok: false, text: options.length ? options.length + ' entries fit, ask the user which one' : 'no such entry' };
      el.value = options[0].value;
      changed(el);
    } else {
      el.focus?.();
      el.value = s.value;
      changed(el);
      if (/^(?:date|time|month|number)$/.test(el.type) && s.value && !el.value) return { ok: false, text: 'wrong format, use JJJJ-MM-TT, HH:MM or a number with a point' };
    }
    await settled();
    return { ok: true, text: 'filled' };
  }
  WP.MaxiControl = { asksFirst, screen, step, first: (t) => FIRST.test(t), later: (t) => LATER.test(t), needsYes, controls, DIRECT, pages };
})(window);
