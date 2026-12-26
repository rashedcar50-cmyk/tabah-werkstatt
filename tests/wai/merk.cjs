// What is open stays open after the program was closed (js/fenster-merk.js, owner 25.12.2026 20:15).
// The real program in a real browser with its own storage, synthetic rows, no network. "restart" closes the tab without
// any warning and opens a new one, as when the computer is switched off.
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
      const context = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'block', hasTouch: width < 500 });
      const errors = [];
      const start = async (user = 'u1', seed = {}) => {
        const page = await context.newPage();
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('fenster')) errors.push(m.text()); });
        page.setDefaultTimeout(20000);
        await page.route('**/*', (r) => {
          const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
          if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
          return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
        });
        await page.goto('https://app.invalid/');
        await page.waitForFunction(() => typeof globalThis.goPage === 'function' && globalThis.WP?.FensterMerk && globalThis.WP?.MaxiControl);
        await page.evaluate(({ lang, user, seed }) => {
          const nothing = () => new Proxy(() => {}, { get: (_, k) => k === 'then' ? (ok) => ok({ data: null, error: null }) : () => nothing() });
          globalThis.supabaseClient = { from: nothing, rpc: nothing, channel: nothing, storage: { from: nothing }, auth: { getSession: () => Promise.resolve({ data: { session: null } }), signOut: () => Promise.resolve({}), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, functions: { invoke: () => Promise.resolve({ data: null, error: null }) } };
          const company = db.companies[0], at = { companyId: company.id };
          Object.assign(db.settings, { uiLang: lang });
          db.customers = [{ id: 'c1', ...at, name: 'Max Muster', phone: '0160 1112223' }, { id: 'c2', ...at, name: 'Erika Beispiel', phone: '0170 5556667', email: seed.email || '' }];
          db.vehicles = [{ id: 'v1', ...at, customerId: 'c1', plate: 'HH-AB 123', make: 'VW', model: 'Golf' }, { id: 'v2', ...at, customerId: 'c2', plate: 'HH-CD 456', make: 'Audi', model: 'A4' }];
          db.invoices = [{ id: 'i1', ...at, lifecycle: 'draft', customerId: 'c2', vehicleId: 'v2', tax: 19, discount: seed.discount || 0, date: '2026-12-01', lines: [{ sku: 'D1', name: 'BREMSE', qty: 1, price: 30, tax: 19, kind: 'parts' }] }];
          db.estimates = [{ id: 'e1', ...at, number: 'KV-1', customerId: 'c1', vehicleId: 'v1', tax: 19, discount: 0, date: '2026-12-01', lines: [{ sku: 'E1', name: 'KUPPLUNG', qty: 1, price: 200, tax: 19, kind: 'parts' }] }];
          db.repairs = [];
          db.purchases = [];
          db.expenses = [];
          globalThis.login_ = (id, c = company) => { session = { authId: id, user: { id, name: 'Test', email: id + '@example.org', role: 'developer' }, company: c, page: WP.Fenster.lastPage(id) || 'dashboard' }; render(true); };
          login_(user);
        }, { lang, user, seed });
        await page.waitForTimeout(30);
        await page.evaluate(() => WP.FensterMerk.idle());
        return page;
      };
      const typedIn = 450; // the program needs less than half a second to keep what was typed
      const restart = async (page, ...a) => {
        await page.waitForTimeout(typedIn);
        await page.close({ runBeforeUnload: false });
        return start(...a);
      };
      const modalOf = (page) => page.locator('#modalRoot .modal'), chips = (page) => page.locator('.win-chip');
      const lines = (page) => page.evaluate(() => [...document.querySelectorAll('#modalRoot #invRows tr')].map((r) => [r.querySelector('.c-sku').value, r.querySelector('.c-name').value, r.querySelector('.c-qty').value, r.querySelector('.c-price').value, r.dataset.buy || '']));

      // 1. A new invoice in front, a new customer folded, on the page of the invoices.
      let page = await start();
      assert.equal(await modalOf(page).count(), 0);
      await page.evaluate(() => { goPage('invoices'); customerModal(); });
      await page.locator('#n').fill('Neuer Kunde');
      await page.locator('#ph').fill('0151 000');
      await page.locator('#xfold').click();
      await chips(page).first().waitFor();
      await page.evaluate(() => { const w = WP.Fenster.inner.list[0]; w.at = { x: 30, y: 200 }; invoiceDesigner('invoice', 'c1', null, 'v1', { lines: [{ sku: 'AAA111', name: 'KRAFTSTOFFFILTER', qty: 1, price: 40, tax: 19, kind: 'parts', buy: 30 }, { sku: 'BBB222', name: 'LUFTFILTER', qty: 2, price: 10, tax: 7, kind: 'parts' }], tax: 19, discount: 0 }); });
      await page.waitForTimeout(60);
      await page.locator('#modalRoot .c-price').first().fill('41,5');
      await page.locator('#modalRoot #fd').fill('2');
      await page.locator('#modalRoot #fsd').fill('2026-12-20');
      await page.locator('#modalRoot #fcustName').fill('Ganz Neu GmbH');
      const before = await lines(page), sum = await page.locator('#henryGross').innerText();
      page = await restart(page);
      assert.equal(await page.evaluate(() => session.page), 'invoices');
      assert.deepEqual(await lines(page), before);
      assert.equal(await page.locator('#henryGross').innerText(), sum);
      assert.deepEqual(await page.evaluate(() => ['fd', 'fsd', 'fcustName', 'fcust', 'fv'].map((x) => document.querySelector('#modalRoot #' + x).value)), ['2', '2026-12-20', 'Ganz Neu GmbH', 'walkin', 'v1']);
      assert.equal(await chips(page).count(), 1);
      const at = await chips(page).first().boundingBox();
      assert.ok(Math.abs(at.x - 30) < 2 && Math.abs(at.y - 200) < 2, JSON.stringify(at));
      assert.equal(await page.evaluate(() => db.invoices.length), 1, 'nothing is saved by coming back');
      assert.match(await page.evaluate(() => WP.MaxiControl.screen()), /Der Nutzer entscheidet/);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-back.png' });
      // The user goes on working, closes again, comes back again: still one invoice and one customer.
      await page.locator('#modalRoot .c-qty').first().fill('3');
      page = await restart(page);
      page = await restart(page);
      assert.equal((await lines(page))[0][2], '3');
      assert.equal(await chips(page).count(), 1);
      // Closing without saving is still asked. The draft holds exactly what was there, then nothing comes back.
      await page.locator('#xmod').click();
      await page.locator('.ask-overlay #uvBack').click();
      await page.locator('#mdraft').click();
      await page.waitForFunction(() => db.invoices.length === 2);
      assert.deepEqual(await page.evaluate(() => { const i = db.invoices.at(-1); return [i.lifecycle, i.vehicleId, customerName(i.customerId), i.serviceDate, i.discount, i.lines.map((l) => [l.sku, l.qty, l.price, l.tax, l.buy ?? null])]; }), ['draft', 'v1', 'Ganz Neu GmbH', '2026-12-20', 2, [['AAA111', 3, 41.5, 19, 30], ['BBB222', 2, 10, 7, null]]]);
      await chips(page).first().click();
      await page.waitForFunction(() => document.querySelector('#modalRoot #n')?.value === 'Neuer Kunde');
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.customers.some((c) => c.name === 'Neuer Kunde' && c.phone === '0151 000'));
      page = await restart(page);
      assert.deepEqual([await modalOf(page).count(), await chips(page).count()], [0, 0]);

      // 2. Existing records: only what the user changed comes back, what another device changed meanwhile stays.
      await page.evaluate(() => editCustomer('c2'));
      await page.waitForTimeout(20);
      await page.locator('#ph').fill('0999');
      await page.locator('#xfold').click();
      await page.evaluate(() => editEstimate('e1'));
      await page.waitForTimeout(20);
      await page.locator('#modalRoot .c-price').first().fill('250');
      await page.locator('#xfold').click();
      await page.evaluate(() => invoiceDesigner('invoice', '', db.invoices[0]));
      await page.waitForTimeout(20);
      await page.locator('#modalRoot .c-price').first().fill('33');
      page = await restart(page, 'u1', { email: 'neu@example.org', discount: 5 });
      assert.deepEqual(await page.evaluate(() => [document.querySelector('#fd').value, document.querySelector('#invRows .c-price').value, document.querySelector('#modalRoot .modal')._key]), ['5', '33', 'invoice:i1']);
      assert.equal(await page.evaluate(() => { WP.Fenster.inner.box(); return WP.Fenster.dirty(); }), true);
      await page.locator('#mdraft').click();
      await page.waitForFunction(() => db.invoices[0].lines[0].price === 33);
      assert.deepEqual(await page.evaluate(() => [db.invoices.length, db.invoices[0].id, db.invoices[0].discount]), [1, 'i1', 5]);
      await page.evaluate(() => editCustomer('c2'));
      assert.deepEqual(await page.evaluate(() => [document.querySelector('#ph').value, document.querySelector('#em').value]), ['0999', 'neu@example.org']);
      await page.evaluate(() => closeModal());
      await page.evaluate(() => editEstimate('e1'));
      assert.equal(await page.locator('#modalRoot .c-price').first().inputValue(), '250');
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.estimates[0].lines[0].price === 250);
      assert.equal(await page.evaluate(() => db.estimates.length), 1);

      // 3. Every other kind of window, with a photo where there is one.
      const kinds = {
        vehicle: [() => vehicleModal(), '#pl', 'HH-XY 9'], order: [() => repairModal(), '#rc', 'klappert'], expense: [() => expenseModal(), '#xSupp', 'Vermieter'],
        purchase: [() => purchaseManualModal(), '#p_supplier', 'Lieferant X'], scan: [() => scanPurchaseDocument(), null], photo: [() => addVehiclePhoto('v1'), null],
        appointment: [() => appointmentModal(), '#an', 'Inspektion'], part: [() => partModal(), '#pt_name', 'Öl'], journal: [() => journalModal(), '#f_note', 'Miete'],
        employee: [() => WP.Team && teamModal('emp', null), '#tmName', 'Ali'], schein: [() => openScheinWizard({ resume: { license_plate: 'HH-ZZ 1', brand: 'Opel' } }), '#w_make', 'Opel Astra'],
        payment: [() => { db.invoices[0].number = 'RE-9'; db.invoices[0].lifecycle = undefined; Object.assign(db.invoices[0], { total: 100, net: 84.03, payment: 'open' }); paymentModal('i1'); }, null],
      };
      for (const [name, [open, field, value]] of Object.entries(kinds)) {
        await page.evaluate(open);
        await page.waitForTimeout(30);
        const title = await page.locator('#modalRoot h2').first().innerText();
        if (field) await page.locator('#modalRoot ' + field).fill(value);
        const file = { scan: '#purchaseFile', photo: '#vphoto', expense: '#xRcFile', purchase: '#pRcFile' }[name];
        if (file) await page.locator(file).setInputFiles({ name: 'beleg.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bild-' + name) });
        if (name === 'scan') await page.evaluate(() => { document.querySelector('#purchaseFormBox').classList.remove('hidden'); document.querySelector('#msave').disabled = false; document.querySelector('#p_total').value = '77'; });
        page = await restart(page);
        if (name === 'payment') { // the invoice of this test is a draft again after the start: the window opens for the same number
          assert.equal(await modalOf(page).count(), 1, name);
        } else assert.equal(await page.locator('#modalRoot h2').first().innerText(), title, name);
        if (field) assert.equal(await page.locator('#modalRoot ' + field).inputValue(), value, name);
        if (file) assert.equal(await page.evaluate(async (q) => { const f = document.querySelector(q).files[0]; return f.name + ':' + await f.text(); }, file), 'beleg.jpg:bild-' + name);
        if (name === 'scan') assert.deepEqual(await page.evaluate(() => [document.querySelector('#purchaseFormBox').classList.contains('hidden'), document.querySelector('#msave').disabled, document.querySelector('#p_total').value]), [false, false, '77']);
        await page.evaluate(() => closeModal());
      }
      // An electronic invoice that was already received stays attached, a new expense keeps its number (no second booking).
      await page.evaluate(() => expenseModal());
      await page.waitForTimeout(20);
      await page.evaluate(() => document.querySelector('#modalRoot .modal')._giveOriginal({ ref: 'storage:x', sha256: 'ab', type: 'application/xml', parsed: { supplier: 'S', number: '7', date: '2026-12-01', net: 100, tax: 19, total: 119 } }));
      const number = await page.evaluate(() => document.querySelector('#modalRoot .modal')._how.args[1]);
      page = await restart(page);
      assert.deepEqual(await page.evaluate(() => { const m = document.querySelector('#modalRoot .modal'); return [m.querySelector('#xTotal').readOnly, m.querySelector('#xTotal').value, m._original.ref, m._how.args[1]]; }), [true, '119', 'storage:x', number]);
      await page.evaluate(() => closeModal());
      // The photos of closed windows do not stay behind.
      await page.waitForTimeout(typedIn);
      assert.deepEqual(await page.evaluate(() => new Promise((ok) => { indexedDB.open('tabah-fenster').onsuccess = (e) => { const tx = e.target.result.transaction(['sets', 'files']), a = tx.objectStore('sets').count(), b = tx.objectStore('files').count(); tx.oncomplete = () => ok([a.result, b.result]); }; })), [0, 0]);

      // 4. A window that waits below WhatsApp comes back without the helper.
      await page.evaluate(() => purchaseManualModal());
      await page.waitForTimeout(20);
      await page.locator('#p_supplier').fill('Wartet');
      await page.evaluate(() => pickWhatsApp('#pRcFile'));
      page = await restart(page);
      assert.equal(await page.locator('#p_supplier').inputValue(), 'Wartet');

      // 5. Another user and another workshop see nothing. Signing out and in again brings it back, without a restart too.
      page = await restart(page, 'u2');
      assert.deepEqual([await modalOf(page).count(), await chips(page).count()], [0, 0]);
      await page.evaluate(() => { login_('u1', { ...db.companies[0], id: 'other' }); });
      await page.waitForTimeout(50);
      await page.evaluate(() => WP.FensterMerk.idle());
      assert.deepEqual([await modalOf(page).count(), await chips(page).count()], [0, 0]);
      await page.evaluate(() => login_('u1'));
      await page.waitForFunction(() => document.querySelector('#modalRoot #p_supplier')?.value === 'Wartet');
      await page.evaluate(() => new Promise((ok) => { WP.Fenster.leaving(() => { render(true); setTimeout(() => { globalThis.during_ = document.querySelectorAll('#modalRoot .modal, .win-chip').length; session = null; WP.Fenster.draw(); ok(); }, 300); }); }));
      assert.equal(await page.evaluate(() => globalThis.during_), 0, 'nothing comes back while signing out');
      assert.equal(await modalOf(page).count(), 0);
      await page.waitForTimeout(100);
      await page.evaluate(() => login_('u1'));
      await page.waitForFunction(() => document.querySelector('#modalRoot #p_supplier')?.value === 'Wartet');

      // 6. A second tab does not take the windows of the first one, and gets them when the first is closed.
      await page.waitForTimeout(typedIn);
      let second = await start();
      assert.equal(await modalOf(second).count(), 0);
      await page.close();
      second = await restart(second);
      assert.equal(await second.locator('#p_supplier').inputValue(), 'Wartet');
      // A window that the user opens in the same moment stays in front.
      await second.evaluate(() => WP.Fenster.fold());
      await second.waitForTimeout(typedIn);
      await second.close();
      const third = await start();
      assert.deepEqual([await modalOf(third).count(), await chips(third).count()], [0, 1]);
      // Reloading the same tab brings everything back as well (an update does this).
      await third.waitForTimeout(3000);
      assert.equal(await chips(third).count(), 1, 'the second look finds nothing twice');

      // 7. No password is kept.
      const kept = await third.evaluate(() => { modal('x', '<input id="a" value="1"><input id="b" type="password" value="geheim"><input id="c" data-pw-eye value="geheim">'); const f = WP.FensterMerk.fields(document.querySelector('#modalRoot .modal')); closeModal(); return f; });
      assert.deepEqual(kept, { a: '1' });
      assert.deepEqual(errors, []);
      console.log('merk ' + lang + ' ' + width + ': OK');
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
