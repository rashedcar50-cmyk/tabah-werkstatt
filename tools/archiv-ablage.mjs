#!/usr/bin/env node
// Tabah Werkstatt: send receipts to the archive (Edge Function archiv-ablage) without the app.
//
//   node tools/archiv-ablage.mjs --project <ref> --ticket <uuid> --section einkauf 2026-12-19_InterCars_DESIPF....pdf [...]
//
// The ticket comes from public.archive_intake_ticket(...) (database owner only, see migration 0021).
// Each file keeps its own name; names must start with the receipt date (YYYY-MM-DD_). Nothing is overwritten:
// a name that already exists in the archive is reported as "exists" and skipped.
// Prints one line per file and exits with 1 when any file was not stored.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { checkRequest } from '../supabase/functions/archiv-ablage/rules.mjs';

function args(argv) {
  const out = { files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' || a === '--ticket' || a === '--section') out[a.slice(2)] = argv[++i];
    else out.files.push(a);
  }
  return out;
}

const a = args(process.argv.slice(2));
if (!/^[a-z0-9]{20}$/.test(a.project || '') || !a.ticket || !a.section || !a.files.length) {
  console.error('Aufruf: node tools/archiv-ablage.mjs --project <ref> --ticket <uuid> --section <bereich> datei...');
  process.exit(2);
}
const url = `https://${a.project}.supabase.co/functions/v1/archiv-ablage`;
let bad = 0;
for (const f of a.files) {
  const name = basename(f);
  const bytes = new Uint8Array(await readFile(f));
  const check = checkRequest({ ticket: a.ticket, section: a.section, name }, bytes);
  if (!check.ok) { bad++; console.log(`${name}\tabgelehnt (${check.error})`); continue; }
  const form = new FormData();
  form.set('ticket', check.ticket);
  form.set('section', check.section);
  form.set('name', check.name);
  form.set('file', new Blob([bytes], { type: check.contentType }), check.name);
  let status = 0, body = {};
  try {
    const r = await fetch(url, { method: 'POST', body: form });
    status = r.status;
    body = await r.json().catch(() => ({}));
  } catch (e) { body = { error: 'network' }; }
  if (status === 201) console.log(`${name}\tgespeichert\t${body.size} B\t${body.sha256}`);
  else if (status === 409) console.log(`${name}\tschon vorhanden (nicht überschrieben)`);
  else { bad++; console.log(`${name}\tFehler ${status} ${body.error || ''}`); }
}
process.exit(bad ? 1 : 0);
