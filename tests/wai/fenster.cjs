// Windows folded to icons (js/fenster.js, owner 25.12.2026 19:51): the real program, synthetic rows, no network.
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
      const step = (what, target = '', row = '', value = '') => ({ do: what, target, row, value });
      const chips = page.locator('.win-chip'), modal = page.locator('#modalRoot .modal');
      const lines = () => page.evaluate(() => [...document.querySelectorAll('#modalRoot #invRows tr')].map((r) => [r.querySelector('.c-sku').value, r.querySelector('.c-price').value]));
      // An invoice with two parts for HH-AB 123, nothing saved.
      await page.evaluate(() => {
        db.vehicles.push({ id: 'v2', companyId: db.companies[0].id, customerId: 'c2', plate: 'HH-CD 456', make: 'Audi', model: 'A4', vin: 'WAUZZZ8K0BA000002' });
        goPage('invoices');
        invoiceDesigner('invoice', 'c1', null, 'v1', { lines: [{ sku: 'AAA111', name: 'KRAFTSTOFFFILTER', qty: 1, price: 40, tax: 19, kind: 'parts', buy: 30 }, { sku: 'BBB222', name: 'LUFTFILTER', qty: 1, price: 10, tax: 19, kind: 'parts' }], tax: 19, discount: 0 });
      });
      await page.waitForTimeout(60);
      await page.locator('#modalRoot .c-price').first().fill('41,5');
      await page.locator('#modalRoot #fd').fill('2');
      await page.evaluate(() => { document.querySelector('#fmk').value = '77'; });
      // Folded with the button: the page behind is free, the icon names the car.
      await page.locator('#xfold').click();
      await chips.first().waitFor();
      assert.equal(await modal.count(), 0);
      assert.match(await chips.first().innerText(), /HH-AB 123/);
      assert.ok(await page.evaluate(() => WP.Update.busy()), 'no update by itself while something is folded');
      const box = await chips.first().boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 800 && box.height >= 44, JSON.stringify(box));
      // Another branch of the program works meanwhile, with a window that has the same fields as the first.
      await page.evaluate(() => invoiceDesigner('invoice', 'c2', null, 'v2', { lines: [{ sku: 'CCC333', name: 'OELFILTER', qty: 1, price: 5, tax: 19, kind: 'parts' }], tax: 19, discount: 0 }));
      assert.deepEqual(await lines(), [['CCC333', '5']]);
      // A tap on the icon changes places: the second is folded, the first is as it was, down to every field.
      await chips.first().click();
      await page.waitForFunction(() => document.querySelector('#modalRoot .c-sku')?.value === 'AAA111');
      assert.deepEqual(await lines(), [['AAA111', '41,5'], ['BBB222', '10']]);
      assert.deepEqual(await page.evaluate(() => [document.querySelector('#fd').value, document.querySelector('#fv').value, document.querySelector('#fmk').value, document.querySelector('#invRows tr').dataset.buy]), ['2', 'v1', '77', '30']);
      assert.equal(await chips.count(), 1);
      // The buttons still work after coming back, and the sums belong to this invoice.
      await page.evaluate(() => refreshInvoiceSums());
      assert.equal(await page.locator('#henryEK').innerText(), '49,50');
      await page.locator('#addRow').click();
      assert.equal((await lines()).length, 3);
      await page.locator('#modalRoot .c-del').last().click();
      // Saving writes this invoice only, for its own customer and car. The other one stays folded.
      const before = await page.evaluate(() => db.invoices.length);
      await page.locator('#mdraft').click();
      await page.waitForFunction((n) => db.invoices.length === n + 1, before);
      assert.deepEqual(await page.evaluate(() => { const i = db.invoices.at(-1); return [i.vehicleId, i.customerId, i.lines.map((l) => l.sku).join(), i.lifecycle]; }), ['v1', 'c1', 'AAA111,BBB222', 'draft']);
      assert.equal(await modal.count(), 0);
      assert.equal(await chips.count(), 1);
      // The draft opened, folded and opened again from the list is one window, never two.
      await page.evaluate(() => invoiceDesigner('invoice', '', db.invoices.at(-1)));
      await page.locator('#modalRoot .c-price').first().fill('43');
      await page.evaluate(() => WP.Fenster.fold());
      await page.waitForFunction(() => document.querySelectorAll('.win-chip').length === 2);
      await page.evaluate(() => invoiceDesigner('invoice', '', db.invoices.at(-1)));
      assert.equal((await lines())[0][1], '43');
      assert.equal(await chips.count(), 1);
      // Issued on another device while it was folded: it is not overwritten.
      await page.evaluate(() => { const i = db.invoices.at(-1); db.invoices[db.invoices.length - 1] = { ...i, number: 'RE-1', lifecycle: undefined }; });
      await page.locator('#mdraft').click();
      await page.waitForTimeout(100);
      assert.deepEqual(await page.evaluate(() => [db.invoices.at(-1).number, db.invoices.at(-1).lines[0].price]), ['RE-1', 41.5]);
      await page.evaluate(() => { db.invoices.pop(); closeModal(); });
      // Moved by finger or mouse: the icon follows, does not open, and stays inside the screen.
      const at = await chips.first().boundingBox();
      await page.mouse.move(at.x + 20, at.y + 20);
      await page.mouse.down();
      await page.mouse.move(at.x + 120, at.y - 180, { steps: 6 });
      await page.mouse.up();
      const moved = await chips.first().boundingBox();
      assert.ok(Math.abs(moved.x - at.x - 100) < 3 && Math.abs(moved.y - at.y + 200) < 3, JSON.stringify([at, moved]));
      assert.equal(await modal.count(), 0, 'moving does not open');
      await page.mouse.move(moved.x + 20, moved.y + 20);
      await page.mouse.down();
      await page.mouse.move(5000, 5000, { steps: 4 });
      await page.mouse.up();
      const edge = await chips.first().boundingBox();
      assert.ok(edge.x + edge.width <= width && edge.y + edge.height <= 800, JSON.stringify(edge));
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-icon.png' });
      // Every kind of window of every branch can be folded and comes back with what was typed.
      const kinds = { customer: () => customerModal(), vehicle: () => vehicleModal(), order: () => repairModal(), expense: () => expenseModal(), purchase: () => scanPurchaseDocument(), schein: () => openScheinWizard({}), photo: () => addVehiclePhoto('v1'), editCustomer: () => editCustomer('c1') };
      for (const [name, open] of Object.entries(kinds)) {
        const n = await chips.count();
        await page.evaluate(open);
        const typed = await page.evaluate(() => { const f = [...document.querySelectorAll('#modalRoot .modal input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=date]):not([type=number]):not([type=time]), #modalRoot .modal textarea')].find((x) => x.offsetWidth && !x.readOnly); if (f) f.value = 'Probe 1'; return !!f; });
        await page.locator('#xfold').click();
        await page.waitForFunction((n) => document.querySelectorAll('.win-chip').length === n + 1 && !document.querySelector('#modalRoot .modal'), n, { timeout: 6000 }).catch(async (e) => { console.log(name, await page.evaluate(() => [WP.Fenster.busy(), document.querySelector('#xfold')?.textContent, document.querySelector('#msave')?.disabled, document.querySelectorAll('.win-chip').length, JSON.stringify(WP.Fenster.list())])); throw e; });
        assert.equal(await page.evaluate(() => { const w = WP.Fenster.list().at(-1); return WP.Fenster.open(w.id); }), true, name);
        if (typed) assert.ok(await page.evaluate(() => [...document.querySelectorAll('#modalRoot .modal input, #modalRoot .modal textarea')].some((x) => x.value === 'Probe 1')), name);
        await page.evaluate(() => closeModal());
      }
      // A photo from WhatsApp for an open window: that window is not wiped, it returns.
      await page.evaluate(() => scanPurchaseDocument());
      await page.evaluate(() => { document.querySelector('#p_supplier').value = 'Lieferant X'; pickWhatsApp('#purchaseFile'); });
      assert.equal(await page.locator('#waFile').count(), 1);
      await page.evaluate(() => closeModal());
      assert.equal(await page.evaluate(() => document.querySelector('#p_supplier')?.value), 'Lieferant X');
      await page.evaluate(() => closeModal());
      // While a window reads a photo it is folded after the answer, never in the middle.
      const order = await page.evaluate(async () => {
        customerModal();
        const seen = [];
        WP.Fenster.during(new Promise((r) => setTimeout(r, 500)).then(() => seen.push('read' + !!document.querySelector('#modalRoot .modal'))));
        await WP.Fenster.fold();
        seen.push('folded' + !!document.querySelector('#modalRoot .modal'));
        await WP.Fenster.open(WP.Fenster.list().at(-1).id);
        closeModal();
        return seen;
      });
      assert.deepEqual(order, ['readtrue', 'foldedfalse']);
      // Another workshop sees no icon of this one, back again they are there.
      const icons = await chips.count();
      assert.equal(await page.evaluate(() => { const c = session.company; session.company = { ...c, id: 'other' }; WP.Fenster.draw(); const n = document.querySelectorAll('.win-chip').length; session.company = c; WP.Fenster.draw(); return n; }), 0);
      assert.equal(await chips.count(), icons);
      // Maxi: an unsaved invoice is open, she is asked for something else. No question, no refusal (owner 19:51).
      await page.evaluate(async () => { for (const w of WP.Fenster.list()) { await WP.Fenster.open(w.id); closeModal(); } });
      await page.evaluate(() => invoiceDesigner('invoice', 'c1', null, 'v1', { lines: [{ sku: 'AAA111', name: 'KRAFTSTOFFFILTER', qty: 1, price: 40, tax: 19, kind: 'parts' }], tax: 19, discount: 0 }));
      const run = (s) => page.evaluate(async (s) => { const r = await WP.MaxiControl.step(s, { leave() {}, ask: (_, act) => Promise.resolve(act()) }); return { ...r, page: session.page, open: !!document.querySelector('#modalRoot .modal'), ask: !!document.querySelector('.ask-overlay') }; }, s);
      assert.match(await page.evaluate(() => WP.MaxiControl.screen()), /Alles andere geht trotzdem/);
      let r = await run(step('page', 'vehicles'));
      assert.ok(r.ok && r.page === 'vehicles' && !r.open && !r.ask, JSON.stringify(r));
      assert.match(await page.evaluate(() => WP.MaxiControl.screen()), /Eingeklapptes Fenster: "[^"]+" \(HH-AB 123/);
      r = await run(step('press', lang === 'ar' ? 'تعديل' : 'Bearbeiten', 'HH-CD 456'));
      assert.ok(r.ok && r.open, JSON.stringify(r));
      r = await run(step('page', 'customers'));
      assert.ok(r.ok && !r.open, 'a window that Maxi opened and nobody changed is closed, not collected');
      assert.equal(await chips.count(), 1);
      r = await run(step('unfold', 'HH-AB 123'));
      assert.ok(r.ok && r.open, JSON.stringify(r));
      assert.deepEqual(await lines(), [['AAA111', '40']]);
      r = await run(step('fold'));
      assert.ok(r.ok && !r.open);
      // Her invoice commands find the folded invoice of the car and never start a second one.
      await page.evaluate(() => goPage('werkstattai'));
      await page.waitForFunction(() => document.querySelector('.wai')?.textContent.includes('OpenAI'));
      await page.locator('.wai textarea').fill('Rechnung zeigen');
      await page.locator('.wai textarea').press('Enter');
      await page.waitForFunction(() => document.querySelector('#modalRoot .c-sku')?.value === 'AAA111');
      await page.evaluate(() => WP.Fenster.fold());
      await page.locator('.wai textarea').fill('Rechnung für HH-AB 123: Ölwechsel à 20');
      await page.locator('.wai textarea').press('Enter');
      await page.waitForFunction(() => document.querySelectorAll('#modalRoot #invRows tr').length === 2);
      assert.equal(await chips.count(), 0);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-window.png' });
      // Closing by the user still asks. Leaving the program needs no question: the window is kept (tests/wai/merk.cjs).
      await page.locator('#xmod').click();
      await page.locator('.ask-overlay #uvBack').click();
      await page.evaluate(() => WP.Fenster.fold());
      assert.equal(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; }), false);
      // A folded, changed window that cannot be opened again after a restart is not lost without a word.
      await page.evaluate(() => { modal('Probe', '<input id="probe">', () => {}); });
      await page.waitForTimeout(20);
      await page.locator('#probe').fill('x');
      await page.evaluate(() => WP.Fenster.fold());
      assert.equal(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; }), true);
      await page.evaluate(() => { WP.Fenster.leaving(() => { globalThis.left = true; }); });
      const lost = await page.locator('.ask-overlay').innerText();
      assert.ok(lost.includes('Probe') && !lost.includes('HH-AB 123'), lost);
      assert.equal(await page.evaluate(() => globalThis.left), undefined);
      await page.locator('#askYes').click();
      await page.waitForFunction(() => globalThis.left);
      assert.equal(await page.evaluate(() => WP.Fenster.any()), false);
      // On a large screen the window moves by its head, on a phone it fills the screen.
      await page.evaluate(() => customerModal());
      const h = await page.locator('#modalRoot .modal-head h2').boundingBox(), w0 = await modal.boundingBox();
      await page.mouse.move(h.x + 5, h.y + 5);
      await page.mouse.down();
      await page.mouse.move(h.x + 95, h.y + 45, { steps: 5 });
      await page.mouse.up();
      const w1 = await modal.boundingBox();
      assert.equal(Math.round(w1.x - w0.x), width > 900 ? 90 : 0);
      assert.deepEqual(errors, []);
      console.log('fenster ' + lang + ' ' + width + ': OK');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
