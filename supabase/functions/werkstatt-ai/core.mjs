import { instructions } from './provider.mjs';
// Server-only tariff, tenths of a micro-USD per token. No cached discount. The label still says mock because the
// ledger function pins it, the numbers are the provider's list prices (checked 22.12.2026).
const rates = new Map([['gpt-6-luna', [1, 5]], ['gpt-6.1-terra', [10, 50]], ['gpt-6.2-sol', [20, 100]]]);
const tariff = 'mock-2026-12-20-v1';
const maxInput = 8192, maxOutput = 1000, maxAnswer = 12000;
// With web search one answer may use up to three searches (10000 micro-USD each) and the pages they return. The
// ledger reserves this ceiling (migration 0032) and charges the real use.
const web = { tariff: 'web-2026-12-23-v1', amount: 150000, model: 'gpt-6.1-terra', calls: 3, output: 3000, search: 10000 };
const bytes = (s) => new TextEncoder().encode(s);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
class Failure extends Error {}
function fail(code) {
  throw new Failure(code);
}
function exact(obj, keys) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}
export function cost(model, input, output) {
  if (
    !rates.has(model) || !Number.isSafeInteger(input) || input < 1 || input > maxInput ||
    !Number.isSafeInteger(output) || output < 1 || output > maxOutput
  ) fail('UNAVAILABLE');
  const [i, o] = rates.get(model);
  return Math.ceil((i * input + o * output) / 10);
}
// Cache writes cost a quarter more than plain input. One live call always stays below the reserved two rounds.
function liveCost(model, usage) {
  return cost(model, Math.min(maxInput, Math.ceil(1.25 * usage?.input_tokens)), usage?.output_tokens);
}
// Real use of an answer with search, twice the price when it ran on the fast tier. Without readable numbers: null.
function webCost(model, response) {
  const { input_tokens: input, output_tokens: output } = response?.usage ?? {};
  if (!Number.isSafeInteger(input) || input < 1 || !Number.isSafeInteger(output) || output < 1) return null;
  const [i, o] = rates.get(model), fast = ['priority', 'fast'].includes(response.service_tier) ? 2 : 1;
  const searches = (response.output ?? []).filter((item) => item?.type === 'web_search_call').length;
  const total = Math.ceil(fast * (1.25 * i * input + o * output) / 10) + searches * web.search;
  return total <= web.amount ? total : null;
}
const langs = ['de', 'ar', 'en', 'tr', 'sr', 'ru', 'pl', 'es'];
const tool = {
  type: 'function',
  name: 'general_chat',
  strict: true,
  parameters: {
    type: 'object',
    properties: { language: { type: 'string', enum: langs } },
    required: ['language'],
    additionalProperties: false,
  },
};
const help = {
  de: 'Testmodus. Ich kann die Bedienung erklären. Kundendaten, Teile und Buchungen sind nicht verbunden.',
  ar: 'وضع تجريبي. يمكنني شرح طريقة الاستخدام. لا أتصل ببيانات العملاء أو القطع أو المعاملات المالية.',
  en: 'Test mode. I can explain how to use the program. Customer data, parts and bookings are not connected.',
};
const sample = {
  de: 'Mustertext · Guten Tag, wann passt Ihnen ein Werkstatttermin? Es wurde kein Termin gebucht.',
  ar: 'نص تجريبي · مرحباً، متى يناسبك موعد في الورشة؟ لم يُحجز أي موعد.',
  en: 'Sample text · Hello, when would a workshop appointment suit you? No appointment was booked.',
};
const words = {
  de: 'Sprachbeispiel · Werkstatt = ورشة · Ersatzteil = قطعة غيار',
  ar: 'مثال للترجمة · ورشة = Werkstatt · قطعة غيار = Ersatzteil',
  en: 'Language example · workshop = Werkstatt · spare part = Ersatzteil',
};
// Deterministic Responses-shaped simulation. No transport, API key or live branch.
function mock(body) {
  const last = body.input.at(-1);
  const output = last.type === 'function_call_output'
    ? { type: 'message', content: [{ type: 'output_text', text: JSON.parse(last.output).help }] }
    : {
      type: 'function_call',
      name: 'general_chat',
      call_id: 'local',
      arguments: JSON.stringify({ language: body.instructions }),
    };
  return {
    status: 'completed',
    output: [output],
    usage: {
      input_tokens: bytes(JSON.stringify(body)).length,
      output_tokens: bytes(JSON.stringify(output)).length,
    },
  };
}
async function fingerprint(key, ctx, message, lang, history) {
  const hmac = await crypto.subtle.importKey('raw', bytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const digest = await crypto.subtle.sign(
    'HMAC',
    hmac,
    bytes(JSON.stringify([ctx.company, ctx.user, ctx.id, message, lang, ...(history?.length ? [history] : [])])),
  );
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}
const personal =
  /[\p{Cc}\p{Cf}]|\S@\S|https?:|www\.|(?:\p{N}[ .()+/-]*){9}|[a-z0-9]{17}|\b(?:iban|password|passwort|bearer)\b|sk-/iu;
// Earlier turns come from the page and are never stored here. They get the same checks as a new question.
function turns(history) {
  return Array.isArray(history) && history.length <= 6 && history.every((t) =>
    exact(t, ['q', 'a']) && typeof t.q === 'string' && typeof t.a === 'string' && t.q.trim() && t.a.trim() &&
    bytes(t.q).length <= 4000 && bytes(t.a).length <= 6000 && !personal.test(t.q.normalize('NFKC'))
  );
}
function parse(b) {
  if (!b || typeof b.company_id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(b.company_id)) {
    fail('BAD_REQUEST');
  }
  if (exact(b, ['company_id', 'action']) && b.action === 'usage') return;
  if (typeof b.request_id !== 'string' || !uuid.test(b.request_id)) fail('BAD_REQUEST');
  if (exact(b, ['company_id', 'action', 'request_id']) && b.action === 'status') return;
  const { history, ...rest } = b;
  if (
    !exact(rest, ['company_id', 'request_id', 'message', 'lang']) || !langs.includes(b.lang) ||
    typeof b.message !== 'string' || !b.message.trim() || bytes(b.message).length > 4000 ||
    personal.test(b.message.normalize('NFKC')) || (Object.hasOwn(b, 'history') && !turns(history))
  ) fail('BAD_REQUEST');
}
async function chat(deps, b, token, signal) {
  signal.throwIfAborted();
  parse(b);

  // Bound Auth and the subsequent ledger calls with the same worker slot.
  const leave = deps.enter?.();
  if (leave === null) fail('BUSY');
  try {
    const user = await Promise.race([deps.verify(token, signal), aborted(signal)]);
    if (typeof user !== 'string' || !uuid.test(user)) fail('AUTH');
    signal.throwIfAborted();
    const db = deps.forUser ? deps.forUser(token, user) : deps.db;
    return await admitted({ ...deps, db }, b, user, signal);
  } finally {
    leave?.();
  }
}

async function admitted(deps, b, user, signal) {
  const { db, model, key } = deps, mode = deps.live ? 'live' : 'mock';
  const search = !!deps.live && deps.web === true && model === web.model;
  const ctx = { company: b.company_id, user, id: b.request_id?.toLowerCase() };
  const admission = await db.admit(user, ctx);
  if (admission === 'DISABLED') fail('DISABLED');
  if (admission !== true) fail('LIMIT');
  signal.throwIfAborted();
  async function access(lease) {
    signal.throwIfAborted();
    const result = await db.access(ctx, lease, signal);
    signal.throwIfAborted();
    if (result.code) fail(result.code);
    return result;
  }
  if (b.action) return { mode, request_id: ctx.id, ...await access() };
  const lease = {
    model,
    ...(search ? { tariff: web.tariff, amount: web.amount } : { tariff, amount: 2 * cost(model, maxInput, maxOutput) }),
    fingerprint: await fingerprint(key, ctx, b.message, b.lang, b.history),
  };
  signal.throwIfAborted();
  // A reservation may commit after the deadline. Enter the settling block
  // before any further abort check so it is released (0, no provider call)
  // instead of staying reserved and blocking the user and workshop limits.
  const reserved = await db.access(ctx, lease, signal);
  if (reserved.code) fail(reserved.code);
  if (reserved.state !== 'new') fail('UNAVAILABLE');
  let spent = 0, unknown = false, answer, sources;
  const evidence = [];
  try {
    signal.throwIfAborted();
    if (deps.live) {
      const body = question(model, b, search, deps.tier);
      unknown = true;
      const response = await Promise.race([deps.live(body, signal), aborted(signal)]);
      if (response?.refused) {
        unknown = false;
        fail('UNAVAILABLE');
      }
      spent = search ? webCost(model, response) : liveCost(model, response?.usage);
      // Unreadable or above the ceiling: the whole reservation stays charged.
      unknown = spent === null;
      if (search) ({ answer, sources } = cited(response));
      else answer = text(response);
    }
    const respond = deps.respond ?? mock;
    const input = [{ role: 'user', content: b.message }];
    for (let round = 0; !deps.live && round < 2; round++) {
      const body = {
        model,
        store: false,
        instructions: b.lang,
        input: [...input],
        tools: round ? [] : [tool],
        parallel_tool_calls: false,
        max_output_tokens: maxOutput,
      };
      if (bytes(JSON.stringify(body)).length > maxInput) fail('BAD_REQUEST');
      signal.throwIfAborted();
      unknown = true;
      const response = await Promise.race([respond(body, signal), aborted(signal)]);
      spent += cost(model, response?.usage?.input_tokens, response?.usage?.output_tokens);
      unknown = false;
      if (
        response.status !== 'completed' || !Array.isArray(response.output) || response.output.length !== 1
      ) fail('UNAVAILABLE');
      const item = response.output[0];
      if (item.type === 'message') {
        const part = item.content?.[0];
        if (
          !Array.isArray(item.content) || item.content.length !== 1 || part?.type !== 'output_text' ||
          typeof part.text !== 'string' || !part.text.trim() || bytes(part.text).length > maxOutput
        ) fail('UNAVAILABLE');
        answer = part.text;
        break;
      }
      if (
        round || !exact(item, ['type', 'name', 'call_id', 'arguments']) || item.type !== 'function_call' ||
        item.name !== tool.name || typeof item.call_id !== 'string' || !/^[\w-]{1,64}$/.test(item.call_id) ||
        typeof item.arguments !== 'string' || item.arguments.length > 100
      ) fail('DENIED');
      let args;
      try {
        args = JSON.parse(item.arguments);
      } catch {
        fail('DENIED');
      }
      if (
        !exact(args, ['language']) || args.language !== b.lang ||
        !/^\s*\{\s*"language"\s*:\s*"[a-z]{2}"\s*\}\s*$/.test(item.arguments)
      ) fail('DENIED');
      if ((await access()).state !== 'reserved') fail('DENIED');
      // The simulation has its fixed texts in three languages, the others get English.
      const text = help[args.language] ? args.language : 'en';
      const data = { help: help[text] };
      if (/termin|موعد|appointment|randevu/iu.test(b.message)) data.help = sample[text];
      else if (/übersetz|ترجم|translat/iu.test(b.message)) data.help = words[text];
      evidence.push({ tool: tool.name, source: 'mock' });
      input.push(item, { type: 'function_call_output', call_id: item.call_id, output: JSON.stringify(data) });
    }
  } finally {
    const state = await db.settle(ctx, unknown ? null : spent);
    if (state !== (unknown ? 'uncertain' : 'settled')) fail('UNAVAILABLE');
  }
  const { quota, state } = await access();
  if (state !== 'settled' || !answer) fail('UNAVAILABLE');
  return { mode, request_id: ctx.id, answer, evidence, quota, ...(sources?.length ? { sources } : {}) };
}
// One question with as many earlier turns as fit. Bytes are an upper bound for tokens.
function question(model, b, search, tier) {
  const past = [...(b.history ?? [])];
  while (true) {
    const body = {
      model,
      store: false,
      instructions: instructions(b.lang, search),
      input: [
        ...past.flatMap((t) => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]),
        { role: 'user', content: b.message },
      ],
      ...(search
        ? {
          tools: [{ type: 'web_search', search_context_size: 'low', user_location: { type: 'approximate', country: 'DE' } }],
          max_tool_calls: web.calls,
          reasoning: { effort: 'low' },
          max_output_tokens: web.output,
        }
        : { reasoning: { effort: 'none' }, max_output_tokens: maxOutput }),
      ...(search && tier ? { service_tier: tier } : {}),
    };
    // The margin covers the 1.25 cache rate and the provider's own message markers.
    if (bytes(JSON.stringify(body)).length <= maxInput * (search ? 1.5 : 0.75)) return body;
    if (!past.length) fail('BAD_REQUEST');
    past.shift();
  }
}
// The answer with its citations. Every cited place becomes a number, the page shows the links below the answer.
function cited(response) {
  const sources = [], seen = new Map();
  const output = (response?.output ?? []).map((item) => {
    if (item?.type !== 'message' || !Array.isArray(item.content)) return item;
    const content = item.content.map((part) => {
      if (part?.type !== 'output_text' || typeof part.text !== 'string') return part;
      let out = part.text;
      const marks = (part.annotations ?? []).filter((a) =>
        a?.type === 'url_citation' && /^https:\/\/[^\s"'<>]{4,1900}$/.test(a.url ?? '') &&
        Number.isSafeInteger(a.start_index) && Number.isSafeInteger(a.end_index) &&
        a.start_index >= 0 && a.start_index < a.end_index && a.end_index <= part.text.length
      ).sort((x, y) => x.start_index - y.start_index);
      const numbers = marks.map((a) => {
        const url = new URL(a.url);
        url.searchParams.delete('utm_source');
        if (!seen.has(url.href)) {
          seen.set(url.href, sources.length + 1);
          sources.push({ url: url.href, title: String(a.title || url.hostname).slice(0, 160) });
        }
        return seen.get(url.href);
      });
      let end = Infinity;
      for (let i = marks.length - 1; i >= 0; i--) {
        if (marks[i].end_index > end) continue;
        out = out.slice(0, marks[i].start_index) + '[' + numbers[i] + ']' + out.slice(marks[i].end_index);
        end = marks[i].start_index;
      }
      return { ...part, text: out };
    });
    return { ...item, content };
  });
  return { answer: text({ ...response, output }), sources: sources.slice(0, 20) };
}
// An answer cut at the length limit is still shown, with a mark. It was paid for.
function text(response) {
  const cut = response.status === 'incomplete' && response.incomplete_details?.reason === 'max_output_tokens';
  if ((response.status !== 'completed' && !cut) || !Array.isArray(response.output)) fail('UNAVAILABLE');
  const parts = response.output.filter((item) => item?.type === 'message').flatMap((item) => item.content ?? []);
  const out = parts.map((part) =>
    part?.type === 'output_text' ? part.text : part?.type === 'refusal' ? part.refusal : ''
  ).join('').trim();
  if (!out || bytes(out).length > maxAnswer) fail('UNAVAILABLE');
  return cut ? out + ' …' : out;
}
function aborted(signal) {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}
async function read(request, signal) {
  signal.throwIfAborted();
  const reader = request.body?.getReader();
  if (!reader) fail('BAD_REQUEST');
  // cancel resolves pending reads even if the underlying source never
  // resolves its own cancellation promise. Never wait for that promise.
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const data = new Uint8Array(12000);
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (size + value.length > data.length) fail('BODY_LIMIT');
      data.set(value, size);
      size += value.length;
    }
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, size)));
    } catch {
      fail('BAD_REQUEST');
    }
  } catch (e) {
    if (!signal.aborted) cancel();
    throw e;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
const statuses = new Map(
  Object.entries({
    BAD_REQUEST: 400,
    BODY_LIMIT: 413,
    AUTH: 401,
    DENIED: 403,
    CONFLICT: 409,
    DUPLICATE: 409,
    LIMIT: 429,
    PACKAGE_FULL: 429,
    PACKAGE_MISSING: 429,
    PACKAGE_EXPIRED: 429,
    DISABLED: 503,
    BUSY: 503,
    UNAVAILABLE: 503,
  }),
);
export function handler(deps) {
  return async (request) => {
    const origin = request.headers.get('origin');
    const headers = {
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    };
    const reply = (code, status) => Response.json({ code }, { status, headers });
    if (origin && (!deps.origin || origin !== deps.origin || origin === 'null')) return reply('DENIED', 403);
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply('METHOD', 405);
    if (deps.enabled !== true || !rates.has(deps.model) || !deps.key || deps.key.length < 32) {
      return reply('DISABLED', 503);
    }
    const token = request.headers.get('authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1];
    if (!token) return reply('AUTH', 401);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) {
      return reply('BAD_REQUEST', 400);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.timeout ?? 100000);
    try {
      const signal = AbortSignal.any([controller.signal, request.signal]);
      const work = read(request, signal).then((b) => chat(deps, b, token, signal));
      // A timeout answers at once, the settlement of the ledger still has to finish. Without this the platform
      // may stop the worker first and the reservation stays open (seen in the first live test, 23.12.2026).
      deps.defer?.(work.catch(() => {}));
      const result = await Promise.race([work, aborted(signal)]);
      return Response.json(result, { headers });
    } catch (e) {
      const code = e instanceof Failure && statuses.has(e.message) ? e.message : 'UNAVAILABLE';
      if (code === 'BUSY') headers['Retry-After'] = '2';
      return reply(code, statuses.get(code));
    } finally {
      clearTimeout(timer);
    }
  };
}
