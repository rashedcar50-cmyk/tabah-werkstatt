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
  const good = { kind: 'vehicle', answer: 'ok', vehicle: { vin: ' W ', seats: '', evil: 'x' }, extra: [{ label: 'a', value: 'b' }, { label: 'c', value: '' }], tables: [{ sheet: 0, head: 0, fields: [{ column: 1, field: 'name' }, { column: -1, field: 'name' }, { column: 2, field: 'role' }] }], records: [{ name: 'A' }, { name: '' }] };
  assert.deepEqual(understood(answer(good)), { kind: 'vehicle', answer: 'ok', vehicle: { vin: 'W' }, extra: [{ label: 'a', value: 'b' }], tables: [{ sheet: 0, head: 0, fields: [{ column: 1, field: 'name' }] }], records: [{ name: 'A' }] });
  assert.equal(understood(answer(good, { status: 'incomplete' })), null);
  assert.equal(understood(answer({ kind: 'x' })), null);
});
