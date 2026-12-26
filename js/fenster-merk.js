// What is open stays open (owner 25.12.2026 20:15: "when I close the program or the computer and open it again, everything
// I had open must be open again, and the user decides: draft, save, cancel or go on working. Maxi counts as a user").
// The open window, the folded ones, their fields, invoice lines and chosen photos are kept in this browser, per user and
// workshop. Nothing is saved to the workshop's data by this. Windows with passwords are not in the list below and are
// never kept. js/fenster.js holds the windows themselves.
(function (W) {
  const WP = W.WP = W.WP || {}, D = W.document, F = WP.Fenster?.inner;
  if (!F) return;
  // name of the opening function: page whose right it needs, table and place of its record. fresh: only changed fields return.
  const OPEN = {
    customerModal: { page: 'customers', rec: 'customers', at: 0 },
    vehicleModal: { page: 'vehicles', rec: 'vehicles', at: 0 },
    addVehiclePhoto: { page: 'vehicles' },
    openScheinWizard: { page: 'vehicles' },
    repairModal: { page: 'repairs', rec: 'repairs', at: 0 },
    expenseModal: { page: 'expenses', rec: 'expenses', at: 0 },
    invoiceDesigner: { page: 'invoices', rec: 'invoices', at: 2 },
    paymentModal: { page: 'invoices', fresh: true },
    scanPurchaseDocument: { page: 'purchases' },
    purchaseManualModal: { page: 'purchases' },
    appointmentModal: { page: 'appointments' },
    partModal: { page: 'inventory', rec: 'inventory', at: 0 },
    tyreModal: { page: 'tyres', rec: 'tyreSets', at: 0 },
    journalModal: { page: 'journal' },
    teamModal: { page: 'employees' },
  };
  const FILES = ['doc', 'vphoto', 'purchaseFile', 'xRcFile', 'xRcCam', 'pRcFile', 'pRcCam'];
  const say = (de, ar) => (typeof db !== 'undefined' && db?.settings?.uiLang === 'ar' ? ar : de);
  const uuid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const pause = (ms) => new Promise((go) => setTimeout(go, ms));

  // ---- storage of this browser ----
  let base = null, broken = false;
  const store = () => base || (base = new Promise((ok, no) => {
    const r = W.indexedDB.open('tabah-fenster', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('sets');
      r.result.createObjectStore('files');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
  async function transact(work) {
    const d = await store();
    return new Promise((ok, no) => {
      const tx = d.transaction(['sets', 'files'], 'readwrite');
      let out;
      tx.oncomplete = () => ok(out);
      tx.onerror = tx.onabort = () => no(tx.error);
      work(tx.objectStore('sets'), tx.objectStore('files'), (x) => { out = x; });
    });
  }
  // Every open tab has its own set and holds a lock with its name. A set without lock belongs to a tab that was closed.
  let sid = '', release = null;
  function sign() {
    sid = uuid();
    release = null;
    W.navigator.locks?.request('tabah-fenster-' + sid, () => new Promise((go) => { release = go; })).catch(() => {});
  }
  async function alive() {
    try {
      const all = await W.navigator.locks.query();
      return new Set(all.held.map((l) => l.name.replace('tabah-fenster-', '')));
    } catch { return new Set(); }
  }

  // ---- reading a window ----
  const inRows = (e) => e.closest('#invRows tr');
  function* named(m) {
    let n = 0;
    for (const e of m.querySelectorAll('input, select, textarea')) {
      if (/^(?:file|password|button|submit)$/.test(e.type) || e.hasAttribute('data-pw-eye') || inRows(e)) continue;
      yield [e.id || '~' + n++, e];
    }
  }
  const read = (e) => (/^(?:checkbox|radio)$/.test(e.type) ? e.checked : e.tagName === 'SELECT' ? [e.value, e.selectedOptions[0]?.textContent || ''] : e.value);
  const fields = (m) => Object.fromEntries([...named(m)].map(([k, e]) => [k, read(e)]));
  const rows = (m) => (m.querySelector('#invRows') ? [...m.querySelectorAll('#invRows tr')].map((r) => ({ data: { ...r.dataset }, val: [...r.querySelectorAll('input, select, textarea')].map((e) => e.value) })) : null);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ids = new WeakMap(); // file -> its key in the store
  function files(m) {
    const out = {};
    for (const id of FILES) {
      const f = m.querySelector('#' + id)?.files?.[0];
      if (!f) continue;
      if (!ids.has(f)) ids.set(f, uuid());
      out[id] = [ids.get(f), f];
    }
    return out;
  }
  function picture(m, w) {
    const got = files(m), hits = m.querySelector('#fvHits');
    return {
      id: m._mid || (m._mid = uuid()), who: m._who, how: m._how, key: m._key || '', folded: !!w && !w.under, under: !!w?.under, at: w?.at || null, top: w ? w.top : m.scrollTop,
      state: w ? w.state : F.keep(), fields: fields(m), rows: rows(m), first: m._first || null, original: m._original || null,
      read: !!m.querySelector('#purchaseFormBox:not(.hidden)'), hint: hits && !hits.querySelector('button') ? hits.textContent : '',
      files: Object.fromEntries(Object.entries(got).map(([id, [key, f]]) => [id, { key, name: f.name, type: f.type }])), blobs: Object.values(got),
    };
  }

  // ---- keeping ----
  let waiting = [], busy = 0, last = '', timer = 0, writing = Promise.resolve();
  const stored = new Set(); // keys of files that are in the store
  function all() {
    const m = F.box();
    return [...F.list.filter((w) => w.box._how).map((w) => picture(w.box, w)), ...(m?._how && m._who ? [picture(m, null)] : [])];
  }
  function flush() {
    clearTimeout(timer);
    timer = 0;
    if (busy || !sid) return writing; // while everything is put back the store still holds it
    const now = all(), blobs = now.flatMap((w) => w.blobs), set = [...waiting, ...now.map(({ blobs: _, ...w }) => w)];
    const text = JSON.stringify(set);
    if (text === last) return writing;
    last = text;
    const mine = sid;
    const put = (withFiles) => transact((sets, photos) => {
      if (set.length) sets.put({ t: Date.now(), windows: set }, mine);
      else sets.delete(mine);
      if (!withFiles) return;
      const used = new Set(set.flatMap((w) => Object.values(w.files || {}).map((f) => f.key)));
      for (const [key, f] of blobs) if (!stored.has(key)) photos.put(f, key);
      for (const key of stored) if (!used.has(key)) photos.delete(key);
      stored.clear();
      for (const key of used) stored.add(key);
    });
    writing = writing.then(() => put(true)).catch(() => put(false)).then(() => { broken = false; }, () => {
      broken = true;
      last = '';
    });
    return writing;
  }
  function soon() {
    if (!timer) timer = setTimeout(flush, 300);
  }

  // ---- putting back ----
  const tables = (name) => (typeof db !== 'undefined' && Array.isArray(db[name]) ? db[name] : []);
  // A record is kept by its number only: it is looked up again, another device may have changed it meanwhile.
  function pack(name, args) {
    const o = OPEN[name], out = [...args].map((a) => (a === undefined || typeof a === 'function' || a instanceof W.Blob || a instanceof W.Event ? null : a && typeof a === 'object' ? JSON.parse(JSON.stringify(a)) : a));
    if (name === 'scanPurchaseDocument') return [];
    if (name === 'openScheinWizard') return [{ contextCustomerId: args[0]?.contextCustomerId || null }];
    const rec = o.rec && out[o.at];
    if (rec?.id) out[o.at] = { record: rec.id, copy: name === 'vehicleModal' ? rec : null };
    return out;
  }
  function unpack(name, args) {
    const o = OPEN[name], out = args.map((a) => (a === null ? undefined : a)), ref = o.rec && out[o.at];
    let found = null;
    if (ref?.record) {
      const est = name === 'invoiceDesigner' && out[0] === 'estimate';
      found = tables(est ? 'estimates' : o.rec).find((x) => x.id === ref.record && x.companyId === session.company.id) || null;
      if (found && est) found = Object.assign({}, found, { lines: W.estimateLines(found) });
      out[o.at] = found || (ref.copy ? { ...ref.copy, id: undefined } : undefined);
    }
    if (name === 'invoiceDesigner' && !found) out[o.at] = null;
    return { args: out, found: !!found };
  }
  function write(e, v) {
    if (typeof v === 'boolean') e.checked = v;
    else if (Array.isArray(v)) {
      if (v[0] && ![...e.options].some((x) => x.value === v[0])) {
        if (/^(?:rv|av|cu)$/.test(e.id)) return; // the customer or car was deleted meanwhile
        const o = D.createElement('option');
        o.value = v[0];
        o.textContent = v[1];
        e.append(o);
      }
      e.value = v[0];
    } else e.value = v;
  }
  function fill(m, w, every) {
    const first = w.first || { fields: {}, rows: null };
    const give = (from) => {
      for (const [k, e] of named(m)) if (from && k in from && (every || !same(from[k], first.fields[k]))) write(e, from[k]);
    };
    if (w.original) m._giveOriginal?.(w.original);
    give(w.how.fixed || w.fields);
    const lines = m.querySelector('#invRows');
    if (lines && w.rows && (every || !same(w.rows, first.rows))) {
      lines.replaceChildren();
      for (const r of w.rows) {
        W.addInvoiceRow({});
        const tr = lines.lastElementChild;
        Object.assign(tr.dataset, r.data);
        [...tr.querySelectorAll('input, select, textarea')].forEach((e, i) => { if (r.val[i] !== undefined) e.value = r.val[i]; });
        tr.querySelector('.c-name').dispatchEvent(new W.Event('focus'));
      }
    }
    if (w.hint && m.querySelector('#fvHits')) m.querySelector('#fvHits').textContent = w.hint;
    F.give(w.state);
    if (lines) W.refreshInvoiceSums();
    if (w.how.name === 'vehicleModal') m.querySelector('#cu')?.onchange?.();
    if (w.how.name === 'expenseModal' && !w.original) m.querySelector('#xRate')?.onchange?.();
  }
  async function photos(m, w, front) {
    for (const [id, f] of Object.entries(w.files || {})) {
      const el = m.querySelector('#' + id), blob = await transact((_, box, done) => { box.get(f.key).onsuccess = (e) => done(e.target.result); }).catch(() => null);
      if (!el || !blob) continue;
      const file = new W.File([blob], f.name || 'foto.jpg', { type: f.type || blob.type }), dt = new W.DataTransfer();
      dt.items.add(file);
      ids.set(file, f.key);
      stored.add(f.key);
      if (id === 'doc' && !front) continue; // reading starts only in the window that the user sees
      el.files = dt.files;
      el.onchange?.({ target: el });
    }
    if (w.read && m.querySelector('#purchaseFormBox')) {
      m.querySelector('#purchaseFormBox').classList.remove('hidden');
      m.querySelector('#msave').disabled = false;
    }
  }
  async function reopen(w, front) {
    const o = OPEN[w.how.name], call = { args: w.how.args, found: false };
    if (!o || typeof W[w.how.name] !== 'function') return false;
    Object.assign(call, unpack(w.how.name, w.how.args));
    for (let i = 0; i < 3; i++) {
      if (F.box()) {
        await F.ready(20000);
        if (F.box()) F.take(false); // what the user opened meanwhile stays, as an icon
      }
      const had = new Set(F.list.map((x) => x.box));
      W[w.how.name](...call.args);
      const m = F.box();
      if (!m) return false;
      if (had.has(m)) return !!F.take(false); // the user has this record open already
      await pause(5); // the window notes its first state before anything is filled in
      if (F.box() !== m) continue; // another window came in between
      fill(m, w, !call.found && !o.fresh && !(w.how.name === 'teamModal' && w.how.args[1]?.id));
      await photos(m, w, front);
      if (F.box() !== m) continue;
      m._mid = w.id;
      m._key = w.key;
      m.scrollTop = w.top || 0;
      m._back = true;
      if (!front) Object.assign(F.take(w.under), { at: w.at, top: w.top });
      return true;
    }
    return false;
  }
  // Takes over the sets of closed tabs for this user and workshop, in one step, so that two tabs never both get them.
  async function adopt(me) {
    const live = await alive();
    const mine = sid;
    return transact((sets, _, done) => {
      const got = [], left = [];
      sets.openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (!c) {
          got.sort((a, b) => a.t - b.t);
          const windows = got.flatMap((x) => x.windows);
          if (windows.length) sets.put({ t: Date.now(), windows: [...left, ...windows] }, mine);
          return done(windows);
        }
        if (c.key === mine) left.push(...c.value.windows);
        else if (!live.has(c.key)) {
          const hit = c.value.windows.filter((w) => w.who === me), rest = c.value.windows.filter((w) => w.who !== me);
          if (hit.length) {
            got.push({ t: c.value.t, windows: hit });
            if (rest.length) c.update({ ...c.value, windows: rest });
            else c.delete();
          }
        }
        c.continue();
      };
    });
  }
  const known = new Set();
  async function restore(me) {
    await flush();
    busy++;
    let back = 0;
    try {
      const found = await adopt(me), front = found.findLast((w) => !w.folded && !w.under)?.id;
      if (!found.length) return 0;
      if (!sid || F.who() !== me) {
        waiting.push(...found);
        return 0;
      }
      const own = F.box();
      const order = [...found.filter((w) => w.id !== front), ...found.filter((w) => w.id === front)];
      for (const w of order) {
        // A second tab's window that was in front too becomes an icon.
        let ok = false;
        const may = typeof W.roleCan !== 'function' || W.roleCan(w.how.name === 'invoiceDesigner' && w.how.args[0] === 'estimate' ? 'estimates' : OPEN[w.how.name]?.page);
        if (F.who() === me && may) try { ok = await reopen(w, w.id === front && !own); } catch (e) { console.error('fenster', w.how.name, e); }
        if (ok) back++;
        else if ((w.tries = (w.tries || 0) + 1) < 5) waiting.push(w);
      }
      if (own && !F.box()) {
        const w = F.list.find((x) => x.box === own);
        if (w) F.put(w);
      }
      // A helper window (WhatsApp, camera) does not come back: the window that waited for it does.
      const under = F.list.findLast((w) => w.under && w.who === me);
      if (under && !F.box()) {
        under.under = false;
        F.put(under);
      }
    } finally {
      busy--;
      last = '';
      WP.Fenster.draw();
      await flush();
    }
    if (back && typeof W.toast === 'function') W.toast(say('Ihre offenen Fenster sind wieder da (' + back + '). Sie entscheiden: weiterarbeiten, Entwurf, speichern oder schließen.', 'رجعت نوافذك المفتوحة (' + back + '). القرار إلك: كمّل شغل، مسودة، حفظ أو إلغاء.'));
    return back;
  }
  // Called with every drawing of the page: the page is noted, and a user or workshop seen for the first time gets its windows.
  let running = Promise.resolve(), gone = false;
  function seen() {
    const me = F.who();
    if (!me) gone = false; // signed out
    if (!me || gone || !W.indexedDB) return;
    try {
      const uid = me.split('|')[0], pages = JSON.parse(W.localStorage.getItem('tabahPages') || '{}');
      if (session.page && pages[uid] !== session.page) W.localStorage.setItem('tabahPages', JSON.stringify({ ...pages, [uid]: session.page }));
    } catch { /* private mode */ }
    if (known.has(me) || WP.CompanyCheck?.locked?.()) return;
    known.add(me);
    if (!sid) sign();
    const go = () => { running = running.then(() => (F.who() === me ? restore(me) : 0)).catch((e) => { broken = true; console.error('fenster', e); }); };
    setTimeout(go, 0);
    setTimeout(go, 2500); // after a reload the old page may still hold its lock for a moment
  }
  function lastPage(uid) {
    try { return String(JSON.parse(W.localStorage.getItem('tabahPages') || '{}')[uid] || ''); } catch { return ''; }
  }
  // Signing out: the set is left behind like that of a closed tab, the next sign-in takes it over.
  async function away() {
    await flush();
    gone = true; // the sign-out itself takes a moment: nothing comes back during it
    release?.();
    sid = '';
    last = '';
    waiting = [];
    stored.clear();
    known.clear();
  }

  // ---- which function opened the window ----
  let making = null;
  function born(m) {
    if (making && !m._how) m._how = making;
    setTimeout(() => { if (m.isConnected && !m._first) m._first = { fields: fields(m), rows: rows(m) }; }, 0);
  }
  D.addEventListener('DOMContentLoaded', () => {
    for (const name of Object.keys(OPEN)) {
      const plain = W[name];
      if (typeof plain !== 'function' || plain._kept) continue;
      W[name] = function (...args) {
        const before = making;
        making = before || { name, args: pack(name, args), fixed: null };
        try { return plain.apply(this, args); } finally { making = before; }
      };
      W[name]._kept = true;
    }
  });
  for (const ev of ['input', 'change', 'click']) D.addEventListener(ev, (e) => { if (e.target.closest?.('#modalRoot')) soon(); }, true);
  D.addEventListener('visibilitychange', () => { if (D.hidden) flush(); });
  W.addEventListener('pagehide', () => flush());
  setInterval(() => { if (sid && !busy) flush(); }, 1500); // what the program or Maxi writes into a window
  WP.FensterMerk = { born, soon, seen, flush, away, fields, lastPage, works: () => !broken && !!W.indexedDB, idle: async () => { await pause(10); await running; await writing; } };
})(window);
