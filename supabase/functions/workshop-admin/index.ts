// Tabah Werkstatt: create a new workshop (tenant) with its own login.
//
// Only the platform owner may call this: a signed-in user with an ACTIVE
// membership of company "de" with role "developer". The function then
//   1. creates a login for the workshop's e-mail (random password that nobody
//      ever sees) and stores the workshop's name with it,
//   2. makes that login the "manager" of the new workshop only -- a row in
//      company_memberships, which is what every table's access rule checks
//      (the workshop id is a text id like the built-in "de"; the legacy
//      `companies` table with numeric ids is not involved),
//   3. sends the standard "set your password" e-mail, so the workshop chooses
//      its own password.
// If a step fails, the earlier steps are undone. The service-role key never
// leaves the server (Supabase provides it to the function as an env variable).
// Nothing personal is logged.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cleanName, internalEmail, isInternal, MAX_NAME, normName, pepperOf, pinOk, setName, setPin } from '../_shared/pin.ts';

const APP_ORIGIN = 'https://werkstatt.teiltool24.de';
const APP_URL = APP_ORIGIN + '/';
// The old GitHub address still works (it forwards to the domain), so both are accepted.
const ORIGINS = [APP_ORIGIN, 'https://rashedcar50-cmyk.github.io', 'https://werkpilot.teiltool24.de'];   // the earlier address until it is switched off
const HOME_COMPANY = 'de';

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && ORIGINS.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}
const clean = (v: unknown, max: number) =>
  String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// Program sections the owner can choose per workshop (owner 20.12.2026; same keys as js/workshop-features.js).
// Start page, help, settings and Teiltool are always there and are not stored.
const FEATURES = ['customers', 'vehicles', 'repairs', 'appointments', 'estimates', 'invoices', 'purchases', 'important',
  'inventory', 'tyres', 'employees', 'expenses', 'taxbook', 'journal', 'cashbook', 'reports', 'integrations', 'audit'];
// null = no choice (every section); otherwise the known keys, each once, in menu order.
const features = (v: unknown): string[] | null => {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) return null;
  const want = new Set(v.map((x) => String(x)));
  return FEATURES.filter((k) => want.has(k));
};
const EMAIL = /^[^@\s<>"',;]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?\.[A-Za-z]{2,24}$/;

// The owner's copy of a workshop's access (owner 21.12.2026, table workshop_saved_logins, migration 0025).
// The password is kept with AES-GCM; the key comes from the pepper and is never stored.
const te = new TextEncoder();
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function vaultKey(pepper: string): Promise<CryptoKey> {
  const mac = await crypto.subtle.importKey('raw', te.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const raw = await crypto.subtle.sign('HMAC', mac, te.encode('v1|saved-login'));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
async function seal(pepper: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vaultKey(pepper), te.encode(text)));
  return 'v1.' + b64u(iv) + '.' + b64u(ct);
}
async function unseal(pepper: string, box: string): Promise<string> {
  const [v, iv, ct] = String(box || '').split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('box');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, await vaultKey(pepper), unb64u(ct));
  return new TextDecoder().decode(pt);
}
// Keep (or update) the copy. Returns false when it could not be stored; the login itself is already set then.
async function keepCopy(admin: any, pepper: string, cid: string, uname: string, pin: string, email: string): Promise<boolean> {
  try {
    const { data: had } = await admin.from('workshop_saved_logins').select('username,secret,email').eq('company_id', cid).limit(1);
    const old = (had || [])[0] || null;
    const username = uname || old?.username || '';
    const secret = pin ? await seal(pepper, pin) : (old?.secret || '');
    if (!username || !secret) return false;
    const { error } = await admin.from('workshop_saved_logins').upsert({ company_id: cid, username, secret,
      email: email || old?.email || null, updated_at: new Date().toISOString() }, { onConflict: 'company_id' });
    return !error;
  } catch { return false; }
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const url = Deno.env.get('SUPABASE_URL') || '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!url || !service) return reply(503, { error: 'not_configured' });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  // Who is calling? Checked with the auth server, then against memberships.
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { error: 'auth' });
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return reply(401, { error: 'auth' });
  const { data: mine } = await admin.from('company_memberships').select('role,active')
    .eq('user_id', who.user.id).eq('company_id', HOME_COMPANY).eq('active', true).eq('role', 'developer').limit(1);
  if (!mine || !mine.length) return reply(403, { error: 'forbidden' });

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return reply(400, { error: 'input' }); }
  const action = String(body.action || 'create');
  const sendReset = async (to: string) => {
    try {
      const pub = createClient(url, anon || service, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await pub.auth.resetPasswordForEmail(to, { redirectTo: APP_URL });
      return !error;
    } catch { return false; }
  };

  // ---- Overview for the platform owner: which workshops exist and their own details. ----
  // Never customers, vehicles, orders or invoices; no bank data, no logo -- only what a
  // workshop prints on its letterhead, its login e-mail and when it last signed in.
  if (action === 'list') {
    const [mem, profs, baks, users, feats, names, saved, maxi] = await Promise.all([
      admin.from('company_memberships').select('company_id,user_id,role,active'),
      admin.from('workshop_profiles').select('company_id,profile,updated_at'),
      admin.from('workshop_backups').select('company_id,day,taken_at,counts').order('day', { ascending: false }).limit(3000),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from('workshop_features').select('company_id,features'),
      admin.from('login_names').select('user_id,name'),
      admin.from('workshop_saved_logins').select('company_id'),
      admin.rpc('maxi_owner', { p_by: who.user.id, p_action: 'state' }),
    ]);
    const nameOf = new Map(((names as any).data || []).map((n: any) => [String(n.user_id), String(n.name)]));
    if (mem.error || users.error) return reply(502, { error: 'list' });
    const byId = new Map((users.data?.users || []).map((u) => [u.id, u]));
    const KEYS = ['workshopBrand', 'workshopName', 'workshopAddress', 'workshopPhone', 'workshopEmail', 'workshopTaxId',
      'workshopSteuerNr', 'workshopOwner', 'workshopCourt', 'workshopHrb', 'workshopSitz'];
    const ws: Record<string, Record<string, unknown>> = {};
    for (const m of mem.data || []) {
      const cid = String(m.company_id);
      const w = ws[cid] || (ws[cid] = { id: cid, own: cid === HOME_COMPANY, name: '', active: false, logins: [], profile: {}, hasLogo: false, profileUpdatedAt: '', backup: null, backups: 0, features: null });
      const u = byId.get(m.user_id);
      if (m.active) w.active = true;
      const meta = (u?.user_metadata as Record<string, unknown> | undefined)?.workshops as Record<string, { name?: string }> | undefined;
      if (!w.name && meta && meta[cid]?.name) w.name = String(meta[cid].name);
      (w.logins as unknown[]).push({ email: isInternal(u?.email || '') ? '' : (u?.email || ''), username: nameOf.get(String(m.user_id)) || '', role: m.role, active: !!m.active, createdAt: u?.created_at || '', lastSignInAt: u?.last_sign_in_at || '' });
    }
    for (const p of profs.data || []) {
      const w = ws[String(p.company_id)]; if (!w) continue;
      const src = (p.profile || {}) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const k of KEYS) if (src[k]) out[k] = clean(src[k], 200);
      w.profile = out; w.hasLogo = !!src.workshopLogo; w.profileUpdatedAt = p.updated_at;
      if (out.workshopBrand) w.name = out.workshopBrand;
    }
    for (const b of baks.data || []) {
      const w = ws[String(b.company_id)]; if (!w) continue;
      w.backups = Number(w.backups || 0) + 1;
      if (!w.backup) w.backup = { day: b.day, takenAt: b.taken_at, counts: b.counts };
    }
    for (const f of feats.data || []) {        // table missing (before migration 0023): every workshop shows "all"
      const w = ws[String(f.company_id)]; if (w) w.features = features(f.features);
    }
    for (const r of ((saved as any).data || [])) { const w = ws[String(r.company_id)]; if (w) w.savedLogin = true; }
    // Maxi package of each workshop (owner 26.12.2026). Function missing (before migration 0050): no package shown.
    const packs = ((maxi as any).error ? null : (maxi as any).data) as Record<string, unknown> | null;
    for (const w of Object.values(ws)) w.maxi = packs ? (packs[String(w.id)] || null) : undefined;
    return reply(200, { workshops: Object.values(ws) });
  }

  // ---- Sections of one workshop (owner 20.12.2026). features null = every section (row removed). ----
  if (action === 'features') {
    const cid = clean(body.companyId, 80);
    if (!cid || cid === HOME_COMPANY || !/^[A-Za-z0-9_-]{1,64}$/.test(cid)) return reply(400, { error: 'input' });
    const { data: rows } = await admin.from('company_memberships').select('company_id').eq('company_id', cid).limit(1);
    if (!rows || !rows.length) return reply(404, { error: 'not_found' });
    const list = features(body.features);
    const res = list === null
      ? await admin.from('workshop_features').delete().eq('company_id', cid)
      : await admin.from('workshop_features').upsert({ company_id: cid, features: list, updated_at: new Date().toISOString() }, { onConflict: 'company_id' });
    if (res.error) return reply(500, { error: 'features' });
    console.log('workshop_features', cid, list === null ? 'all' : list.length);
    return reply(200, { companyId: cid, features: list });
  }

  // ---- Maxi package of one workshop (owner 26.12.2026: "I switch Maxi on and set the package the customer chose"). ----
  // open: a new package, or the running one changed at once and prolonged; stop: ends it now. The database function
  // maxi_owner (migration 0050) checks the owner again, keeps permission and budgets complete and never bills.
  if (action === 'maxi') {
    const cid = clean(body.companyId, 80), op = String(body.op || '');
    if (!cid || !/^[A-Za-z0-9_-]{1,64}$/.test(cid) || (op !== 'open' && op !== 'stop')) return reply(400, { error: 'input' });
    const plan = ['text', 'pro', 'live'].includes(String(body.plan)) ? String(body.plan) : null;
    const months = Number.isInteger(body.months) ? Number(body.months) : 0;
    const dollars = body.testDollars === null || body.testDollars === undefined ? null : Number(body.testDollars);
    if (months < 0 || months > 12 || (dollars !== null && !(dollars === 0 || (Number.isInteger(dollars) && dollars >= 1 && dollars <= 100)))) return reply(400, { error: 'input' });
    const { data, error } = await admin.rpc('maxi_owner', { p_by: who.user.id, p_action: op, p_company: cid, p_plan: plan,
      p_months: months, p_staff: typeof body.staff === 'boolean' ? body.staff : null, p_cap: dollars === null ? null : dollars * 1000000 });
    if (error) {
      console.log('workshop_maxi_failed', cid, op, error.code || '');
      return reply(error.code === '22023' ? 400 : error.code === 'P0002' ? 404 : error.code === '23P01' ? 409 : 500, { error: 'maxi', code: error.code || '' });
    }
    console.log('workshop_maxi', cid, op, plan || '', months);
    return reply(200, { companyId: cid, maxi: (data as any)?.state || null, budgetMissing: (data as any)?.platform_budget_missing || [] });
  }

  // ---- User name and short password of a workshop's login, set by the owner (owner 20.12.2026). No mail. ----
  if (action === 'credentials') {
    const cid = clean(body.companyId, 80);
    if (!cid || cid === HOME_COMPANY) return reply(400, { error: 'input' });
    const uname = cleanName(body.username), pin = String(body.pin ?? '');
    const sentTo = clean(body.email, 254).toLowerCase();
    if (!uname && !pin) return reply(400, { error: 'input' });
    if (uname && (!normName(uname) || normName(uname).length > MAX_NAME)) return reply(400, { error: 'username' });
    if (pin && !pinOk(pin)) return reply(400, { error: 'pin' });
    if (sentTo && !EMAIL.test(sentTo)) return reply(400, { error: 'input' });
    const { data: rows } = await admin.from('company_memberships').select('user_id,role,active').eq('company_id', cid).eq('active', true);
    const mgr = (rows || []).find((r) => r.role === 'manager') || (rows || [])[0];
    if (!mgr) return reply(404, { error: 'not_found' });
    const { data: others } = await admin.from('company_memberships').select('company_id').eq('user_id', mgr.user_id).neq('company_id', cid).eq('active', true).limit(1);
    if (others && others.length) return reply(409, { error: 'shared_login' });
    let pep = '';
    try {
      pep = await pepperOf(admin);
      if (uname && !(await setName(admin, mgr.user_id, uname))) return reply(409, { error: 'username_taken' });
      if (pin) await setPin(admin, pep, mgr.user_id, pin);   // replaces any password the workshop set itself
    } catch { return reply(500, { error: 'save' }); }
    const kept = body.keep === false ? false : await keepCopy(admin, pep, cid, uname, pin, sentTo);
    console.log('workshop_credentials', cid, uname ? 'name' : '-', pin ? 'pin' : '-', kept ? 'kept' : 'not_kept');
    return reply(200, { companyId: cid, username: uname || undefined, pin: !!pin, saved: kept });
  }

  // ---- The owner's saved copy of a workshop's access (owner 21.12.2026). Only for the owner, never logged. ----
  if (action === 'saved') {
    const cid = clean(body.companyId, 80);
    if (!cid || cid === HOME_COMPANY) return reply(400, { error: 'input' });
    const { data: had, error } = await admin.from('workshop_saved_logins').select('username,secret,email,updated_at').eq('company_id', cid).limit(1);
    if (error) return reply(502, { error: 'saved' });
    const row = (had || [])[0];
    if (!row) return reply(200, { companyId: cid, saved: false });
    let pin = '';
    try { pin = await unseal(await pepperOf(admin), row.secret); } catch { return reply(500, { error: 'saved' }); }
    return reply(200, { companyId: cid, saved: true, username: row.username, pin, email: row.email || '', updatedAt: row.updated_at });
  }

  // ---- A workshop lost its password (or its mailbox): new "set your password" mail. ----
  // Nobody at the platform ever knows or sets a workshop's password.
  if (action === 'reset_mail' || action === 'set_email') {
    const cid = clean(body.companyId, 80);
    if (!cid || cid === HOME_COMPANY) return reply(400, { error: 'input' });
    const { data: rows } = await admin.from('company_memberships').select('user_id,role,active').eq('company_id', cid).eq('active', true);
    const mgr = (rows || []).find((r) => r.role === 'manager') || (rows || [])[0];
    if (!mgr) return reply(404, { error: 'not_found' });
    // A login that belongs to several workshops: its e-mail is never changed from one of them (owner 16.12.2026).
    // A "set new password" mail may always be sent (owner 17.12.2026: the mail to a test login did not go out).
    const { data: others } = await admin.from('company_memberships').select('company_id').eq('user_id', mgr.user_id).neq('company_id', cid).limit(1);
    if (action === 'set_email' && others && others.length) return reply(409, { error: 'shared_login' });
    const { data: got } = await admin.auth.admin.getUserById(mgr.user_id);
    let to = (got?.user?.email || '').toLowerCase();
    if (action === 'set_email') {
      const next = clean(body.email, 254).toLowerCase();
      if (!EMAIL.test(next)) return reply(400, { error: 'input' });
      const { data: all } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if ((all?.users || []).some((u) => (u.email || '').toLowerCase() === next && u.id !== mgr.user_id)) return reply(409, { error: 'email_in_use' });
      const { error: upErr } = await admin.auth.admin.updateUserById(mgr.user_id, { email: next, email_confirm: true });
      if (upErr) return reply(500, { error: 'user', detail: upErr.message });
      to = next;
    }
    if (!to) return reply(404, { error: 'not_found' });
    if (isInternal(to)) return reply(409, { error: 'no_mail' });   // a user-name login has no mailbox: never mail it
    const mailed = await sendReset(to);
    console.log('workshop_' + action, cid, mailed ? 'mailed' : 'not_mailed');
    return reply(200, { companyId: cid, email: to, mailed });
  }
  if (action !== 'create') return reply(400, { error: 'input' });

  const name = clean(body.name, 100);
  const email = clean(body.email, 254).toLowerCase();
  const country = /^[A-Z]{2}$/.test(String(body.country || '')) ? String(body.country) : 'DE';
  const currency = /^[A-Z]{3}$/.test(String(body.currency || '')) ? String(body.currency) : 'EUR';
  const chosen = features(body.features);     // null when the owner ticked nothing in an older app version
  const uname = cleanName(body.username), pin = String(body.pin ?? '');

  // Owner 20.12.2026: the owner gives the workshop a user name and a password himself. No mail is sent; the
  // e-mail is optional (without one the login gets an internal address nobody can receive mail at).
  // Owner 21.12.2026 (invite: false): the workshop is created without any mail; right after, the owner types the
  // user name and password in the confirmation dialog (action "credentials") and sends them himself.
  const noInvite = body.invite === false;
  if (uname || pin || noInvite) {
    if (name.length < 2 || (email && !EMAIL.test(email))) return reply(400, { error: 'input' });
    const withLogin = !!(uname || pin);
    if (withLogin && (!normName(uname) || normName(uname).length > MAX_NAME)) return reply(400, { error: 'username' });
    if (withLogin && !pinOk(pin)) return reply(400, { error: 'pin' });
    if (withLogin) {
      const { data: taken } = await admin.from('login_names').select('user_id').eq('name_norm', normName(uname)).limit(1);
      if (taken && taken.length) return reply(409, { error: 'username_taken' });
    }
    if (email) {
      const { data: had } = await admin.rpc('auth_uid_by_email', { e: email });
      if (had) return reply(409, { error: 'email_in_use' });
    }
    let pepper = '';
    try { pepper = await pepperOf(admin); } catch { return reply(503, { error: 'not_configured' }); }
    const cid = 'ws_' + Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
    if (chosen !== null) {
      const { error: fErr } = await admin.from('workshop_features').insert({ company_id: cid, features: chosen });
      if (fErr) return reply(500, { error: 'features' });
    }
    const { data: made, error: userErr } = await admin.auth.admin.createUser({
      email: email || internalEmail(), email_confirm: true, password: crypto.randomUUID() + crypto.randomUUID(),
      user_metadata: { workshopName: name, workshops: { [cid]: { name, country, currency } } },
    });
    if (userErr || !made?.user) {
      await admin.from('workshop_features').delete().eq('company_id', cid);
      return reply(500, { error: 'user', detail: userErr?.message || '' });
    }
    const undo = async () => {
      await admin.auth.admin.deleteUser(made.user.id);       // also removes its user name and password check
      await admin.from('company_memberships').delete().eq('company_id', cid);
      await admin.from('workshop_features').delete().eq('company_id', cid);
    };
    const { error: memErr } = await admin.from('company_memberships')
      .insert({ company_id: cid, user_id: made.user.id, role: 'manager', active: true });
    if (memErr) { await undo(); return reply(500, { error: 'membership' }); }
    if (withLogin) {
      try {
        if (!(await setName(admin, made.user.id, uname))) { await undo(); return reply(409, { error: 'username_taken' }); }
        await setPin(admin, pepper, made.user.id, pin);
      } catch { await undo(); return reply(500, { error: 'save' }); }
      await keepCopy(admin, pepper, cid, uname, pin, email);
    }
    console.log('workshop_created_credentials', cid, withLogin ? 'login' : 'later');
    return reply(200, { companyId: cid, mailed: false, credentials: withLogin, needsCredentials: !withLogin,
      username: withLogin ? uname : '', email: email || '' });
  }

  if (name.length < 2 || !EMAIL.test(email)) return reply(400, { error: 'input' });

  // Owner 16.12.2026, rule for an e-mail that already has a login:
  //  - the platform owner's own login and a signed/active or paused workshop: blocked (one workshop = one login);
  //  - a TRIAL workshop (self-registered, before offer and contract): nothing changes, it keeps its link, e-mail,
  //    password and data, and no new workshop is created;
  //  - anybody else (for example a staff member): the old access ends (memberships set inactive, old password
  //    replaced by a random one nobody knows) and the login becomes manager of the NEW workshop. A mail with a
  //    link to set a new password is always sent.
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listErr) return reply(502, { error: 'auth_list' });
  const id = 'ws_' + Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const existing = (list?.users || []).find((u) => (u.email || '').toLowerCase() === email);
  if (existing) {
    const { data: mems } = await admin.from('company_memberships').select('company_id,role,active').eq('user_id', existing.id);
    const rows = mems || [];
    if (rows.some((r) => r.role === 'developer')) return reply(409, { error: 'email_in_use' });
    const mgrCos = rows.filter((r) => r.role === 'manager' && r.active).map((r) => r.company_id);
    if (mgrCos.length) {
      const { data: acc } = await admin.from('workshop_access').select('company_id,plan').in('company_id', mgrCos);
      const trial = (acc || []).find((a) => a.plan === 'trial');
      if (trial) return reply(200, { companyId: trial.company_id, kept: true, mailed: false });
      return reply(409, { error: 'email_in_use' });
    }
    if (chosen !== null) {
      const { error: fErr } = await admin.from('workshop_features').insert({ company_id: id, features: chosen });
      if (fErr) return reply(500, { error: 'features' });
    }
    const { error: exMemErr } = await admin.from('company_memberships')
      .insert({ company_id: id, user_id: existing.id, role: 'manager', active: true });
    if (exMemErr) {
      await admin.from('workshop_features').delete().eq('company_id', id);
      return reply(500, { error: 'membership', detail: exMemErr.message });
    }
    const { error: exUserErr } = await admin.auth.admin.updateUserById(existing.id, {
      password: crypto.randomUUID() + crypto.randomUUID(), email_confirm: true,
      user_metadata: { workshopName: name, workshops: { [id]: { name, country, currency } } },
    });
    if (exUserErr) {
      await admin.from('company_memberships').delete().eq('company_id', id).eq('user_id', existing.id);
      await admin.from('workshop_features').delete().eq('company_id', id);
      return reply(500, { error: 'user', detail: exUserErr.message });
    }
    await admin.from('company_memberships').update({ active: false }).eq('user_id', existing.id).neq('company_id', id);
    const mailedEx = await sendReset(email);
    console.log('workshop_created_existing_login', id, mailedEx ? 'mailed' : 'not_mailed');
    return reply(200, { companyId: id, mailed: mailedEx, existing: true });
  }
  // Sections first: if they cannot be stored, nothing else happens (no invitation mail goes out).
  if (chosen !== null) {
    const { error: fErr } = await admin.from('workshop_features').insert({ company_id: id, features: chosen });
    if (fErr) return reply(500, { error: 'features' });
  }
  // Owner 04.12.2026: the new workshop gets the invitation mail (template "Invite user",
  // supabase/auth-templates/invite.html) with its name; the link opens "Passwort festlegen".
  const { data: made, error: userErr } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: APP_URL,
    data: { workshopName: name, workshops: { [id]: { name, country, currency } } },
  });
  if (userErr || !made?.user) {
    await admin.from('workshop_features').delete().eq('company_id', id);
    return reply(500, { error: 'user', detail: userErr?.message || '' });
  }
  const { error: memErr } = await admin.from('company_memberships')
    .insert({ company_id: id, user_id: made.user.id, role: 'manager', active: true });
  if (memErr) {
    await admin.auth.admin.deleteUser(made.user.id);
    await admin.from('workshop_features').delete().eq('company_id', id);
    return reply(500, { error: 'membership', detail: memErr.message });
  }

  const mailed = true;   // inviteUserByEmail has sent the invitation

  console.log('workshop_created', id, mailed ? 'mailed' : 'not_mailed');
  return reply(200, { companyId: id, mailed });
});
