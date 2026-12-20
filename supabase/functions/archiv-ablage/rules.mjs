// Tabah Werkstatt: checks of the archive intake (archiv-ablage). Plain JavaScript, used by the Edge Function (Deno)
// and by the tests (Node). Nothing here talks to the network.

export const SECTIONS = ['einkauf', 'ausgaben', 'henry-rechnungen', 'henry-gutschriften'];
export const MAX_BYTES = 10 * 1024 * 1024; // same limit as the bucket workshop-receipts

// File names in the archive start with the receipt date, so the app sorts them into year and month folders.
const NAME = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])_[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(pdf|jpg|jpeg|png|webp)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPE_BY_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// Real type from the first bytes; the extension alone is never trusted.
export function sniff(b) {
  if (!b || b.length < 12) return '';
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

// { ok: true, ticket, section, name, contentType } or { ok: false, error }
export function checkRequest(fields, bytes) {
  const ticket = String(fields.ticket ?? '').trim();
  const section = String(fields.section ?? '').trim();
  const name = String(fields.name ?? '').trim();
  if (!UUID.test(ticket)) return { ok: false, error: 'ticket' };
  if (!SECTIONS.includes(section)) return { ok: false, error: 'section' };
  if (!NAME.test(name) || name.includes('..')) return { ok: false, error: 'name' };
  if (!bytes || !bytes.length) return { ok: false, error: 'empty' };
  if (bytes.length > MAX_BYTES) return { ok: false, error: 'too_large' };
  const want = TYPE_BY_EXT[name.split('.').pop().toLowerCase()];
  const got = sniff(bytes);
  if (!got || got !== want) return { ok: false, error: 'type' };
  return { ok: true, ticket: ticket.toLowerCase(), section, name, contentType: got };
}
