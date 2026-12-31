// ZUGFeRD files for the Mustang validator: node tools/zugferd-samples.js <dir with *-en16931.xml> <out dir>
// The XML comes from tools/einvoice-samples.js (the real generator); the page is a small picture, as in the app.
const fs = require('fs'), path = require('path');
globalThis.window = globalThis;
globalThis.PDFLib = require('../js/vendor/pdf-lib-1.17.1.min.js');
const Z = require('../js/zugferd.js');
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD2aiiigD//2Q==', 'base64'));
async function picturePdf() {
  const doc = await PDFLib.PDFDocument.create(), img = await doc.embedJpg(JPEG);
  for (let i = 0; i < 2; i++) doc.addPage([595.28, 841.89]).drawImage(img, {x: 0, y: 0, width: 595.28, height: 841.89});
  return doc.save({useObjectStreams: false});
}
async function run(from, to) {
  fs.mkdirSync(to, {recursive: true});
  const files = fs.readdirSync(from).filter(f => /-en16931\.xml$/.test(f));
  for (const f of files) {
    const out = await Z.build(await picturePdf(), fs.readFileSync(path.join(from, f), 'utf8'),
      {title: 'Rechnung ' + f.replace(/-en16931\.xml$/, ''), author: 'Testwerkstatt Müller & Söhne', subject: 'Rechnung', date: new Date('2026-12-31T12:00:00Z'), id: 'a1b2c3'});
    fs.writeFileSync(path.join(to, f.replace(/\.xml$/, '.pdf')), out);
  }
  return files.length;
}
module.exports = {run, picturePdf};
if (require.main === module) run(process.argv[2], process.argv[3]).then(n => console.log(n + ' ZUGFeRD files'), e => { console.error(e); process.exit(1); });
