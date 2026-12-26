// Tyre storage (js/reifenlager.js) and the places of the stock (owner 26.12.2026): the real page, synthetic rows, no network.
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
      const errors = [], shot = async (name) => process.env.SHOT && await page.screenshot({ path: process.env.SHOT + lang + '-' + name + '.png', fullPage: false });
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(15000);
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
        return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      });
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function' && globalThis.WP?.Tyres);
      await page.evaluate((lang) => {
        globalThis.printed = [];
        globalThis.exportPrint = (type, id) => printed.push([id, buildDocHTML(type, id)]);
        const company = db.companies[0], at = { companyId: company.id };
        db.settings.uiLang = lang;
        db.customers = [{ id: 'c1', ...at, kdNr: '7', name: 'Max Muster', phone: '0160 111', address: 'Weg 1' }, { id: 'c2', ...at, name: '<b id="evil">Eva</b>' }];
        db.vehicles = [{ id: 'v1', ...at, customerId: 'c1', plate: 'HH-AB 123', make: 'VW', model: 'Golf' }, { id: 'v2', ...at, customerId: 'c2', plate: 'HH-CD 4' }];
        db.inventory = [{ id: 'i1', ...at, sku: 'A1', name: 'Filter', qty: 5, buy: 1, sell: 2, ean: '4001', loc: 'A / 3' }, { id: 'i2', ...at, sku: 'B2', name: 'Kerze', qty: 0, buy: 1, sell: 2 }];
        db.tyreSets = [];
        session = { authId: 'u1', user: { id: 'u1', name: 'Test', email: 't@example.org', role: 'manager' }, company, page: 'tyres' };
        render(true);
      }, lang);
      const root$ = page.locator('#modalRoot'), save = () => root$.locator('#msave').click();
      // Warehouses: a letter, a number or a name; shelves in one go.
      await page.locator('#tyHalls').click();
      await page.fill('#tyhName', 'Halle Süd');
      await page.fill('#tyhShelves', '1-3, Fenster');
      await page.locator('#tyhAdd').click();
      await page.fill('#tyhName', '7');
      await page.fill('#tyhShelves', 'B');
      await page.locator('#tyhAdd').click();
      assert.deepEqual(await page.evaluate(() => WP.Tyres.plan().map((h) => [h.name, h.shelves.map((r) => r.name + ':' + r.cap).join()])), [['7', 'B:1'], ['Halle Süd', '1:1,2:1,3:1,Fenster:1']]);
      assert.deepEqual(await page.evaluate(() => [WP.Tyres.spread('A1-A3'), WP.Tyres.spread('08-10'), WP.Tyres.spread('A, B')]), [['A1', 'A2', 'A3'], ['08', '09', '10'], ['A', 'B']]);
      await page.evaluate(() => closeModal());
      // A set: four boxes, copied from the first, the depth of each wheel its own, the rear in another size.
      await page.locator('#tyNew').click();
      await page.fill('#tyCar', 'hh ab123');
      await page.locator('#tyCar').blur();
      assert.equal(await page.inputValue('#tyCust'), '7 · Max Muster');
      for (const [k, v] of [['#tyVLsize', '205/55 r16 91h'], ['#tyVLbrand', 'Testreif'], ['#tyVLprofile', 'Eis 3'], ['#tyVLdot', '2319'], ['#tyVLdepth', '6,5'], ['#tyVLnote', 'gut']]) await page.fill(k, v);
      await page.locator('[data-ty-copy=VL]').click();
      assert.deepEqual(await page.evaluate(() => ['tyHRsize', 'tyHRbrand', 'tyHRdot', 'tyHRdepth', 'tyHRnote'].map((k) => document.getElementById(k).value)), ['205/55 r16 91h', 'Testreif', '2319', '', '']);
      for (const [k, v] of [['#tyVRdepth', '6'], ['#tyHLdepth', '3'], ['#tyHRdepth', '1.5'], ['#tyHLsize', '225/50 R16'], ['#tyHRsize', '225/50 R16'], ['#tyHall', 'Halle Süd'], ['#tyShelf', '2'], ['#tyNote', '20 Schrauben']]) await page.fill(k, v);
      await page.selectOption('#tySeason', 'w');
      await shot('form');
      assert.deepEqual(await page.evaluate(() => { const y = (p) => document.getElementById('ty' + p + 'depth').getBoundingClientRect(); return [y('VL').x < y('VR').x, y('HL').y > y('VL').y, y('HL').x < y('HR').x, document.documentElement.scrollWidth <= innerWidth + 1]; }), [true, true, true, true], 'the boxes stand as on the car');
      await save();
      const set = () => page.evaluate(() => JSON.parse(JSON.stringify(db.tyreSets.find((x) => x.type === 'set'))));
      const x = await set();
      assert.deepEqual([x.number.slice(0, 3), x.vehicleId, x.customerId, x.plate, x.warehouse, x.shelf, x.status, x.wheels.map((w) => [w.pos, w.depth, w.size].join(' '))], ['RL-', 'v1', 'c1', 'HH-AB 123', 'Halle Süd', '2', 'in', ['VL 6.5 205/55 R16 91H', 'VR 6 205/55 R16 91H', 'HL 3 225/50 R16', 'HR 1.5 225/50 R16']]);
      assert.match(await root$.innerText(), /1,6/, 'worn below the legal limit is said');
      // The customer signs on the screen; a dot is no signature.
      await root$.locator('#tvSign').click();
      await page.locator('.ty-sign [data-k=ok]').click();
      assert.equal(await page.locator('.ty-sign').count(), 1);
      const pen = async () => { const b = await page.locator('.ty-sign canvas').boundingBox(); await page.mouse.move(b.x + 20, b.y + 60); await page.mouse.down(); for (let i = 1; i < 20; i++) await page.mouse.move(b.x + 20 + i * 9, b.y + 60 + (i % 2 ? 30 : -20)); await page.mouse.up(); };
      await pen();
      await shot('sign');
      await page.locator('.ty-sign [data-k=ok]').click();
      await page.waitForFunction(() => db.tyreSets.some((r) => r.signIn));
      const g = (await set()).signIn;
      assert.deepEqual([g.name, g.doc.wheels[3].depth, g.strokes[0].length > 20, JSON.stringify(g).length < 4000], ['Max Muster', 1.5, true, true]);
      await shot('view');
      // What was signed stays on the sheet, whatever is changed later; moving to another shelf is no change.
      await root$.locator('#tvEdit').click();
      await page.fill('#tyHRdepth', '7');
      await page.fill('#tyShelf', '3');
      await save();
      assert.match(await root$.innerText(), lang === 'ar' ? /تعدّل بعد التوقيع/ : /Danach geändert/);
      await root$.locator('#tvPrint').click();
      const [, sheet] = await page.evaluate(() => printed.at(-1));
      assert.match(sheet, /Einlagerungsschein[^]*Max Muster[^]*1,5 mm[^]*<path d="M\d[^]*elektronisch unterschrieben/);
      assert.ok(!sheet.includes('7 mm'));
      // The same car again: the data of last time are offered, the shelf that is taken is named.
      await page.evaluate(() => { closeModal(); tyreModal(null, { vehicleId: 'v1' }); });
      await page.locator('[data-last]').click();
      assert.equal(await page.inputValue('#tyHLsize'), '225/50 R16');
      await page.fill('#tyHall', 'Halle Süd');
      await page.fill('#tyShelf', '3');
      assert.match(await page.locator('#tyFull').innerText(), /HH-AB 123/);
      await page.evaluate(() => closeModal());
      // Another customer, with a name that tries to be markup.
      await page.evaluate(() => tyreModal(null, { vehicleId: 'v2' }));
      await page.fill('#tyVLsize', '195/65 R15');
      await save();
      await page.evaluate(() => { closeModal(); goPage('tyres'); });
      assert.equal(await page.locator('#evil').count(), 0);
      assert.equal(await page.locator('#tyList [data-tyre]').count(), 2);
      await shot('list');
      await page.fill('#tyQ', 'max mus');
      assert.equal(await page.locator('#tyList [data-tyre]').count(), 1);
      await page.fill('#tyQ', '');
      await page.locator('[data-ty-tab=plan]').click();
      assert.equal(await page.locator('.ty-shelf.full').count(), 2);
      await shot('plan');
      // Only the name was kept with the set, and two customers have it: the owner of the car, with address and phone.
      assert.deepEqual(await page.evaluate(() => { const at = { companyId: session.company.id }; db.customers.push({ id: 'c9', ...at, name: 'Max Muster', phone: '0999' }); db.tyreSets.push({ id: 'x9', ...at, type: 'set', number: 'RL-26-0099', status: 'in', vehicleId: 'v1', customerId: '', customerName: 'Max Muster', season: 's', warehouse: '7', shelf: 'B', date: '2026-12-01', wheels: [] }); flushRows();
        const p = WP.Tyres.paper('in:x9'), out = [p.includes('Weg 1'), p.includes('0160 111'), p.includes('0999'), WP.Tyres.button({ customerId: 'c1' }).includes('(2)'), WP.Tyres.button({ customerId: 'c9' })]; db.customers.pop(); db.tyreSets.pop(); flushRows(); return out; }), [true, true, false, true, '']);
      // Lists: all, and one customer alone.
      const paper = await page.evaluate((id) => [WP.Tyres.paper(''), WP.Tyres.paper('customer:' + id), WP.Tyres.paper('label:' + id)], x.id);
      assert.ok(paper[0].includes('HH-AB 123') && paper[0].includes('HH-CD 4') && !paper[0].includes('<b id="evil">'));
      assert.ok(paper[1].includes('HH-AB 123') && !paper[1].includes('HH-CD 4'));
      assert.equal(paper[2].split('Halle Süd / 3').length, 5);
      // Costs: empty lines as long as nothing is set; storage is paid by card now, mounting is paid on collection.
      await page.evaluate(() => { globalThis.pages = []; globalThis.printPage = (h) => pages.push(h); });
      const inSheet = () => page.evaluate((id) => WP.Tyres.paper('in:' + id), x.id);
      assert.match(await inSheet(), /Einlagerung<[^]*border-bottom[^]*☐ bezahlt[^]*☐ noch nicht bezahlt, Zahlung bei Abholung/);
      await page.evaluate((id) => { closeModal(); tyreModal(db.tyreSets.find((r) => r.id === id)); }, x.id);
      for (const [k, v] of [['#tyFee', '49,90'], ['#tyMount', '40'], ['#tyDue', '2027-04-15']]) await page.fill(k, v);
      await save();
      assert.match(await inSheet(), /49,90\s€[^]*nach der Unterschrift[^]*☐ bezahlt[^]*☒ noch nicht bezahlt, Zahlung bei Abholung[^]*40,00\s€[^]*Abholung geplant am:<\/b> 15\.04\.2027/);
      await shot('kosten');
      await page.evaluate(() => { globalThis.reserveInvoiceNumber = (o) => { o.numberSource = 'server'; return Promise.resolve('RE-TEST-0001'); }; globalThis.supabaseClient = null; }); // the counter of the server
      await root$.locator('#tvPay').click();
      assert.equal(await root$.locator('[data-pay=cash]').isDisabled(), true, 'no cash without the signed register');
      assert.deepEqual(await page.evaluate(() => [document.querySelector('#tp_fee').checked, document.querySelector('#tp_mount').checked]), [true, false]);
      await shot('zahlen');
      await root$.locator('[data-pay=card]').click();
      assert.deepEqual(await page.evaluate(() => [document.querySelector('#pay').value, document.querySelector('#henryGross').textContent, document.querySelector('#fcustName').value]), ['card', '49,90', 'Max Muster']);
      await save();
      await page.locator('#askYes').click();
      await page.waitForFunction(() => db.invoices.some((i) => i.tyreSet && i.number));
      await page.locator('[data-tyre-both]').click();
      const paid = await page.evaluate(() => { const i = db.invoices.find((k) => k.tyreSet); return [i.total, i.payment, WP.Payments.balance(i).openAmount, i.number, pages[0].includes('Einlagerungsschein') && pages[0].includes(i.number) && pages[0].includes('class="rechnung'), db.tyreSets.find((r) => r.fee).bills.fee.paid]; });
      assert.deepEqual([paid[0], paid[1], paid[2], paid[4], paid[5]], [49.9, 'card', 0, true, true]);
      assert.ok((await inSheet()).includes('☒ bezahlt am') && (await inSheet()).includes(paid[3]));
      // A cancelled invoice opens the cost again. The mechanic sees the state without seeing invoices.
      assert.deepEqual(await page.evaluate((id) => { const i = db.invoices.find((k) => k.tyreSet), u = session.user, seen = () => (WP.Tyres.paper('in:' + id).match(/☒ bezahlt/g) || []).length, out = [seen()]; u.role = 'mechanic'; out.push(seen()); u.role = 'manager'; i.status = 'storno'; flushRows(); out.push(seen()); delete i.status; flushRows(); return out; }, x.id), [1, 1, 0]);
      // The invoice ends at the agreed sum; where 19 % cannot give it (45,00), one cent less, never more.
      assert.equal(await page.evaluate(() => { let bad = 0; for (let a = 1; a < 160; a++) for (const b of [0, 9.99, 40, 49.9, 35.55, 120]) { const g = [['fee', a + (a % 7) / 10]].concat(b ? [['mount', b]] : []), want = Math.round(g.reduce((n, [, v]) => n + v, 0) * 100); if (Math.round(computeInvoiceTotals(WP.Tyres.lines({ number: 'x' }, g), 0, undefined, true).total * 100) - want < -1 || Math.round(computeInvoiceTotals(WP.Tyres.lines({ number: 'x' }, g), 0, undefined, true).total * 100) > want) bad++; } return [bad, ...[50, 60, 49.9, 45].map((v) => computeInvoiceTotals(WP.Tyres.lines({}, [['fee', v]]), 0, undefined, true).total)].join(); }), '0,50,60,49.9,44.99');
      await page.evaluate(() => { closeModal(); });
      // At the vehicle and the customer the place is shown. Handing out with a signature frees the shelf.
      await page.evaluate(() => vehicleModal(db.vehicles[0]));
      assert.match(await root$.locator('[data-tyres-of]').innerText(), /Halle Süd \/ 3/);
      await page.evaluate(() => { closeModal(); goPage('customers'); });
      await page.locator('#content [data-tyres-of]').first().click();
      assert.equal(await page.locator('#tyList [data-tyre]').count(), 1);
      await page.locator('[data-tyre-out]').click();
      await page.locator('#toSign').click();
      await pen();
      await page.locator('.ty-sign [data-k=ok]').click();
      await page.waitForFunction(() => db.tyreSets.some((r) => r.status === 'out' && r.signOut && r.outDate));
      assert.match(await page.evaluate((id) => WP.Tyres.paper('out:' + id), x.id), /Abholschein[^]*heute erhalten[^]*<path/);
      assert.equal(await page.evaluate(() => WP.Tyres.stored().length), 1);
      // It travels with the numbers of the account, and a mechanic may, the bookkeeper may not.
      assert.deepEqual(await page.evaluate(() => { db.vehicles[0].cloudId = 11; db.customers[0].cloudId = 12; const r = db.tyreSets.find((k) => k.status === 'out'), d = WP.DocSync.encode('tyres', r), back = WP.DocSync.decode('tyres', d, r.companyId), role = session.user.role, can = (k) => { session.user.role = k; return roleCan('tyres'); }, out = [d.vehicleCloud, d.customerCloud, 'vehicleId' in d, back.vehicleId, can('mechanic'), can('warehouse'), can('accountant')]; session.user.role = role; return out; }), ['11', '12', false, 'v1', true, true, false]);
      // Stock: search by every field, one hit opens with Enter (barcode scanner), place and maker are changed there.
      await page.evaluate(() => { closeModal(); goPage('inventory'); });
      await page.fill('#stQ', 'a / 3 filt');
      assert.equal(await page.locator('#stList [data-part]').count(), 1);
      await page.fill('#stQ', '4001');
      await page.press('#stQ', 'Enter');
      await page.fill('#pt_loc', 'B / 9');
      await page.fill('#pt_maker', 'Norka');
      await page.fill('#pt_buy', '1,25');
      await save();
      assert.deepEqual(await page.evaluate(() => { const i = db.inventory[0]; return [i.loc, i.maker, i.buy, i.qty, i.ean, db.inventory.length]; }), ['B / 9', 'Norka', 1.25, 5, '4001', 2]);
      await page.evaluate(() => partModal());
      await page.fill('#pt_sku', 'a1');
      await page.fill('#pt_name', 'x');
      await save();
      assert.equal(await page.evaluate(() => db.inventory.length), 2, 'an article number is there once');
      await page.evaluate(() => closeModal());
      await page.fill('#stQ', '');
      await shot('stock');
      await page.check('#stLow');
      assert.equal(await page.locator('#stList [data-part]').count(), 1);
      assert.deepEqual(errors, []);
      console.log('reifen ' + lang + ' ' + width + ': OK');
      await page.close();
    }
    // Two devices of one workshop: the computer asks, the tablet shows the field by itself, the signature comes back.
    const store = new Map();
    let tick = 0;
    const device = async (width, height, touch) => {
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', hasTouch: touch }), page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', (e) => { throw e; });
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
        return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      });
      await page.exposeFunction('serverRead', () => [...store.values()]);
      await page.exposeFunction('serverPut', (kind, rows) => {
        const done = [], refused = [];
        for (const r of rows) {
          const old = store.get(kind + r.id);
          if ((old?.rev || 0) !== (r.rev || 0)) { refused.push(r.id); continue; }
          const row = { kind, id: r.id, data: r.data, deleted: !!r.deleted, rev: (old?.rev || 0) + 1, updated_at: new Date(Date.UTC(2026, 11, 26) + ++tick * 1000).toISOString() };
          store.set(kind + r.id, row);
          done.push({ id: r.id, rev: row.rev });
        }
        return { done, refused };
      });
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function' && globalThis.WP?.Tyres);
      await page.evaluate(() => {
        WP.signWait = 150;
        const query = () => { const tests = []; let single = 0; const q = { select: () => q, order: () => q, range: () => q, limit: (n) => (single = n, q), eq: (k, v) => (k !== 'company_id' && tests.push((r) => r[k] === v), q), gte: (k, v) => (tests.push((r) => r[k] >= v), q), in: (k, v) => (tests.push((r) => v.includes(r[k])), q),
          not: () => (tests.push((r) => r.data.ask != null), q), then: (ok, no) => serverRead().then((all) => { const data = all.filter((r) => tests.every((t) => t(r))); return { data: single ? data.slice(0, single) : data, error: null }; }).then(ok, no) }; return q; };
        const none = { select: () => none, eq: () => none, then: (ok) => ok({ data: null, error: { message: 'x' } }) };
        globalThis.supabaseClient = { from: (t) => t === 'workshop_docs' ? query() : new Proxy(none, { get: (o, k) => o[k] || (() => none) }), rpc: (name, a) => name === 'workshop_docs_put' ? serverPut(a.p_kind, a.p_rows).then((data) => ({ data, error: null })) : Promise.resolve({ data: null, error: { message: 'x' } }), auth: { getSession: () => Promise.resolve({ data: {} }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } };
        const company = db.companies[0], at = { companyId: company.id };
        db.settings.uiLang = 'de';
        db.customers = [{ id: 'c1', ...at, cloudId: 12, name: 'Max Muster' }];
        db.vehicles = [{ id: 'v1', ...at, cloudId: 11, customerId: 'c1', plate: 'HH-AB 123' }];
        db.tyreSets = [];
        session = { authId: 'u1', user: { id: 'u1', name: 'Test', email: 't@example.org', role: 'manager' }, company, page: 'tyres' };
        render(true);
      });
      return page;
    };
    const desk = await device(1200, 800, false), tab = await device(810, 1080, true);
    await desk.evaluate(async () => { db.tyreSets.push({ id: 't1', companyId: session.company.id, type: 'set', number: 'RL-26-0001', status: 'in', vehicleId: 'v1', customerId: 'c1', season: 'w', warehouse: 'A', shelf: '1', date: '2026-12-26', wheels: [{ pos: 'VL', size: '205/55 R16', depth: 6 }] }); save(); await WP.DocSync.run(true); render(true); });
    await tab.locator('#tyPad').click();
    await tab.locator('.ty-pad').waitFor();
    await desk.locator('[data-tyre=t1]').click();
    await desk.locator('#tvFar').click();
    await desk.locator('.ty-wait').waitFor();
    // Taken back at the computer: the field on the tablet disappears again.
    await tab.locator('.ty-sign canvas').waitFor();
    assert.match(await tab.locator('.ty-sign').innerText(), /Reifen übergeben[^]*HH-AB 123[^]*205\/55 R16[^]*6 mm/);
    if (process.env.SHOT) await tab.screenshot({ path: process.env.SHOT + 'tablet.png' });
    await desk.locator('.ty-wait button').click();
    await tab.locator('.ty-sign').waitFor({ state: 'detached' });
    const draw = async () => { const b = await tab.locator('.ty-sign canvas').boundingBox(); await tab.mouse.move(b.x + 30, b.y + 80); await tab.mouse.down(); for (let i = 1; i < 20; i++) await tab.mouse.move(b.x + 30 + i * 12, b.y + 80 + (i % 2 ? 40 : -30)); await tab.mouse.up(); await tab.locator('.ty-sign [data-k=ok]').click(); };
    await desk.waitForFunction(() => !db.tyreSets[0].ask && !document.querySelector('.ty-wait'));
    // The customer presses Cancel: the computer stops waiting, nothing is signed.
    await desk.locator('#tvFar').click();
    await tab.locator('.ty-sign [data-k=no]').click();
    await desk.locator('.ty-wait').waitFor({ state: 'detached' });
    assert.deepEqual(await desk.evaluate(() => [!!db.tyreSets[0].signIn, !!db.tyreSets[0].ask]), [false, false]);
    await desk.locator('#tvFar').click();
    await tab.locator('.ty-sign canvas').waitFor();
    await draw();
    await desk.waitForFunction(() => db.tyreSets[0].signIn && !document.querySelector('.ty-wait'));
    assert.deepEqual(await desk.evaluate(() => [db.tyreSets[0].status, db.tyreSets[0].signIn.name, 'ask' in db.tyreSets[0], db.tyreSets.length, document.querySelector('#modalRoot').innerText.includes('Annahme · Max Muster')]), ['in', 'Max Muster', false, 1, true]);
    // The same way for handing out. After a restart the tablet is again the screen to sign on, holding the button ends it.
    await tab.evaluate(() => { document.querySelector('.ty-pad').remove(); });
    await tab.waitForTimeout(500);
    await tab.evaluate(() => { goPage('tyres'); });
    await tab.locator('.ty-pad').waitFor();
    await desk.locator('#tvOut').click();
    await desk.locator('#toFar').click();
    await tab.locator('.ty-sign canvas').waitFor();
    assert.match(await tab.locator('.ty-sign').innerText(), /Reifen erhalten/);
    await draw();
    await desk.waitForFunction(() => db.tyreSets[0].status === 'out' && db.tyreSets[0].signOut);
    const hold = await tab.locator('.ty-pad button').boundingBox();
    await tab.mouse.move(hold.x + 20, hold.y + 10);
    await tab.mouse.down();
    await tab.waitForTimeout(2300);
    await tab.mouse.up();
    await tab.locator('.ty-pad').waitFor({ state: 'detached' });
    assert.equal(await tab.evaluate(() => sessionStorage.getItem('tabahPad')), null);
    console.log('reifen two devices: OK');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
