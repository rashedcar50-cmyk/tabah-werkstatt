// Vehicle card (js/vehicle-card.js): details and picture come from the workshop's own record only.
const fs = require('fs'), path = require('path');
module.exports = async function (assert, root) {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  globalThis.window = globalThis; globalThis.db = {settings: {uiLang: 'de'}};
  const C = require(path.join(root, 'js/vehicle-card.js'));
  const kia = {id: 'v1', plate: 'K-TE 1', make: 'KIA', model: "CEE'D Sportswagon (JD) 1.6 GDI", year: '2014', hsn: '1260', tsn: 'ADA', vin: 'TESTVIN0000000001',
    engine: 'G4FD', engine_power_kw: 99, engine_displacement_cm3: 1591, fuel_type: 'Benzin', km: 0, nextHu: '', paint: ''};
  const shapes = [['A3 Cabrio (8V7)', 'cabrio'], ['3er Touring (E46) 320i', 'kombi'], ['Zafira C Tourer', 'kombi'], ['Golf VII 1.4', 'limousine'], ['Sprinter Kasten', 'van'], ['Sportage SUV', 'suv'], ['2er Coupé', 'coupe']];
  assert(shapes.every(([m, k]) => C.shape({model: m}) === k) && C.shape(kia) === 'kombi' && C.shape({}) === 'limousine', 'VC1: the body shape is read from the model the workshop typed; unknown gives the plain car');
  const h = C.html(kia, 'Erika <Beispiel>');
  assert(/<img class="vc-symbol" src="img\/fahrzeug\/kombi\.webp"/.test(h) && /Symbolbild · Kombi/.test(h) && /onerror="this\.outerHTML=window\.WP\.VehicleCard\.drawing\('kombi'\)"/.test(h),
    'VC2: without a photo the card shows the generic picture of the body shape, labelled as a symbolic picture, with the line drawing as fallback');
  assert(/99 kW \/ 135 PS/.test(h) && /1591 ccm/.test(h) && /1260 \/ ADA/.test(h) && /G4FD/.test(h) && /CEE&#39;D/.test(h) && /Erika &lt;Beispiel&gt;/.test(h), 'VC3: power in kW and PS, capacity, KBA number and engine code are shown; text is escaped');
  const labels = C.rows(kia, '').map(r => r[0]);
  assert(!labels.includes('km-Stand') && !labels.includes('Nächste HU') && !labels.includes('Farbe') && !labels.includes('Halter') && labels.includes('Kennzeichen'), 'VC4: empty fields are left out of the card');
  const own = C.html(Object.assign({}, kia, {photo: 'data:image/jpeg;base64,AAAA'}), '');
  const foreign = C.html(Object.assign({}, kia, {photo: 'https://example.test/car.jpg'}), '');
  assert(/<img src="data:image\/jpeg;base64,AAAA"/.test(own) && !/vc-symbol/.test(own) && !/example\.test/.test(foreign) && /vc-symbol/.test(foreign), 'VC5: only the workshop\'s own stored photo is shown as the car\'s picture; a foreign address falls back to the symbolic picture');
  const page = C.printPage(kia, 'Erika', 'Testwerkstatt West'), src = read('js/vehicle-card.js');
  assert(/<h1>Testwerkstatt West<\/h1>/.test(page) && /@page\{size:A4 portrait/.test(page) && !/https?:\/\/(?!www\.w3\.org)/.test(page) && !/https?:\/\/(?!www\.w3\.org|teiltool-fahrzeugsuche\.onrender\.com)/.test(src.replace(/^\s*\/\/.*$/gm, '')),
    'VC6: the print page carries the workshop name and loads nothing from another server; the module names no server but the shop\'s own vehicle lookup');
  assert(Object.keys(C.SHAPES).length === 12 && Object.keys(C.SHAPES).every(k => /^<svg /.test(C.drawing(k))), 'VC7: there is a fallback drawing for each of the twelve shapes');
  const files = Object.keys(C.SHAPES).map(k => path.join(root, C.PICTURES + k + '.webp')), swText = read('sw.js');
  assert(files.every(f => fs.existsSync(f) && fs.statSync(f).size > 3000 && fs.statSync(f).size < 40000 && fs.readFileSync(f).subarray(8, 12).toString() === 'WEBP') &&
    Object.keys(C.SHAPES).every(k => swText.includes("'./img/fahrzeug/" + k + ".webp'")), 'VC9: each of the twelve shapes has its small picture file, and all are in the offline cache');
  const live = {Kombi: 'kombi', 'Schrägheck': 'schraegheck', SUV: 'suv', Coupe: 'coupe', 'Großraumlimousine': 'minivan', Stufenheck: 'limousine', 'Kasten/Großraumlimousine': 'minivan',
    Cabriolet: 'cabrio', 'Pick-up': 'pickup', Bus: 'bus', Kasten: 'van', 'Kasten/Kombi': 'van', 'Pritsche/Fahrgestell': 'lkw', 'Geländewagen geschlossen': 'suv', Motorrad: 'motorrad', '': '', 'Unbekannt': ''};
  assert(Object.entries(live).every(([b, k]) => C.shapeOfBody(b) === k) && C.shape({model: 'Tiguan 2.0 TDI', body_type: 'SUV'}) === 'suv' && C.shape({model: 'Golf VII', body_type: 'Schrägheck'}) === 'schraegheck',
    'VC10: the body names of the vehicle lookup map to the right picture, and a stored body shape wins over the model name');
  { const calls = []; const answer = bodies => async url => { calls.push(String(url)); return {ok: true, json: async () => ({vehicles: bodies.map(b => ({body: b}))})}; };
    const saved = []; globalThis.save = () => saved.push(1);
    globalThis.fetch = answer(['Schrägheck', 'Schrägheck']); const golf = {hsn: '0603', tsn: 'bjmx', model: 'Golf'};
    const k1 = await C.learnBody(golf);
    globalThis.fetch = answer(['Kombi', 'Stufenheck']); const mixed = {hsn: '0603', tsn: 'ADO'}; const k2 = await C.learnBody(mixed);
    const k3 = await C.learnBody({hsn: '0603', tsn: 'ADO', body_type: 'Kombi'}), k4 = await C.learnBody({model: 'x'});
    globalThis.fetch = async () => { throw Error('offline'); }; const k5 = await C.learnBody({hsn: '1', tsn: 'A'});
    assert(k1 === 'schraegheck' && golf.body_type === 'Schrägheck' && saved.length === 1 && /\/fz\/kba\?hsn=0603&tsn=BJM$/.test(calls[0]) && k2 === '' && !mixed.body_type && k3 === '' && k4 === '' && k5 === '' && calls.length === 2,
      'VC11: the body shape is asked once per vehicle with a KBA number and kept; differing answers, a stored shape, no KBA number or no network change nothing');
    delete globalThis.fetch; delete globalThis.save; }
  const idx = read('index.html'), sw = read('sw.js'), v = (idx.match(/CUR='([0-9.]+)'/) || [])[1];
  assert(idx.includes('js/vehicle-card.js?v=' + v) && sw.includes("'./js/vehicle-card.js?v=" + v + "'") && /WP\.VehicleCard&&WP\.VehicleCard\.open\('\$\{v\.id\}'\)/.test(read('js/customers.js')),
    'VC8: the vehicle list has the info button and the module is loaded with the version');
};
