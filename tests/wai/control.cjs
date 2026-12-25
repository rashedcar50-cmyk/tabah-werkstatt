// Maxi operates the real program: all files of the app, synthetic rows, no network. The model is replaced by a script.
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
      const page = await browser.newPage({ viewport: { width, height: 800 }, serviceWorkers: 'block' });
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
              const b = Object.fromEntries(body);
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
      if (process.env.DUMP) {
        for (const p of await page.evaluate(() => WP.MaxiControl.pages().map(([k]) => k))) {
          await page.evaluate((p) => goPage(p), p);
          await page.waitForTimeout(150);
          console.log('\n#### ' + p + '\n' + (await page.evaluate(() => WP.MaxiControl.screen())).split('\n').slice(2).join('\n').slice(0, 1800));
        }
        console.log(errors);
        continue;
      }
      const word = lang === 'ar'
        ? { open: 'افتح زبون ماكس وغيّر رقمه', edit: 'تعديل', phone: 'الهاتف', save: 'حفظ', del: 'حذف', add: 'عميل جديد' }
        : { open: 'Ändere die Telefonnummer von Max Muster', edit: 'Bearbeiten', phone: 'Telefon', save: 'Speichern', del: 'Löschen', add: 'Neuer Kunde' };
      const step = (what, target, row = '', value = '') => ({ do: what, target, row, value });
      const say = async (text, ...script) => {
        await page.evaluate((s) => { globalThis.script = s; globalThis.asked = []; }, script);
        await page.locator('.wai textarea').fill(text);
        await page.locator('.wai textarea').press('Enter');
      };
      const cards = page.locator('.wai-confirm button.primary'), last = () => page.locator('.wai-log .wai-a').last().innerText();
      const idle = () => page.waitForFunction(() => !document.querySelector('.wai footer button')?.disabled && document.querySelector('.wai').dataset.state === 'idle');
      await page.evaluate(() => goPage('werkstattai'));
      await page.waitForFunction(() => document.querySelector('.wai small')?.textContent.includes('OpenAI') || document.querySelector('.wai')?.textContent.includes('OpenAI'));
      // Open, change, save: Maxi stays beside the page, one tap before saving.
      await say(word.open, { steps: [step('page', 'customers')], more: true }, { steps: [step('press', word.edit, 'Max Muster')], more: true },
        { steps: [step('fill', word.phone, '', '0151 7778889'), step('press', word.save)], more: false, answer: 'Fertig.' });
      await cards.waitFor();
      assert.equal(await page.evaluate(() => db.customers.find((c) => c.id === 'c1').phone), '0160 1112223', 'nothing is saved before the tap');
      assert.equal(await page.locator('.maxi-dock .wai').count(), 1);
      await cards.click();
      await idle();
      assert.equal(await page.evaluate(() => db.customers.find((c) => c.id === 'c1').phone), '0151 7778889');
      assert.equal(await last(), 'Fertig.');
      const sent = await page.evaluate(() => asked);
      assert.equal(sent.length, 3);
      // Owner 24.12.2026: Maxi reads what the user reads on the open page, in every workshop: the list with its
      // records and the values of an open form. Maxi's own panel is not part of it.
      assert.ok(/Inhalt der Seite:[^]*Max Muster/.test(sent[1].screen) && /Inhalt der Seite:[^]*Erika Beispiel/.test(sent[1].screen), 'the list is readable: ' + sent[1].screen.slice(-400));
      assert.ok(sent[2].screen.includes('"' + word.phone + '": ausgefüllt: 0160 1112223') && sent[1].done.includes('page customers -> ok'), sent[2].screen);
      assert.ok(!sent.some((b) => /OpenAI/.test(b.screen.split('Inhalt der Seite:')[1] || '')), 'the panel of Maxi is not read back');
      // Deleting: the user says no, nothing happens and Maxi stops.
      await say(word.open, { steps: [step('press', word.del, 'Erika Beispiel')], more: true }, { answer: 'x' });
      await cards.waitFor();
      await page.locator('.wai-confirm button').last().click();
      await idle();
      assert.deepEqual(await page.evaluate(() => [db.customers.length, asked.length]), [2, 1]);
      // Two lines fit, unknown buttons, closed pages and secrets: refused, and the model hears why. Settings are operated like every page (owner 25.12.2026).
      await say(word.open, { steps: [step('press', word.edit)], more: true }, { steps: [step('page', 'studio')], more: true }, { steps: [step('press', 'API-Schlüssel anzeigen')], more: true },
        { steps: [step('press', 'gibt es nicht')], more: true }, { steps: [step('page', 'settings')], more: true }, { steps: [step('fill', 'IBAN', '', 'x')], more: true }, { answer: 'Das geht nicht.' });
      // The settings are operated like every page (owner 25.12.2026), but what is typed there counts at once: a card asks.
      const iban = page.locator('.wai-confirm', { hasText: 'IBAN' }).last();
      await iban.locator('button').nth(1).click();
      await idle();
      assert.equal(await page.evaluate(() => asked.length), 6);
      const done = await page.evaluate(() => asked[5].done.split('\n'));
      for (const [i, why] of [/2 lines/, /not available/, /not allowed/, /not on the screen/, /page settings -> ok/].entries()) assert.match(done[i], why);
      assert.ok(!JSON.stringify(await page.evaluate(() => workshop())).includes('"iban":"x"'));
      // Practice mode stops before the button. A form opens without a question.
      await page.evaluate(() => { db.settings.maxiPractice = true; });
      const count = await page.locator('.wai-confirm').count();
      await say(word.open, { steps: [step('page', 'customers'), step('press', word.add)], more: true }, { steps: [step('press', word.save)], more: true });
      await idle();
      assert.ok(await page.locator('#modalRoot .modal').isVisible());
      assert.deepEqual([await page.locator('.wai-confirm').count(), await page.evaluate(() => db.customers.length)], [count, 2]);
      await page.evaluate(() => { db.settings.maxiPractice = false; closeModal(); });
      // Stop ends a running wish. The small Maxi covers no more than the lower part and goes back to its page.
      await say(word.open, ...Array(9).fill({ steps: [step('page', 'expenses')], more: true }));
      await page.waitForFunction(() => asked.length > 1);
      await page.locator('.maxi-dock footer button').filter({ hasText: /Stop|Abbrechen|Anhalten|إيقاف|وقف/ }).click();
      await idle();
      assert.ok(await page.evaluate(() => asked.length) < 9);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + lang + '.png' });
      // The small window is moved by its bar, folded to a strip and opened again, and stays above a window of the
      // program (owner 25.12.2026).
      const bar = page.locator('.maxi-dock .wai-dockbar strong'), from = await page.locator('.maxi-dock').boundingBox(), grab = await bar.boundingBox();
      await page.mouse.move(grab.x + 20, grab.y + 8);
      await page.mouse.down();
      await page.mouse.move(grab.x + 20 - 60, grab.y + 8 - 150, { steps: 4 });
      await page.mouse.up();
      const moved = await page.locator('.maxi-dock').boundingBox();
      assert.ok(Math.abs(moved.y - (from.y - 150)) < 3 && moved.x >= 0 && moved.x + moved.width <= width, JSON.stringify([from, moved]));
      // The practice switch is in the bar of the small window too and shows the mode (owner 25.12.2026).
      const mode = page.locator('.maxi-dock .wai-dockbar button').first(), was = await mode.innerText();
      await mode.click();
      assert.notEqual(await mode.innerText(), was);
      await mode.click();
      assert.equal(await mode.innerText(), was);
      await page.locator('.wai-dockbar button').nth(1).click();
      const strip = await page.locator('.maxi-dock').boundingBox();
      assert.ok(strip.height < 80 && strip.width < 260 && await page.locator('.maxi-dock .wai-dockbar').isVisible() && !await page.locator('.maxi-dock textarea').isVisible(), JSON.stringify(strip));
      await page.evaluate(() => invoiceDesigner('invoice'));
      const top = await page.evaluate(() => { const r = document.querySelector('.maxi-dock .wai-dockbar button').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.maxi-dock') ? 'dock' : 'hidden'; });
      assert.equal(top, 'dock', 'the strip stays above an open window');
      // With a window open the third button makes Maxi larger instead of opening its page behind the window.
      await page.locator('.wai-dockbar button').nth(2).click();
      assert.ok(await page.locator('.maxi-dock.maxi-tall textarea').isVisible() && await page.locator('#modalRoot .modal').isVisible());
      await page.locator('.wai-dockbar button').nth(2).click();
      await page.evaluate(() => { document.querySelector('#modalRoot #invRows').innerHTML = ''; closeModal(); delete WP.maxiDockAt; const d = document.querySelector('.maxi-dock'); d.removeAttribute('style'); });
      // The large picture was open before: its room does not push the small form out of the screen.
      await page.evaluate(() => document.querySelector('.maxi-dock .wai').classList.add('wai-open'));
      const box = await page.locator('.maxi-dock').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y > 250, JSON.stringify(box));
      await page.locator('.wai-dockbar button').nth(2).click();
      await page.waitForFunction(() => document.querySelector('#content > .wai') && !document.querySelector('.maxi-dock'));
      assert.ok((await page.locator('.wai-log').innerText()).includes(word.open), 'the conversation is still there');
      // History: own entries with question, answer, sources, photo only after a tap. Of the staff the owner sees how
      // often they used Maxi, no list to choose a person from (owner 24.12.2026).
      await page.evaluate(() => {
        const row = { company_id: session.company.id, at: '2026-12-22T08:00:00Z', user_id: 'u2', user_name: 'Ali', channel: 'photo', question: 'P0171 suchen', answer: '<b>Falschluft</b>', has_photo: true };
        globalThis.history_.push({ id: 'p1', ...row, photo: 'data:image/jpeg;base64,/9j/4AAQ', sources: [{ url: 'https://forum.example/a', title: 'Forum' }, { url: 'javascript:1', title: 'x' }] });
      });
      const written = await page.evaluate(() => globalThis.history_.filter((x) => x.user_id === 'u1').map((x) => [x.channel, x.question, x.answer]));
      assert.ok(written.some((x) => x.join('|') === ['work', word.open, 'Fertig.'].join('|')), JSON.stringify(written));
      const toggle = page.locator('.wai-mode button').nth(2), lines = page.locator('.wai-logrow'), photoRow = page.locator('.wai-logrow', { hasText: 'P0171 suchen' });
      await toggle.click();
      await lines.first().waitFor();
      // The stand-in table has no row security: that part is tested against the real database (tests/wai/db.mjs).
      assert.equal(await lines.count(), written.length + 1);
      assert.equal(await page.locator('.wai-plans select').count(), 0, 'no list of persons');
      assert.ok((await page.locator('.wai-plans small').allInnerTexts()).some((t) => /^Ali: 4 /.test(t)), 'how often, not what');
      assert.equal(await page.locator('.wai-logpic').count(), 0);
      await photoRow.click();
      await page.locator('.wai-logpic').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.wai-logbody .wai-a').innerText(), '<b>Falschluft</b>');
      await page.locator('.wai-logbody .wai-src').click();
      assert.deepEqual(await page.locator('.wai-logbody a').evaluateAll((l) => l.map((a) => a.href)), ['https://forum.example/a']);
      await toggle.click();
      assert.equal(await lines.first().isVisible(), false);
      // Memory: the content of a photo, offers for a car known only from it, and earlier conversations after a restart.
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, shop = [];
      let several = false;
      await page.route('https://teiltool-fahrzeugsuche.onrender.com/**', (r) => {
        const url = new URL(r.request().url());
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
        shop.push(url.pathname + url.search);
        const hub = (productId, brand, articleNo) => ({ productId, brand, articleNo, name: 'Radlagersatz', side: ['Vorderachse'], criteria: [{ name: 'Innendurchmesser', value: '38 mm' }] });
        const fuel = (productId, articleNo, kind) => ({ productId, brand: 'BOSCH', articleNo, name: 'Kraftstofffilter', side: [], criteria: [{ name: 'Höhe', value: '100 mm' }], fit: [{ name: 'Filterausführung', value: kind }] });
        const body = {
          '/fz/kba': { vehicles: several ? [{ vehicleId: 7, make: 'MB', model: 'Sprinter (B906)', engine: '314 CDI' }, { vehicleId: 8, make: 'MB', model: 'Sprinter (B910)', engine: '214 CDI' }] : [{ vehicleId: 5, kw: 49 }] },
          '/fz/search': { totalPages: 1, matches: /Kraftstoff/i.test(url.search) ? [fuel('1000003', 'F 026 402 838', 'ohne Wasserabscheider'), fuel('1000004', 'F 026 402 840', 'mit Wasserabscheider')]
            : [hub('1000001', 'MEYLE', '37-14 650 0002'), hub('1000002', 'MAXGEAR', '33-0538')] },
          '/wp/katalog/verfuegbarkeit': { artikel: [['1000001', '15.53'], ['1000002', '7.97'], ['1000003', '25.62'], ['1000004', '40.33']].map(([produkt, netto]) => ({ produkt, variante: '5' + produkt, paar: false, preis: { netto, brutto: '19' }, verfuegbar: { stufen: [{ tage: 1, menge: 10 }] } })) },
        }[url.pathname];
        return r.fulfill({ status: body ? 200 : 404, headers: cors, contentType: 'application/json', body: JSON.stringify(body || {}) });
      });
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
      await page.locator('.wai input[capture]').setInputFiles({ name: 'schein.png', mimeType: 'image/png', buffer: png });
      await say(lang === 'ar' ? 'شو هالسيارة؟' : 'Welches Auto ist das?', { answer: 'Hyundai Getz.', facts: 'HSN 8252, TSN 472, Kennzeichen RZ-TT 1' });
      await page.waitForFunction(() => asked.length === 1);
      await idle();
      await page.locator('.wai-sheet').click();
      await say(lang === 'ar' ? 'كم سعر رومان الدولاب إلها؟' : 'Was kosten die Radlager dafür?', { answer: 'Hier sind sie.', commands: ['Ich brauche Radlagersatz vorne rechts und links für HSN 8252 TSN 472 Hyundai Getz 49 kW'] }, { answer: 'MAXGEAR ist am günstigsten.' });
      await page.waitForFunction(() => document.querySelectorAll('.wai-part').length === 2);
      await idle();
      assert.ok((await page.evaluate(() => asked[0].memory)).includes('HSN 8252, TSN 472, Kennzeichen RZ-TT 1'), 'the photo is remembered');
      assert.deepEqual(shop.slice(0, 2), ['/fz/kba?hsn=8252&tsn=472', '/fz/search?vehicle=5&q=radlagersatz&page=1']);
      assert.match(await page.locator('.wai-part').first().innerText(), /MAXGEAR 33-0538[^]*38 mm[^]*2/);
      // Maxi sees the offers and speaks about them. The command itself is not shown as if the user had said it.
      assert.match(await page.evaluate(() => asked[1].done), /Offers on the screen[^]*MAXGEAR 33-0538[^]*7,97/);
      assert.equal(await last(), 'MAXGEAR ist am günstigsten.');
      assert.ok(!(await page.locator('.wai-log').innerText()).includes('Ich brauche'));
      await say(lang === 'ar' ? 'شو الفرق بيناتهم؟' : 'Was ist der Unterschied?', { answer: 'Meyle.', commands: ['Bestellen: MEYLE 37-14 650 0002'] });
      await page.waitForFunction(() => asked.length === 1);
      await idle();
      assert.match(await page.evaluate(() => asked[0].memory), /MAXGEAR 33-0538[^]*MEYLE 37-14 650 0002/);
      assert.match(await page.locator('.wai-confirm').last().innerText(), /MEYLE[^]*31,06/, 'a card, two pieces, nothing ordered');
      assert.equal(shop.filter((x) => x.includes('bestellen')).length, 0);
      const kept = await page.evaluate(() => [asked[0].memory.includes('Max Muster'), globalThis.history_.at(-1).answer]);
      assert.match(kept[1], /Meyle\.[^]*31,06/);
      // Several cars for one number: the user says which one, the offers follow for exactly that car.
      several = true;
      await say(lang === 'ar' ? 'بدي رومان لنفس السيارة' : 'Radlager nochmal', { answer: 'Welches Auto?', commands: ['Ich brauche Radlagersatz für HSN 8252 TSN 472 Hyundai Getz'] });
      await page.locator('.wai-log button', { hasText: '314 CDI' }).waitFor();
      await idle();
      const seenBefore = shop.length;
      await page.locator('.wai textarea').fill(lang === 'ar' ? 'اختار B906' : 'Nimm den B906');
      await page.locator('.wai footer button').first().click();
      await page.waitForFunction((n) => document.querySelectorAll('.wai-part').length === n, 4);
      assert.equal(shop[seenBefore], '/fz/search?vehicle=7&q=radlagersatz&page=1', 'the chosen car, no second question');
      several = false;
      await page.evaluate(() => goPage('dashboard'));
      await page.evaluate(() => goPage('werkstattai'));
      await page.waitForFunction(() => document.querySelector('#content > .wai')?.textContent.includes('OpenAI'));
      assert.equal(await page.locator('.wai-part').count(), 0, 'a new conversation');
      await page.locator('.wai-earlier').first().waitFor();
      // A long conversation opens at its end. Scrolled up, an arrow leads back to the message box.
      const field = page.locator('.wai textarea'), arrow = page.locator('.wai-down'), inView = () => page.waitForFunction(() => {
        const r = document.querySelector('.wai textarea').getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight;
      });
      await page.evaluate(() => {
        const tall = document.createElement('div');
        tall.id = 'tall';
        tall.style.height = '2500px';
        document.querySelector('.wai-log').append(tall);
      });
      await inView();
      assert.equal(await arrow.isVisible(), false);
      await page.evaluate(() => scrollTo(0, 0));
      await arrow.waitFor();
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + lang + '.png' });
      await page.evaluate(() => { document.getElementById('tall').style.height = '2600px'; });
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => scrollY), 0, 'whoever reads above is left there');
      await arrow.click();
      await inView();
      await arrow.waitFor({ state: 'hidden' });
      await page.evaluate(() => document.getElementById('tall').remove());
      assert.ok(await field.isVisible());
      assert.match(await page.locator('.wai-log').innerText(), /Meyle\./, 'the earlier conversation stands above');
      await say(lang === 'ar' ? 'شو كان رقم المفتاح لهديك السيارة؟' : 'Wie war die Schlüsselnummer?', { answer: '8252 472' });
      await page.waitForFunction(() => asked.length === 1);
      await idle();
      assert.match(await page.evaluate(() => asked[0].memory), /HSN 8252, TSN 472[^]*MEYLE 37-14 650 0002/);
      // The photo of an earlier conversation is looked at again, and "the same car" is left to the assistant.
      await say(lang === 'ar' ? 'شو مكتوب بورقتها؟' : 'Was steht auf dem Foto?', { answer: 'Getz' });
      await page.waitForFunction(() => asked.length === 1);
      await idle();
      assert.equal(await page.evaluate(() => asked[0].file?.type), 'image/jpeg');
      await say(lang === 'ar' ? 'بدي فرامل أمامية لنفس السيارة' : 'Ich brauche Bremsen vorne', { answer: 'Moment.' });
      await page.waitForFunction(() => asked.length === 1);
      await idle();
      assert.deepEqual(await page.evaluate(async () => [(await WP.MaxiLog.find(session.company.id, 'u1', 'Kennzeichen')).length > 0, (await WP.MaxiLog.photo(session.company.id, 'u1'))?.type]), [true, 'image/jpeg']);
      // A new customer can be corrected on the card, and is opened for editing afterwards. Enter sends nothing.
      await say(lang === 'ar' ? 'ضيف هالزبون' : 'Leg den Kunden an', { answer: 'Bitte prüfen.', commands: ['Neuer Kunde: Karl Kart, Adresse Weg 2, 20095 Hamburg'] });
      const newCard = page.locator('.wai-confirm').last();
      await newCard.locator('input').first().waitFor();
      await idle();
      await newCard.locator('input').nth(0).fill('Karl Karte');
      await newCard.locator('input').nth(1).fill('0170 123');
      await newCard.locator('input').nth(1).press('Enter');
      assert.equal(await page.evaluate(() => asked.length), 1);
      await newCard.locator('button').first().click();
      assert.deepEqual(await page.evaluate(() => (({ name, phone, address }) => [name, phone, address])(db.customers.at(-1))), ['Karl Karte', '0170 123', 'Weg 2, 20095 Hamburg']);
      await page.locator('.wai-log button', { hasText: '✏️' }).last().click();
      await page.locator('#modalRoot .modal').waitFor();
      assert.ok((await page.locator('#modalRoot input').evaluateAll((l) => l.map((i) => i.value))).includes('0170 123'));
      await page.evaluate(() => closeModal());
      // Customer and vehicle saved together: one row for the customer (it was two on 23.12.2026).
      assert.deepEqual(await page.evaluate(async () => {
        const keep = supabaseClient.from, seen = [];
        supabaseClient.from = (name) => {
          let kind = 'read';
          const q = new Proxy({}, { get: (_, k) => k === 'then'
            ? (ok) => setTimeout(() => ok({ data: kind === 'insert' ? { id: 900 + seen.filter((x) => x === 'customers insert').length } : [], error: null }), 40)
            : (...a) => {
              if (k === 'insert' || k === 'update') seen.push(name + ' ' + (kind = k) + (name === 'vehicles' ? ' ' + a[0].customer_id : ''));
              return q;
            } });
          return q;
        };
        await WP.ScheinWizard.executeSave({ form: { owner_name: 'Doppel', license_plate: 'RZ-D 1', vin: 'WVWZZZ1KZ6W000009' }, vehicleDecision: { mode: 'new' }, customerDecision: { mode: 'new' } });
        await new Promise((r) => setTimeout(r, 500));
        supabaseClient.from = keep;
        return seen.filter((x) => /^(customers|vehicles) insert/.test(x));
      }), ['customers insert', 'vehicles insert 901']);
      // The app asks for a newer version when it comes to the front. While something is written it only offers it.
      assert.equal(await page.evaluate(async () => {
        const keep = globalThis.fetch;
        globalThis.fetch = (url) => String(url).includes('check=') ? Promise.resolve(new Response("const CACHE='baymeister-v9.9.9';")) : keep(url);
        document.querySelector('.wai textarea').value = 'halb geschrieben';
        await WP.Update.check(true);
        globalThis.fetch = keep;
        const bar = document.querySelector('.update-bar');
        bar?.remove();
        document.querySelector('.wai textarea').value = '';
        return !!bar && WP.Update.busy() === !!document.querySelector('.maxi-dock, .wai-confirm button:not([hidden])');
      }), true);
      // Fields that save without a button are asked first (review A05). Every field of every page, and of every window
      // that opens there without a question, is changed: whatever stores something must be in the list of the module.
      const direct = await page.evaluate(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms)), C = WP.MaxiControl, bad = new Set(), keep = globalThis.save;
        let stored = 0, seen = 0, atOnce = 0;
        const windows = [];
        globalThis.save = (...a) => (stored++, keep(...a));
        const fields = async (where) => {
          for (const label of new Set(C.controls().filter((c) => c.field).map((c) => c.label))) {
            const c = C.controls().find((x) => x.field && x.label === label), el = c?.el;
            if (!el || el.readOnly || el.matches(C.DIRECT)) continue;
            seen++;
            stored = 0;
            if (/^(?:checkbox|radio)$/.test(el.type)) el.click();
            else {
              if (el.tagName === 'SELECT') el.selectedIndex = (el.selectedIndex + 1) % Math.max(1, el.options.length);
              else el.value = { date: '2026-12-01', month: '2026-11', time: '10:00', number: '7' }[el.type] || '12';
              for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
            }
            await wait(20);
            if (stored) bad.add(where + ': ' + label);
          }
        };
        for (const [key] of C.pages()) {
          closeModal();
          goPage(key);
          await wait(120);
          // Settings and company data count as soon as they are typed: every field there is asked first.
          if (['settings', 'company'].includes(key)) {
            const open = C.controls().filter((c) => c.field && !C.asksFirst(c.el)).map((c) => key + ': ' + c.label);
            for (const x of open) bad.add(x);
            atOnce += C.controls().filter((c) => c.field).length;
          } else await fields(key);
          for (const label of new Set(C.controls().filter((c) => !c.field && !c.line && !C.needsYes(c.label, c.el)).map((c) => c.label))) {
            closeModal();
            goPage(key);
            await wait(60);
            const b = C.controls().find((c) => !c.field && c.label === label);
            if (!b || b.el.tagName === 'A') continue;
            b.el.click();
            await wait(80);
            if (document.querySelector('#modalRoot .modal')) {
              windows.push(key + ' > ' + label);
              await fields(key + ' > ' + label);
            }
          }
        }
        closeModal();
        document.querySelectorAll('.ask-overlay').forEach((n) => n.remove());
        globalThis.save = keep;
        goPage('werkstattai');
        return { bad: [...bad], seen, windows: windows.length, atOnce };
      });
      const markup = await page.evaluate(async () => {
        const C = WP.MaxiControl, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        goPage('invoices');
        await wait(100);
        C.controls().find((c) => !c.field && /neue rechnung|إنشاء فاتورة/i.test(c.label)).el.click();
        await wait(400);
        document.getElementById('hyMarginBox').hidden = false; // shown as soon as a line has a purchase price
        const hit = C.controls().find((c) => c.el.id === 'fmk'), asked = [], before = JSON.stringify(workshop().partsMarkup);
        if (!hit) return 'no field';
        const s = { do: 'fill', target: hit.label, row: '', value: '55' }, o = (answer) => ({ leave() {}, ask: (label, act) => (asked.push(label), Promise.resolve(answer === true ? act() : answer)) });
        const practice = await C.step(s, o(null)), refused = await C.step(s, o(false)), same = JSON.stringify(workshop().partsMarkup) === before;
        const done = await C.step(s, o(true));
        // An invoice with lines is not saved yet: closing asks the user (review A16). Going back or to another page folds
        // it to an icon without a question, and it comes back whole (owner 25.12.2026 19:51).
        const name = document.querySelector('#invRows .c-name, #invRows textarea, #invRows input');
        name.value = 'Ölwechsel';
        name.dispatchEvent(new Event('input', { bubbles: true }));
        const left = [];
        for (const go of [{ do: 'close' }, { do: 'back' }, { do: 'page', target: 'customers' }]) {
          const wish = C.step({ target: '', row: '', value: '', ...go }, o(true));
          await wait(50);
          const box = document.querySelector('.ask-overlay #uvBack');
          left.push([!!box, !!document.querySelector('#modalRoot .modal')]);
          box?.click();
          left.push((await wish).ok);
          if (!document.querySelector('#modalRoot .modal')) left.push((await C.step({ do: 'unfold', target: '', row: '', value: '' }, o(true))).ok && document.querySelector('#invRows .c-sku').value);
        }
        const drop = C.step({ do: 'close', target: '', row: '', value: '' }, o(true));
        await wait(50);
        document.querySelector('.ask-overlay #uvDrop')?.click();
        const dropped = (await drop).ok, open = !!document.querySelector('#modalRoot .modal');
        goPage('werkstattai');
        return { asked: asked.length, practice: practice.ok, refused: refused.ok, same, done: done.ok, now: workshop().partsMarkup, left, dropped, open };
      });
      assert.deepEqual(markup, { asked: 3, practice: false, refused: false, same: true, done: true, now: 55, left: [[true, true], false, [false, false], true, 'ÖLWECHSEL', [false, false], true, 'ÖLWECHSEL'], dropped: true, open: false });
      assert.deepEqual(direct.bad, []);
      assert.ok(direct.atOnce > 10, 'fields of settings and company data: ' + direct.atOnce);
      assert.ok(direct.seen > 100 && direct.windows > 15, 'fields and windows checked: ' + direct.seen + ' ' + direct.windows);
      // A card from before a change of the mode can no longer be confirmed (review A13).
      await page.waitForFunction(() => document.querySelector('.wai')?.textContent.includes('OpenAI'));
      await page.locator('.wai textarea').fill('Neuer Kunde: Alt Modus, Tel. 0160 999');
      await page.evaluate(() => { globalThis.script = [{ commands: ['Neuer Kunde: Alt Modus, Tel. 0160 999'], answer: 'ok' }]; });
      await page.locator('.wai textarea').press('Enter');
      const old = page.locator('.wai-confirm').last();
      await old.locator('button').first().waitFor();
      const people = await page.evaluate(() => db.customers.length);
      await page.evaluate(() => [...document.querySelectorAll('.wai button[aria-pressed]')].find((b) => /[🧪✍]/u.test(b.textContent)).click());
      assert.equal(await old.locator('button').count(), 0);
      assert.equal(await page.evaluate(() => db.customers.length), people);
      await page.evaluate(() => [...document.querySelectorAll('.wai button[aria-pressed]')].find((b) => /[🧪✍]/u.test(b.textContent)).click());
      // An invoice (owner 25.12.2026): Maxi opens it and writes the parts and the work into it. Nothing is saved by itself.
      const bills = await page.evaluate(() => { Object.assign(db.vehicles.find((v) => v.id === 'v1'), { hsn: '8252', tsn: '472' }); return db.invoices.length; });
      const billRows = () => page.evaluate(() => [...document.querySelectorAll('#modalRoot #invRows tr')].map((r) => ['.c-kind', '.c-sku', '.c-name', '.c-qty', '.c-price'].map((q) => r.querySelector(q).value)));
      // Two filters of one brand fit the car: Maxi writes none of them, it names both with what tells them apart (owner 25.12.2026).
      await say(lang === 'ar' ? 'فلتر مازوت بوش عالفاتورة' : 'Bosch Kraftstofffilter auf die Rechnung', { answer: 'ok', commands: ['Rechnung für HH-AB 123: Bosch Kraftstofffilter'] });
      await page.locator('.wai-log', { hasText: 'F 026 402 840' }).waitFor();
      await idle();
      const both = await page.locator('.wai-log').innerText();
      assert.ok(both.includes('F 026 402 838') && both.includes('ohne Wasserabscheider') && both.includes('mit Wasserabscheider'));
      assert.equal(await page.locator('#modalRoot #invRows').count(), 0);
      // The catalogue of the maker: a button that the user taps himself, with the FIN to copy. Maxi does not open or read it.
      await page.evaluate(() => { db.vehicles.find((v) => v.id === 'v1').vin = 'WDB9066331S123456'; });
      await say(lang === 'ar' ? 'افتح بارتس لينك' : 'Öffne Partslink', { answer: 'ok', commands: ['Bedienen: Öffne Partslink24 für HH-AB 123, der Nutzer meldet sich selbst an'] });
      const link = page.locator('.wai-log a[href="https://www.partslink24.com/"]');
      await link.waitFor();
      await idle();
      assert.equal(await link.getAttribute('target'), '_blank');
      assert.ok((await page.locator('.wai-log button', { hasText: 'WDB9066331S123456' }).count()) === 1);
      await say(lang === 'ar' ? 'اكتب فاتورة للسيارة' : 'Schreib die Rechnung', { answer: 'ok', commands: ['Rechnung für HH-AB 123: Meyle Radlagersatz; 2x Bremsflüssigkeit DOT4; Arbeit Einbau 80'] });
      await page.locator('#modalRoot #invRows tr').nth(2).waitFor();
      await idle();
      assert.deepEqual(await billRows(), [['parts', '37-14 650 0002', 'MEYLE Radlagersatz', '1', '24.07'], ['parts', '', 'Bremsflüssigkeit DOT4', '2', '0'], ['labor', '', 'Arbeit Einbau', '1', '80']]);
      assert.deepEqual(await page.evaluate(() => [document.querySelector('#fv').value, document.querySelector('#fcust').value, !!document.querySelector('.maxi-dock')]), ['v1', 'c1', true]);
      // More parts go into the invoice that is open, no second one.
      await say(lang === 'ar' ? 'وضيف كمان رومان ماكسجير' : 'Und noch das von Maxgear', { answer: 'ok', commands: ['Rechnung für HH-AB 123: Maxgear Radlagersatz'] });
      await page.locator('#modalRoot #invRows tr').nth(3).waitFor();
      await idle();
      assert.deepEqual((await billRows()).map((r) => r[1]), ['37-14 650 0002', '', '', '33-0538']);
      // Oil by the litre and half an hour of work: quantity and price stand in their own fields (owner 25.12.2026).
      await say(lang === 'ar' ? 'ضيف تسعة لتر زيت' : 'Neun Liter Öl', { answer: 'ok', commands: ['Rechnung für HH-AB 123: 9 Liter Motoröl 5W-30, 15 Euro je Liter; 30 Minuten Arbeit à 100'] });
      await page.locator('#modalRoot #invRows tr').nth(5).waitFor();
      await idle();
      assert.deepEqual((await billRows()).slice(4), [['parts', '', 'Motoröl 5W-30 (Liter)', '9', '15'], ['labor', '', 'Arbeit', '0.5', '100']]);
      // Maxi reads every line with its content, finds one by it, changes it and removes the wrong ones.
      const read = await page.evaluate(async () => {
        const text = WP.MaxiControl.screen();
        const r = await WP.MaxiControl.step({ do: 'fill', target: WP.MaxiControl.controls().find((c) => c.el.matches('.c-qty')).label, row: 'Motoröl 5W-30', value: '8' }, { leave() {}, ask: () => Promise.resolve(true) });
        return [text, r.ok ? document.querySelectorAll('#invRows .c-qty')[4].value : r.text];
      });
      assert.match(read[0], /5\) [^\n]*Motoröl 5W-30 \(Liter\)[^\n]*9[^\n]*15/);
      assert.equal(read[1], '8');
      await say(lang === 'ar' ? 'صلّح الزيت واحذف الباقي' : 'Korrigiere das Öl, der Rest weg', { answer: 'ok', commands: ['Rechnung Position 5: Menge 9,5, Preis 16, Text Motoröl', 'Rechnung Positionen löschen: 2, 3 und Arbeit'] });
      await page.waitForFunction(() => document.querySelectorAll('#modalRoot #invRows tr').length === 3);
      await idle();
      assert.deepEqual(await billRows(), [['parts', '37-14 650 0002', 'MEYLE Radlagersatz', '1', '24.07'], ['parts', '33-0538', 'MAXGEAR Radlagersatz', '1', '12.35'], ['parts', '', 'MOTORÖL', '9,5', '16']]);
      assert.match(await page.locator('.wai-log').innerText(), /3\) 9,5 × MOTORÖL[^]*16,00/);
      // The margin for this invoice only: offers are priced again, the margin of the workshop stays (owner 25.12.2026).
      const before = await page.evaluate(() => partsMarkup());
      if (lang === 'ar') await say('خلي الربح 10');
      else await say('Marge zehn', { answer: 'ok', commands: ['Marge: 10'] });
      await page.waitForFunction(() => document.querySelector('#modalRoot #invRows .c-price').value === '17.08');
      await idle();
      assert.deepEqual([(await billRows()).map((r) => r[4]), await page.evaluate(() => partsMarkup())], [['17.08', '8.77', '16'], before]);
      // A misheard plate: the similar one is named, nothing is opened for a guess. Results of commands reach Maxi.
      await say(lang === 'ar' ? 'افتح سيارة' : 'Fahrzeug suchen', { answer: 'ok', commands: ['Fahrzeug HH-AD 123'] });
      await page.waitForFunction(() => /HH-AB 123 · VW · Golf/.test(document.querySelector('.wai-log').innerText));
      await idle();
      assert.match(await page.evaluate(() => globalThis.history_.at(-1).answer), /HH-AB 123/);
      // A line is taken out of the form without a card: nothing saved is touched.
      const gone = await page.evaluate(async () => {
        const c = WP.MaxiControl.controls().filter((x) => x.el.matches('.c-del'));
        const r = await WP.MaxiControl.step({ do: 'press', target: c[0].label, row: 'Motoröl', value: '' }, { leave() {}, ask: () => Promise.resolve(false) });
        return [r.ok, document.querySelectorAll('#modalRoot #invRows tr').length];
      });
      assert.deepEqual(gone, [true, 2]);
      assert.equal(await page.evaluate(() => db.invoices.length), bills, 'nothing is saved before the user does it');
      await page.evaluate(() => { document.querySelector('#modalRoot #invRows').innerHTML = ''; closeModal(); });
      // The button for a new invoice stands twice on an empty list. For the user it is one button.
      const twice = await page.evaluate(async () => {
        goPage('invoices');
        await new Promise((r) => setTimeout(r, 400));
        const same = WP.MaxiControl.controls().filter((c) => c.el.id === 'inv' || c.el.id === 'inv2');
        const r = await WP.MaxiControl.step({ do: 'press', target: same[0].label, row: '', value: '' }, { leave() {}, ask: () => Promise.resolve(false) });
        const open = !!document.querySelector('#modalRoot #invRows');
        document.querySelector('#modalRoot #invRows').innerHTML = '';
        closeModal();
        return [same.length, same.every((c) => c.label === same[0].label), r.ok, open];
      });
      assert.deepEqual(twice, [2, true, true, true]);
      // A photo of a receipt reaches the expense form as a cleaned scan (js/scan-clean.js).
      await page.evaluate(() => { goPage('werkstattai'); globalThis.scanned = null; globalThis.keptScan = scanExpenseDocument; scanExpenseDocument = (f) => { globalThis.scanned = [f.name, f.type, f.size > 100]; }; });
      await page.waitForFunction(() => document.querySelector('#content > .wai')?.textContent.includes('OpenAI'));
      const shot = await page.screenshot({ type: 'jpeg', quality: 60 });
      await page.locator('.wai input[capture]').setInputFiles({ name: 'beleg.jpg', mimeType: 'image/jpeg', buffer: shot });
      await say(lang === 'ar' ? 'سجلها مصروف' : 'Als Ausgabe buchen', { answer: 'Tankbeleg.', commands: ['Beleg als Ausgabe erfassen'] });
      await page.waitForFunction(() => globalThis.scanned);
      assert.deepEqual(await page.evaluate(() => { scanExpenseDocument = keptScan; return scanned; }), ['beleg.jpg', 'image/jpeg', true]);
      await idle();
      // Opened again later: the turn of the earlier conversation still has its button (owner 25.12.2026).
      await page.evaluate(() => { document.querySelector('.maxi-dock .wai-dockbar button:last-child')?.click(); goPage('dashboard'); });
      await page.evaluate(() => goPage('werkstattai'));
      await page.locator('.wai-log .wai-earlier').first().waitFor();
      assert.equal(await page.locator('.wai-log a[data-local][href="https://www.partslink24.com/"]').count(), 1);
      // Leaving the workshop ends Maxi beside a page.
      await say(word.open, { steps: [step('page', 'expenses')], more: false, answer: 'ok' });
      await page.waitForFunction(() => document.querySelector('.maxi-dock'));
      await idle();
      await page.evaluate(() => { session = { ...session, authId: 'u2' }; render(); });
      assert.equal(await page.locator('.maxi-dock').count(), 0);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(lang, 'control OK');
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
