// Tabah Werkstatt: add one receipt to the archive without the app (owner 20.12.2026).
//
// Why: supplier invoices and subscription receipts arrive by e-mail. They belong in «معلومات مهمة» /
// Wichtige Informationen (<workshop>/archiv/<section>/ in the private bucket workshop-receipts), also when no
// browser with a signed-in app is open.
//
// Access: a ticket from public.archive_intake_tickets (migration 0021). Only the database owner can issue one;
// it names the workshop and the allowed sections, holds a few files and expires after at most 30 minutes.
// No key is stored anywhere for this. Deployed with verify_jwt = false because the caller has no Supabase
// session; the ticket is the only way in. No CORS headers: browsers on other sites cannot read the answer.
//
// POST multipart/form-data: ticket, section, name (YYYY-MM-DD_..., .pdf/.jpg/.jpeg/.png/.webp), file.
// Answers: 201 {path, size, sha256} | 400 {error} | 403 {error:'ticket'} | 409 {error:'exists'} | 5xx.
// Files are only added (upsert: false). Nothing is overwritten, moved or deleted here.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkRequest } from './rules.mjs';

const BUCKET = 'workshop-receipts';

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

async function sha256(bytes: Uint8Array) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  let form: FormData;
  try { form = await req.formData(); } catch { return reply(400, { error: 'form' }); }
  const file = form.get('file');
  if (!(file instanceof File)) return reply(400, { error: 'file' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkRequest({ ticket: form.get('ticket'), section: form.get('section'), name: form.get('name') }, bytes);
  if (!check.ok) return reply(400, { error: check.error });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } });

  // Reserve the name on the ticket first (atomic); without a valid ticket nothing reaches the bucket.
  const use = await admin.rpc('archive_intake_use', { p_ticket: check.ticket, p_section: check.section, p_name: check.name });
  if (use.error) return reply(500, { error: 'ticket_check' });
  const row = Array.isArray(use.data) ? use.data[0] : null;
  if (!row || !row.out_company) return reply(403, { error: 'ticket' });

  const path = `${row.out_company}/archiv/${check.section}/${check.name}`;
  const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: check.contentType, upsert: false });
  if (up.error) {
    await admin.rpc('archive_intake_release', { p_ticket: check.ticket, p_name: check.name });
    const exists = /exist|duplicate|409/i.test(String(up.error.message || '') + String((up.error as { statusCode?: string }).statusCode || ''));
    return reply(exists ? 409 : 502, { error: exists ? 'exists' : 'storage' });
  }
  return reply(201, { path, size: bytes.length, sha256: await sha256(bytes) });
});
