// Tabah Werkstatt: sign in with a user name (or e-mail) and a short password (owner 20.12.2026).
//
//   POST {action: "login", name, pin}            (no session needed)
//     -> {email, password}  the long auth password: the app signs in with it at once (supabase.auth.signInWithPassword)
//     -> {legacy: true, email}  a login without a short password yet (or an unknown e-mail): the app signs in the
//        old way with what was typed; afterwards it stores the short password (action "set")
//     -> 401 {error: "invalid"} / 429 {error: "locked", minutes}  after 5 wrong tries a name is locked 15 minutes
//   POST {action: "set", pin}  with the user's session: stores the short password of this login
//   POST {action: "set", current, pin?, username?}  (owner 21.12.2026, settings «Anmeldung»): checks the current
//        password first (5 wrong tries = 15 minutes locked), then changes the user name and/or the password
//   POST {action: "me"}  with the user's session -> {username}  the user name of this login
//
// The short password is never sent to the auth server; see supabase/migrations/0024_pin_login.sql.
// Nothing personal is logged.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { authPassword, checkHash, cleanName, LOCK_MINUTES, MAX_FAILS, MAX_NAME, normName, pepperOf, pinOk, same, setName, setPin, sha } from '../_shared/pin.ts';

const ORIGINS = ['https://werkstatt.teiltool24.de', 'https://rashedcar50-cmyk.github.io', 'https://werkpilot.teiltool24.de'];
const EMAIL = /^[^@\s<>"',;]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?\.[A-Za-z]{2,24}$/;
const WINDOW_MS = LOCK_MINUTES * 60 * 1000;

function cors(origin: string | null) {
  return {
    'Access-Control-Allow-Origin': origin && ORIGINS.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const url = Deno.env.get('SUPABASE_URL') || '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !service) return reply(503, { error: 'not_configured' });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return reply(400, { error: 'input' }); }
  const action = String(body.action || '');
  const pin = String(body.pin ?? '');
  let pepper = '';
  try { pepper = await pepperOf(admin); } catch { return reply(503, { error: 'not_configured' }); }

  // ---- the signed-in login: its user name, and changing user name / password ----
  if (action === 'set' || action === 'me') {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who, error: whoErr } = await admin.auth.getUser(token);
    if (!token || whoErr || !who?.user) return reply(401, { error: 'auth' });
    const uid = who.user.id;
    if (action === 'me') {
      const { data: n } = await admin.from('login_names').select('name').eq('user_id', uid).limit(1);
      return reply(200, { username: (n && n[0] && String(n[0].name)) || '' });
    }
    const uname = cleanName(body.username);
    const current = body.current === undefined || body.current === null ? null : String(body.current);
    if (!pin && !uname) return reply(400, { error: 'input' });
    if (pin && !pinOk(pin)) return reply(400, { error: 'pin' });
    if (uname && (!normName(uname) || normName(uname).length > MAX_NAME)) return reply(400, { error: 'username' });
    // Owner 21.12.2026: the settings ask for the current password before anything changes.
    if (current !== null) {
      const key = await sha('s|' + uid);
      const now = Date.now();
      const { data: att } = await admin.from('login_attempts').select('fails,first_at,locked_until').eq('key', key).limit(1);
      const a = att && att[0];
      if (a?.locked_until && new Date(a.locked_until).getTime() > now) {
        return reply(429, { error: 'locked', minutes: Math.ceil((new Date(a.locked_until).getTime() - now) / 60000) });
      }
      let good = false;
      if (current) {
        const { data: h } = await admin.from('pin_hashes').select('hash').eq('user_id', uid).limit(1);
        if (h && h.length) good = same(String(h[0].hash), await checkHash(pepper, uid, current));
        else if (who.user.email) {      // a login without a short password yet: the auth server checks it
          const anon = Deno.env.get('SUPABASE_ANON_KEY') || '';
          const pub = createClient(url, anon || service, { auth: { persistSession: false, autoRefreshToken: false } });
          const { error } = await pub.auth.signInWithPassword({ email: who.user.email, password: current });
          good = !error;
        }
      }
      if (!good) {
        const fresh = !a || now - new Date(a.first_at).getTime() > WINDOW_MS;
        const fails = fresh ? 1 : Number(a.fails || 0) + 1;
        await admin.from('login_attempts').upsert({ key, fails, first_at: fresh ? new Date(now).toISOString() : a.first_at,
          locked_until: fails >= MAX_FAILS ? new Date(now + WINDOW_MS).toISOString() : null }, { onConflict: 'key' });
        console.log('pin_set_current_wrong', fails >= MAX_FAILS ? 'locked' : 'counted');
        return fails >= MAX_FAILS ? reply(429, { error: 'locked', minutes: LOCK_MINUTES }) : reply(403, { error: 'current' });
      }
      if (a) await admin.from('login_attempts').delete().eq('key', key);
    }
    try {
      if (uname && !(await setName(admin, uid, uname))) return reply(409, { error: 'username_taken' });
      if (pin) await setPin(admin, pepper, uid, pin);
    } catch { return reply(500, { error: 'save' }); }
    console.log('pin_set', uname ? 'name' : '-', pin ? 'pin' : '-');
    return reply(200, { ok: true, username: uname || undefined });
  }
  if (action !== 'login') return reply(400, { error: 'input' });

  // ---- sign in ----
  const raw = String(body.name ?? '').trim();
  const norm = normName(raw);
  if (!norm || norm.length > 254 || !pin || pin.length > 200) return reply(401, { error: 'invalid' });
  const key = await sha('k|' + norm);
  const now = Date.now();
  const { data: att } = await admin.from('login_attempts').select('fails,first_at,locked_until').eq('key', key).limit(1);
  const a = att && att[0];
  if (a?.locked_until && new Date(a.locked_until).getTime() > now) {
    return reply(429, { error: 'locked', minutes: Math.ceil((new Date(a.locked_until).getTime() - now) / 60000) });
  }
  const fail = async () => {
    const fresh = !a || now - new Date(a.first_at).getTime() > WINDOW_MS;
    const fails = fresh ? 1 : Number(a.fails || 0) + 1;
    const row: Record<string, unknown> = { key, fails, first_at: fresh ? new Date(now).toISOString() : a.first_at,
      locked_until: fails >= MAX_FAILS ? new Date(now + WINDOW_MS).toISOString() : null };
    await admin.from('login_attempts').upsert(row, { onConflict: 'key' });
    console.log('pin_login_fail', fails >= MAX_FAILS ? 'locked' : 'counted');
    return fails >= MAX_FAILS ? reply(429, { error: 'locked', minutes: LOCK_MINUTES }) : reply(401, { error: 'invalid' });
  };

  let uid = '';
  if (norm.length <= MAX_NAME) {
    const { data: n } = await admin.from('login_names').select('user_id').eq('name_norm', norm).limit(1);
    if (n && n.length) uid = String(n[0].user_id);
  }
  const asEmail = EMAIL.test(raw) ? raw.toLowerCase() : '';
  if (!uid && asEmail) {
    const { data: id } = await admin.rpc('auth_uid_by_email', { e: asEmail });
    if (id) uid = String(id);
  }
  if (!uid) return asEmail ? reply(200, { legacy: true, email: asEmail }) : await fail();
  const { data: h } = await admin.from('pin_hashes').select('hash').eq('user_id', uid).limit(1);
  if (!h || !h.length) {
    // no short password yet: the old sign-in (by e-mail) decides; a user name always has one
    return asEmail ? reply(200, { legacy: true, email: asEmail }) : await fail();
  }
  if (!same(String(h[0].hash), await checkHash(pepper, uid, pin))) return await fail();
  const { data: got } = await admin.auth.admin.getUserById(uid);
  const email = String(got?.user?.email || '');
  if (!email) return reply(500, { error: 'user' });
  if (a) await admin.from('login_attempts').delete().eq('key', key);
  console.log('pin_login_ok');
  return reply(200, { email, password: await authPassword(pepper, uid, pin) });
});
