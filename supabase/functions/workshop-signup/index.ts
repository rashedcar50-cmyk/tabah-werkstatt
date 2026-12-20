// Tabah Werkstatt: a new workshop signs itself up (owner 16.12.2026).
//
// Public function (deploy with --no-verify-jwt): nobody is signed in yet.
//   1. validates workshop name, e-mail, password,
//   2. creates the login with the normal sign-up call, so Supabase sends its own
//      "Confirm sign up" e-mail (template supabase/auth-templates/confirm-signup.html);
//      the login cannot be used before that link was opened,
//   3. makes that login the "manager" of a NEW workshop only (company_memberships), as
//      workshop-admin does for invited workshops.
// The answer is always the same ("check your e-mail"), whether the address was new or not,
// so nobody can find out which e-mails are registered. If the membership or the trial row cannot be written,
// the new login is removed again. Nothing personal is logged.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { MAX_PIN, MIN_PIN, pepperOf, setPin } from '../_shared/pin.ts';

const APP_ORIGIN = 'https://werkstatt.teiltool24.de';
const APP_URL = APP_ORIGIN + '/';
const ORIGINS = [APP_ORIGIN, 'https://rashedcar50-cmyk.github.io'];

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
const EMAIL = /^[^@\s<>"',;]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?\.[A-Za-z]{2,24}$/;

// Best effort against floods from one address (per function instance); the real limits are
// Supabase's own e-mail and sign-up rate limits (Authentication > Rate Limits).
const hits = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 3600_000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const url = Deno.env.get('SUPABASE_URL') || '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!url || !service || !anon) return reply(503, { error: 'not_configured' });

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return reply(400, { error: 'input' }); }

  // Hidden field that only bots fill in: pretend success, do nothing.
  if (clean(body.website, 50)) return reply(200, { ok: true });
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  if (tooMany(ip)) return reply(429, { error: 'rate' });
  // Captcha (Cloudflare Turnstile). Active only when the secret TURNSTILE_SECRET is set in the function's
  // secrets; without it sign-up works as before. The token comes from the registration form.
  const tsSecret = Deno.env.get('TURNSTILE_SECRET') || '';
  if (tsSecret) {
    const tok = clean(body.captcha, 4096);
    if (!tok) return reply(400, { error: 'captcha' });
    try {
      const fd = new URLSearchParams({ secret: tsSecret, response: tok });
      if (ip !== 'unknown') fd.set('remoteip', ip);
      const vr = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
      const vj = await vr.json();
      if (!vj || vj.success !== true) return reply(400, { error: 'captcha' });
    } catch { return reply(503, { error: 'captcha' }); }
  }

  const name = clean(body.name, 100);
  const email = clean(body.email, 254).toLowerCase();
  const password = String(body.password ?? '');
  const country = /^[A-Z]{2}$/.test(String(body.country || '')) ? String(body.country) : 'DE';
  if (name.length < 2 || !EMAIL.test(email)) return reply(400, { error: 'input' });
  // Owner 20.12.2026: at least 4 characters, nothing required (see _shared/pin.ts and migration 0024).
  if (password.length < MIN_PIN || password.length > MAX_PIN) return reply(400, { error: 'password' });

  const id = 'ws_' + Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const pub = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  // The auth server gets a long random password first; the short one is stored right after (setPin).
  const { data, error } = await pub.auth.signUp({
    email, password: crypto.randomUUID() + crypto.randomUUID(),
    options: { emailRedirectTo: APP_URL, data: { workshopName: name, workshops: { [id]: { name, country, currency: 'EUR' } } } },
  });
  if (error) return reply(error.status === 429 ? 429 : 400, { error: error.status === 429 ? 'rate' : 'signup' });
  const user = data?.user;
  // An address that already has a login: Supabase answers with a user without identities and sends
  // nothing new. Same answer as for a new one, and no workshop is attached to the old login.
  if (!user || !user.identities || user.identities.length === 0) return reply(200, { ok: true });

  const { error: memErr } = await admin.from('company_memberships')
    .insert({ company_id: id, user_id: user.id, role: 'manager', active: true });
  if (memErr) {
    await admin.auth.admin.deleteUser(user.id);
    return reply(500, { error: 'membership' });
  }
  // 10-day trial (migration 0018). If the row cannot be written the whole sign-up is undone.
  const { error: accErr } = await admin.from('workshop_access').insert({ company_id: id });
  if (accErr) {
    await admin.from('company_memberships').delete().eq('company_id', id);
    await admin.auth.admin.deleteUser(user.id);
    return reply(500, { error: 'access' });
  }
  try {
    await setPin(admin, await pepperOf(admin), user.id, password);
  } catch {
    await admin.from('workshop_access').delete().eq('company_id', id);
    await admin.from('company_memberships').delete().eq('company_id', id);
    await admin.auth.admin.deleteUser(user.id);
    return reply(500, { error: 'password' });
  }
  console.log('workshop_signup', id);
  return reply(200, { ok: true });
});
