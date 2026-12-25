// A card that waits in a voice conversation (owner 25.12.2026 21:51): Maxi asks aloud, the spoken yes confirms it.
// The real page, a conversation whose two ends are held by this test, synthetic rows, no network.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium' });
  try {
    for (const [lang, width] of [['de', 1200], ['ar', 390]]) {
      const page = await browser.newPage({ viewport: { width, height: 800 }, serviceWorkers: 'block', hasTouch: width < 500 });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      // Runners of the test service are slow at times: three rounds of steps took more than six seconds there.
      page.setDefaultTimeout(20000);
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
        return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      });
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function' && globalThis.WP?.MaxiControl);
      await page.evaluate((lang) => {
        globalThis.script = [];
        // The conversation: this test speaks for the user and for the assistant.
        globalThis.told = [];
        WP.MaxiLive = { supported: () => true, create: (o) => (globalThis.call = o, { start() {}, stop() {}, active: () => true, id: () => null, used: () => 0, lookups: () => 0, tell: (t) => told.push(t), mute() {}, hold() {}, press() {}, close() {} }) };
        globalThis.asked = [];
        // Every table call of the cloud sync answers with nothing.
        const nothing = () => new Proxy(() => {}, { get: (_, k) => k === 'then' ? (ok) => ok({ data: null, error: null }) : () => nothing() });
        // The history table: a list in memory with the few calls that the page makes.
        globalThis.history_ = [];
        const table = () => {
          let list = [...globalThis.history_].reverse(), one = false;
          const q = {
            insert(row) {
              globalThis.history_.push({ id: 'h' + globalThis.history_.length, at: new Date(Date.now() - 36e5).toISOString(), user_id: 'u1', user_name: 'Test', sources: [], has_photo: !!row.photo, ...row });
              return Promise.resolve({ error: null });
            },
            select: () => q,
            eq(k, v) {
              list = list.filter((x) => x[k] === v);
              return q;
            },
            order: () => q,
            or(text) {
              const w = text.match(/ilike\.\*([^*]+)\*/)[1];
              list = list.filter((x) => (x.question + x.answer).includes(w));
              return q;
            },
            range(a, b) {
              list = list.slice(a, b + 1);
              return q;
            },
            maybeSingle() {
              one = true;
              return q;
            },
            then: (ok) => ok({ data: one ? list[0] : list, error: null }),
          };
          return q;
        };
        const stub = {
          from: (name) => name === 'maxi_log' ? table() : nothing(),
          rpc: (name) => name === 'maxi_log_counts' ? Promise.resolve({ data: [{ user_id: 'u2', user_name: 'Ali', entries: 4 }] }) : nothing(),
          channel: nothing,
          storage: { from: nothing },
          auth: {
            getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' }, access_token: 'synthetic' } } }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
          },
          functions: {
            invoke(name, { body }) {
              if (name === 'werkstatt-ai') return Promise.resolve({ data: { request_id: body.request_id, mode: 'live', quota: { used: 1, limit: 10, percent: 10 }, state: 'missing' } });
              const b = body instanceof FormData ? Object.fromEntries(body) : body;
              if (b.action === 'read') { globalThis.asked.push(b); return Promise.resolve({ data: { kind: 'other', answer: '', vehicle: {}, extra: [], tables: [], records: [], ...globalThis.script.shift() } }); }
              globalThis.asked.push(b);
              return Promise.resolve({ data: { commands: [], steps: [], more: false, sources: [], answer: '', ...globalThis.script.shift() } });
            },
          },
        };
        globalThis.supabaseClient = stub;
        WP.features.werkstattAI = true;
        WP.Features.aiAllowed = () => true;
        const company = db.companies[0];
        Object.assign(db.settings, { uiLang: lang, maxiPractice: false });
        const at = { companyId: company.id };
        db.customers.push({ id: 'c1', ...at, name: 'Max Muster', phone: '0160 1112223', email: 'max@example.org', address: 'Weg 1, 20095 Hamburg' }, { id: 'c2', ...at, name: 'Erika Beispiel', phone: '0170 5556667' });
        db.vehicles.push({ id: 'v1', ...at, customerId: 'c1', plate: 'HH-AB 123', make: 'VW', model: 'Golf', vin: 'WVWZZZ1KZ6W000001' });
        db.expenses.push({ id: 'x1', ...at, date: '2026-12-01', note: 'Miete Halle', amount: 500, category: 'Miete' });
        session = { authId: 'u1', user: { id: 'u1', name: 'Test', email: 't@example.org', role: 'developer' }, company, page: 'dashboard' };
        render(true);
      }, lang);
      await page.evaluate(() => goPage('werkstattai'));
      await page.waitForFunction(() => document.querySelector('.wai')?.textContent.includes('OpenAI') && globalThis.call);
      const L = await page.evaluate(() => ({ save: t('save'), phone: t('phone'), confirm: WP.MaxiText[db.settings.uiLang].confirm }));
      const command = (text) => page.evaluate((text) => Promise.race([call.onCommand(text), new Promise((r) => setTimeout(() => r('SILENT'), 4000))]), text);
      const says = (text) => page.evaluate((text) => call.onText('user', text), text);
      const phone = () => page.evaluate(() => db.customers.find((c) => c.id === 'c1').phone);
      const cards = page.locator('.wai-confirm button.btn.primary');
      // Maxi changes a phone number and wants to save. It does not fall silent: the answer comes at once and tells it to ask.
      await page.evaluate(() => editCustomer('c1'));
      await page.evaluate((L) => script.push({ steps: [{ do: 'fill', target: L.phone, row: '', value: '0999' }, { do: 'press', target: L.save, row: '', value: '' }] }), L);
      let out = await command('Bedienen: Telefon von Max Muster auf 0999 ändern');
      assert.match(out, /^WAITING: /);
      assert.match(out, /Bestätigen/);
      assert.equal(await cards.count(), 1);
      assert.equal(await phone(), '0160 1112223', 'nothing is saved yet');
      // The assistant cannot say yes for the user: without a word of the user after the card nothing happens.
      assert.match(await command('Bestätigen'), /^NOT DONE: the user has not answered/);
      assert.equal(await phone(), '0160 1112223');
      await page.waitForTimeout(30);
      await says(lang === 'ar' ? 'احفظ' : 'ja, speichern');
      out = await command('Bestätigen');
      assert.match(out, /the card was confirmed/);
      assert.equal(await phone(), '0999');
      assert.equal(await cards.count(), 0);
      // "No" cancels, nothing changes.
      await page.evaluate(() => editCustomer('c1'));
      await page.evaluate((L) => script.push({ steps: [{ do: 'fill', target: L.phone, row: '', value: '0111' }, { do: 'press', target: L.save, row: '', value: '' }] }), L);
      assert.match(await command('Bedienen: Telefon auf 0111'), /^WAITING: /);
      await says('nein');
      assert.match(await command('Abbrechen'), /^Cancelled/);
      assert.deepEqual([await phone(), await cards.count()], ['0999', 0]);
      // A tap by hand while Maxi waits: Maxi is told, so that it answers.
      await page.evaluate((L) => { told.length = 0; script.push({ steps: [{ do: 'press', target: L.save, row: '', value: '' }] }); }, L);
      assert.match(await command('Bedienen: speichern'), /^WAITING: /);
      await page.evaluate(() => [...document.querySelectorAll('.wai-confirm button.btn.primary')].at(-1).click());
      await page.waitForFunction(() => told.some((x) => /tapped the card/.test(x) && /confirmed/.test(x)));
      assert.equal(await phone(), '0111');
      // Deleting needs the tap of the user, the voice is not enough. Maxi says so instead of waiting silently.
      await page.evaluate(() => { closeModal(); script.push({ steps: [{ do: 'page', target: 'customers', row: '', value: '' }], more: true }); });
      const del = lang === 'ar' ? 'حذف' : 'Löschen';
      await page.evaluate((del) => script.push({ steps: [{ do: 'press', target: del, row: 'Erika', value: '' }] }), del);
      out = await command('Bedienen: Erika Beispiel löschen');
      assert.match(out, /^NOT DONE YET: /);
      await says('ja');
      assert.match(await command('Bestätigen'), /^NOT DONE: this deletes/);
      assert.equal(await page.evaluate(() => db.customers.some((c) => c.id === 'c2')), true);
      assert.match(await command('Abbrechen'), /^Cancelled/);
      // A card of a command (new customer): the same spoken yes.
      out = await command('Neuer Kunde: Karl Probe, Tel. 0170 5556');
      assert.match(out, /run the command "Bestätigen"/);
      await page.waitForTimeout(30);
      await says('ja');
      await command('Bestätigen');
      assert.equal(await page.evaluate(() => db.customers.some((c) => c.name === 'Karl Probe')), true);
      assert.match(await command('Bestätigen'), /^No card is waiting/);
      // A question about a file of a vehicle: fetched and read here, every part, nothing opens on the screen.
      await page.evaluate(() => {
        const v = db.vehicles.find((x) => x.id === 'v1');
        v.factoryData = { source: 'datei', files: [{ ref: 'storage:de/fahrzeuge/1-abc-blatt.txt', name: 'blatt.txt', type: 'text/plain' }] };
        save();
        globalThis.receiptFile = () => Promise.resolve(new Blob(['Seite 1\n' + 'x'.repeat(23000) + '\nSeite 5: 1LJ Scheibenbremsen vorn'], { type: 'text/plain' }));
        globalThis.viewReceipt = () => { globalThis.opened = true; };
        asked.length = 0;
        script.push({ kind: 'other', answer: 'nichts' }, { kind: 'other', answer: '1LJ Scheibenbremsen vorn' });
      });
      out = await page.evaluate(() => call.onCommand('Datei fragen HH-AB 123: Welche Bremsencodes stehen in der Datei?'));
      assert.match(out, /nothing was opened/);
      assert.match(out, /1LJ Scheibenbremsen vorn/);
      assert.deepEqual(await page.evaluate(() => [asked.length, asked[0].action, asked[1].doc.includes('Seite 5'), globalThis.opened]), [2, 'read', true, undefined]);
      assert.deepEqual(errors, []);
      console.log('ja ' + lang + ' ' + width + ': OK');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
