// ZUGFeRD / Factur-X: the invoice PDF with its EN 16931 XML inside (PDF/A-3b).
// The XML is the archived copy of js/e-invoice.js, the same one the XML button gives. The page picture comes
// from the existing PDF export (js/print.js). This file only joins the two the way the format asks:
// embedded file with its relationship, XMP with the Factur-X fields, sRGB output intent, document id.
// Library: pdf-lib 1.17.1 (MIT), js/vendor/pdf-lib-1.17.1.min.js, loaded only when this export is used.
// Checked with the Mustang validator 2.27.0 (PDF/A-3 by veraPDF and the EN 16931 rules), see tests/zugferd.js.
(function (W) {
  'use strict';
  const WP = W.WP = W.WP || {};
  const LIB = 'js/vendor/pdf-lib-1.17.1.min.js';
  const FILE = 'factur-x.xml', LEVEL = 'EN 16931', FX = 'urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#';
  // sRGB profile written by LittleCMS ("sRGB built-in", 588 bytes, "No copyright, use freely").
  const ICC = 'AAACTGxjbXMEQAAAbW50clJHQiBYWVogB+oADAAfABMADQANYWNzcEFQUEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPbWAAEAAAAA0y1sY21zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALZGVzYwAAAQgAAAA2Y3BydAAAAUAAAABMd3RwdAAAAYwAAAAUY2hhZAAAAaAAAAAsclhZWgAAAcwAAAAUYlhZWgAAAeAAAAAUZ1hZWgAAAfQAAAAUclRSQwAAAggAAAAgZ1RSQwAAAggAAAAgYlRSQwAAAggAAAAgY2hybQAAAigAAAAkbWx1YwAAAAAAAAABAAAADGVuVVMAAAAaAAAAHABzAFIARwBCACAAYgB1AGkAbAB0AC0AaQBuAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAADAAAAAcAE4AbwAgAGMAbwBwAHkAcgBpAGcAaAB0ACwAIAB1AHMAZQAgAGYAcgBlAGUAbAB5WFlaIAAAAAAAAPbWAAEAAAAA0y1zZjMyAAAAAAABDEIAAAXe///zJQAAB5MAAP2Q///7of///aIAAAPcAADAblhZWiAAAAAAAABvoAAAOPUAAAOQWFlaIAAAAAAAACSfAAAPhAAAtsNYWVogAAAAAAAAYpcAALeHAAAY2XBhcmEAAAAAAAMAAAACZmYAAPKnAAANWQAAE9AAAApbY2hybQAAAAAAAwAAAACj1wAAVHsAAEzNAACZmgAAJmYAAA9c';
  const esc = s => String(s == null ? '' : s).replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const bytesOf = b64 => { const bin = atob(b64), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
  const stamp = d => d.toISOString().slice(0, 19) + 'Z';
  // The XMP packet repeats the document information word for word: a validator compares the two.
  function xmp(meta) {
    const prop = (name, text) => '<rdf:li rdf:parseType="Resource"><pdfaProperty:name>' + name + '</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType>' +
      '<pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>' + text + '</pdfaProperty:description></rdf:li>';
    const date = stamp(meta.date);
    return '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/">\n<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n' +
      '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>\n' +
      '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format>' +
      '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">' + esc(meta.title) + '</rdf:li></rdf:Alt></dc:title>' +
      '<dc:creator><rdf:Seq><rdf:li>' + esc(meta.author) + '</rdf:li></rdf:Seq></dc:creator>' +
      '<dc:description><rdf:Alt><rdf:li xml:lang="x-default">' + esc(meta.subject) + '</rdf:li></rdf:Alt></dc:description></rdf:Description>\n' +
      '<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>' + esc(meta.producer) + '</pdf:Producer></rdf:Description>\n' +
      '<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>' + esc(meta.creator) + '</xmp:CreatorTool>' +
      '<xmp:CreateDate>' + date + '</xmp:CreateDate><xmp:ModifyDate>' + date + '</xmp:ModifyDate></rdf:Description>\n' +
      '<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">' +
      '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>' +
      '<pdfaSchema:namespaceURI>' + FX + '</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>' +
      prop('DocumentFileName', 'The name of the embedded XML document') + prop('DocumentType', 'The type of the hybrid document in capital letters, e.g. INVOICE or ORDER') +
      prop('Version', 'The actual version of the standard applying to the embedded XML document') + prop('ConformanceLevel', 'The conformance level of the embedded XML document') +
      '</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>\n' +
      '<rdf:Description rdf:about="" xmlns:fx="' + FX + '"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>' + FILE + '</fx:DocumentFileName>' +
      '<fx:Version>1.0</fx:Version><fx:ConformanceLevel>' + LEVEL + '</fx:ConformanceLevel></rdf:Description>\n' +
      '</rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="w"?>';
  }
  const hasText = page => { try { return /(^|\s)BT(\s|$)/.test(new TextDecoder('latin1').decode(page)); } catch (e) { return true; } };
  // pdf: bytes of the picture PDF. xml: the EN 16931 invoice (CII). meta: {title, author, subject, date, id}.
  async function build(pdf, xml, meta) {
    const L = W.PDFLib;
    if (!L) throw Error('pdf-lib');
    if (!/<rsm:CrossIndustryInvoice[\s>]/.test(xml) || !/urn:cen\.eu:en16931:2017<\/ram:ID>/.test(xml)) throw Error('profile');
    const m = Object.assign({title: 'Rechnung', author: '', subject: 'Rechnung', date: new Date()}, meta);
    m.producer = 'pdf-lib 1.17.1'; m.creator = 'TabahWerkstatt';
    m.date = new Date(Math.floor(new Date(m.date).getTime() / 1000) * 1000);
    const doc = await L.PDFDocument.load(pdf, {updateMetadata: false}), ctx = doc.context, name = L.PDFName.of;
    doc.setTitle(m.title); doc.setAuthor(m.author); doc.setSubject(m.subject); doc.setProducer(m.producer); doc.setCreator(m.creator);
    doc.setCreationDate(m.date); doc.setModificationDate(m.date);
    const info = ctx.lookup(ctx.trailerInfo.Info); if (info && info.delete) info.delete(name('Keywords'));
    // The export draws the invoice as a picture. The fonts its PDF writer lists in every page are not embedded
    // and not used, and an archive file must not name them.
    for (const page of doc.getPages()) {
      const res = page.node.Resources(); if (!res || !res.has(name('Font'))) continue;
      const streams = [], c = page.node.Contents();
      if (c instanceof L.PDFArray) for (let i = 0; i < c.size(); i++) streams.push(c.lookup(i)); else if (c) streams.push(c);
      const used = streams.some(s => { try { return hasText(L.decodePDFRawStream(s).decode()); } catch (e) { return true; } });
      if (!used) res.delete(name('Font'));
    }
    await doc.attach(new TextEncoder().encode(xml), FILE, {mimeType: 'text/xml', description: 'Factur-X / ZUGFeRD: Rechnung nach EN 16931',
      creationDate: m.date, modificationDate: m.date, afRelationship: L.AFRelationship.Alternative});
    const icc = ctx.register(ctx.stream(bytesOf(ICC), {N: 3}));
    const intent = ctx.register(ctx.obj({Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: L.PDFString.of('sRGB'),
      Info: L.PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: icc}));
    doc.catalog.set(name('OutputIntents'), ctx.obj([intent]));
    doc.catalog.set(name('Metadata'), ctx.register(ctx.stream(new TextEncoder().encode(xmp(m)), {Type: 'Metadata', Subtype: 'XML'})));
    const id = L.PDFHexString.of(String(m.id || '').replace(/[^0-9a-f]/gi, '').slice(0, 32).padEnd(32, '0'));
    ctx.trailerInfo.ID = ctx.obj([id, id]);
    return doc.save({useObjectStreams: false});
  }
  const load = () => W.PDFLib ? Promise.resolve(true) : WP.loadScript(LIB + '?v=1.17.1');
  WP.Zugferd = {build, xmp, load, FILE, LEVEL, LIB};
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = (typeof window !== 'undefined' ? window : globalThis).WP.Zugferd;
