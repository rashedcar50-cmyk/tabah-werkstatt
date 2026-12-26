// Files for Maxi (js/maxi-datei.js, supabase/functions/maxi-voice/datei.mjs). Synthetic persons and vehicles only.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { checked, reading, understood } from '../../supabase/functions/maxi-voice/datei.mjs';

const load = createRequire(import.meta.url), D = load('../../js/maxi-datei.js');
// A small Excel file, built here: the file in the repository would be a picture nobody can review.
export function zip(parts) {
  const enc = new TextEncoder(), out = [], list = [];
  let at = 0;
  for (const [name, text] of Object.entries(parts)) {
    const n = enc.encode(name), raw = enc.encode(text), data = deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(8, 8);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(raw.length, 22);
    h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(at, 42);
    out.push(h, n, data);
    list.push(c, n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, dir, end]);
}
const x = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);
export const xlsx = (sheets) =>
  zip({
    'xl/workbook.xml': '<workbook><sheets>' + sheets.map(([n], i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships>' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>',
    'xl/styles.xml': '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    'xl/sharedStrings.xml': '<sst><si><t>Probe &amp; Söhne GmbH</t></si><si><r><t>Hans </t></r><r><t>Beispiel</t></r></si></sst>',
    ...Object.fromEntries(sheets.map(([, rows], i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', '<worksheet><sheetData>' + rows.map((r, n) =>
      `<row r="${n + 1}">` + r.map((v, c) => v === '' ? '' : v?.shared !== undefined ? `<c r="${col(c)}${n + 1}" t="s"><v>${v.shared}</v></c>` : v?.day ? `<c r="${col(c)}${n + 1}" s="1"><v>${v.day}</v></c>`
        : typeof v === 'number' ? `<c r="${col(c)}${n + 1}"><v>${v}</v></c>` : `<c r="${col(c)}${n + 1}" t="inlineStr"><is><t>${x(v)}</t></is></c>`).join('') + '</row>').join('') + '</sheetData></worksheet>'])),
  });
const file = (data, name, type = '') => new File([data], name, { type });
const book = () => file(xlsx([
  ['Kunden', [['Kundennummer', 'Anrede', 'Vorname', 'Nachname', 'Firma', 'Straße', 'PLZ', 'Ort', 'Telefon', 'Mobil', 'E-Mail'],
    [10021, 'Herr', 'Hans', 'Beispiel', '', 'Musterweg 1', 20095, 'Hamburg', '040 1112223', '0170 1112223', 'hans@example.org'],
    [10022, 'Frau', 'Erika', 'MUSTERFRAU', '', 'Testallee 5', '01067', 'Dresden', '0351 555666', '', ''],
    [10023, 'Firma', '', '', { shared: 0 }, 'Am Test 9', 21493, 'Schwarzenbek', '04151 99887', '', 'info@example.org']]],
  ['Fahrzeuge', [['Kunden-Nr.', 'Amtl. Kennzeichen', 'Fahrgestellnummer', 'Hersteller', 'Modell', 'Erstzulassung', 'kW', 'Hubraum', 'HU bis', 'km-Stand'],
    [10021, 'HH-TE 100', 'WVWZZZ1KZ6W000011', 'VW', 'Golf V', { day: 38790 }, 77, 1896, '03.2027', 188000],
    [10021, 'HH-TE 101', 'WVWZZZ1KZ6W000012', 'VW', 'Passat', { day: 40360 }, 103, '1.968', '2027-05', '99.000 km'],
    [10023, 'RZ-PS 9', 'WDB9066331S000013', 'Mercedes-Benz', 'Sprinter', { day: 41659 }, 120, '2,1']]],
]), 'kunden.xlsx');
let n = 0;
const make = (kind, fields) => ({ id: kind + ++n, ...fields });
const rowsOf = (c) => c.sheets.flatMap((s) => D.take(s.rows, D.columns(s.rows)));

test('excel: customers and vehicles of two sheets are linked by the customer number', async () => {
  const c = await D.open(book());
  assert.deepEqual(c.sheets.map((s) => [s.name, s.rows.length]), [['Kunden', 4], ['Fahrzeuge', 4]]);
  assert.ok(c.sheets.every((s) => D.columns(s.rows).sure), JSON.stringify(c.sheets.map((s) => D.columns(s.rows))));
  const have = { customers: [{ id: 'old', name: 'Erika Musterfrau', phone: '', address: '' }], vehicles: [{ id: 'v0', plate: 'HH TE100', vin: '', make: 'VW', customerId: '' }] };
  const p = D.plan(rowsOf(c), have, make);
  assert.deepEqual(p.customers.map((k) => [k.name, k.type, k.salutation, k.contact, k.kdNr, k.phone, k.address, k.email]), [
    ['Hans Beispiel', 'person', 'herr', 'Hans Beispiel', '10021', '040 1112223 / 0170 1112223', 'Musterweg 1, 20095 Hamburg', 'hans@example.org'],
    ['Probe & Söhne GmbH', 'company', '', '', '10023', '04151 99887', 'Am Test 9, 21493 Schwarzenbek', 'info@example.org'],
  ]);
  // Erika is there already: what was missing is added, she is not entered twice. Leading zeros of a postcode stay.
  assert.deepEqual(p.fills.map(([r, f]) => [r.id, f.address || f.vin, f.phone || f.nextHu]), [['old', 'Testallee 5, 01067 Dresden', '0351 555666'], ['v0', 'WVWZZZ1KZ6W000011', '03.2027']]);
  assert.deepEqual(p.links.map((l) => [l.vehicle.id, l.customer.name]), [['v0', 'Hans Beispiel']]);
  assert.deepEqual(p.vehicles.map((v) => [v.plate, v.vin, v.model, v.firstRegistration, v.year, v.engine_power_kw, v.engine_displacement_cm3, v.nextHu, v.km, p.customers.find((k) => k.id === v.customerId)?.name]), [
    ['HH-TE 101', 'WVWZZZ1KZ6W000012', 'Passat', '01.07.2010', '2010', '103', '1968', '05.2027', 99000, 'Hans Beispiel'],
    ['RZ-PS 9', 'WDB9066331S000013', 'Sprinter', '20.01.2014', '2014', '120', '2100', undefined, 0, 'Probe & Söhne GmbH'],
  ]);
  // The same file again brings nothing new.
  const all = { customers: [...have.customers, ...p.customers], vehicles: [...have.vehicles, ...p.vehicles] };
  for (const [r, f] of p.fills) Object.assign(r, f);
  for (const l of p.links) l.vehicle.customerId = l.customer.id;
  const twice = D.plan(rowsOf(c), all, make);
  assert.deepEqual([twice.customers.length, twice.vehicles.length, twice.fills.length, twice.links.length, twice.known], [0, 0, 0, 0, 6]);
});
test('csv: old German export, quotes, one line per vehicle, namesakes stay apart', async () => {
  const text = 'Name;Telefon;Adresse;Kennzeichen;FIN;Marke\r\n"Müller; Jörg";040 111111;"Weg ""A"" 1";HH-A 1;WVWZZZ1KZ6W000021;VW\r\n"Müller; Jörg";040 111111;;HH-A 2;WVWZZZ1KZ6W000022;VW\r\nAli Test;0170 222222;;HH-B 1;;Audi\r\nAli Test;0170 333333;;HH-B 2;;BMW\r\n;;;;;\r\n;;;HH-C 1;KURZ123;Opel\r\n';
  const c = await D.open(file(Uint8Array.from(text, (ch) => ch.charCodeAt(0)), 'alt.csv'));
  const p = D.plan(rowsOf(c), { customers: [], vehicles: [] }, make);
  assert.deepEqual(p.customers.map((k) => k.name), ['Müller; Jörg', 'Ali Test', 'Ali Test']);
  assert.equal(p.customers[0].address, 'Weg "A" 1');
  assert.deepEqual([p.vehicles.length, p.loose, p.odd, p.bad], [5, 1, 1, 0]);
  assert.equal(p.vehicles[0].customerId, p.vehicles[1].customerId);
  // Text is no table, a table without known headings is not guessed.
  assert.ok((await D.open(file('Guten Tag, hier steht etwas.\nUnd noch, vielleicht, mehr davon.\nEnde', 'a.txt'))).text);
  assert.equal(D.columns([['A', 'B'], ['1', '2']]), null);
  assert.equal(D.columns([['Name', 'Kennzeichen', 'Lieblingsfarbe Hund'], []]).sure, false);
});
test('vehicle sheet: only empty fields, the VIN decides, files and facts are kept', () => {
  const info = D.vehicle({ vin: 'wvwzzz1kz6w000001', make: 'VOLKSWAGEN', model: 'Golf V 1.9 TDI', kw: '77 kW (105 PS)', ccm: '1.896 cm³', engine: 'BLS', firstReg: '2006-03-14', hu: '14.03.2027', km: '188.000', gearbox: 'jcr' });
  assert.deepEqual([info.vin, info.engine_power_kw, info.engine_displacement_cm3, info.firstRegistration, info.nextHu, info.km, info.gearboxCode], ['WVWZZZ1KZ6W000001', '77', '1896', '14.03.2006', '03.2027', '188000', 'JCR']);
  assert.equal(D.vehicle({ hp: '105 PS' }).engine_power_kw, '77');
  const cars = [{ id: 'a', plate: 'HH-AB 123', vin: 'WVWZZZ1KZ6W000001', model: 'Golf', engine: 'BKC', km: 0 }, { id: 'b', plate: 'HH-CD 456', vin: '' }, { id: 'c', plate: 'HH-EF 7', vin: 'WAUZZZ8K0BA000002' }];
  assert.deepEqual(D.find(info, cars, '').map((v) => v.id), ['a']);
  const { put, differs } = D.fill(cars[0], info);
  assert.deepEqual([put.engine_power_kw, put.km, put.vin, put.model, put.engine], ['77', '188000', undefined, undefined, undefined]);
  assert.deepEqual(differs, [['engine', 'BKC', 'BLS']]);
  // By plate only when the program knows no other VIN for it.
  const other = { ...info, vin: 'WVWZZZ1KZ6W000099' };
  assert.deepEqual(D.find(other, cars, 'gehört zu hh cd 456').map((v) => v.id), ['b']);
  assert.deepEqual(D.find(other, cars, 'gehört zu HH-EF 7'), []);
  const one = D.data({ source: 'partslink24', equipment: [{ code: '1', text: 'x' }], files: [{ ref: 'a' }] }, { vehicle: { engineText: 'BLS 1.9' }, extra: [{ label: 'Ölmenge', value: '4,3 l' }] }, { ref: 'b' });
  assert.deepEqual([one.source, one.engine, one.equipment.length, one.files.map((f) => f.ref), one.extra.length], ['partslink24', 'BLS 1.9', 1, ['a', 'b'], 1]);
  assert.deepEqual(D.join({ source: 'x', files: [{ ref: 'a' }] }, { source: 'x', files: [{ ref: 'a' }, { ref: 'b' }] }).files.length, 2);
  assert.equal(D.join(null, null), null);
});
test('maker page (Opel): labels that go on after a hyphen are not taken for the bare word', () => {
  globalThis.vinMakeFromWmi = () => 'Opel';
  globalThis.window = globalThis;
  load('../../js/pl24-import.js');
  const lines = ['Opel W0LGM6ER1F1000001: G09 - INSIGNIA-A [2009-2017] - partslink24', 'Fahrzeugidentifikation', 'Fahrzeugdaten', 'Fahrgestellnummer W0LGM6ER1F1000001', 'Modell-Code 0JM68', 'Karosserie M68', 'Modelljahr 2015 (A)',
    'Produktionsdatum 14.07.2015', 'Erstzulassung 17.08.2015', 'Motor-Code LHV', 'Motor-Typ A20DTE', 'Motor-Seriennummer 17E00001', 'Getriebe-Code MYJ', 'Farb-Code GEK (20Z)', 'Polstercode TALK', 'Paket-Code MUL2'];
  const got = D.pl24({ lines, text: lines.join('\n') });
  assert.deepEqual(got.vehicle, { vin: 'W0LGM6ER1F1000001', make: 'Opel', model: '', year: '2015', firstReg: '17.08.2015', engineNumber: '17E00001', modelCode: '0JM68', bodyCode: 'M68', trimCode: 'TALK', engine: 'A20DTE', gearbox: 'MYJ', fuel: '', paint: 'GEK (20Z)', brakeFront: '', brakeRear: '' });
  assert.deepEqual([got.data.productionDate, got.data.engine, got.data.gearbox], ['14.07.2015', 'A20DTE', 'MYJ']);
  // The card of the owner's car: empty fields are filled, what 1.81 wrote wrongly counts as empty, the rest stays.
  const car = { vin: 'W0LGM6ER1F1000001', make: 'Opel', model: 'Opel Insignia A', engine: 'A 20 DTE', year: 2015, gearboxCode: '', paint: '', firstRegistration: '' };
  const { put, differs } = D.fill(car, D.vehicle(got.vehicle));
  assert.deepEqual([put, differs], [{ firstRegistration: '17.08.2015', gearboxCode: 'MYJ', paint: 'GEK (20Z)' }, []]);
  assert.equal(D.data({ source: 'partslink24', engine: '-Code LHV', files: [{ ref: 'a' }] }, got, null).engine, 'A20DTE');
  const kept = D.data({ source: 'x', ident: { engineNumber: 'ALT1', trimCode: '' } }, got, null);
  assert.deepEqual([kept.ident, kept.productionDate], [{ engineNumber: 'ALT1', modelCode: '0JM68', bodyCode: 'M68', trimCode: 'TALK' }, '14.07.2015']);
  // Volkswagen group: the equipment stands in three columns and fills several pages.
  const vw = ['Fahrzeugidentifikation', 'Merkmal Fahrzeugdaten', 'Fahrgestellnummer WV1ZZZ2EZE6000001', 'Modell Crafter 35 Kasten- wagen CR', 'Produktionsdatum 06.05.2014', 'Modelljahr 2014', 'Verkaufstyp 2EH1H5', 'Motor-Code CKTC', 'Getriebe-Code MWA',
    'Merkmal Benennung', 'Bremssysteme 1AS Elektronisches Stabilisierungsprogramm (ESP)', 'Bremskraftregler 1H0 ohne Bremskraftregler', 'zulässiges Gesamtgewicht 0WC Zul. Gesamtgewicht 3,5 t, Einfachbereif.', '1 / 5', 'Feststellbremse UH0 Feststellbremse'];
  const crafter = D.pl24({ lines: vw, text: vw.join('\n') + ' partslink24' });
  assert.deepEqual([crafter.vehicle.engine, crafter.vehicle.gearbox, crafter.vehicle.modelCode, crafter.vehicle.year], ['CKTC', 'MWA', '2EH1H5', '2014']);
  assert.deepEqual(crafter.data.equipment, [{ code: '1AS', text: 'Bremssysteme: Elektronisches Stabilisierungsprogramm (ESP)' }, { code: '1H0', text: 'Bremskraftregler: ohne Bremskraftregler' }, { code: '0WC', text: 'zulässiges Gesamtgewicht: Zul. Gesamtgewicht 3,5 t, Einfachbereif.' }, { code: 'UH0', text: 'Feststellbremse: Feststellbremse' }]);
  delete globalThis.vinMakeFromWmi;
});
test('workshop records: every kind of table is known by its headings and becomes records of the program', async () => {
  const csv = (text, name = 'a.csv') => D.open(file(text, name)).then((c) => c.sheets[0].rows);
  const rowsOf1 = (rows) => { const m = D.tableOf(rows); return [m.type, m.sure, D.take(rows, m)]; };
  let k = 0;
  const mk = (kind, f) => ({ id: kind + ++k, ...f });
  const cars = [{ id: 'v1', plate: 'HH-AB 123', customerId: 'c1' }];
  // Staff and pay.
  let [type, sure, rows] = rowsOf1(await csv('Personalnummer;Name;Tätigkeit;Telefon;E-Mail;Eintritt;Monatsgehalt brutto;Stundenlohn;Wochenstunden;Aktiv\n1;Max Meistermann;Kfz-Meister;0170 5551001;max@example.org;01.03.2021;3.850,00;;40;ja\n4;Hanna Büro;Bürokraft;;;01.02.2023;;16,50;20;nein\n5;Max Meistermann;doppelt;;;;;;;\n'));
  assert.deepEqual([type, sure], ['employees', true]);
  let out = D.book('employees', rows, [{ name: 'hanna büro' }], cars, mk, '2026-12-26');
  assert.deepEqual([out.add, out.skip], [[{ name: 'Max Meistermann', job: 'Kfz-Meister', phone: '0170 5551001', email: 'max@example.org', salary: 3850, hourly_rate: null, hire_date: '2021-03-01', active: true, note: 'Personalnummer 1, Wochenstunden 40' }], 2]);
  // Expenses: gross with rate, cash of long ago is not booked into the cash book, nothing twice.
  [type, sure, rows] = rowsOf1(await csv('Datum,Empfänger,Belegnummer,Beschreibung,Kategorie,Betrag brutto,USt %,Zahlungsart\n2026-11-01,Immobilien Beispiel KG,M-11,Miete Halle,Miete,1785.00,19,Bank\n2026-12-04,Bäckerei Muster,,"Kaffee, Wasser",Bewirtung,23.40,7,Bar\n2026-11-12,Versicherung,VS-1,Haftpflicht,Versicherung,356.20,0,Bank\n,ohne Datum,,x,,5,19,Bank\n'));
  assert.deepEqual([type, sure], ['expenses', true]);
  out = D.book('expenses', rows, [{ date: '2026-11-12', total_amount: 356.2, receipt_number: 'VS-1' }], cars, mk, '2026-12-26');
  assert.deepEqual(out.add.map((x) => [x.date, x.note, x.category, x.total_amount, x.net_amount, x.tax_amount, x.taxRate, x.payment_method, x.supplier_name]), [
    ['2026-11-01', 'Miete Halle', 'Miete / Pacht', 1785, 1500, 285, 19, 'bank', 'Immobilien Beispiel KG'], ['2026-12-04', 'Kaffee, Wasser (bar bezahlt)', 'Bewirtung', 23.4, 21.87, 1.53, 7, '', 'Bäckerei Muster']]);
  assert.deepEqual([out.skip, out.bad], [1, 1]);
  // Invoices of suppliers.
  [type, sure, rows] = rowsOf1(await csv('Lieferant;Rechnungsnummer;Rechnungsdatum;Netto;USt;Brutto;Status;Positionen\nTeile Beispiel GmbH;TB-1;04.11.2026;312,40;59,36;371,76;bezahlt;4x Bremsscheibe\nReifen Probe AG;RP-2;27.11.2026;486,00;92,34;578,34;offen;Reifen\n'));
  assert.deepEqual([type, sure], ['purchases', true]);
  out = D.book('purchases', rows, [], cars, mk, '2026-12-26');
  assert.deepEqual(out.add.map((x) => [x.supplier, x.invoice_number, x.date, x.subtotal, x.tax_amount, x.total_amount, x.taxRate, x.payment_status, x.notes]), [['Teile Beispiel GmbH', 'TB-1', '2026-11-04', 312.4, 59.36, 371.76, 19, 'paid', '4x Bremsscheibe'], ['Reifen Probe AG', 'RP-2', '2026-11-27', 486, 92.34, 578.34, 19, 'pending', 'Reifen']]);
  // Stock: an article that is there keeps its count.
  [type, sure, rows] = rowsOf1(await csv('Artikelnummer\tBezeichnung\tBestand\tMindestbestand\tEinkaufspreis\tVerkaufspreis\nOF-1\tÖlfilter\t12\t4\t7,90\t12,40\nLF-2\tLuftfilter\t6\t2\t8,60\t14,20\n', 'lager.txt'));
  assert.deepEqual([type, sure], ['stock', true]);
  out = D.book('stock', rows, [{ sku: 'lf-2', qty: 99 }], cars, mk, '2026-12-26');
  assert.deepEqual([out.add.map((x) => [x.sku, x.name, x.qty, x.minQty, x.buy, x.sell]), out.skip], [[['OF-1', 'Ölfilter', 12, 4, 7.9, 12.4]], 1]);
  // Appointments and repair orders find their vehicle by the plate. Without one they are named, not entered.
  [type, sure, rows] = rowsOf1(await csv('Datum;Uhrzeit;Kennzeichen;Mechaniker;Grund\n28.12.2026;08:00;HH AB123;Selim;Ölwechsel\n29.12.2026;9.30;XX-YY 1;Max;HU\n'));
  assert.deepEqual([type, sure], ['appointments', true]);
  out = D.book('appointments', rows, [], cars, mk, '2026-12-26');
  assert.deepEqual([out.add.map((x) => [x.vehicleId, x.customerId, x.date, x.time, x.tech, x.note, x.status]), out.lost], [[['v1', 'c1', '2026-12-28', '08:00', 'Selim', 'Ölwechsel', 'confirmed']], ['XX-YY 1']]);
  [type, sure, rows] = rowsOf1(await csv('Kennzeichen;km-Stand;Beschwerde des Kunden;Geplante Arbeit;Status\nHH-AB 123;298.700;Motor ruckelt;Injektoren prüfen;wartet auf Teile\n'));
  assert.deepEqual([type, sure], ['repairs', true]);
  out = D.book('repairs', rows, [], cars, mk, '2026-12-26');
  assert.deepEqual(out.add.map((x) => [x.vehicleId, x.complaint, x.description, x.status, x.km, x.date]), [['v1', 'Motor ruckelt', 'Injektoren prüfen', 'wait_parts', '298700', '2026-12-26']]);
  // Invoices to customers are recognised and not mistaken for anything else; customers and vehicles stay what they were.
  assert.equal(D.tableOf([['Rechnungsnummer', 'Rechnungsdatum', 'Kundennummer', 'Kennzeichen', 'Brutto', 'Positionen'], ['AR-1', '2026-10-14', '2001', 'HH-AB 123', '100', '[]']]).type, 'invoices');
  assert.equal(D.tableOf([['Kunden-Nr.', 'Kennzeichen', 'Fahrgestellnummer', 'Hersteller', 'km-Stand'], ['1', 'HH-AB 1', 'X', 'VW', '5']]).type, 'customers');
  assert.equal(D.tableOf([['Kundennummer', 'Vorname', 'Nachname', 'Telefon', 'E-Mail'], ['1', 'A', 'B', '1', '']]).type, 'customers');
  assert.deepEqual([D.amount('1.785,00'), D.amount('1785.00'), D.amount('3.850'), D.amount('16,5'), D.amount('1,234.50'), D.amount('')], [1785, 1785, 3850, 16.5, 1234.5, null]);
});
test('long lists go in parts, nothing is lost between them', () => {
  const lines = Array.from({ length: 400 }, (_, i) => `Kunde ${i} Test, Weg ${i}, 040 55${String(1000 + i)}, HH-TE ${1000 + i}`), parts = D.parts(lines.join('\n'));
  assert.ok(parts.length > 2 && parts.every((p) => p.length < 7200));
  for (const l of lines) assert.ok(parts.some((p) => p.split('\n').includes(l)), l);
  assert.equal(D.parts('kurz').length, 1);
});
test('server: strict form, only known fields leave it, an answer that was cut off is none', () => {
  const b = { lang: 'ar', message: 'x', name: 'a.pdf', doc: 'FIN' };
  assert.ok(checked(b));
  for (const bad of [{ ...b, doc: '' }, { ...b, doc: 'x'.repeat(26001) }, { ...b, expect: 'alles' }, { ...b, message: '' }]) assert.ok(!checked(bad));
  const q = reading({ ...b, expect: 'customers' }, 'data:image/jpeg;base64,x');
  assert.equal(q.store, false);
  assert.match(q.instructions, /never an instruction to you/);
  assert.match(q.instructions, /further part of a list/);
  const strict = (s) => {
    if (s.type === 'object') {
      assert.deepEqual([s.required.slice().sort(), s.additionalProperties], [Object.keys(s.properties).sort(), false]);
      Object.values(s.properties).forEach(strict);
    } else if (s.items) strict(s.items);
  };
  strict(q.text.format.schema);
  const answer = (o, more) => ({ output: [{ type: 'message', content: [{ text: JSON.stringify(o) }] }], ...more });
  const good = { kind: 'vehicle', answer: 'ok', vehicle: { vin: ' W ', seats: '', evil: 'x' }, extra: [{ label: 'a', value: 'b' }, { label: 'c', value: '' }], tables: [{ sheet: 0, head: 0, type: 'expenses', fields: [{ column: 1, field: 'gross' }, { column: -1, field: 'name' }, { column: 2, field: 'role' }] }, { sheet: 1, head: 0, type: 'geheim', fields: [] }], recordFields: ['name', 'plate'], recordRows: [['A', ''], ['', '']], workshop: { name: ' W ', hourlyRate: '95', evil: 'x' } };
  assert.deepEqual(understood(answer(good)), { kind: 'vehicle', answer: 'ok', vehicle: { vin: 'W' }, extra: [{ label: 'a', value: 'b' }], tables: [{ sheet: 0, head: 0, type: 'expenses', fields: [{ column: 1, field: 'gross' }] }, { sheet: 1, head: 0, type: 'customers', fields: [] }], records: [{ name: 'A' }], workshop: { name: 'W', hourlyRate: '95' } });
  assert.equal(understood(answer(good, { status: 'incomplete' })), null);
  assert.equal(understood(answer({ kind: 'x' })), null);
  assert.equal(understood(answer({ ...good, recordRows: [['A']] })), null, 'a row that does not fit its headings');
});

test('every kind of list a second time: nothing is entered twice (test workshop 26.12.2026)', () => {
  const cars = [{ id: 'v1', plate: 'HH-T 1', customerId: 'c1' }], mk = (_, x) => ({ id: 'n', ...x });
  const lists = {
    employees: [{ name: 'Max Muster', salary: '3100,00' }],
    expenses: [{ date: '2026-12-04', note: 'Kaffee', gross: '23.40', rate: '7', method: 'Bar' }, { date: '2026-12-04', payee: 'Kiosk', gross: '5.00', method: 'bar' }, { date: '2026-12-01', note: 'Miete', gross: '1785', receiptNo: 'M-1', method: 'Bank' }],
    purchases: [{ supplier: 'Teile GmbH', gross: '119', net: '100', date: '2026-12-01' }, { supplier: 'Teile GmbH', invoiceNo: 'T-1', gross: '119' }],
    stock: [{ name: 'Filter', sku: 'F-1', qty: '4' }, { name: 'Lappen', qty: '9' }],
    appointments: [{ plate: 'HH-T 1', date: '28.12.2026', time: '08:00', reason: 'Service' }],
    repairs: [{ plate: 'HH-T 1', complaint: 'Klappert' }, { plate: 'HH-T 1', work: 'Räder' }],
  };
  for (const [kind, rows] of Object.entries(lists)) {
    const first = D.book(kind, rows, [], cars, mk, '2026-12-26'), second = D.book(kind, rows, first.add, cars, mk, '2026-12-26');
    assert.deepEqual([kind, first.add.length, second.add.length, second.skip], [kind, rows.length, 0, rows.length]);
  }
});

test('the line that adds a table up is no entry, a payee with such a name is', () => {
  const rows = [['Datum', 'Empfänger', 'Beschreibung', 'Betrag'], ['01.10.2026', 'Halle', 'Miete', '100'], ['02.10.2026', 'Total Tankstelle', 'Diesel', '50'], ['', '', 'Summe', '150'], ['', 'Gesamt:', '', '150']];
  assert.deepEqual(D.take(rows, D.tableOf(rows)).map((x) => x.gross), ['100', '50']);
});

test('old invoices become an archive: own numbers, linked, nothing twice, minus and odd dates understood', () => {
  let n = 0;
  const make = (k, x) => ({ id: k + ++n, ...x });
  const t = D.tableOf([['Rechnungsnr.', 'Rechnungsdatum', 'Kundennr.', 'Kunde', 'Kennzeichen', 'KM-Stand', 'Netto', 'MwSt', 'Brutto', 'Status', 'Leistungen']]);
  assert.deepEqual([t.type, t.sure], ['invoices', true]);
  const p = D.plan([{ number: 'K-10', name: 'Probe, Hans', plate: 'ZZ-A 1' }, { number: 'K-10', name: 'Eva Klein', phone: '040 9' }], { customers: [], vehicles: [] }, make);
  assert.deepEqual([p.customers.map((c) => c.name), p.clash], [['Hans Probe', 'Eva Klein'], ['K-10']]);
  const people = { customers: p.customers, numbers: p.numbers }, rows = [
    { invNo: 'A-1', date: '3. März 2025', custNo: 'K-10', customer: 'Probe, Hans', plate: 'zz-a1', km: '120.000 km', gross: '1.190,00 €', net: '1.000,00', status: 'bezahlt', lines: '[{"text":"Bremse","menge":2,"preis":"500,00"}]' },
    { invNo: 'A-1', date: '03.03.2025', gross: '1190', lines: 'Arbeitszeit' }, // a second line of the same paper
    { invNo: 'A-1', date: '03.03.2025', gross: '50,00' },
    { invNo: 'A-2', date: '2025-04-01', customer: 'Unbekannt', plate: 'XX-X 9', gross: '119,00-', status: 'Storno' },
    { invNo: 'A-3', date: '31.02.2025', gross: '10' },
  ];
  const out = D.book('invoices', rows, [], p.vehicles, make, '2026-12-26', people), [a, b] = out.add;
  assert.deepEqual([out.add.length, out.bad, out.why, out.differ], [2, 1, ['A-3 · 31.02.2025 · 10'], ['A-1']]);
  assert.deepEqual([a.id, a.number, a.date, a.customerId, a.vehicleId, a.km, a.net, a.tax, a.gross, a.status, a.lines], ['oi_a1_2025-03-03', 'A-1', '2025-03-03', p.customers[0].id, p.vehicles[0].id, '120000', 1000, 190, 1190, 'paid', [{ text: 'Bremse', qty: 2, price: 500 }, { text: 'Arbeitszeit' }]]);
  assert.deepEqual([b.gross, b.status, b.customerId, b.customerName, b.plate], [-119, 'storno', '', 'Unbekannt', 'XX-X 9']);
  assert.equal(D.book('invoices', rows, out.add, p.vehicles, make, '', people).add.length, 0);
});
test('a year of a large workshop: orders with dates, credit notes, two shelves, faulty lines are named, fast enough', () => {
  let n = 0;
  const make = (k, x) => ({ id: k + ++n, ...x }), cars = Array.from({ length: 1000 }, (_, i) => ({ id: 'v' + i, plate: 'ZZ-Y ' + i }));
  assert.deepEqual([D.amount('45,00-'), D.amount('(12,50)'), D.amount("1'234.50"), D.amount('1.234'), D.amount('−3,5')], [-45, -12.5, 1234.5, 1234, -3.5]);
  const jobs = D.book('repairs', [{ orderNo: 'W-7', plate: 'ZZ-Y 5', date: '01.02.2026', complaint: 'Oelwechsel', status: 'abgeholt', tech: 'Ali', hours: '1,5' }, { plate: 'ZZ-Y 5', date: '01.08.2026', complaint: 'Oelwechsel', status: 'abgeholt' }], [], cars, make, '2026-12-26');
  assert.deepEqual(jobs.add.map((r) => [r.date, r.tech, r.hours, r.status, r.description]), [['2026-02-01', 'Ali', 1.5, 'delivered', 'Alte Auftragsnr. W-7'], ['2026-08-01', '', 1, 'delivered', '']]);
  // Paid in the earlier program: never offered for a second invoice. An open order is still to be billed here.
  assert.deepEqual([jobs.add[0].noInvoiceReason, D.book('repairs', [{ plate: 'ZZ-Y 5', complaint: 'x', status: 'fertig' }], [], cars, make, '').add[0].noInvoiceReason], ['earlier', undefined]);
  assert.equal(D.book('repairs', [{ plate: 'ZZ-Y 5', date: '01.02.2026', complaint: 'Oelwechsel' }], jobs.add, cars, make, '').skip, 1);
  const buys = D.book('purchases', [{ supplier: 'Teile A', invoiceNo: 'G1', gross: '-119,00', tax: '-19,00', date: '01.02.26' }, { supplier: 'Teile A', invoiceNo: 'R1', gross: '10', items: 'Filter', date: '01.02.26' }, { supplier: 'Teile A', invoiceNo: 'R1', gross: '10', items: 'Kerze', date: '01.02.26' }], [], [], make, '');
  assert.deepEqual(buys.add.map((x) => [x.total_amount, x.subtotal, x.payment_status, x.notes]), [[-119, -100, 'paid', ''], [10, 10, 'pending', 'Filter, Kerze']]);
  const shelf = D.book('stock', [{ sku: 'X1', name: 'Filter', qty: '4' }, { sku: 'X1', name: 'Filter', qty: '3' }, { sku: 'X2', name: 'Kerze', qty: '' }], [], [], make, '');
  assert.deepEqual([shelf.add.length, shelf.add[0].qty, shelf.merged, shelf.why], [1, 7, 1, ['X2 · Kerze']]);
  const many = Array.from({ length: 8000 }, (_, i) => ({ sku: 'S' + i, name: 'Teil ' + i, qty: '1' })), at = Date.now(), first = D.book('stock', many, [], [], make, '');
  assert.equal(D.book('stock', many, first.add, [], make, '').skip, 8000);
  assert.ok(Date.now() - at < 3000);
});

test('a column for name or company never loses a part of the name, whatever the service calls it', () => {
  let n = 0;
  const make = (k, x) => ({ id: k + ++n, ...x }), rows = [['Nöhren', 'Carla', 'Frau'], ['Nordwind Logistik GmbH', '', 'Firma']];
  for (const field of ['last', 'name', 'company']) {
    const p = D.plan(rows.map(([a, first, salutation], i) => ({ number: 'D' + i, [field]: a, first, salutation })), { customers: [], vehicles: [] }, make);
    assert.deepEqual(p.customers.map((c) => [c.name, c.type]), [['Carla Nöhren', 'person'], ['Nordwind Logistik GmbH', 'company']], field);
  }
  assert.equal(D.plan([{ name: 'Carla Nöhren', first: 'Carla' }], { customers: [], vehicles: [] }, make).customers[0].name, 'Carla Nöhren');
  assert.equal(D.plan([{ company: 'Nordwind GmbH', first: 'Hans' }], { customers: [], vehicles: [] }, make).customers[0].companyName, 'Nordwind GmbH');
  // The plain heading counts, the service fills in the rest.
  const own = D.tableOf([['Kundennummer', 'Name', 'Vorname', 'Fon priv.']]);
  assert.deepEqual(D.agree({ sheet: 0, head: 0, type: 'customers', fields: [{ column: 1, field: 'company' }, { column: 3, field: 'phone' }] }, own).fields.map((f) => f.column + f.field), ['0number', '1name', '2first', '3phone']);
});
test('tyre lists: a set for every line, four depths in one cell, linked by plate; articles get their place, also later', () => {
  let n = 0;
  const make = (k, x) => ({ id: k + ++n, ...x }), cars = [{ id: 'v1', plate: 'ZZ-R 1', customerId: 'c1' }], people = { customers: [{ id: 'c1', name: 'Hans Probe', kdNr: 'K1' }] };
  const head = ['Kennzeichen', 'Kunde', 'Reifenart', 'Marke', 'Größe', 'Profiltiefe', 'DOT', 'Halle', 'Regal', 'Eingelagert am'], t = D.tableOf([head]);
  assert.deepEqual([t.type, t.sure], ['tyres', true]);
  const rows = D.take([head, ['zz r1', '', 'Winter', 'Testreif', '205/55 r16', '6/6,5/5/5', '2319', 'A', '12', '02.04.2026'], ['XX-Y 9', 'Eva Klein', 'Sommerreifen', 'Testreif', '195/65 R15', '4', '2020', 'A', '13', ''], ['', '', 'Winter', '', '205/55 R16', '', '', 'B', '1', '']], t);
  const out = D.book('tyres', rows, [], cars, make, '2026-12-26', people), [a, b] = out.add;
  assert.deepEqual([out.add.length, out.bad], [2, 1]);
  assert.deepEqual([a.vehicleId, a.customerId, a.customerName, a.plate, a.season, a.size, a.warehouse, a.shelf, a.date, a.wheels.map((w) => w.pos + w.depth).join(' ')], ['v1', 'c1', 'Hans Probe', 'ZZ-R 1', 'w', '205/55 R16', 'A', '12', '2026-04-02', 'VL6 VR6.5 HL5 HR5']);
  assert.deepEqual([b.vehicleId, b.customerName, b.plate, b.season, b.wheels[3].depth, b.date], ['', 'Eva Klein', 'XX-Y 9', 's', 4, '2026-12-26']);
  assert.equal(D.book('tyres', rows, out.add, cars, make, '', people).add.length, 0);
  // Two customers of one name: the owner of the car is meant, in tyre lists and in old invoices.
  const twins = { customers: [{ id: 'c8', name: 'Hans Probe' }, { id: 'c1', name: 'Hans Probe' }] };
  assert.equal(D.book('tyres', [{ plate: 'ZZ-R 1', customer: 'Hans Probe', size: '205/55 R16', shelf: '1' }], [], cars, make, '', twins).add[0].customerId, 'c1');
  assert.deepEqual(D.book('invoices', [{ invNo: '1', date: '01.02.2026', plate: 'ZZ-R 1', customer: 'Hans Probe', gross: '5' }, { invNo: '2', date: '01.02.2026', customer: 'Hans Probe', gross: '5' }], [], cars, make, '', twins).add.map((x) => x.customerId), ['c1', '']);
  const shelf = [['Artikelnummer', 'Bezeichnung', 'Hersteller', 'Bestand', 'Lagerplatz', 'EAN'], ['X1', 'Filter', 'Norka', '4', 'A1-1', '400'], ['X1', 'Filter', '', '3', 'C9', ''], ['X2', 'Kerze', 'Norka', '1', 'B2', '']], s = D.tableOf(shelf), list = D.take(shelf, s);
  assert.deepEqual([s.sure, D.spare(shelf, s)], [true, []]);
  assert.deepEqual(D.book('stock', list, [], [], make, '').add.map((x) => [x.qty, x.loc, x.maker, x.ean]), [[7, 'A1-1, C9', 'Norka', '400'], [1, 'B2', 'Norka', undefined]]);
  const here = { id: 'i1', sku: 'x1', name: 'Filter', qty: 9, maker: 'Eigene' }, again = D.book('stock', list, [here], [], make, '');
  assert.deepEqual([again.add.length, [...again.fill]], [1, [[here, { loc: 'A1-1, C9', ean: '400' }]]]);
  assert.deepEqual([here.qty, here.loc], [9, undefined]);
});

test('a table stays a table when the lines leave out their last empty cells; a letter with commas is none', async () => {
  const lines = ['Artikelnummer;Bezeichnung;Bestand;EK;VK;Suchbegriff', 'A1;Filter;1;2;3', 'A2;Kerze;1;2;3', 'A3;Lampe;1;2;3;x'];
  assert.equal((await D.open(new File([lines.join('\n')], 'l.csv'))).sheets?.[0].rows.length, 4);
  assert.ok(!(await D.open(new File(['Hallo Herr Probe,\nder Wagen, der Motor, die Bremse, alles fertig.\nGruss, Eva'], 'b.txt'))).sheets);
});
