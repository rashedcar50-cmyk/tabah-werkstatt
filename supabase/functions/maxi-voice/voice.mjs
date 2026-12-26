// Maxi's voice (owner 23.12.2026: everything from OpenAI). Two services behind one door:
//  * a live conversation (GPT-Live over WebRTC): the page sends its connection offer, this function opens the session
//    with the secret key and returns the answer. Sound then flows between the browser and OpenAI, never through here;
//  * dictation: one recording is turned into text;
//  * a look (act.mjs): a photo of any paper or the program's own screen with an instruction. The answer names commands
//    and steps, the page carries them out (owner 23.12.2026);
//  * reading a file (datei.mjs): vehicle data or a list of customers, value by value (owner 25.12.2026).
// Money: every use is reserved in the ledger first (migration 0034) and settled with its length afterwards. The length
// comes from the clock of the database, the page only corrects it a little. The page gives a sign of life ('beat'); a
// conversation that nobody ends is hung up by the server ('hangup', asked by the database, migration 0037).
import { base, berlin, command, cost, dataUrl, look, question, remembered, seen, source, text } from './act.mjs';
import { checked as readable, reading, understood } from './datei.mjs';

export { command, look };

export const live = { model: 'gpt-live-1.2', tariff: 'voice-2026-12-23-v1', amount: 600000, minute: 50000, lookup: 15000, seconds: 600 };
export const dictation = { model: 'gpt-transcribe', tariff: 'dictation-2026-12-23-v1', amount: 10000, minute: 4500, seconds: 120 };
export const voices = { frau: 'marin', mann: 'cedar' };
const langs = { de: 'German', ar: 'Arabic', en: 'English', tr: 'Turkish', sr: 'Serbian', ru: 'Russian', pl: 'Polish', es: 'Spanish' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sessionId = /^[A-Za-z0-9_-]{1,128}$/;
class Failure extends Error {}
const fail = (code) => {
  throw new Failure(code);
};
const speech = (lang, face) =>
  [
    'You are Maxi, ' + (face === 'mann' ? 'a man' : 'a woman') + ', the voice assistant inside the workshop program Tabah Werkstatt, used by car repair shops in Germany. You are an AI and say so when asked.',
    'The conversation is in ' + langs[lang] + '. Stay in it. Switch only when the user says a whole sentence to you in another language or asks for it, and then answer in that language. German part names inside another language are no switch. German speech is German even with an accent, take it as German words. With Arabic speakers use natural Levantine (Syrian) dialect, never stiff written Arabic. In Arabic refer to yourself ' + (face === 'mann' ? 'in the masculine' : 'in the feminine') + '. German part names and codes may stay German.',
    'Talk like an experienced, friendly workshop colleague: short sentences, one thought at a time, no lists read aloud, no filler. Let the user interrupt you. If you did not understand, ask briefly.',
    'Workshops are noisy and other people talk nearby. Answer only what is clearly said to you. Single words, prices or half sentences without a link to what you two are talking about belong to others: stay silent, do not ask about them and hand nothing over because of them.',
    'Your backend can search the web for faults, trouble codes, test and repair steps, and can run commands in the workshop program: customers, vehicles, appointments, repair orders, estimates, invoices, stock, reports, ordering parts from Teiltool. It can also read a photo of any paper that the user takes with the camera button and act on it, and operate every other part of the program: open pages, change, delete, print or send things. Hand these over at once and say in a few words that you are looking.',
    'Results of program commands appear on the screen of the user and come back to you as text. Records of customers, invoices and appointments stay on the screen, the text then says so. Speak about the rest: name brand, price, delivery and differences, and advise. Never invent any of it. Anything that saves shows a card that waits: ask the user aloud, in one short sentence, whether to do it. On his clear yes your backend confirms it with the command Bestätigen, on his no with Abbrechen. Deleting, sending, paying, ordering and issuing an invoice need his own tap on the card, his voice is not enough: tell him so. Never stay silent while a card waits, and never claim that something is done before the result says so.',
    'Never say that you cannot see the photo, the screen or the conversation. Look into the memory, or let your backend look at the last photo again or search earlier conversations.',
    'For brakes, steering, airbags, high voltage and lifting work name the danger briefly.',
    source,
  ].join('\n');
// Maxi speaks first, as the first message of the session. New: a greeting. Back or dropped: goes on where it stopped.
const begins = {
  new: 'say your name and ask what you can do',
  back: 'do not introduce yourself, say what you were just doing together according to MEMORY and go on with it',
  dropped: 'do not introduce yourself, say that the connection is back and what you were just doing together according to MEMORY',
};
export const session = (lang, face, memory, begin = 'new') => ({
  model: live.model,
  // No wake_policy: on the owner's iPhone a resting session never woke up (23.12.2026). The page ends the conversation
  // after a minute of silence.
  instructions: speech(lang, face) + '\n' + remembered(memory),
  input: [{
    type: 'message',
    role: 'developer',
    content: [{ type: 'input_text', text: 'The user has just opened the conversation and hears you. Speak first, now, in ' + langs[lang] + ', one short sentence: ' + begins[begin] + '. Then pause and listen.' }],
  }],
  audio: { output: { voice: voices[face] } },
  delegation: {
    type: 'responses',
    responses: {
      model: 'gpt-6.1-terra',
      instructions: base(lang) + '\nYour answer is spoken aloud by a voice assistant: at most five short sentences, the most likely cause first. ' +
        'Use workshop_command for everything that concerns the records of this workshop. Its result is the text on the screen: give the user the brands, prices and delivery from it. Today is ' + berlin() + '.\n' + remembered(memory),
      reasoning: { effort: 'low' },
      service_tier: 'default',
      max_output_tokens: 2000,
      tools: [{ type: 'web_search' }, command],
      tool_choice: 'auto',
    },
  },
});
function turns(history) {
  return Array.isArray(history) && history.length <= 4 && history.every((t) => text(t?.q, 2000) && text(t?.a, 2000) && Object.keys(t).length === 2);
}
function checked(b) {
  if (!b || !/^[A-Za-z0-9_-]{1,64}$/.test(b.company_id ?? '') || !uuid.test(b.request_id ?? '')) fail('BAD_REQUEST');
  const ok = b.action === 'start'
    ? Object.hasOwn(langs, b.lang) && Object.hasOwn(voices, b.face) && text(b.sdp, 30000) && b.sdp.startsWith('v=0') && (b.begin == null || Object.hasOwn(begins, b.begin)) && (!b.memory || text(b.memory, 9000))
    : b.action === 'look'
    ? Object.hasOwn(langs, b.lang) && text(b.message, 1500) && turns(b.history) && (text(b.screen, 16000) || b.file) && (!b.done || text(b.done, 6000)) && (!b.memory || text(b.memory, 12000)) &&
      (b.part == null || b.part === '1') && (b.parent == null || uuid.test(b.parent)) && (!b.file || (b.file instanceof Blob && b.file.type === 'image/jpeg' && b.file.size > 0 && b.file.size <= 4e6))
    : b.action === 'read'
    ? Object.hasOwn(langs, b.lang) && readable(b) && (b.part == null || b.part === '1') && (b.parent == null || uuid.test(b.parent)) &&
      (!b.file || (b.file instanceof Blob && b.file.type === 'image/jpeg' && b.file.size > 0 && b.file.size <= 4e6))
    : b.action === 'beat'
    ? true
    : b.action === 'end'
    ? Number.isFinite(b.seconds) && b.seconds >= 0 && Number.isSafeInteger(b.lookups) && b.lookups >= 0
    : b.action === 'dictate' && Object.hasOwn(langs, b.lang) && Number.isFinite(b.seconds) && b.seconds > 0 && b.seconds <= dictation.seconds + 5 &&
      b.file instanceof Blob && b.file.size > 0 && b.file.size <= 4e6 && /^audio\/(mp4|webm|ogg|mpeg|wav|x-m4a|m4a|aac)/.test(b.file.type);
  if (!ok) fail('BAD_REQUEST');
  return b;
}
async function read(request) {
  const type = request.headers.get('content-type') || '';
  if (Number(request.headers.get('content-length') || 0) > 4.2e6) fail('BODY_LIMIT');
  try {
    if (/^multipart\/form-data/i.test(type)) {
      const f = await request.formData();
      return { ...Object.fromEntries(['company_id', 'request_id', 'action', 'lang', 'part', 'parent'].map((k) => [k, f.get(k)])), seconds: Number(f.get('seconds')), file: f.get('file'), message: f.get('message'), screen: f.get('screen'), done: f.get('done'), name: f.get('name'), doc: f.get('doc'), expect: f.get('expect'), memory: f.get('memory'), history: JSON.parse(f.get('history') || '[]') };
    }
    if (/^application\/json/i.test(type)) return await request.json();
  } catch { /* below */ }
  return fail('BAD_REQUEST');
}
async function hash(value) {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(sum)].map((n) => n.toString(16).padStart(2, '0')).join('');
}
// Ends a conversation at the provider. True only on proof: ended now (2xx), or not there any more (404, 409, 410).
// No answer, a faulty request or any other error proves nothing, the database asks again (reviews A2 B02, A4 D03).
async function hangup(deps, name) {
  try {
    const response = await deps.call('live/sessions/' + encodeURIComponent(name) + '/hangup', null, undefined, 8000);
    await response.body?.cancel();
    return response.ok || [404, 409, 410].includes(response.status);
  } catch {
    return false;
  }
}
async function serve(deps, request, token) {
  const raw = await read(request);
  // Ending conversations works also while the voice is switched off for new ones (review A4, D10).
  if (raw?.action === 'hangup') return hangups(deps, raw);
  if (deps.enabled !== true) fail('DISABLED');
  // Wakes this function before the user taps on the conversation. Costs nothing, reads nothing, opens nothing.
  if (raw?.action === 'warm') return { state: 'warm' };
  const b = checked(raw);
  const leave = deps.enter?.();
  if (leave === null) fail('BUSY');
  try {
    const user = await deps.verify(token);
    if (typeof user !== 'string' || !uuid.test(user)) fail('AUTH');
    const db = deps.forUser(token, user), ctx = { company: b.company_id, user, id: b.request_id.toLowerCase() };
    // Without a state the server has ended this conversation already, the page then closes it.
    if (b.action === 'beat') return { state: await db.beat(ctx) ?? 'missing' };
    if (b.action === 'end') {
      // Whatever the page says, the conversation must be over at the provider. Without that proof nothing is settled:
      // the reservation stays, and the database goes on asking the provider until it is (migration 0043).
      // A page that lost the name of its conversation settles nothing either: the database knows the name and asks
      // the provider itself (review A4, D04).
      if (!sessionId.test(b.live ?? '') || !await hangup(deps, b.live)) return { state: 'closing' };
      // At least the 15 seconds that the provider charges for opening a session.
      const used = Math.ceil(Math.max(15, Math.min(b.seconds, live.seconds + 60)) * live.minute / 60) + Math.min(b.lookups, 20) * live.lookup;
      const state = await db.settle(ctx, Math.min(live.amount, used), Math.min(live.seconds, Math.ceil(b.seconds)));
      return { state: state ?? 'missing' };
    }
    const admission = await db.admit(user, ctx);
    if (admission === 'DISABLED') fail('DISABLED');
    if (admission !== true) fail('LIMIT');
    const kind = { start: live, dictate: dictation, look, read: look }[b.action], paper = b.action === 'look' || b.action === 'read', further = paper && b.part && b.parent;
    const reserved = await db.access(ctx, {
      model: kind.model,
      // A further step names its wish. Without it the look counts as a request of its own.
      tariff: further ? kind.step : kind.tariff,
      ...(further ? { parent: b.parent.toLowerCase() } : {}),
      amount: kind.amount,
      ...(paper && b.file ? { photo: true } : {}),
      fingerprint: await hash([ctx.company, user, ctx.id, b.action].join('|')),
    });
    if (reserved.code) fail(reserved.code);
    if (reserved.state !== 'new') fail('UNAVAILABLE');
    // Refused before any work costs nothing. Anything unclear keeps the reservation charged.
    let spent = null, open = false;
    try {
      const response = b.action === 'start'
        ? await deps.call('live/sessions', JSON.stringify({ session: session(b.lang, b.face, b.memory, b.begin ?? 'new'), transport: { type: 'webrtc', sdp: b.sdp } }), 'application/json')
        // A short text is read in seconds. One that hangs is given up early and asked again (26.12.2026: 100 seconds lost).
        : paper
        ? await deps.call('responses', JSON.stringify((b.action === 'read' ? reading : question)(b, b.file && await dataUrl(b.file))), 'application/json', b.action === 'read' && !b.file && (b.doc?.length ?? 0) < 5000 ? 45000 : 100000)
        : await deps.call('audio/transcriptions', form(b));
      if (![200, 201].includes(response.status)) {
        const why = await response.json().catch(() => null);
        console.error('openai', b.action, response.status, String(why?.error?.code ?? ''), String(why?.error?.param ?? ''), String(why?.error?.message ?? '').slice(0, 200));
        if (response.status < 500) spent = 0;
        fail(response.status === 429 ? 'LIMIT' : 'UNAVAILABLE');
      }
      const data = await response.json();
      if (b.action === 'start') {
        if (!text(data?.transport?.sdp, 60000)) fail('UNAVAILABLE');
        open = true;
        const name = sessionId.test(data.session?.id ?? '') ? data.session.id : null;
        // The server must be able to end what it opened. If its name cannot be kept, the conversation does not begin.
        let kept = false;
        try {
          kept = !!name && await db.beat(ctx, name) === 'reserved';
        } catch { /* not kept */ }
        if (!kept) {
          open = false;
          // Its name is in no book now, so nobody could end it later: try three times before giving up (review A3, C02).
          for (let i = 0; name && i < 3 && !await hangup(deps, name); i++) await new Promise((r) => setTimeout(r, 300 * (i + 1)));
          fail('UNAVAILABLE');
        }
        return { request_id: ctx.id, live: name, sdp: data.transport.sdp, seconds: Math.min(live.seconds, reserved.seconds ?? live.seconds) };
      }
      if (paper) {
        spent = cost(data);
        return { request_id: ctx.id, ...((b.action === 'read' ? understood : seen)(data) ?? fail('UNAVAILABLE')) };
      }
      const seconds = Math.min(dictation.seconds + 5, Math.max(b.seconds, Number(data?.usage?.seconds) || 0));
      spent = Math.min(kind.amount, Math.ceil(seconds * kind.minute / 60));
      return { request_id: ctx.id, text: String(data?.text ?? '').slice(0, 4000) };
    } finally {
      // A running conversation stays reserved until the page reports its end.
      if (!open) await db.settle(ctx, spent);
    }
  } finally {
    leave?.();
  }
}
function form(b) {
  const f = new FormData(), end = /mp4|m4a|aac/.test(b.file.type) ? 'mp4' : (b.file.type.match(/webm|ogg|mpeg|wav/)?.[0] ?? 'webm');
  f.set('file', b.file, 'diktat.' + (end === 'mpeg' ? 'mp3' : end));
  f.set('model', dictation.model);
  for (const code of new Set([b.lang, 'de', 'ar'])) f.append('languages[]', code);
  f.set('prompt', 'Car workshop in Germany. Vehicle faults, parts and trouble codes such as P0171. Arabic is Levantine dialect, with German part names.');
  return f;
}
// Asked by the database (migration 0037), signed with the key that both sides already share. It can only end conversations.
async function hangups(deps, b) {
  if (!text(b.p_body, 8000) || !/^[a-f0-9]{64}$/.test(b.p_mac ?? '') || !await deps.signed?.(b.p_body, b.p_mac)) fail('AUTH');
  const { op, ids, exp } = JSON.parse(b.p_body);
  if (op !== 'hangup' || !(exp > Date.now() / 1000) || !Array.isArray(ids) || ids.length > 20 || !ids.every((x) => sessionId.test(x))) fail('BAD_REQUEST');
  // The database reads which ones are proven to be over and settles only those.
  const proof = await Promise.all(ids.map((x) => hangup(deps, x)));
  return { ended: ids.filter((_, i) => proof[i]) };
}
const statuses = { BAD_REQUEST: 400, BODY_LIMIT: 413, AUTH: 401, DENIED: 403, CONFLICT: 409, DUPLICATE: 409, LIMIT: 429, PACKAGE_FULL: 429, PACKAGE_MINUTES: 429, PACKAGE_MISSING: 429, PACKAGE_EXPIRED: 429, DISABLED: 503, BUSY: 503, UNAVAILABLE: 503 };
export function handler(deps) {
  return async (request) => {
    const origin = request.headers.get('origin');
    const headers = {
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
      'Access-Control-Max-Age': '7200', // the question of the browser before each call is asked once, not every time
    };
    const reply = (code) => Response.json({ code }, { status: statuses[code], headers });
    if (origin && (!deps.origin || origin !== deps.origin || origin === 'null')) return reply('DENIED');
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply('BAD_REQUEST');
    const token = request.headers.get('authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1];
    if (!token) return reply('AUTH');
    const work = serve(deps, request, token);
    deps.defer?.(work.catch(() => {}));
    try {
      return Response.json(await work, { headers });
    } catch (e) {
      return reply(e instanceof Failure && Object.hasOwn(statuses, e.message) ? e.message : 'UNAVAILABLE');
    }
  };
}
