// Documents that belong to the account, not to the device (owner 24.12.2026): estimates, the journal, the
// remembered articles and the person's own settings. Each is one row in `workshop_docs` (migrations 0039 to 0042)
// with the document as JSON and a version that the server counts. Nothing in the program has to call this: it
// compares every document with what it last agreed on with the server, sends what changed here, takes what changed
// there, and passes removals on. A change is sent with the version it is based on. If the document has moved on at
// the server, the change is refused, merged field by field and sent again (review A2, B01).
(function (W) {
  const WP = W.WP = W.WP || {};
  const KINDS = {
    estimates: { roles: ['developer', 'manager', 'office'], key: 'estimates', idOf: (r) => r.id, refs: true, copy: true },
    journal: { roles: ['developer', 'manager', 'office', 'accountant'], key: 'journal', idOf: (r) => r.id },
    // A short memory of the device (400 at most): what falls out here is not removed from the account.
    articles: { roles: ['developer', 'manager', 'office'], key: 'katyCache', idOf: (r) => String(r.sku || '').toUpperCase(), cache: true },
    // The person's own settings: one document, built from the settings for the round and written back after it.
    prefs: { roles: null, key: '_prefs', idOf: (r) => r.id, own: true },
    // Invoices of an earlier program (owner 26.12.2026): written once by the import, only read afterwards.
    oldinv: { roles: ['developer', 'manager', 'office', 'accountant'], key: 'oldInvoices', idOf: (r) => r.id, refs: true, frozen: true },
    // Tyres of customers that lie in the workshop, and its warehouses and shelves (js/reifenlager.js, owner 26.12.2026).
    tyres: { roles: ['developer', 'manager', 'office', 'mechanic', 'warehouse'], key: 'tyreSets', idOf: (r) => r.id, refs: true },
    // The losing side of a clash in the journal (review A3, C01): kept in the account, never only on one device.
    clash: { roles: ['developer', 'manager', 'office', 'accountant'], key: 'docClashes', idOf: (r) => r.id },
  };
  // What a person sets for the look and for Maxi. Not the mute button and not a running call: those are of the device.
  const PREFS = ['uiLang', 'font', 'theme', 'searchSites', 'maxiFace', 'maxiFrame', 'maxiPractice', 'maxiSpeechOk'];
  const SUMS = ['parts', 'labor', 'net', 'total'];
  const LOCAL = new Set(['companyId', 'customerId', 'vehicleId', 'cloudId', 'syncPending', 'syncError']);
  // The same document gives the same text on every device, whatever the order of its fields.
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v ?? null);
  }
  function mark(v) {
    const text = stable(v);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0') + text.length.toString(36);
  }
  const cloudOf = (table, localId) => (db[table] || []).find((x) => x.id === localId)?.cloudId;
  const localOf = (table, cloudId, cid) => cloudId == null || cloudId === '' ? '' : (db[table] || []).find((x) => x.companyId === cid && String(x.cloudId) === String(cloudId))?.id || '';
  // What travels: customer and vehicle by their number at the server, because every device names them differently.
  // null: the customer or vehicle is not at the server yet, the document waits for the next round.
  function encode(kind, row) {
    const out = {};
    for (const [k, v] of Object.entries(row)) if (!LOCAL.has(k) && v !== undefined) out[k] = v;
    if (!KINDS[kind].refs) return out;
    for (const [field, table, ref] of [['customerId', 'customers', 'customerCloud'], ['vehicleId', 'vehicles', 'vehicleCloud']]) {
      delete out[ref];
      const known = (db[table] || []).some((x) => x.id === row[field]);
      const cloud = row[field] && known ? cloudOf(table, row[field]) : row[field] ? null : undefined;
      if (row[field] && known && cloud == null) return null;
      const value = cloud ?? row[ref];
      if (value != null && value !== '') out[ref] = String(value);
    }
    return out;
  }
  function decode(kind, data, cid) {
    const row = { ...data, companyId: cid };
    if (KINDS[kind].refs) {
      row.customerId = localOf('customers', data.customerCloud, cid);
      row.vehicleId = localOf('vehicles', data.vehicleCloud, cid);
    }
    return row;
  }
  // Field by field: what only one side changed is taken from that side. `clash` lists fields both changed differently.
  // derived: fields that are computed from the others (the sums of an estimate): never a clash, computed again after.
  function merge(base, here, there, derived = []) {
    const out = {}, clash = [];
    for (const k of new Set([...Object.keys(base), ...Object.keys(here), ...Object.keys(there)])) {
      // When it was last touched is no content: the later time counts, it is never a clash (review A4, D21).
      if (k === 'updatedAt') {
        const later = [here[k], there[k]].filter((v) => v != null).sort().pop();
        if (later !== undefined) out[k] = later;
        continue;
      }
      if (derived.includes(k)) {
        if (here[k] !== undefined) out[k] = here[k];
        continue;
      }
      const b = stable(base[k]), h = stable(here[k]), t = stable(there[k]);
      const pick = h === t || t === b ? here[k] : h === b ? there[k] : (clash.push(k), there[k]);
      if (pick !== undefined) out[k] = pick;
    }
    return { out, clash };
  }
  const state = (name, cid, kind) => (((db.settings[name] ||= {})[cid] ||= {})[kind] ||= {});
  // What was agreed on last: {m: mark, d: the document, r: version at the server}. Before 1.78.65 only the mark.
  const agreed = (b) => b === undefined ? undefined : typeof b === 'string' ? { m: b } : b;
  const newId = () => 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  // Two devices without a connection gave two estimates the same number (B08): the later one gets the next free one.
  function renumber(cid) {
    const rows = (db.estimates || []).filter((r) => r && r.companyId === cid && r.number), byNumber = new Map();
    for (const r of rows) byNumber.set(r.number, [...(byNumber.get(r.number) || []), r]);
    let n = 0;
    for (const [number, same] of byNumber) {
      if (same.length < 2) continue;
      const m = /^(.*?)(\d+)$/.exec(number);
      if (!m) continue;
      same.sort((a, b) => String(a.createdAt || a.date || '').localeCompare(String(b.createdAt || b.date || '')) || String(a.id).localeCompare(String(b.id)));
      for (const r of same.slice(1)) {
        const used = (db.estimates || []).filter((x) => x.companyId === cid && String(x.number || '').startsWith(m[1])).map((x) => parseInt(String(x.number).slice(m[1].length), 10) || 0);
        r.number = m[1] + String(Math.max(0, ...used) + 1).padStart(m[2].length, '0');
        n++;
      }
    }
    return n;
  }
  const say = (de, ar) => {
    try {
      W.toast?.(typeof W.tx === 'function' ? W.tx(de, ar) : de);
    } catch { /* no page */ }
  };
  let running = null, timer = null, again = false;
  async function sync(pull) {
    const sb = W.supabaseClient, cid = session?.company?.id, role = session?.user?.role, user = session?.user;
    if (!sb || !cid || !role || !W.navigator?.onLine) return true;
    const current = () => session?.company?.id === cid && session?.user === user;
    let changed = false, ok = true, copies = 0, lost = 0, renamed = 0, fresh = false;
    const switched = !!db.settings.prefsOwner && db.settings.prefsOwner !== String(session?.authId || '');
    const me = session?.authId;
    if (me) db._prefs = [{ id: String(me), companyId: cid, ...Object.fromEntries(PREFS.filter((k) => db.settings[k] !== undefined).map((k) => [k, db.settings[k]])) }];
    const practice = db.settings.maxiPractice;
    // What the settings were when the round began: a setting changed during the round stays (review A3, C01).
    const began = Object.fromEntries(PREFS.map((k) => [k, stable(db.settings[k])]));
    try {
    for (const [kind, spec] of Object.entries(KINDS)) {
      if (spec.roles ? !spec.roles.includes(role) : !me) continue;
      const bases = state('docBases', cid, kind), cursor = state('docCursor', cid, kind), list = () => (db[spec.key] ||= []);
      const mine = () => list().filter((r) => r && r.companyId === cid && spec.idOf(r));
      // The first round of this version reads everything once, to learn the versions.
      if (cursor.v !== 2) {
        delete cursor.at;
        cursor.fresh = true;
      }
      // Another person than last time: the mark of the other person's reading says nothing about this one's settings.
      if (spec.own && db.settings.prefsOwner !== String(me)) {
        delete cursor.at;
        delete bases[String(me)];
        cursor.fresh = true;
      }
      let ask = pull || cursor.fresh ? 'changed' : null;
      for (let round = 0; round < 4 && ok; round++) {
        if (ask) {
          const rows = [];
          for (let from = 0;; from += 1000) {
            let q = sb.from('workshop_docs').select('id,data,deleted,updated_at,rev').eq('company_id', cid).eq('kind', kind);
            if (ask === 'changed' && cursor.at) q = q.gte('updated_at', cursor.at);
            if (ask !== 'changed') q = q.in('id', ask);
            const page = await q.order('updated_at').order('id').range(from, from + 999);
            if (!current()) return true;
            if (page.error || !Array.isArray(page.data)) {
              WP.Diagnostics?.record('sync', 'workshop_docs', page.error, cid);
              ok = false;
              break;
            }
            rows.push(...page.data);
            if (page.data.length < 1000) break;
          }
          if (!ok) break;
          // A refused document that is not at the server at all: it is sent as new.
          if (ask !== 'changed') for (const id of ask) if (!rows.some((r) => r.id === id)) delete bases[id];
          const local = new Map(mine().map((r) => [spec.idOf(r), r]));
          for (const r of rows) {
            if (spec.own && r.id !== String(me)) continue;
            const here = local.get(r.id), enc = here && encode(kind, here), b = agreed(bases[r.id]), data = r.data || {}, there = mark(data);
            const keepD = spec.cache || spec.frozen ? undefined : data, rev = Number(r.rev) || 1;
            const take = () => {
              Object.assign(here, decode(kind, data, cid));
              for (const k of Object.keys(here)) if (!(k in data) && !LOCAL.has(k)) delete here[k];
              bases[r.id] = { m: there, d: keepD, r: rev };
              changed = true;
            };
            // Only a full reading moves the mark. Reading single refused documents must not jump over others (review A3, C01).
            if (ask === 'changed' && r.updated_at && (!cursor.at || r.updated_at > cursor.at)) cursor.at = r.updated_at;
            if (here && enc === null) continue; // waits for its customer, merged when it is sent
            const hereMark = here && mark(enc);
            if (r.deleted) {
              // Removed there. A document changed here since the last agreement is kept and sent again.
              if (here && (spec.cache || spec.own || !b || hereMark !== b.m)) bases[r.id] = { m: 'x', r: rev };
              else {
                if (here) {
                  db[spec.key] = list().filter((x) => x !== here);
                  changed = true;
                }
                bases[r.id] = { m: 'x', r: rev };
              }
            } else if (!here) {
              if (b && b.m !== 'x' && (spec.cache || b.m === there)) {
                // Fell out of the short memory, or removed here and unchanged there: the removal is sent below.
                bases[r.id] = { ...b, r: rev };
                continue;
              }
              list().push(decode(kind, data, cid));
              bases[r.id] = { m: there, d: keepD, r: rev };
              changed = true;
            } else if (hereMark === there) bases[r.id] = { m: there, d: keepD, r: rev };
            else if (b && hereMark === b.m) take();
            else if (b && b.m === there) bases[r.id] = { ...b, r: rev };
            else if (spec.cache) {
              // Both remembered the article: the later one counts.
              if ((Number(here.ts) || 0) >= (Number(data.ts) || 0)) bases[r.id] = { m: there, r: rev };
              else take();
            } else if (spec.frozen) take();
            else if (!b && spec.own) take(); // a new device takes the settings of the account (B21)
            else {
              const three = b?.d ? merge(b.d, enc, data, kind === 'estimates' && Array.isArray(enc.lines) && Array.isArray(data.lines) ? SUMS : []) : { out: data, clash: ['*'] };
              if (three.clash.length && spec.copy) {
                // Both changed the same field: the account's version stays, this device's version is kept beside it.
                const copy = { ...here, id: newId(), number: '', copyOf: here.number || here.id };
                if (typeof W.nextEstimateNumber === 'function') copy.number = W.nextEstimateNumber();
                list().push(copy);
                copies++;
              } else if (three.clash.length && !spec.own) {
                (db.docClashes ||= []).push({ id: kind + '_' + r.id + '_' + Date.now().toString(36), companyId: cid, kind, of: r.id, at: new Date().toISOString(), data: enc });
                lost++;
              }
              // The person's own settings: what was set on this device last stays.
              const result = spec.own && b?.d ? { ...three.out, ...Object.fromEntries(three.clash.map((k) => [k, enc[k]])) } : three.out;
              Object.assign(here, decode(kind, result, cid));
              for (const k of Object.keys(here)) if (!(k in result) && !LOCAL.has(k)) delete here[k];
              // Two changes put together: the sums follow the lines again (review A4, D02).
              if (kind === 'estimates' && !three.clash.length && typeof W.estimateRecalc === 'function') W.estimateRecalc(here);
              bases[r.id] = { m: there, d: data, r: rev };
              changed = true;
            }
          }
          if (ask === 'changed') {
            cursor.v = 2;
            delete cursor.fresh;
            // Another person used this device before and this one has no settings in the account yet: start from the
            // defaults of the program, not from the other person's choices (review A2/A3, B22).
            if (spec.own && db.settings.prefsOwner && db.settings.prefsOwner !== String(me) && !bases[String(me)] && !rows.some((r) => r.id === String(me))) {
              db._prefs = [{ id: String(me), companyId: cid }];
              fresh = true;
            }
          }
        }
        // A customer or vehicle that arrived after the estimate: link it now.
        if (spec.refs) {
          for (const r of mine()) {
            for (const [field, table, ref] of [['customerId', 'customers', 'customerCloud'], ['vehicleId', 'vehicles', 'vehicleCloud']]) {
              if (r[ref] && !(db[table] || []).some((x) => x.id === r[field])) {
                const id = localOf(table, r[ref], cid);
                if (id && id !== r[field]) {
                  r[field] = id;
                  changed = true;
                }
              }
            }
          }
        }
        if (kind === 'estimates' && cursor.v === 2) {
          const n = renumber(cid);
          renamed += n;
          if (n) changed = true;
        }
        const out = [], sent = new Map(), seen = new Set();
        for (const r of mine()) {
          const id = spec.idOf(r), data = encode(kind, r), b = agreed(bases[id]);
          seen.add(id);
          if (!data) continue;
          const m = mark(data);
          if (b && b.m === m) continue;
          out.push({ id, data, deleted: false, rev: b?.r || 0 });
          sent.set(id, { m, d: spec.cache || spec.frozen ? undefined : data });
        }
        if (!spec.cache && !spec.own) {
          for (const [id, raw] of Object.entries(bases)) {
            const b = agreed(raw);
            if (seen.has(id) || b.m === 'x') continue;
            out.push({ id, data: {}, deleted: true, rev: b.r || 0 });
            sent.set(id, { m: 'x' });
          }
        }
        const refused = [];
        for (let i = 0; i < out.length && ok; i += 200) {
          const part = out.slice(i, i + 200);
          const { data, error } = await sb.rpc('workshop_docs_put', { p_company: cid, p_kind: kind, p_rows: part });
          if (!current()) return true;
          if (error || !data || !Array.isArray(data.done)) {
            WP.Diagnostics?.record('sync', 'workshop_docs', error, cid);
            ok = false;
            break;
          }
          for (const row of data.done) bases[row.id] = { ...sent.get(row.id), r: Number(row.rev) || 1 };
          refused.push(...(data.refused || []));
          if (data.done.length) changed = true;
        }
        if (!refused.length) break;
        // The server has a newer version of these: read them, merge, send again.
        ask = refused;
        if (round === 3) ok = false;
      }
    }
    } finally {
      // Settings that another device changed take effect here, now.
      const mine = db._prefs?.[0];
      delete db._prefs;
      if (mine && current()) {
        const before = db.settings.uiLang;
        let differs = false;
        // Another person than before: whatever this person's account does not say goes back to the defaults of the
        // program. Real mode and the consent to speak are never taken over from someone else (review A4, D07).
        if (fresh || (switched && ok)) {
          for (const k of PREFS) {
            if ((fresh || mine[k] === undefined) && db.settings[k] !== undefined && stable(db.settings[k]) === began[k]) {
              delete db.settings[k];
              differs = true;
            }
          }
        }
        if (ok && me) db.settings.prefsOwner = String(me);
        for (const k of PREFS) {
          if (mine[k] !== undefined && stable(mine[k]) !== stable(db.settings[k]) && stable(db.settings[k]) === began[k]) {
            db.settings[k] = mine[k];
            differs = true;
          }
        }
        if (differs) {
          changed = true;
          try {
            // Practice or real mode changed on another device: open cards of the old mode must not be confirmed (B07).
            if (stable(practice) !== stable(db.settings.maxiPractice) && typeof W.CustomEvent === 'function') W.dispatchEvent?.(new W.CustomEvent('maxi-mode'));
            if (db.settings.font) document.documentElement?.style?.setProperty('--font', db.settings.font + 'px');
            if (before !== db.settings.uiLang && typeof applyUiLang === 'function') applyUiLang();
            if (typeof render === 'function' && !document.querySelector('#modalRoot .modal, .ask-overlay')) render(true);
          } catch { /* drawn with the next page */ }
        }
      }
    }
    if (copies) say('Ein Kostenvoranschlag wurde gleichzeitig auf einem anderen Gerät geändert. Die Fassung dieses Geräts liegt als eigene Kopie in der Liste: bitte vergleichen.', 'عرض سعر تعدّل على جهاز تاني بنفس الوقت. نسخة هالجهاز محفوظة كنسخة مستقلة بالقائمة: قارن بينهم.');
    if (lost) say('Eine Journalzeile wurde gleichzeitig auf einem anderen Gerät geändert. Es gilt die Fassung des Kontos: bitte prüfen.', 'سطر باليومية تعدّل على جهاز تاني بنفس الوقت. المعتمد هو نسخة الحساب: تأكّد منه.');
    if (renamed) say('Zwei Kostenvoranschläge hatten dieselbe Nummer. Der spätere hat die nächste freie Nummer bekommen.', 'عرضين سعر أخدوا نفس الرقم. التاني أخد الرقم الفاضي اللي بعده.');
    if (changed) {
      keep(true);
      const page = session?.page;
      if (pull && ['estimates', 'journal'].includes(page) && typeof render === 'function' && !document.querySelector('#modalRoot .modal, .ask-overlay')) render();
    }
    return ok;
  }
  // One at a time. A change during a run is sent right after it.
  function run(pull) {
    if (running) {
      again = true;
      return running;
    }
    running = sync(pull !== false).catch((e) => {
      WP.Diagnostics?.record('sync', 'workshop_docs', e);
      return false;
    }).finally(() => {
      running = null;
      if (again) {
        again = false;
        soon();
      }
    });
    return running;
  }
  function soon() {
    clearTimeout(timer);
    timer = setTimeout(() => run(false), 2500);
  }
  // Every save of the program is followed by a look at these documents. The save itself stays as it was.
  const plain = W.save;
  let keep = (now) => plain?.(now);
  if (typeof plain === 'function') {
    W.save = function (immediate) {
      const out = plain(immediate);
      try {
        if (typeof session !== 'undefined' && session?.company) soon();
      } catch { /* not signed in */ }
      return out;
    };
  }
  WP.DocSync = { run, soon, encode, decode, mark, merge, KINDS, SUMS, PREFS };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.DocSync;
})(typeof window !== 'undefined' ? window : globalThis);
