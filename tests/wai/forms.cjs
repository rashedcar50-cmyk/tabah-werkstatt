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
      page.setDefaultTimeout(6000);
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
      await page.evaluate(() => financeModal('estimate'));
      await fill({ fp: '100,50', fl: '50', fd: '10', ft: '19' });
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.estimates.length === 1);
      assert.deepEqual(await page.evaluate(() => (({ parts, labor, discount, net, total }) => [parts, labor, discount, net, total])(db.estimates[0])), [100.5, 50, 10, 140.5, 167.2]);
      await page.evaluate(() => financeModal('estimate'));
      await fill({ fp: '1.200,50', fl: '٨٠', fd: '0', ft: '19' });
      await page.locator('#msave').click();
      await page.waitForFunction(() => db.estimates.length === 2);
      assert.deepEqual(await page.evaluate(() => [db.estimates[1].parts, db.estimates[1].labor, db.estimates[1].total]), [1200.5, 80, 1523.8]);
      // Stock: the head names the part, a minimum of 0 does not warn at 1, a new part keeps 12,50 and its minimum 0.
      await page.evaluate(() => goPage('inventory'));
      const head = await page.locator('#content table thead').innerText();
      assert.ok(!/Name \/ Firma|الاسم \/ الشركة/.test(head), head);
      assert.equal(await page.locator('#content .alert').count(), 0, 'no warning for 1 of 0');
      await page.locator('#add').click();
      await fill({ f_sku: 'S1', f_name: 'Luftfilter', f_qty: '2', f_minQty: '0', f_buy: '12,50', f_sell: '1.019,90' });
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
