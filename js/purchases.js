function applyPurchaseToInventory(p){
  const name = (p.item || p.notes || '').trim();
  const qty = Number(p.qty || 0);
  const price = Number(p.price || 0);
  if(!name || qty <= 0) return;
  let inv = db.inventory.find(x => x.companyId === (p.companyId||session?.company?.id) && (x.name === name || x.sku === name));
  if(inv){
    inv.qty = Number(inv.qty||0) + qty;
    if(price > 0) inv.buy = price;
    save();
    upsertInventoryCloud(inv);
  } else {
    const item = {
      id: id('inv'),
      companyId: p.companyId || session?.company?.id || 'de',
      sku: (p.invoice_number || 'AUTO') + '-' + Date.now().toString(36).slice(-4),
      name,
      qty,
      buy: price,
      sell: price ? Math.round(price * 1.6 * 100) / 100 : 0
    };
    db.inventory.push(item);
    save();
    upsertInventoryCloud(item);
  }
}

function purchases(){
  const rows = companyRows('purchases').slice().sort((a,b)=> (b.date||'').localeCompare(a.date||''));
  const totalSpend = rows.filter(purchaseBooked).reduce((s,x)=> s + Number(x.total_amount || (x.qty||0)*(x.price||0) || 0), 0);

  $('#content').innerHTML = head(t('purchasesTitle'), `
    <div class="toolbar">
      <button class="btn primary" id="scanPurchase">📷 ${t('scanPurchase')}</button>
      <button class="btn primary" id="add">${t('manualBuy')}</button>
    </div>
  `) + listShareBar('purchases') + `
  <div class="grid" style="margin-bottom:14px">
    <div class="card"><div class="muted">${t('invCount')}</div><div class="metric">${rows.length}</div></div>
    <div class="card"><div class="muted">${t('purchaseTotal')}</div><div class="metric">${money(totalSpend)}</div></div>
  </div>
  ` + table(
    [t('supplier'),t('invNum'),t('date'),t('total'),t('status'),t('document'),t('send'),t('action')],
    rows.map(x=>{
      const total = Number(x.total_amount || (Number(x.qty||0)*Number(x.price||0)) || 0);
      const status = x.original?.void ? 'Storniert · '+x.original.void.reason :
        x.original?.review ? 'Manuelle Prüfung erforderlich · '+x.original.review : x.payment_status || 'pending';
      const statusLabel = status==='paid' ? t('paid') : status==='pending' ? t('pending') : status;
      const statusClass = status==='paid' ? 'ok' : 'warn';
      return [
        esc(x.supplier || '-')+originalChanges(x.original),
        esc(x.invoice_number || x.item || '-'),
        esc(x.date || '-'),
        money(total),
        `<span class="status ${statusClass}">${esc(statusLabel)}</span>`,
        originalButton(x,'purchases')+(x.receipt_url
          ? `<button class="btn small primary" data-rc="${esc(x.receipt_url)}" onclick="viewReceipt(this.dataset.rc)">📄 ${t('viewDoc')}</button>`
          : ''),
        `<button class="btn small" onclick="exportPrint('purchases','${x.id}')">🖨️</button>
         <button class="btn small" onclick="exportPDF('purchases','${x.id}')">📄</button>
         <button class="btn small" onclick="exportEmail('purchases','${x.id}')">✉️</button>
         <button class="btn small" onclick="exportWhatsApp('purchases','${x.id}')">💬</button>`,
        x.original?.void?'—':`<button class="btn small bad" data-id="${esc(x.id)}" onclick="deletePurchase(this.dataset.id)">${x.original?'Stornieren':t('deleteBtn')}</button>`
      ];
    }), 'purchases'
  );

  $('#add').onclick = () => purchaseManualModal();
  $('#scanPurchase').onclick = scanPurchaseDocument;
}

// The scan and the signed-off source are separate files. Never send the XML through OCR.
function originalField(){
  return '<div class="field span2"><label>Original · E-Rechnung (XML / PDF mit XML)</label>'+
    '<input type="file" id="originalFile" accept=".xml,.pdf,application/xml,text/xml,application/pdf">'+
    '<div class="hint" id="originalInfo"></div></div>';
}
function originalButton(row,table){
  if(!row.original){
    if(table!=='purchases' || !canEditBooks() || !cloudTableAllowed(table)) return '';
    return '<button type="button" class="btn small" data-id="'+esc(row.id)+'" onclick="attachPurchaseOriginal(this.dataset.id)">+ Original</button>';
  }
  return '<button type="button" class="btn small" title="SHA-256 '+esc(row.original.sha256)+'" data-id="'+esc(row.id)+
    '" onclick="downloadOriginal(this.dataset.id,\''+table+'\')">Original</button>';
}
function purchaseBooked(row){
  return !row.original?.review && !row.original?.void;
}
function originalChanges(original){
  if(!original?.parsed || !Object.keys(original.edits||{}).length) return '';
  const v=original.parsed;
  return '<details><summary>Geändert</summary>Original: '+esc([v.supplier,v.number,v.date].join(' · '))+'</details>';
}
async function retainForReview(cid,original,reason){
  const row={companyId:cid,id:id('p'),supplier:original.parsed?.supplier||'E-Rechnung',date:original.parsed?.date||todayISO(),
    qty:0,price:0,subtotal:0,tax_amount:0,total_amount:0,original:{...original,review:reason}};
  db.purchases.push(row);
  touch(row);
  await save(true);
  if(session?.company?.id===cid){
    audit('purchase.review',row.id);
    await upsertPurchaseCloud(row);
  }
  return row;
}
async function attachPurchaseOriginal(id){
  const row=rowById('purchases',id), cid=session.company.id;
  const allowed=()=>row && row.companyId===cid && session?.company?.id===cid && !row.original &&
    db.purchases.includes(row) && canEditBooks() && cloudTableAllowed('purchases');
  if(!allowed()) return;
  // Older manual purchases have no VAT-ID column. Allow independent entry
  // from the existing receipt, never prefill it from the candidate XML.
  const vat=row.vatId||row.supplierVatId||row.vat_id||row.taxId;
  const checkVat=vat?'':'<label>USt-IdNr. laut Einkaufsbeleg (falls vorhanden)<input id="purchaseVatCheck"></label>';
  modal('Original · '+esc(row.invoice_number||row.supplier),checkVat+originalField(),async()=>{
    const field=$('#originalFile');
    if(!allowed()) throw Error('Einkauf nicht verfügbar');
    const vatId=vat||$('#purchaseVatCheck')?.value?.trim();
    const original=await WP.InvoiceReceive.receive(window.supabaseClient,cid,'purchase',field.files[0]);
    const reason=original.review || (!allowed() || !field.isConnected ? 'Einkauf wurde geändert' :
      WP.InvoiceReceive.mismatch({...row,vatId},original.parsed,session.company.currency));
    if(reason){
      await retainForReview(cid,original,reason);
      if(field.isConnected){ closeModal(); render(); toast('Nicht zugeordnet. Manuelle Prüfung: '+reason); }
      return;
    }
    row.original=original; touch(row);
    await save(true); await upsertPurchaseCloud(row);
    if(field.isConnected){ closeModal(); render(); }
  });
}
async function downloadOriginal(id,table){
  const row=rowById(table,id), cid=session.company.id;
  if(!row?.original || row.companyId!==cid || !cloudTableAllowed(table)) return;
  try{
    const original=row.original;
    const blob=await WP.InvoiceReceive.verifiedBlob(window.supabaseClient,cid,original);
    if(session?.company?.id!==cid) return;
    const link=document.createElement('a');
    link.download='Original-'+original.sha256.slice(0,16)+(original.type==='application/pdf'?'.pdf':'.xml');
    link.href=URL.createObjectURL(blob); document.body.appendChild(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch(e){ toast(e.message); }
}
function bindOriginal(kind,existing){
  const purchase=kind==='purchase', cid=session.company.id;
  const file=$('#originalFile'), info=$('#originalInfo'), submit=$('#msave');
  const total=$(purchase?'#p_total':'#xTotal'), rate=$(purchase?'#p_rate':'#xRate');
  let prepared, failed=false;
  function show(values){
    total.value=values.total;
    total.readOnly=true;
    rate.disabled=true;
    rate.closest('.field').hidden=true;
    if(!purchase) $('#xSplit').textContent=money(values.net)+' / '+money(values.tax);
    if(info) info.textContent='Netto '+money(values.net)+' · USt '+money(values.tax)+' · Brutto '+money(values.total);
  }
  if(existing?.original) show(expenseAmounts(existing));
  if(file) file.onchange=async ()=>{
    const selected=file.files[0];
    prepared=null; failed=false; if(file.closest('.modal')) file.closest('.modal')._original=null;
    rate.disabled=false; rate.closest('.field').hidden=false; total.readOnly=false;
    info.textContent='';
    if(!selected) return;
    submit.disabled=true; file.disabled=true;
    try{
      const original=await WP.InvoiceReceive.receive(window.supabaseClient,cid,kind,selected);
      if(original.review || !file.isConnected || session?.company?.id!==cid){
        failed=true;
        const reason=original.review||'Import unterbrochen';
        await retainForReview(cid,original,reason);
        if(file.isConnected){ closeModal(); render(); toast('Manuelle Prüfung erforderlich: '+reason); }
        return;
      }
      prepared=original;
      if(file.closest('.modal')) file.closest('.modal')._original=original;   // kept with the open window (js/fenster-merk.js)
      const v=original.parsed;
      $(purchase?'#p_supplier':'#xSupp').value=v.supplier;
      $(purchase?'#p_inv':'#xNo').value=v.number;
      $(purchase?'#p_date':'#xDate').value=v.date;
      show(v);
    }catch(e){
      failed=true; file.value=''; info.textContent=e.message; toast(e.message);
    }
    finally{ file.disabled=false; submit.disabled=false; }
  };
  // The window comes back after a restart with the original that was already received and checked.
  const win=file&&file.closest('.modal');
  if(win) win._giveOriginal=original=>{ prepared=original; win._original=original; show(original.parsed); };
  return async row=>{
    if(failed || file?.disabled) throw Error('Bitte Original prüfen oder erneut auswählen');
    if(session?.company?.id!==cid || row.companyId!==cid) throw Error('Werkstatt gewechselt');
    if(!prepared && !existing?.original) return;
    const v=prepared?.parsed||expenseAmounts(existing);
    row.original=WP.InvoiceReceive.withEdits(prepared||existing.original,row);
    // Preserve the actual split even if several rates were used.
    row.total_amount=v.total; row.tax_amount=v.tax;
    if(purchase) row.subtotal=v.net;
    else { row.net_amount=v.net; row.amount=v.total; }
    row.taxRate=[0,7,19].find(r=>splitGross(v.total,r).tax===v.tax);
  };
}

function purchaseManualModal(){
  let getPurchaseReceipt=null;
  modal(t('manualBuyTitle'), `
    <div class="form-grid">
      <div class="field"><label>${t('supplier')}</label><input id="p_supplier" placeholder="z.B. Muster-Teile GmbH"></div>
      <div class="field"><label>${t('invNum')}</label><input id="p_inv"></div>
      <div class="field"><label>${t('date')}</label><input id="p_date" class="latnum" lang="de" inputmode="numeric" value="${todayISO()}" placeholder="2026-09-01"></div>
      <div class="field"><label>${t('total')}</label><input id="p_total" class="latnum" inputmode="decimal" lang="de" step="0.01" value="0"></div>
      <div class="field"><label>${db.settings.uiLang==='ar'?'ضريبة القيمة المضافة (من الإجمالي)':'Umsatzsteuer (im Betrag enthalten)'}</label>
        <select id="p_rate"><option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option></select></div>
      <div class="field"><label>${t('status')}</label>
        <select id="p_status">
          <option value="pending">${t('pending')}</option>
          <option value="paid">${t('paid')}</option>
        </select>
      </div>
      <div class="field span2"><label>${t('notesItems')}</label><textarea id="p_notes" placeholder="${t('notesItems')}"></textarea></div>
      ${originalField()}
      ${receiptField('pRc')}
    </div>
  `, async ()=>{
    const supplier = $('#p_supplier').value.trim();
    const total = latNum($('#p_total').value);
    if(!supplier) return toast(t('needName'));
    if(total <= 0) return toast(t('needQtyPrice'));

    const purchase = {
      id: id('p'),
      companyId: session.company.id,
      supplier,
      invoice_number: $('#p_inv').value.trim(),
      date: $('#p_date').value || todayISO(),
      total_amount: total,
      subtotal: splitGross(total, Number($('#p_rate').value)).net,
      tax_amount: splitGross(total, Number($('#p_rate').value)).tax,
      taxRate: Number($('#p_rate').value),
      payment_status: $('#p_status').value,
      notes: $('#p_notes').value.trim(),
      receipt_url: ''
    };
    await saveOriginal(purchase);
    const rf=getPurchaseReceipt&&getPurchaseReceipt();
    if(rf){ try{ $('#msave').disabled=true; purchase.receipt_url=await uploadReceipt(rf,'purchase'); }catch(e){ $('#msave').disabled=false; return toast((t('errorGeneric')||'Fehler')+': '+(e.message||'')); } }
    db.purchases.push(purchase);
    applyPurchaseToInventory(purchase);
    save();
    upsertPurchaseCloud(purchase);
    audit('purchase.create', purchase.supplier);
    closeModal();
    render();
    toast(t('purchaseAdded'));
  });
  getPurchaseReceipt=bindReceiptField('pRc');
  const saveOriginal=bindOriginal('purchase');
}

function deletePurchase(pid){
  const row=companyRows('purchases').find(x=>x.id===pid);
  if(!row) return;
  if(row.original){
    if(row.original.void || !canEditBooks() || !cloudTableAllowed('purchases')) return;
    const reason=window.prompt('Stornogrund (Pflichtfeld). Das Original bleibt erhalten.')?.trim();
    if(!reason || !db.purchases.includes(row) || session?.company?.id!==row.companyId) return;
    row.original={...row.original,void:{reason,at:new Date().toISOString()}};
    touch(row); audit('purchase.void',row.id+' · '+reason);
    save(true); upsertPurchaseCloud(row); render(); return;
  }
  return askConfirm(t('delPurchase'), '', ()=>{
    if(row.original || session?.company?.id!==row.companyId || !db.purchases.includes(row) || !cloudTableAllowed('purchases')) return;
    deleteCloudRow('purchases',row);
    audit('purchase.delete',pid); render(); toast(t('deleted'));
  });
}

async function viewReceipt(ref){
  if(!ref) return toast(t('noReceipt'));
  if(/^teiltool:/.test(String(ref))) return (window.WP&&WP.TeiltoolBelege&&WP.TeiltoolBelege.open)?WP.TeiltoolBelege.open(ref):toast(t('noReceipt'));
  // The file opens inside the program, over the page. The program never leaves its own page for it (owner 25.12.2026
  // 22:31: Maxi opened a file, the browser allowed no new tab, and the program was replaced by the file).
  const ar=db.settings.uiLang==='ar', name=String(ref).split('/').pop().replace(/^\d+-[a-z0-9]+-/,'');
  document.querySelectorAll('.file-view').forEach(n=>n.remove());
  const box=document.createElement('div'); box.className='file-view';
  box.innerHTML=`<div class="file-box" role="dialog"><div class="file-head"><b dir="ltr">${esc(name)}</b><span><a class="btn small" target="_blank" rel="noopener" hidden>↗ ${ar?'بتبويب جديد':'In neuem Tab'}</a> <button type="button" class="btn small" id="fvClose" aria-label="${t('closeBtn')}">✕</button></span></div><div class="file-body"><p class="muted">${ar?'جارٍ الفتح …':'Wird geöffnet …'}</p></div></div>`;
  document.body.appendChild(box);
  let url='';
  const body=box.querySelector('.file-body'), link=box.querySelector('a');
  const close=()=>{ if(url) URL.revokeObjectURL(url); document.removeEventListener('keydown',key); box.remove(); };
  const key=e=>{ if(e.key==='Escape') close(); };
  document.addEventListener('keydown',key);
  box.querySelector('#fvClose').onclick=close;
  box.addEventListener('click',e=>{ if(e.target===box) close(); });
  const [blob,signed]=await Promise.all([receiptFile(ref).catch(()=>null), receiptLink(ref).catch(()=>'')]);
  if(!box.isConnected) return;
  if(signed){ link.href=signed; link.hidden=false; }     // the user's own tap may open a tab
  if(!blob){ if(!signed){ close(); return toast(t('noReceipt')); } body.innerHTML=`<p>${ar?'ما قدرت أعرضه هون. افتحه بتبويب جديد من الزر فوق.':'Hier nicht darstellbar. Bitte oben in neuem Tab öffnen.'}</p>`; return; }
  url=URL.createObjectURL(blob);
  const type=blob.type||'';
  body.textContent='';
  if(/^image\//.test(type)){ const img=document.createElement('img'); img.src=url; img.alt=name; body.appendChild(img); }
  else if(type==='application/pdf'){ const f=document.createElement('iframe'); f.src=url; f.title=name; body.appendChild(f); }
  else if(/^text\/|json|xml/.test(type)){ const pre=document.createElement('pre'); pre.dir='auto'; pre.textContent=(await blob.text()).slice(0,300000); body.appendChild(pre); }
  else { const a=document.createElement('a'); a.className='btn primary'; a.href=url; a.download=name; a.textContent='⬇ '+name; body.appendChild(a); }
}
window.viewReceipt=viewReceipt;
// A small "Beleg" picker for forms: file or camera; returns the chosen file.
function receiptField(idp){
  const ar=db.settings.uiLang==='ar';
  return `<div class="field span2"><label>${ar?'الإيصال / الفاتورة (صورة أو PDF)':'Beleg (Foto oder PDF)'}</label>
    <input id="${idp}File" type="file" accept="image/*,application/pdf,.pdf" class="hidden"><input id="${idp}Cam" type="file" accept="image/*" capture="environment" class="hidden">
    <div class="toolbar"><button type="button" class="btn small" id="${idp}Pick">📎 ${ar?'اختيار ملف':'Datei wählen'}</button><button type="button" class="btn small" id="${idp}Shot">📷 ${ar?'تصوير':'Fotografieren'}</button><span class="hint" id="${idp}Name"></span></div></div>`;
}
function bindReceiptField(idp){
  let chosen=null;
  const show=f=>{ chosen=f||null; const n=$('#'+idp+'Name'); if(n) n.textContent=f?f.name:''; };
  if($('#'+idp+'Pick')) $('#'+idp+'Pick').onclick=()=>$('#'+idp+'File').click();
  if($('#'+idp+'Shot')) $('#'+idp+'Shot').onclick=()=>$('#'+idp+'Cam').click();
  ['File','Cam'].forEach(k=>{ const el=$('#'+idp+k); if(el) el.onchange=()=>show(el.files&&el.files[0]); });
  return ()=>chosen;
}

async function viewReceiptPDF(url){
  // توافق مع الاستدعاءات القديمة
  return viewReceipt(url);
}


/** تصغير وضغط الصورة قبل OCR — أسرع وأقل حجماً */
function compressImageForOCR(file, maxSide=1280, quality=0.72){
  return new Promise((resolve, reject)=>{
    if(!file.type.startsWith('image/')){
      // PDF أو غير صورة: أرجعه كما هو
      const reader = new FileReader();
      reader.onload = ()=> resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = ()=>{
      try{
        let { width, height } = img;
        const scale = Math.min(1, maxSide / Math.max(width, height));
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        // JPEG دائماً للـ OCR
        resolve(canvas.toDataURL('image/jpeg', quality));
      }catch(e){
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = (e)=>{ URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

// ready: a photo taken elsewhere (Maxi). It is read at once, the user checks and saves here.
async function scanPurchaseDocument(ready){
  // حالة مؤقتة للفترة بين الرفع والحفظ
  let pendingFile = null;
  let pendingPreviewUrl = null;
  let pendingAi = {};
  let pendingReceiptUrl = '';

  modal(t('scanBuy'), `
    <div class="field">
      <label>1) ${t('pickSchein')}</label>
      <input id="purchaseFile" type="file" accept="image/*,application/pdf,.pdf" class="hidden">
      <div class="toolbar" style="margin-top:8px">
        <button type="button" class="btn" id="btnPickFile">${t('pickFile')}</button>
        ${waBtn("#purchaseFile")}
        <button type="button" class="btn" id="btnOpenCam">📷 ${t('openCam')}</button>
        <button type="button" class="btn primary" id="btnRead">⚡ ${t('readData')}</button>
        <button type="button" class="btn ghost" id="btnPreview">👁️ ${t('preview')}</button>
      </div>
      <div class="hint" id="purchaseFileName"></div>
      <img id="purchaseImg" class="ocr-preview hidden" style="margin-top:12px;max-height:280px;cursor:pointer">
      <div id="purchaseStatus" class="hint" style="margin-top:8px">${t('ocrHint')}</div>
    </div>

    <div id="purchaseFormBox" class="hidden" style="margin-top:16px;border-top:1px solid var(--line);padding-top:14px">
      <div class="muted" style="margin-bottom:10px">2) ${t('ocrHint')}</div>
      <div class="form-grid">
        <div class="field"><label>${t('supplier')}</label><input id="p_supplier"></div>
        <div class="field"><label>${t('invNum')}</label><input id="p_inv"></div>
        <div class="field"><label>${t('date')}</label><input id="p_date" class="latnum" lang="de" value="${todayISO()}" placeholder="2026-09-01"></div>
        <div class="field"><label>${t('total')}</label><input id="p_total" class="latnum" inputmode="decimal" lang="de" step="0.01" value="0"></div>
        <div class="field"><label>${t('netEuro')}</label><input id="p_sub" class="latnum" inputmode="decimal" lang="de" step="0.01" value="0"></div>
        <div class="field"><label>${t('taxEuro')}</label><input id="p_tax" class="latnum" inputmode="decimal" lang="de" step="0.01" value="0"></div>
        <div class="field"><label>${t('status')}</label>
          <select id="p_status">
            <option value="pending">${t('pending')}</option>
            <option value="paid">${t('paid')}</option>
          </select>
        </div>
        <div class="field span2"><label>${t('notesItems')}</label><textarea id="p_notes" rows="2"></textarea></div>
      </div>
    </div>
  `, async ()=>{
    // الحفظ النهائي فقط
    const supplier = ($('#p_supplier')?.value || '').trim();
    const total = latNum($('#p_total')?.value);
    if(!pendingFile && !pendingReceiptUrl) return toast(t('pickScheinFirst'));
    if(!supplier) return toast(t('needName'));
    if(total <= 0) return toast(t('needQtyPrice'));

    try{
      $('#msave').disabled = true;
      $('#purchaseStatus').textContent = t('saving');

      // ارفع الملف الآن فقط عند التأكيد (أسرع في مرحلة القراءة)
      let receiptUrl = pendingReceiptUrl;
      if(!receiptUrl && pendingFile) receiptUrl = await uploadReceipt(pendingFile, 'purchase');

      const purchase = {
        id: id('p'),
        companyId: session.company.id,
        supplier,
        invoice_number: ($('#p_inv')?.value || '').trim(),
        receipt_url: receiptUrl || '',
        date: $('#p_date')?.value || todayISO(),
        subtotal: latNum($('#p_sub')?.value),
        tax_amount: latNum($('#p_tax')?.value),
        total_amount: total,
        payment_status: $('#p_status')?.value || 'pending',
        notes: ($('#p_notes')?.value || '').trim()
      };

      db.purchases.push(purchase);
      applyPurchaseToInventory(purchase);
      save();
      upsertPurchaseCloud(purchase);
      audit('purchase.create', purchase.invoice_number || purchase.supplier);
      if(pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
      closeModal();
      render();
      toast(t('saved'));
    }catch(e){
      console.error(e);
      $('#purchaseStatus').textContent = t('errorGeneric')+': '+(e.message||'');
      toast(e.message || t('saveFailed'));
      $('#msave').disabled = false;
    }
  }, t('save'));

  // تعطيل زر الحفظ في البداية
  {   // wired at once: a window can be folded the moment it opens
    const saveBtn = $('#msave');
    if(saveBtn) saveBtn.disabled = true;

    const fileInput = $('#purchaseFile');
    const btnRead = $('#btnRead');
    const btnPreview = $('#btnPreview');
    const btnCam = $('#btnOpenCam');
    const img = $('#purchaseImg');
    const status = $('#purchaseStatus');
    const formBox = $('#purchaseFormBox');

    function setPreviewFromFile(f){
      pendingFile = f;
      if(pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
      pendingPreviewUrl = null;
      pendingAi = {};
      pendingReceiptUrl = '';
      formBox.classList.add('hidden');
      if(saveBtn) saveBtn.disabled = true;

      if(f.type.startsWith('image/')){
        pendingPreviewUrl = URL.createObjectURL(f);
        img.src = pendingPreviewUrl;
        img.classList.remove('hidden');
      } else {
        img.classList.add('hidden');
      }
      btnRead.disabled = false;
      btnPreview.disabled = false;
      status.textContent = t('ocrHint');
    }

    fileInput.onchange = ()=>{
      const f = fileInput.files[0];
      if(f){
        setPreviewFromFile(f);
        const nm=$('#purchaseFileName'); if(nm) nm.textContent=f.name;
      }
    };
    const pick=$('#btnPickFile'); if(pick) pick.onclick=()=>fileInput.click();
    const pwa=$('#btnPickWa'); if(pwa) pwa.onclick=()=>pickWhatsApp('#purchaseFile');

    // عرض كامل قبل الحفظ
    function openFullPreview(){
      if(pendingPreviewUrl){
        window.open(pendingPreviewUrl, '_blank');
        return;
      }
      if(pendingFile){
        const url = URL.createObjectURL(pendingFile);
        window.open(url, '_blank');
        setTimeout(()=>URL.revokeObjectURL(url), 60000);
        return;
      }
      toast(t('pickScheinFirst'));
    }
    btnPreview.onclick = openFullPreview;
    img.onclick = openFullPreview;

    btnCam.onclick = ()=> openCameraForPurchase((file)=>{
      // وضع الملف في الـ input
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInput.files = dt.files;
      setPreviewFromFile(file);
    });

    if(ready instanceof Blob){ try{ const dt=new DataTransfer(); dt.items.add(ready instanceof File?ready:new File([ready],'beleg.jpg',{type:ready.type})); fileInput.files=dt.files; }catch(e){} setPreviewFromFile(ready); setTimeout(()=>{ if(btnRead.isConnected) btnRead.click(); },0); }

    // قراءة سريعة: OCR فقط بدون رفع
    btnRead.onclick = ()=>{ const done=readNow(); if(window.WP&&WP.Fenster) WP.Fenster.during(done); return done; };   // not folded while it reads
    const readNow = async ()=>{
      const f = pendingFile || fileInput.files[0];
      if(!f) return toast(t('pickPhoto'));

      btnRead.disabled = true;
      status.textContent = t('readingInv2');
      const t0 = performance.now();

      try{
        // تصغير وضغط الصورة أولاً → أسرع في الإرسال والقراءة
        status.textContent = t('readingInv2');
        const imageData = await compressImageForOCR(f, 1280, 0.72);
        const approxKB = Math.round((imageData.length * 0.75) / 1024);
        status.textContent = t('readingInv2')+' (~'+approxKB+'KB)';

        let ai = {};
        try{
          const controller = new AbortController();
          const timeout = setTimeout(()=> controller.abort(), 15000); // أقصى 15 ثانية

          const response = await fetch(`${window.SUPABASE_URL}/functions/v1/purchase-ocr`, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'apikey': window.SUPABASE_KEY,
              'Authorization': `Bearer ${window.SUPABASE_KEY}`
            },
            body: JSON.stringify({ image: imageData, userToken: await WP.userToken() })
          });
          clearTimeout(timeout);

          if(response.ok){
            ai = await response.json();
          } else {
            console.warn('OCR failed', await response.text());
          }
        } catch(ocrErr){
          console.warn('OCR error/timeout', ocrErr);
        }

        pendingAi = ai || {};
        const parseNum = (v) => Number(String(v||'0').replace(',','.').replace(/[^\d.-]/g,'')) || 0;

        // املأ النموذج فوراً
        $('#p_supplier').value = ai.supplier_name || ai.supplier || '';
        $('#p_inv').value = ai.invoice_number || '';
        $('#p_date').value = (ai.purchase_date || ai.date || todayISO()).toString().slice(0,10);
        $('#p_sub').value = parseNum(ai.subtotal);
        $('#p_tax').value = parseNum(ai.tax_amount);
        const total = parseNum(ai.total_amount) || (parseNum(ai.subtotal) + parseNum(ai.tax_amount));
        $('#p_total').value = total;
        $('#p_notes').value = ai.notes || ai.item || '';
        if(ai.payment_status) $('#p_status').value = ai.payment_status;

        formBox.classList.remove('hidden');
        if(saveBtn) saveBtn.disabled = false;

        const ms = Math.round(performance.now() - t0);
        const hasData = !!(ai.supplier_name || ai.supplier || ai.invoice_number || total);
        status.textContent = hasData
          ? ('✓ '+t('ocrHint')+' ('+ms+' ms)')
          : ('⚠ '+t('ocrManual')+' ('+ms+' ms)');

      } catch(e){
        console.error(e);
        status.textContent = t('ocrFail')+' '+(e.message||'');
        // افتح النموذج يدوياً حتى لو فشل OCR
        formBox.classList.remove('hidden');
        if(saveBtn) saveBtn.disabled = false;
        $('#p_date').value = todayISO();
      } finally {
        btnRead.disabled = false;
      }
    };
  }
}
