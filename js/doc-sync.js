// Documents that belong to the account, not to the device (owner 24.12.2026): estimates, the journal and the
// remembered articles. Each is one row in `workshop_docs` (migration 0039) with the document as JSON. Nothing in the
// program has to call this: it compares every document with what it last agreed on with the server, sends what
// changed here, takes what changed there, and passes removals on in both directions.
(function (W) {
  const WP = W.WP = W.WP || {};
  const KINDS = {
    estimates: { roles: ['developer', 'manager', 'office'], key: 'estimates', idOf: (r) => r.id, refs: true },
    journal: { roles: ['developer', 'manager', 'office', 'accountant'], key: 'journal', idOf: (r) => r.id },
    articles: { roles: ['developer', 'manager', 'office'], key: 'katyCache', idOf: (r) => String(r.sku || '').toUpperCase() },
    // The person's own settings: one document, built from the settings for the round and written back after it.
    prefs: { roles: null, key: '_prefs', idOf: (r) => r.id },
  };
  // What a person sets for the look and for Maxi. Not the mute button and not a running call: those are of the device.
  const PREFS = ['uiLang', 'font', 'theme', 'searchSites', 'maxiFace', 'maxiFrame', 'maxiPractice', 'maxiSpeechOk'];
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
  const state = (name, cid, kind) => (((db.settings[name] ||= {})[cid] ||= {})[kind] ||= {});
  let running = null, timer = null, again = false;
  async function sync(pull) {
    const sb = W.supabaseClient, cid = session?.company?.id, role = session?.user?.role, user = session?.user;
    if (!sb || !cid || !role || !W.navigator?.onLine) return true;
    const current = () => session?.company?.id === cid && session?.user === user;
    let changed = false, ok = true;
    const me = session?.authId;
    if (me) db._prefs = [{ id: String(me), companyId: cid, ...Object.fromEntries(PREFS.filter((k) => db.settings[k] !== undefined).map((k) => [k, db.settings[k]])) }];
    try {
    for (const [kind, spec] of Object.entries(KINDS)) {
      if (spec.roles ? !spec.roles.includes(role) : !me) continue;
      const bases = state('docBases', cid, kind), list = () => (db[spec.key] ||= []);
      const mine = () => list().filter((r) => r && r.companyId === cid && spec.idOf(r));
      if (pull) {
        const cursor = state('docCursor', cid, kind), rows = [];
        for (let from = 0;; from += 1000) {
          let q = sb.from('workshop_docs').select('id,data,deleted,updated_at').eq('company_id', cid).eq('kind', kind).order('updated_at').order('id');
          if (cursor.at) q = q.gte('updated_at', cursor.at);
          const page = await q.range(from, from + 999);
          if (!current()) return true;
          if (page.error || !Array.isArray(page.data)) {
            WP.Diagnostics?.record('sync', 'workshop_docs', page.error, cid);
            ok = false;
            break;
          }
          rows.push(...page.data);
          if (page.data.length < 1000) break;
        }
        if (!ok) continue;
        const local = new Map(mine().map((r) => [spec.idOf(r), r]));
        for (const r of rows) {
          const here = local.get(r.id), hereMark = here && mark(encode(kind, here) || {}), base = bases[r.id], there = mark(r.data || {});
          if (r.deleted) {
            // Removed there. A document changed here since the last agreement is kept and sent again.
            if (here && (base === undefined || hereMark !== base)) continue;
            if (here) {
              db[spec.key] = list().filter((x) => x !== here);
              changed = true;
            }
            bases[r.id] = 'x';
          } else if (!here) {
            // Removed here after the last agreement and unchanged there: the removal is sent below.
            if (base !== undefined && base !== 'x' && base === there) continue;
            list().push(decode(kind, r.data, cid));
            bases[r.id] = there;
            changed = true;
          } else if (hereMark === there) bases[r.id] = there;
          else if (base !== undefined && hereMark === base) {
            Object.assign(here, decode(kind, r.data, cid));
            for (const k of Object.keys(here)) if (!(k in r.data) && !LOCAL.has(k)) delete here[k];
            bases[r.id] = there;
            changed = true;
          }
          // Else both changed: the copy of this device is sent below and counts, as the later one.
          if (r.updated_at && (!cursor.at || r.updated_at > cursor.at)) cursor.at = r.updated_at;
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
      const out = [], sent = new Map(), seen = new Set();
      for (const r of mine()) {
        const id = spec.idOf(r), data = encode(kind, r);
        seen.add(id);
        if (!data) continue;
        const m = mark(data);
        if (bases[id] === m) continue;
        out.push({ company_id: cid, kind, id, data, deleted: false });
        sent.set(id, m);
      }
      for (const [id, base] of Object.entries(bases)) {
        if (seen.has(id) || base === 'x') continue;
        out.push({ company_id: cid, kind, id, data: {}, deleted: true });
        sent.set(id, 'x');
      }
      for (let i = 0; i < out.length; i += 200) {
        const part = out.slice(i, i + 200);
        const { error } = await sb.from('workshop_docs').upsert(part, { onConflict: 'company_id,kind,id' });
        if (!current()) return true;
        if (error) {
          WP.Diagnostics?.record('sync', 'workshop_docs', error, cid);
          ok = false;
          break;
        }
        for (const row of part) bases[row.id] = sent.get(row.id);
        changed = true;
      }
    }
    } finally {
      // Settings that another device changed take effect here, now.
      const mine = db._prefs?.[0];
      delete db._prefs;
      if (mine && current()) {
        const before = db.settings.uiLang;
        let differs = false;
        for (const k of PREFS) {
          if (mine[k] !== undefined && stable(mine[k]) !== stable(db.settings[k])) {
            db.settings[k] = mine[k];
            differs = true;
          }
        }
        if (differs) {
          changed = true;
          try {
            if (db.settings.font) document.documentElement?.style?.setProperty('--font', db.settings.font + 'px');
            if (before !== db.settings.uiLang && typeof applyUiLang === 'function') applyUiLang();
            if (typeof render === 'function' && !document.querySelector('#modalRoot .modal, .ask-overlay')) render(true);
          } catch { /* drawn with the next page */ }
        }
      }
    }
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
  WP.DocSync = { run, soon, encode, decode, mark, KINDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.DocSync;
})(typeof window !== 'undefined' ? window : globalThis);
