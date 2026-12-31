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
  { const calls = []; const answer = bodies => async url => { calls.push(String(url)); return {ok: true, json: async () => ({vehicles: bodies.map(b => ({body: b, from: '2010-10', to: '2015-10', drive: 'Frontantrieb', cylinders: 4, valves: 4, engineType: 'Otto', mixture: 'Saugrohreinspritzung', liters: 1.4}))})}; };
    const saved = []; globalThis.save = () => saved.push(1);
    globalThis.fetch = answer(['Schrägheck', 'Schrägheck']); const golf = {hsn: '0603', tsn: 'bjmx', model: 'Golf'};
    const k1 = await C.learnBody(golf);
    globalThis.fetch = answer(['Kombi', 'Stufenheck']); const mixed = {hsn: '0603', tsn: 'ADO'}; const k2 = await C.learnBody(mixed);
    const k3 = await C.learnBody({hsn: '0603', tsn: 'ADO', body_type: 'Kombi', typeData: {}}), k4 = await C.learnBody({model: 'x'});
    globalThis.fetch = async () => { throw Error('offline'); }; const k5 = await C.learnBody({hsn: '1', tsn: 'A'});
    assert(k1 === 'schraegheck' && golf.body_type === 'Schrägheck' && saved.length === 1 && /\/fz\/kba\?hsn=0603&tsn=BJM$/.test(calls[0]) && k2 === '' && !mixed.body_type && k3 === '' && k4 === '' && k5 === '' && calls.length === 2,
      'VC11: the body shape is asked once per vehicle with a KBA number and kept; differing answers, a stored shape, no KBA number or no network change nothing');
    globalThis.fetch = answer(['Kombi']); const astra = {hsn: '0035', tsn: 'ASL', model: 'ASTRA', engine_displacement_cm3: 1364}; await C.learnBody(astra);
    const text = C.rows(astra, '').map(r => r.join('=')).join(' | ');
    assert(astra.typeData && !golf.typeData && /Antrieb=Frontantrieb/.test(text) && /Zylinder=4/.test(text) && /Ventile je Zylinder=4/.test(text) && /Motorart=Otto/.test(text) &&
      /Aufbau=Kombi/.test(text) && /Bauzeit des Typs=2010-10 – 2015-10/.test(text) && /1364 ccm \(1,4 l\)/.test(text),
      'VC12: with exactly one type under the KBA number the card also shows drive, cylinders, valves, engine type, body and the years the type was built; two hits keep only the body shape');
    delete globalThis.fetch; delete globalThis.save; }
  { // KBA search of the vehicle form: the shop's own lookup is the source, the outside free service is gone
    const src = read('js/lookup.js'), m = src.match(/const KBA_LOOKUP='[^']+';\nasync function lookupTeiltoolKba\(hsn,tsn\)\{[\s\S]*?\n\}\n/);
    const all = ['js', '.'].flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => /\.(js|html)$/.test(f)).map(f => read(path.join(d, f)))).join('\n');
    assert(!!m && !/easywerkstatt/i.test(all), 'VC13: no file of the program names the outside KBA service any more');
    if (m) {
      const run = hits => new Function('fetch', 'AbortController', m[0] + 'return lookupTeiltoolKba;')(async () => ({ok: true, json: async () => ({vehicles: hits})}), undefined);
      const hit = {vehicleId: 908, make: 'OPEL', model: 'ASTRA J Caravan (P10)', engine: '1.4 Turbo (35)', from: '2010-10', to: '2015-10', kw: 103, ps: 140, fuel: 'Benzin', body: 'Kombi', ccm: 1364,
        engineCodes: 'B 14 NET, A 14 NET', drive: 'Frontantrieb', cylinders: 4, valves: 4, engineType: 'Otto'};
      const one = await run([hit])('0035', 'ASL'), two = await run([hit, Object.assign({}, hit, {engine: '1.6', kw: 85})])('0035', 'ASL'), none = await run([])('0035', 'ASL');
      assert(one.make === 'OPEL' && one.model === 'ASTRA J Caravan (P10) 1.4 Turbo (35)' && one.engine_power_kw === 103 && one.engine_displacement_cm3 === 1364 && one.fuel_type === 'Benzin' &&
        one.engine === 'B 14 NET, A 14 NET' && one.body_type === 'Kombi' && one.catalogVehicleId === '908' && one.typeData.drive === 'Frontantrieb' && one.typeData.cylinders === 4 && one.source === 'teiltool',
        'VC14: one type under the number fills make, model with engine, power, capacity, fuel, engine codes, body and the further type data');
      assert(two.make === 'OPEL' && !two.model && !two.engine_power_kw && none === null, 'VC15: differing types under one number fill only the make; no hit leaves the built-in list in charge');
    } }
  { const br = read('js/teiltool-bridge.js'), m = br.match(/  function typeLine\(v\)\{[\s\S]*?\n  \}\n/);
    assert(!!m && /\+typeLine\(v\); \}/.test(br), 'VC16: the match line of the vehicle window is followed by the further type data');
    if (m) { const f = new Function('db', m[0] + 'return typeLine;')({settings: {uiLang: 'de'}});
      assert(f({body: 'Kombi', drive: 'Frontantrieb', cylinders: 4, valves: 4, engineType: 'Otto', liters: 1.4, ps: 140, mixture: 'Saugrohreinspritzung'}) === ' · Kombi · Frontantrieb · 4 Zylinder · 4 Ventile je Zylinder · Otto · 1,4 l · 140 PS · Saugrohreinspritzung' && f({}) === '',
        'VC17: body, drive, cylinders, valves, engine type, litres, PS and mixture are listed when the answer has them, nothing otherwise'); } }
  assert(/if\(yr && !yr\.value && \(td\.from\|\|td\.to\)\) yr\.placeholder=y4\(td\.from\)\+'–'\+\(y4\(td\.to\)\|\|'…'\);/.test(read('js/lookup.js')),
    'VC18: the years the type was built appear as a hint in the empty year field; the field itself is not filled with a guess');
  const idx = read('index.html'), sw = read('sw.js'), v = (idx.match(/CUR='([0-9.]+)'/) || [])[1];
  assert(idx.includes('js/vehicle-card.js?v=' + v) && sw.includes("'./js/vehicle-card.js?v=" + v + "'") && /WP\.VehicleCard&&WP\.VehicleCard\.open\('\$\{v\.id\}'\)/.test(read('js/customers.js')),
    'VC8: the vehicle list has the info button and the module is loaded with the version');
};
