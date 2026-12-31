// Vehicle card (js/vehicle-card.js): details and picture come from the workshop's own record only.
const fs = require('fs'), path = require('path');
module.exports = function (assert, root) {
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
  assert(/<h1>Testwerkstatt West<\/h1>/.test(page) && /@page\{size:A4 portrait/.test(page) && !/https?:\/\/(?!www\.w3\.org)/.test(page) && !/https?:\/\/(?!www\.w3\.org)/.test(src.replace(/^\s*\/\/.*$/gm, '')),
    'VC6: the print page carries the workshop name and loads nothing from another server');
  assert(Object.keys(C.SHAPES).length === 6 && Object.keys(C.SHAPES).every(k => /^<svg /.test(C.drawing(k))), 'VC7: there is a drawing for each of the six body shapes');
  const files = Object.keys(C.SHAPES).map(k => path.join(root, C.PICTURES + k + '.webp')), swText = read('sw.js');
  assert(files.every(f => fs.existsSync(f) && fs.statSync(f).size > 3000 && fs.statSync(f).size < 40000 && fs.readFileSync(f).subarray(8, 12).toString() === 'WEBP') &&
    Object.keys(C.SHAPES).every(k => swText.includes("'./img/fahrzeug/" + k + ".webp'")), 'VC9: each body shape has its small picture file, and all six are in the offline cache');
  const idx = read('index.html'), sw = read('sw.js'), v = (idx.match(/CUR='([0-9.]+)'/) || [])[1];
  assert(idx.includes('js/vehicle-card.js?v=' + v) && sw.includes("'./js/vehicle-card.js?v=" + v + "'") && /WP\.VehicleCard&&WP\.VehicleCard\.open\('\$\{v\.id\}'\)/.test(read('js/customers.js')),
    'VC8: the vehicle list has the info button and the module is loaded with the version');
};
