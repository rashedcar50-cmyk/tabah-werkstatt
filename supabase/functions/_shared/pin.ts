// Short passwords and user names (owner 20.12.2026), shared by pin-auth, workshop-admin and workshop-signup.
// See supabase/migrations/0024_pin_login.sql for why this is safe with a 4-digit password.
// deno-lint-ignore-file no-explicit-any

export const MIN_PIN = 4;
export const MAX_PIN = 200;
export const MAX_NAME = 60;
export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;
// Logins created with a user name only get an internal address nobody can receive mail at.
export const LOGIN_DOMAIN = 'login.werkstatt.teiltool24.de';

// "Ali", " ali " and "ALI" are the same user name; anything else is allowed, even a single dot.
export function normName(v: unknown): string {
  return String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
export function cleanName(v: unknown): string {
  return String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim();
}
export function pinOk(pin: unknown): boolean {
  const p = String(pin ?? '');
  return p.length >= MIN_PIN && p.length <= MAX_PIN;
}
export function internalEmail(): string {
  const r = Array.from(crypto.getRandomValues(new Uint8Array(10))).map((b) => b.toString(16).padStart(2, '0')).join('');
  return 'u-' + r + '@' + LOGIN_DOMAIN;
}
export function isInternal(email: string): boolean {
  return String(email || '').toLowerCase().endsWith('@' + LOGIN_DOMAIN);
}

const enc = new TextEncoder();
function b64url(buf: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function hmac(pepper: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
export async function sha(text: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}
// What is stored to check the short password, and the long password the auth server gets instead.
export const checkHash = (pepper: string, uid: string, pin: string) => hmac(pepper, 'v1|check|' + uid + '|' + pin);
export const authPassword = async (pepper: string, uid: string, pin: string) => 'tt1.' + await hmac(pepper, 'v1|auth|' + uid + '|' + pin);
export function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function pepperOf(admin: any): Promise<string> {
  const { data, error } = await admin.rpc('pin_pepper');
  if (error || !data || String(data).length < 32) throw new Error('pepper');
  return String(data);
}

// Store the short password of a login: check value + the long auth password. Throws on failure.
export async function setPin(admin: any, pepper: string, uid: string, pin: string): Promise<void> {
  const hash = await checkHash(pepper, uid, pin);
  const { error: upErr } = await admin.auth.admin.updateUserById(uid, { password: await authPassword(pepper, uid, pin) });
  if (upErr) throw new Error('auth_password');
  const { error } = await admin.from('pin_hashes').upsert({ user_id: uid, hash, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' });
  if (error) throw new Error('pin_hash');
}

// Give a login a user name (one per login, unique). Returns false when another login has it.
export async function setName(admin: any, uid: string, name: string): Promise<boolean> {
  const norm = normName(name);
  if (!norm || norm.length > MAX_NAME) throw new Error('name');
  const { data: taken } = await admin.from('login_names').select('user_id').eq('name_norm', norm).limit(1);
  if (taken && taken.length && taken[0].user_id !== uid) return false;
  await admin.from('login_names').delete().eq('user_id', uid);
  const { error } = await admin.from('login_names').insert({ name_norm: norm, name: cleanName(name).slice(0, MAX_NAME), user_id: uid });
  if (error) return false;
  return true;
}
