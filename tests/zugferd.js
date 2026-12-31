// ZUGFeRD / Factur-X (js/zugferd.js): what the file must contain. The independent check (Mustang validator:
// PDF/A-3 by veraPDF and the EN 16931 rules) runs in CI on the files of tools/zugferd-samples.js.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
module.exports = async function (assert, root) {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  globalThis.window = globalThis;
  const L = globalThis.PDFLib = require(path.join(root, 'js/vendor/pdf-lib-1.17.1.min.js'));
  const Z = require(path.join(root, 'js/zugferd.js')), S = require(path.join(root, 'tools/zugferd-samples.js'));
  assert(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'js/vendor/pdf-lib-1.17.1.min.js'))).digest('hex') === '0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f' &&
    /^MIT License/.test(read('js/vendor/pdf-lib-LICENSE.txt')), 'ZF1: the PDF library is the published pdf-lib 1.17.1 (MIT) with its licence text');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zf-'));
  const made = require('child_process').spawnSync(process.execPath, [path.join(root, 'tools/einvoice-samples.js'), dir], {encoding: 'utf8'});
  const xml = fs.readFileSync(path.join(dir, 'simple-19-en16931.xml'), 'utf8');
  const date = new Date('2026-12-31T19:00:00.700Z');
  const out = await Z.build(await S.picturePdf(), xml, {title: 'Rechnung RE-1 <Müller & Söhne>', author: 'Werkstatt', subject: 'Rechnung RE-1', date, id: 'ab12'});
  const doc = await L.PDFDocument.load(out, {updateMetadata: false}), cat = doc.catalog, n = L.PDFName.of, text = new TextDecoder('latin1').decode(out);
  const meta = cat.lookup(n('Metadata')), packet = new TextDecoder().decode(meta.contents);
  assert(made.status === 0 && meta.dict.lookup(n('Subtype')) === n('XML') && !meta.dict.has(n('Filter')) && /<pdfaid:part>3<\/pdfaid:part><pdfaid:conformance>B</.test(packet),
    'ZF2: the file declares PDF/A-3b in an uncompressed XMP packet');
  assert(/<fx:DocumentType>INVOICE<\/fx:DocumentType><fx:DocumentFileName>factur-x\.xml<\/fx:DocumentFileName><fx:Version>1\.0<\/fx:Version><fx:ConformanceLevel>EN 16931</.test(packet) &&
    /<pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</.test(packet), 'ZF3: the Factur-X fields name the embedded file and the EN 16931 profile');
  assert(packet.includes('Rechnung RE-1 &lt;Müller &amp; Söhne&gt;') && packet.includes('<xmp:CreateDate>2026-12-31T19:00:00Z</xmp:CreateDate>') &&
    doc.getTitle() === 'Rechnung RE-1 <Müller & Söhne>' && doc.getCreationDate().toISOString() === '2026-12-31T19:00:00.000Z', 'ZF4: title and date in the XMP packet match the document information');
  const af = cat.lookup(n('AF')), spec = af.lookup(0), ef = spec.lookup(n('EF')).lookup(n('F'));
  const inside = new TextDecoder().decode(L.decodePDFRawStream(ef).decode());
  assert(af.size() === 1 && spec.lookup(n('AFRelationship')) === n('Alternative') && spec.lookup(n('F')).decodeText() === 'factur-x.xml' && inside === xml,
    'ZF5: exactly the given XML is embedded as factur-x.xml, as the alternative of the page picture');
  const intent = cat.lookup(n('OutputIntents')).lookup(0), icc = intent.lookup(n('DestOutputProfile'));
  assert(intent.lookup(n('S')) === n('GTS_PDFA1') && icc.dict.lookup(n('N')).asNumber() === 3 && new TextDecoder('latin1').decode(icc.contents.slice(36, 40)) === 'acsp',
    'ZF6: an sRGB output intent with its colour profile is present');
  assert(/\/ID \[ <ab12000000000000000000000000000> <ab12000000000000000000000000000> \]|\/ID \[ ?<ab120{28}> ?<ab120{28}> ?\]/.test(text), 'ZF7: the file has a document id');
  let err = ''; try { await Z.build(await S.picturePdf(), fs.readFileSync(path.join(dir, 'simple-19-xrechnung.xml'), 'utf8'), {}); } catch (e) { err = e.message; }
  let err2 = ''; try { await Z.build(await S.picturePdf(), '<x/>', {}); } catch (e) { err2 = e.message; }
  assert(err === 'profile' && err2 === 'profile', 'ZF8: an XRechnung or a foreign XML is refused, only the EN 16931 invoice is embedded');
  { // fonts the picture export lists but never uses are removed; a page that really has text keeps its font
    const mk = async write => { const d = await L.PDFDocument.create(), p = d.addPage([200, 200]), f = await d.embedFont(L.StandardFonts.Helvetica);
      p.node.Resources() || p.node.set(n('Resources'), d.context.obj({})); p.node.Resources().set(n('Font'), d.context.obj({F1: f.ref}));
      if (write) p.drawText('x', {font: f, size: 8, x: 5, y: 5}); else p.drawRectangle({x: 1, y: 1, width: 5, height: 5});
      return L.PDFDocument.load(await Z.build(await d.save({useObjectStreams: false}), xml, {}), {updateMetadata: false}); };
    const bare = await mk(false), written = await mk(true);
    assert(!bare.getPages()[0].node.Resources().has(n('Font')) && written.getPages()[0].node.Resources().has(n('Font')), 'ZF9: unused font entries of the picture PDF are removed, used ones stay');
  }
  const idx = read('index.html'), sw = read('sw.js'), v = (idx.match(/CUR='([0-9.]+)'/) || [])[1], edit = read('js/invoice-edit.js'), print = read('js/print.js');
  assert(idx.includes('js/zugferd.js?v=' + v) && sw.includes("'./js/zugferd.js?v=" + v + "'") && !idx.includes('pdf-lib'), 'ZF10: the module is loaded with the version; the library itself only when the export is used');
  assert(/id="zfNow"[^>]*>ZUGFeRD \(PDF\)</.test(edit) && /zf\.onclick=\(\)=>\{ if\(typeof exportInvoiceZugferd==='function'\) exportInvoiceZugferd\(iid\); \}/.test(edit), 'ZF11: the invoice dialog has the ZUGFeRD button');
  assert(/copy=await issuedEInvoice\(iid,\{\}\)/.test(print) && /copy\.profile!=='en16931'/.test(print) && /id:copy\.sha256/.test(print) &&
    /W\.issuedEInvoice=async function/.test(read('js/e-invoice.js')), 'ZF12: the export embeds the archived XML of the invoice, never a second version');
  fs.rmSync(dir, {recursive: true, force: true});
};
