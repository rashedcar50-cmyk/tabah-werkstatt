/* Print / PDF / share */
function shareBar(type, id){
  return `<div class="share-bar">
    <button class="btn small" onclick="exportPrint('${type}','${id||''}')">🖨️ ${t('print')}</button>
    <button class="btn small" onclick="exportPDF('${type}','${id||''}')">📄 ${t('pdf')}</button>
    <button class="btn small" onclick="exportEmail('${type}','${id||''}')">✉️ ${t('email')}</button>
    <button class="btn small" onclick="exportWhatsApp('${type}','${id||''}')">💬 ${t('whatsapp')}</button>
  </div>`;
}

function listShareBar(type){
  return `<div class="share-bar">
    <button class="btn small" onclick="exportPrint('${type}','')">🖨️ ${t('printList')}</button>
    <button class="btn small" onclick="exportPDF('${type}','')">📄 ${t('pdfList')}</button>
    <button class="btn small" onclick="exportEmail('${type}','')">✉️ ${t('email')}</button>
    <button class="btn small" onclick="exportWhatsApp('${type}','')">💬 ${t('whatsapp')}</button>
  </div>`;
}

function buildDocHTML(type, id){
  const co = session?.company?.name || 'Tabah Werkstatt';
  const now = new Date().toLocaleString(typeof uiLocale==='function'?uiLocale():'de-DE',{numberingSystem:'latn'});
  let title = '', body = '';

  if(type === 'customers'){
    title = t('listCustomers');
    const rows = companyRows('customers');
    body = `<table><thead><tr><th>${t('name')}</th><th>${t('phone')}</th><th>${t('email')}</th><th>${t('address')}</th></tr></thead><tbody>` +
      rows.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone||'')}</td><td>${esc(c.email||'')}</td><td>${esc(c.address||'')}</td></tr>`).join('') +
      `</tbody></table>`;
  } else if(type === 'vehicles'){
    title = t('listVehicles');
    const rows = companyRows('vehicles');
    body = `<table><thead><tr><th>${t('customer')}</th><th>${t('plate')}</th><th>VIN</th><th>${t('make')}</th><th>${t('model')}</th><th>${t('year')}</th></tr></thead><tbody>` +
      rows.map(v=>`<tr><td>${esc(customerName(v.customerId))}</td><td>${esc(v.plate||'')}</td><td>${esc(v.vin||'')}</td><td>${esc(v.make||'')}</td><td>${esc(v.model||'')}</td><td>${esc(v.year||'')}</td></tr>`).join('') +
      `</tbody></table>`;
  } else if(type === 'purchases'){
    title = id ? t('purchaseInv') : t('listPurchases');
    let rows = companyRows('purchases');
    if(id) rows = rows.filter(x => x.id === id);
    body = `<table><thead><tr><th>${t('supplier')}</th><th>${t('invNum')}</th><th>${t('date')}</th><th>${t('total')}</th><th>${t('status')}</th></tr></thead><tbody>` +
      rows.map(x=>{
        const total = Number(x.total_amount || (x.qty||0)*(x.price||0) || 0);
        return `<tr><td>${esc(x.supplier||'')}</td><td>${esc(x.invoice_number||x.item||'')}</td><td>${esc(x.date||'')}</td><td>${money(total)}</td><td>${esc(x.original?.void?'Storniert':x.original?.review?'Manuelle Prüfung':x.payment_status||'')}</td></tr>`;
      }).join('') + `</tbody></table>`;
  } else if(type === 'invoices'){
    const L = WP_INV_DE;
    let rows = (db.invoices||[]).filter(x=>!session.company || x.companyId===session.company.id);
    if(id){
      const x = rows.find(i=>i.id===id) || db.invoices.find(i=>i.id===id);
      title = '';
      try{ body = x ? buildWorkshopRechnung(x) : '<p>Rechnung nicht gefunden</p>'; }
      catch(err){ console.error(err); body = '<p>Rechnung: '+(err&&err.message?esc(err.message):'Fehler')+'</p>'; }
    } else {
      title = L.invoices;
      body = `<table><thead><tr><th>${L.number}</th><th>${L.type}</th><th>${L.vehicle}</th><th>${L.net}</th><th>${L.tax}</th><th>${L.total}</th><th>${L.payment}</th></tr></thead><tbody>`+
        rows.map(r=>`<tr><td>${esc(r.number||r.id)}</td><td>${esc(r.type||L.invoice)}</td><td>${esc(vehicleName(r.vehicleId)||L.cash)}</td><td>${money(r.net)}</td><td>${r.tax||0}%</td><td>${money(r.total)}</td><td>${esc(r.payment||'')}</td></tr>`).join('')+
        `</tbody></table>`;
    }
  } else if(type === 'inventory'){
    title = t('listInventory');
    const rows = companyRows('inventory');
    body = `<table><thead><tr><th>${t('skuCol')}</th><th>${t('name')}</th><th>${db.settings.uiLang==='ar'?'مكان الرف':'Lagerplatz'}</th><th>${t('qty')}</th><th>${t('buy')}</th><th>${t('sell')}</th></tr></thead><tbody>` +
      rows.map(x=>`<tr><td>${esc(x.sku||'')}</td><td>${esc(dLabel(x.name||''))}</td><td>${esc(x.loc||'')}</td><td>${x.qty}</td><td>${money(x.buy)}</td><td>${money(x.sell)}</td></tr>`).join('') +
      `</tbody></table>`;
  } else if(type === 'tyres'){
    return WP.Tyres.paper(id);   // js/reifenlager.js
  } else if(type === 'repairs'){
    // Fix (audit 2026-11-08): repair orders had no print/PDF/share at all --
    // this type simply fell through to the generic "no data" branch below.
    if(id){
      const r=(db.repairs||[]).find(x=>x.id===id);
      title='';
      if(!r){ body='<p>'+t('jobMissing')+'</p>'; }
      else {
        const v=vehicleOf(r.vehicleId)||{}; const c=customerOfVehicle(r.vehicleId)||{};
        const partsRows=(r.parts||[]).map(p=>`<tr><td>${esc(dLabel(p.name||''))}</td><td>${p.qty||1}</td><td>${money(p.price)}</td></tr>`).join('');
        body = `<div class="print-doc"><h1>${esc(t('jobCard'))}</h1>
          <div class="meta">${esc(co)} · ${now}</div>
          <p><b>${esc(t('vehicle'))}:</b> ${esc(vehicleName(r.vehicleId)||'-')}<br>
          <b>${esc(t('customer'))}:</b> ${esc(c.name||'-')} ${c.phone?('· '+esc(c.phone)):''}<br>
          <b>${esc(t('status'))}:</b> ${esc(stLabel(r.status||''))} · <b>${esc(t('tech'))}:</b> ${esc(dLabel(r.tech||'-'))}</p>
          <p><b>${esc(t('complaint'))}:</b> ${esc(dLabel(r.complaint||'-'))}<br>
          <b>${esc(t('work'))}:</b> ${esc(dLabel(r.description||'-'))}</p>
          ${partsRows?`<table><thead><tr><th>${esc(t('name'))}</th><th>${esc(t('qty'))}</th><th>${esc(t('sell'))}</th></tr></thead><tbody>${partsRows}</tbody></table>`:''}
          <p><b>${esc(t('labor'))}:</b> ${money(repairLaborTotal(r))} · <b>${esc(t('parts'))}:</b> ${money(repairPartsTotal(r))}</p>
          </div>`;
        return body;
      }
    } else {
      title = t('repairOrders');
      const rows = companyRows('repairs');
      body = `<table><thead><tr><th>${t('vehicle')}</th><th>${t('statement')}</th><th>${t('status')}</th><th>${t('tech')}</th></tr></thead><tbody>` +
        rows.map(r=>`<tr><td>${esc(vehicleName(r.vehicleId)||'-')}</td><td>${esc(dLabel(r.complaint||r.description||'-'))}</td><td>${esc(stLabel(r.status||''))}</td><td>${esc(dLabel(r.tech||'-'))}</td></tr>`).join('') +
        `</tbody></table>`;
    }
  } else if(type === 'appointments'){
    title = t('appointmentsTitle');
    const rows = companyRows('appointments').slice().sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.time||'').localeCompare(b.time||''));
    body = `<table><thead><tr><th>${t('date')}</th><th>${t('time')}</th><th>${t('vehicle')}</th><th>${t('customer')}</th><th>${t('tech')}</th><th>${t('status')}</th></tr></thead><tbody>` +
      rows.map(a=>`<tr><td>${esc(a.date||'')}</td><td>${esc(a.time||'')}</td><td>${esc(vehicleName(a.vehicleId)||'-')}</td><td>${esc(customerName(a.customerId)||'-')}</td><td>${esc(dLabel(a.tech||'-'))}</td><td>${esc(stLabel(a.status||''))}</td></tr>`).join('') +
      `</tbody></table>`;
  } else if(type === 'estimates'){
    // Fix (audit 2026-11-08): the estimates screen used to call
    // listShareBar('invoices'), so its print/PDF/share buttons exported the
    // unrelated invoices list instead of the estimates on screen.
    title = t('estimates');
    const rows = companyRows('estimates');
    body = `<table><thead><tr><th>Nr.</th><th>${t('customer')}</th><th>${t('vehicle')}</th><th>${t('partsCol')}</th><th>${t('laborCol')}</th><th>${t('discount')}</th><th>${t('tax')}</th><th>${t('total')}</th><th>${t('quoteFee')}</th></tr></thead><tbody>` +
      rows.map(x=>`<tr><td>${esc(x.number||'-')}</td><td>${esc(x.customerId?customerName(x.customerId):'-')}</td><td>${esc(vehicleName(x.vehicleId)||'-')}</td><td>${money(x.parts)}</td><td>${money(x.labor)}</td><td>${money(x.discount)}</td><td>${x.tax||0}%</td><td>${money(x.total)}</td><td>${money(x.fee)}</td></tr>`).join('') +
      `</tbody></table>`;
  } else {
    title = t('report');
    body = '<p>'+t('noData')+'</p>';
  }

  if(type==='invoices' && id) return `<div class="print-doc inv-a4">${body}</div>`;
  return `<div class="print-doc"><h1>${title}</h1><div class="meta">${esc(co)} · ${now}</div>${body}</div>`;
}

function plainTextDoc(type, id){
  const div = document.createElement('div');
  div.innerHTML = buildDocHTML(type, id);
  return (div.innerText || div.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function printDocMarkup(type, id, htmlOverride){
  const html = htmlOverride!=null ? htmlOverride : buildDocHTML(type, id);
  const ui=db.settings.uiLang||'de';
  const dl=docLang(); const ddr=(type==="invoices"&&dl==="de")?"ltr":((window.WP_RTL||[]).includes(ui)?"rtl":"ltr");
  return `<!doctype html><html lang="${type==="invoices"?dl:ui}" dir="${ddr}"><head><meta charset="utf-8"><title>TABAH AUTO</title>
    <style>
      @page{size:${(workshop().printPaper||db.settings.printPaper||'A4')} portrait;margin:${(workshop().printMargin||db.settings.printMargin||'8mm')}}
      *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
      html,body{height:auto;margin:0}
      body{font-family:Arial,Helvetica,sans-serif;padding:0;direction:${ddr};color:#111;font-size:12px${(db.settings.printColor===false)?';filter:grayscale(1)':''}}
      .print-doc,.inv-a4{margin:0;padding:0}
      .rechnung{width:210mm;max-width:100%;min-height:297mm;box-sizing:border-box;padding:10mm 12mm 8mm;margin:0 auto;display:flex;flex-direction:column;background:#fff}
      .rh-main{display:block}
      .pg{width:100%;border-collapse:collapse;flex:1 0 auto}
      .pg>tbody>tr>td,.pg>tfoot>tr>td{padding:0;border:0;vertical-align:top}
      .pg>tfoot{display:none}
      .pg-space{height:27mm}
      .ta-head{text-align:left;margin:0 0 6px}
      .ta-brand-text{font-size:26pt;font-weight:800;letter-spacing:.02em;color:#0B2A4A;line-height:1.1;padding:4mm 0 2mm}
      .ta-logo{max-width:92mm;width:auto;max-height:34mm;height:auto;display:block}
      .ta-rule{height:0;border-top:2px solid #0B2A4A;border-bottom:2px solid #E85D04;margin:6px 0 12px}
      .rh-title{text-align:left;font-size:18px;font-weight:700;margin:0;color:#0B2A4A}
      .rh-legal{text-align:center;font-size:10px;margin:2px 0}
      .rh-sub{text-align:center;font-size:10px;margin-bottom:10px}
      .rh-grid{display:flex;justify-content:space-between;gap:16px;margin:8mm 0 10mm}
      .rh-cust{font-size:13px;line-height:1.45;max-width:85mm}
      .meta-tbl{font-size:12px;border-collapse:collapse;width:auto}
      .meta-tbl td{padding:1.5px 8px 1.5px 0;border:0;text-align:left;vertical-align:top}
      .meta-tbl td:first-child{font-weight:700;padding-right:10px}
      .rh-h{font-size:16px;margin:6px 0 4px}
      .pos-tbl{width:100%;border-collapse:collapse;margin-top:4px}
      .pos-tbl th{text-align:left;border-bottom:0;padding:7px 7px;font-size:12px;background:#0B2A4A;color:#fff}
      .pos-tbl th:nth-child(4),.pos-tbl th:nth-child(5),.pos-tbl th:nth-child(6),.pos-tbl th:nth-child(7){text-align:right}
      .pos-tbl td{border:0;border-bottom:1px solid #e3e3e3;padding:6px 7px;text-align:left;font-size:12px}
      .pos-tbl tr{page-break-inside:avoid}
      .pos-tbl td:nth-child(4),.pos-tbl td:nth-child(5),.pos-tbl td:nth-child(6),.pos-tbl td:nth-child(7){text-align:right}
      .rh-henry-title{text-align:center;font-size:20px;font-weight:800;letter-spacing:.4px;margin:0 0 6px;line-height:1.15}
      .rh-henry-title span{font-size:16px;font-weight:700}
      .rh-sender{font-size:8px;text-decoration:underline;margin:0 0 14px}
      .rh-docname{font-size:18px;font-weight:800;margin:8px 0 6px}
      .rh-tot{display:flex;justify-content:space-between;gap:20px;margin-top:8mm;font-size:12.5px;page-break-inside:avoid}
      .rh-tot>div{min-width:46%}
      .rh-tot div div{display:flex;justify-content:space-between;padding:1px 0}
      .grand{font-weight:800;border-top:1.5px solid #111;margin-top:5px;padding-top:5px;font-size:14px}
      .rh-thanks{margin:10mm 0 4px;font-size:12.5px;font-style:italic;page-break-inside:avoid}
      .rh-pay{font-size:11.5px;margin-top:8mm}
      .rh-legalhint{font-size:10px;margin-top:6px;color:#333}
      .rh-foot{display:flex;justify-content:space-between;gap:10px;border-top:1px solid #111;margin-top:auto;padding-top:6px;font-size:9.5px;line-height:1.4;page-break-inside:avoid;background:#fff}
      @media print{
        .rechnung{display:block;width:auto;max-width:none;min-height:0;padding:0}
        .pg>tfoot{display:table-footer-group}
        .rh-foot{position:fixed;left:0;right:0;bottom:0;margin:0}
      }
      .rh-foot>div{flex:1}
      .rh-band{display:none}
      .rh-band .rh-doc{color:#fff}
      .rh-doc{font-size:26px;font-weight:800;letter-spacing:1px}
      ${typeof invoiceLayoutCss==='function'?invoiceLayoutCss():''}

      h1{margin:0 0 8px}.meta{color:#555;margin-bottom:16px}
      table{width:100%;border-collapse:collapse}
    </style>
    </head><body>${html}</body></html>`;
}
function getPrintFrame(){
  let f=document.getElementById('printFrame');
  if(!f){
    f=document.createElement('iframe');
    f.id='printFrame';
    f.setAttribute('aria-hidden','true');
    f.style.cssText='position:fixed;right:0;bottom:0;width:210mm;height:297mm;opacity:0;border:0;z-index:-1';
    document.body.appendChild(f);
  }
  return f;
}
function exportPrint(type, id){
  const live=document.querySelector('#prevHost iframe');
  if(live && live.contentWindow){
    try{ live.contentWindow.focus(); live.contentWindow.print(); return; }
    catch(e){}
  }
  let page='';
  try{ page=printDocMarkup(type,id); }
  catch(e){ console.error(e); return toast((e&&e.message)||t('printFail')); }
  printPage(page);
}
function printPage(page){
  const iframe=getPrintFrame();
  let done=false;
  const go=()=>{
    if(done) return; done=true;
    try{ iframe.contentWindow.focus(); iframe.contentWindow.print(); }
    catch(e){ toast(t('printFail')); }
  };
  iframe.onload=go;
  iframe.srcdoc=page;
  setTimeout(go, 700);
}
function downloadInvoiceFile(iid){
  try{
    const page=printDocMarkup('invoices', iid);
    const inv=(db.invoices||[]).find(x=>x.id===iid);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([page],{type:'text/html;charset=utf-8'}));
    a.download=((inv&&inv.number)||'Rechnung').replace(/[^\w.-]+/g,'_')+'.html';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
    toast(t('saved'));
  }catch(e){ toast(e.message||t('pdfFail')); }
}

async function exportPDF(type, id){
  if(type==='invoices' && id) return exportInvoicePDF(id);
  try{
    await WP.loadPdf();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const text = plainTextDoc(type, id);
    const lines = doc.splitTextToSize(text, 180);
    let y = 15;
    doc.setFontSize(11);
    lines.forEach(line => {
      if(y > 280){ doc.addPage(); y = 15; }
      doc.text(line, 15, y);
      y += 6;
    });
    const name = `${type || 'report'}-${(id||'list').slice(0,12)}-${Date.now().toString(36)}.pdf`;
    doc.save(name);
    toast(t('pdfOk'));
  }catch(e){
    console.error(e);
    toast(t('pdfFail'));
  }
}
// Preview on a narrow screen: the A4 sheet is shown whole, scaled to the frame, the way a PDF
// viewer shows a page. Without this the sheet is squeezed to the phone width and the logo and
// the invoice details run out of the frame. Screen only: printing from the frame is unchanged.
const SHEET_PX=794; // 210 mm
function previewZoom(width){ return width>0 && width<SHEET_PX ? Math.max(0.25, Math.round(width/SHEET_PX*10000)/10000) : 1; }
function fitPreview(frame){
  if(!frame) return frame;
  const fit=()=>{ try{
    const doc=frame.contentDocument; if(!doc || !doc.head || !doc.querySelector('.rechnung')) return;
    let st=doc.getElementById('fitPreview');
    if(!st){ st=doc.createElement('style'); st.id='fitPreview'; doc.head.appendChild(st); }
    const z=previewZoom(frame.clientWidth);
    st.textContent= z<1 ? '@media screen{html{zoom:'+z+'}}' : '';
  }catch(e){} };
  frame.addEventListener('load',()=>{ fit(); try{ frame.contentWindow.addEventListener('resize',fit); }catch(e){} });
  return frame;
}

// The invoice as pictures of its pages in a PDF. Used by the PDF button and by the ZUGFeRD export.
async function invoicePagesPdf(iid){
  const page=printDocMarkup('invoices', iid);
  const host=document.createElement('div');
  host.style.cssText='position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1';
  const fr=document.createElement('iframe');
  fr.style.cssText='width:794px;height:1123px;border:0;background:#fff';
  host.appendChild(fr);
  document.body.appendChild(host);
  try{
    const doc=fr.contentDocument;
    doc.open(); doc.write(page); doc.close();
    await new Promise(r=>setTimeout(r,180));
    const canvas=await window.html2canvas(doc.body,{scale:2,backgroundColor:'#ffffff',useCORS:true,windowWidth:794,windowHeight:Math.max(doc.body.scrollHeight,1123)});
    const { jsPDF }=window.jspdf;
    const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
    const img=canvas.toDataURL('image/jpeg',0.92);
    const pageW=210, pageH=297;
    const imgH=pageW*canvas.height/canvas.width;
    let left=imgH;
    pdf.addImage(img,'JPEG',0,0,pageW,imgH,'inv','FAST');
    let offset=pageH;
    while(left>pageH+1){
      pdf.addPage();
      pdf.addImage(img,'JPEG',0, -(offset), pageW, imgH,'inv','FAST');
      left-=pageH; offset+=pageH;
    }
    return pdf;
  }finally{ host.remove(); }
}
async function exportInvoicePDF(iid){
  const inv=(db.invoices||[]).find(x=>x.id===iid);
  if(!inv) return toast(t('invMissing'));
  toast(t('pdfWait'));
  try{ await WP.loadPdf(); }catch(e){ return toast(t('pdfFailLib')); }
  if(!window.html2canvas || !window.jspdf) return toast(t('pdfNotLoaded'));
  try{
    const pdf=await invoicePagesPdf(iid);
    const name=(inv.number||'Rechnung').replace(/[^\w.-]+/g,'_')+'.pdf';
    archiveBeleg(inv);
    pdf.save(name);
    toast(t('saved'));
  }catch(e){
    console.error(e);
    toast(t('pdfFail'));
  }
}
// ZUGFeRD / Factur-X: the same pages with the archived EN 16931 XML inside (js/zugferd.js).
async function exportInvoiceZugferd(iid){
  const inv=(db.invoices||[]).find(x=>x.id===iid);
  if(!inv) return toast(t('invMissing'));
  if(typeof issuedEInvoice!=='function' || !window.WP || !WP.Zugferd) return toast(t('pdfFail'));
  let copy;
  try{ copy=await issuedEInvoice(iid,{}); }catch(e){ return toast(e.message); }
  if(!copy) return;
  // One XML is archived per invoice. If that is an XRechnung, it stays the e-invoice of this document.
  if(copy.profile!=='en16931') return toast('Für diese Rechnung ist eine XRechnung archiviert. ZUGFeRD gibt es nur mit dem Format EN 16931.');
  toast(t('pdfWait'));
  try{ await Promise.all([WP.loadPdf(), WP.Zugferd.load()]); }catch(e){ return toast(t('pdfFailLib')); }
  if(!window.html2canvas || !window.jspdf || !window.PDFLib) return toast(t('pdfNotLoaded'));
  try{
    const pdf=await invoicePagesPdf(iid), w=(typeof workshop==='function'&&workshop())||{};
    const bytes=await WP.Zugferd.build(new Uint8Array(pdf.output('arraybuffer')), copy.xml,
      {title:'Rechnung '+inv.number, author:w.workshopName||session?.company?.name||'', subject:'Rechnung '+inv.number, date:new Date(), id:copy.sha256});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    a.download=String(inv.number||'Rechnung').replace(/[^A-Za-z0-9._-]+/g,'_')+'-zugferd.pdf';
    document.body.appendChild(a); a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000);
    archiveBeleg(inv);
    if(typeof audit==='function') audit('invoice.zugferd',a.download);
    toast(t('saved'));
  }catch(e){
    console.error(e);
    toast(t('pdfFail'));
  }
}
window.exportInvoiceZugferd=exportInvoiceZugferd;
window.exportInvoicePDF=exportInvoicePDF;

function exportEmail(type, id){
  const subject = encodeURIComponent('TABAH AUTO - ' + (type || t('reportWord')));
  const body = encodeURIComponent(plainTextDoc(type, id).slice(0, 1800));
  window.location.href = `mailto:?subject=${subject}&body=${body}`;
}

function exportWhatsApp(type, id){
  const text = encodeURIComponent(plainTextDoc(type, id).slice(0, 1500));
  window.open(`https://wa.me/?text=${text}`, '_blank');
}

window.exportPrint = exportPrint;
window.exportPDF = exportPDF;
window.exportEmail = exportEmail;
window.exportWhatsApp = exportWhatsApp;

