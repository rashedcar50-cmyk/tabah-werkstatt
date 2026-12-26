// The forms of the quality review of 23.12.2026 in the real program: amounts with a German comma, the day of small
// forms, the stock list on a phone. Synthetic rows, no network.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium' });
  try {
    for (const lang of ['de', 'ar']) {
      const page = await browser.newPage({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(20000);
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
        return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      });
      // Half past midnight in Germany on New Year's Day: the UTC day is still the old year.
      await page.clock.install({ time: new Date('2026-12-31T23:30:00Z') });
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function');
      await page.evaluate((lang) => {
        const company = db.companies[0];
        db.settings.uiLang = lang;
        db.vehicles.push({ id: 'v1', companyId: company.id, plate: 'B-XY 123', make: 'VW', model: 'Golf' });
        db.inventory.push({ id: 'i0', companyId: company.id, sku: 'S0', name: 'Ölfilter', qty: 1, minQty: 0, buy: 5, sell: 9 });
        session = { authId: 'u1', user: { id: 'u1', name: 'Test', role: 'developer' }, company, page: 'dashboard' };
        render(true);
        goPage('estimates');
      }, lang);
      const fill = (values) => page.evaluate((values) => { for (const [id, v] of Object.entries(values)) document.getElementById(id).value = v; }, values);
      // An estimate is written like an invoice (owner 23.12.2026): customer, vehicle, part number, description, quantity.
      await page.locator('#add').click();
      await page.locator('#invRows tr').first().waitFor();
      assert.deepEqual(await page.evaluate(() => ['pay', 'mdraft', 'mlater'].map((id) => { const el = document.getElementById(id); return !el || el.offsetParent === null; })), [true, true, true], 'no payment and no draft for an estimate');
      const row = (n, values) => page.evaluate(([n, values]) => {
        while (document.querySelectorAll('#invRows tr').length <= n) addInvoiceRow({ tax: 19, kind: 'parts' });
        const tr = document.querySelectorAll('#invRows tr')[n];
        for (const [k, v] of Object.entries(values)) {
          const el = tr.querySelector('.c-' + k);
          el.value = v;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }, [n, values]);
      await row(0, { sku: '0986494', name: 'Bremsbelagsatz vorne', qty: '2', price: '50,25', kind: 'parts' });
      await row(1, { name: 'Bremsen erneuern', qty: '1', price: '50', kind: 'labor' });
      await page.evaluate(() => {
        const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('fcustName', 'Erika Beispiel');
        set('fvText', 'B-XY 123');
        set('fd', '10');
      });
      await page.waitForFunction(() => document.getElementById('fv')?.value === 'v1');
      const before = await page.evaluate(() => [db.invoices.length, db.journal.length]);
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.estimates.length === 1);
      const est = await page.evaluate(() => db.estimates[0]);
      assert.deepEqual([est.parts, est.labor, est.discount, est.net, est.total, est.lines.length, est.lines[0].sku, est.vehicleId], [100.5, 50, 10, 140.5, 167.2, 2, '0986494', 'v1']);
      assert.match(est.number, /^KV-2027-0001$/);
      assert.equal(await page.evaluate(() => db.customers.find((c) => c.id === db.estimates[0].customerId)?.name), 'Erika Beispiel');
      assert.deepEqual(await page.evaluate(() => [db.invoices.length, db.journal.length]), before, 'an estimate is no invoice and books nothing');
      // Its sheet: the invoice sheet under another name, with customer, vehicle and every line, without payment lines.
      const frame = page.frameLocator('.inv-preview-overlay iframe');
      await frame.locator('.rh-title').waitFor();
      const sheet = await frame.locator('body').innerText();
      assert.match(sheet, /Kostenvoranschlag Nr\. KV-2027-0001/);
      for (const word of ['Erika Beispiel', 'B-XY 123', 'VW', 'Golf', '0986494', 'Bremsbelagsatz vorne', 'Bremsen erneuern', 'Angebotsnummer', 'Gültig bis', '167,20', 'unverbindlich']) assert.ok(sheet.toUpperCase().includes(word.toUpperCase()), word + ' on the sheet: ' + sheet.slice(0, 900));
      for (const word of ['Rechnungsnummer', 'Rechnung Nr', 'Rechnungsempfänger', 'Bezahlt EUR', 'Fällig am', 'ENTWURF', 'Eigentumsvorbehalt']) assert.ok(!sheet.includes(word), word + ' is not on the sheet');
      await page.locator('#evpClose').click();
      assert.equal(await page.evaluate(() => db.invoices.length), before[0], 'the copy for printing is gone');
      // Open again, change a quantity: the same estimate, the same number.
      await page.locator('#content button[onclick^="editEstimate"]').first().click();
      await page.locator('#invRows tr').nth(1).waitFor();
      await row(1, { qty: '2' });
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.estimates[0].labor === 100);
      assert.deepEqual(await page.evaluate(() => [db.estimates.length, db.estimates[0].number, db.estimates[0].total]), [1, 'KV-2027-0001', 226.7]);
      await page.locator('#evpClose').click();
      // Agreed: the lines open as a new invoice, nothing is issued by that alone.
      await page.locator('#content button[onclick^="estimateToInvoice"]').first().click();
      await page.locator('#invRows tr').nth(1).waitFor();
      assert.deepEqual(await page.evaluate(() => [session.page, collectInvoiceRows().map((l) => l.sku + '|' + l.qty + '|' + l.price).join(), document.getElementById('fd').value, db.invoices.length, !!document.getElementById('mdraft')]), ['invoices', '0986494|2|50.25,|2|50', '10', before[0], true]);
      // The invoice list too: its buttons stand side by side on a phone.
      await page.evaluate(() => { closeModal(); db.invoices.push({ id: 'i1', companyId: session.company.id, number: 'RE-1', type: 'Rechnung', vehicleId: 'v1', total: 119, net: 100, tax: 19, date: '2026-12-01T10:00:00Z', payment: 'open', payments: [], lines: [{ name: 'x', qty: 1, price: 100, tax: 19 }] }); goPage('invoices'); });
      const invActs = await page.evaluate(() => { const b = [...document.querySelector('#content .row-acts').children].map((x) => x.getBoundingClientRect()); return [b.length, new Set(b.map((r) => Math.round(r.top))).size]; });
      assert.ok(invActs[0] >= 4 && invActs[1] === 1, 'invoice buttons in one line: ' + invActs);
      await page.evaluate(() => { db.invoices = db.invoices.filter((x) => x.id !== 'i1'); goPage('estimates'); });
      // An estimate from before, with two amounts only, opens and prints too. Numbers with a dot for thousands.
      await page.evaluate(() => { db.estimates.push({ id: 'old', companyId: session.company.id, vehicleId: 'v1', parts: 1200.5, labor: 80, discount: 0, tax: 19, net: 1280.5, total: 1523.8, date: '2026-12-01T10:00:00Z' }); render(); });
      await page.evaluate(() => previewEstimate('old'));
      const oldSheet = await page.frameLocator('.inv-preview-overlay iframe').locator('body').innerText();
      assert.ok(oldSheet.includes('1.523,80') && oldSheet.toUpperCase().includes('ERSATZTEILE') && /Kostenvoranschlag/.test(oldSheet), 'old estimate prints');
      await page.locator('#evpClose').click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'estimate list fits 390px');
      // The buttons of a row stand side by side on a phone, the row is one button high.
      const acts = await page.evaluate(() => { const b = [...document.querySelector('#content .row-acts').children].map((x) => x.getBoundingClientRect()); return [b.length, new Set(b.map((r) => Math.round(r.top))).size, Math.round(document.querySelector('#content tbody tr').getBoundingClientRect().height)]; });
      assert.ok(acts[0] === 4 && acts[1] === 1 && acts[2] < 90, 'buttons in one line: ' + acts);
      // Stock: the head names the part, a minimum of 0 does not warn at 1, a new part keeps 12,50 and its minimum 0.
      await page.evaluate(() => goPage('inventory'));
      const head = await page.locator('#content table thead').innerText();
      assert.ok(!/Name \/ Firma|الاسم \/ الشركة/.test(head), head);
      assert.equal(await page.locator('#content .alert').count(), 0, 'no warning for 1 of 0');
      await page.locator('#add').click();
      await fill({ pt_sku: 'S1', pt_name: 'Luftfilter', pt_qty: '2', pt_minQty: '0', pt_buy: '12,50', pt_sell: '1.019,90' });
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.inventory.length === 2);
      assert.deepEqual(await page.evaluate(() => (({ qty, minQty, buy, sell }) => [qty, minQty, buy, sell])(db.inventory[1])), [2, 0, 12.5, 1019.9]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scrolling at 390px');
      // Journal: the day in Germany, not the UTC day.
      await page.evaluate(() => goPage('journal'));
      await page.locator('#add').click();
      assert.equal(await page.locator('#f_date').inputValue(), '2027-01-01');
      await fill({ f_account: '4930', f_debit: '1.200,50', f_credit: '' });
      await page.locator('#msave').click();
      assert.equal(await page.evaluate(() => db.journal.at(-1).debit), 1200.5);
      // What was written belongs to the account (owner 24.12.2026): a moment after saving it is sent to the server.
      await page.evaluate(() => {
        const got = [];
        const q = () => { const o = { select: () => o, eq: () => o, gte: () => o, order: () => o, range: () => Promise.resolve({ data: [], error: null }), in: () => o }; return o; };
        globalThis.supabaseClient = { from: q, rpc: (_name, a) => (got.push(...a.p_rows), Promise.resolve({ data: { done: a.p_rows.map((r) => ({ id: r.id, rev: 1 })), refused: [] }, error: null })) };
        db.customers.forEach((c, i) => { c.cloudId = c.cloudId || 100 + i; });
        db.vehicles.forEach((v, i) => { v.cloudId = v.cloudId || 200 + i; });
        save();
      });
      await page.clock.runFor(4000);
      await page.waitForFunction(() => Object.keys(db.settings.docBases?.[session.company.id]?.estimates || {}).length >= 2);
      const kinds = await page.evaluate(() => Object.fromEntries(Object.entries(db.settings.docBases[session.company.id]).map(([k, v]) => [k, Object.keys(v).length])));
      assert.ok(kinds.estimates >= 2 && kinds.journal >= 1, JSON.stringify(kinds));
      assert.deepEqual(errors, []);
      await page.close();
      console.log(lang, 'forms OK');
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
