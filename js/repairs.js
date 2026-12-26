/* Repairs + Schein-to-job */
// Uses the SAME unified scan/match/save engine as the Customers and
// Vehicles pages (openScheinWizard) -- this is deliberately not a separate
// matching implementation, so a scanned document is never resolved
// differently depending on which page started the scan. Once the wizard
// has resolved (and saved) the customer+vehicle, this adds the
// job/estimate/invoice-specific follow-up step (mileage + complaint).
function scanScheinStartRepair(mode){
  if(mode && typeof mode==='object') mode='repair';
  mode=mode||'repair';
  openScheinWizard({ onDone:(c,v)=>askKmAndStartJob(mode, c, v) });
}
window.scanScheinStartRepair=scanScheinStartRepair;
function askKmAndStartJob(mode, c, v){
  modal(mode==='estimate'||mode==='invoice'?t('scanSchein'):t('scanOpenJob'), `
    <div class="okbox">${esc(c.name||c.companyName||'')} · ${esc(v.plate||v.vin||'')}</div>
    <div class="field"><label>${t('kmNowEx')}</label><input id="scheinKm" class="latnum" inputmode="decimal" lang="de" placeholder="86500"></div>
    <div class="field"><label>${t('repairNeeded')}</label><textarea id="scheinWork" placeholder="${t('repairNeeded')}"></textarea></div>
  `, ()=>{
    const km=kmNum($('#scheinKm')?.value);
    if(!km) return toast(t('kmNowEx'));
    v.km=km; upsertVehicleCloud(v); save();
    const complaint=($('#scheinWork')&&$('#scheinWork').value||'').trim() || t('scheinIntake');
    if(mode==='estimate'){
      closeModal(); session.page='estimates'; financeModal('estimate', v.id, c.id);
      toast((v.plate||v.vin)+' / '+km+' km'); return;
    }
    if(mode==='invoice'){
      closeModal(); session.page='invoices'; invoiceDesigner('invoice', c.id, null, v.id);
      toast((v.plate||v.vin)+' / '+km+' km'); return;
    }
    const r={id:id('r'),companyId:session.company.id,vehicleId:v.id,complaint,description:complaint,jobs:[],parts:[],photos:[],tech:session.user.name||'',hours:1,status:'intake',km:km,fuel:'half',date:todayISO()};
    db.repairs.push(r); upsertRepairCloud(r); save();
    audit('repair.from_schein', (v.plate||v.vin)+' '+km);
    closeModal(); session.repairId=r.id; session.page='repairs'; render();
    toast(t('jobOpened')+' — '+esc(v.plate||v.vin)+' / '+km+' km');
  }, t('saveOpenJob')||t('readPaper'));
  setTimeout(()=>$('#scheinKm')?.focus(), 150);
}
function repairStatusClass(st){
  const c=normStatus(st);
  if(['done','closed','delivered','ready'].includes(c)) return 'ok';
  if(['wait_parts','diag'].includes(c)) return 'warn';
  if(['working','intake'].includes(c)) return 'info';
  return '';
}
function repairs(){
 if(session.repairId) return repairDesk(session.repairId);
 const rows=companyRows('repairs').slice().sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 // A year of orders is thousands of cards: 50 at a time, like every other list.
 const size=typeof PAGE_SIZE==='number'?PAGE_SIZE:50, pages=Math.max(1,Math.ceil(rows.length/size));
 window._tblPage=window._tblPage||{};
 const page=window._tblPage.repairs=Math.min(window._tblPage.repairs||0,pages-1);
 const pager=pages>1?`<div class="toolbar" style="margin-top:10px;justify-content:space-between"><span class="muted">${t('showing')} ${page*size+1}–${Math.min((page+1)*size,rows.length)} ${t('of')} ${rows.length}</span>
  <div class="toolbar"><button class="btn small ghost" ${page<=0?'disabled':''} onclick="window._tblPage.repairs=${page-1};render()">${t('prev')}</button><span class="muted">${page+1} / ${pages}</span><button class="btn small ghost" ${page>=pages-1?'disabled':''} onclick="window._tblPage.repairs=${page+1};render()">${t('next')}</button></div></div>`:'';
 const cards=rows.slice(page*size,(page+1)*size).map(r=>`
  <div class="repair-card" onclick="openRepairDesk('${r.id}')">
    <div class="row"><b>${esc(vehicleName(r.vehicleId))}</b><span class="status ${repairStatusClass(r.status)}">${esc(stLabel(r.status))}</span></div>
    <div class="muted">${esc(dLabel(r.complaint||r.description||'-'))}</div>
    <div class="muted">${esc(r.tech||'-')} · ${esc(r.hours||0)} ${t('hoursShort')} · ${money(repairPartsTotal(r))}</div>
    ${rowDeleteButton('repairs',r)}
  </div>`).join('') || `<div class="card muted">${t('noOrders')}</div>`;
 // Follow-up list: handed over but not billed (warranty and goodwill are
 // settled and do not appear).
 const L_=window.WP&&WP.InvoiceLifecycle;
 const open_=L_?rows.filter(r=>L_.needsBilling(r, db.invoices)):[];
 const openRow=r=>`<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:6px"><span>${esc(vehicleName(r.vehicleId))} · ${esc(dLabel(r.complaint||r.description||'-'))}${r.noInvoiceReason?' · '+t('nir'+r.noInvoiceReason.charAt(0).toUpperCase()+r.noInvoiceReason.slice(1)):''}</span>${canEdit()?`<button class="btn small ok" onclick="event.stopPropagation();convertRepairToInvoice('${r.id}')">${t('toInvoice')}</button>`:''}</div>`;
 const followUp=open_.length?`<div class="card" style="border-left:4px solid #c2570c"><b>${t('deliveredNotBilled')} (${open_.length})</b>
   ${open_.slice(0,10).map(openRow).join('')}${open_.length>10?`<details><summary>+${open_.length-10}</summary>${open_.slice(10).map(openRow).join('')}</details>`:''}</div>`:'';
 $('#content').innerHTML=head(t('repairOrders'),`<div class="toolbar"><button class="btn ok" id="scanSchein">📷 ${t('scanSchein')}</button>${canEdit()?`<button class="btn primary" id="add">${t('manualOrder')}</button>`:''}</div>`)+followUp+
 // Fix (audit 2026-11-08): repair orders had no print/PDF/share at all.
 listShareBar('repairs')+cards+pager+
 `<div class="bottom-action"><button class="btn ok" id="scanSchein2">📷 ${t('scanScheinOpen')}</button></div>`;
 // Correctness fix (audit 2026-11-08): this used to be `onclick=repairModal`
 // -- a bare function reference, so the click Event itself got passed in as
 // repairModal's `existing` argument. A truthy `existing` makes repairModal
 // treat it as EDITING that (nonexistent) record: it looks up
 // `db.repairs.findIndex(x=>x.id===existing.id)` (undefined on an Event,
 // so never found) and silently does nothing instead of pushing a new
 // repair -- "Manueller Auftrag" appeared to work (modal closed, no error)
 // but never actually created anything.
 if(canEdit() && $('#add')) $('#add').onclick=()=>repairModal();
 $('#scanSchein').onclick=scanScheinStartRepair;
 if($('#scanSchein2')) $('#scanSchein2').onclick=scanScheinStartRepair;
}
function openRepairDesk(rid){ session.repairId=rid; session.page='repairs'; render(); }
window.openRepairDesk=openRepairDesk;
function repairDesk(rid){
 const r=db.repairs.find(x=>x.id===rid);
 if(!r){ session.repairId=null; return repairs(); }
 const v=vehicleOf(r.vehicleId); const c=customerOfVehicle(r.vehicleId);
 const sts=['intake','diag','wait_parts','working','ready','delivered'];
 const stock=companyRows('inventory');
 const photos=r.photos||[];
 const before=photos.filter(x=>x.kind==='before');
 const after=photos.filter(x=>x.kind==='after');
 const img=(arr)=>arr.map(x=>`<img class="ocr-preview" src="${x.url}">`).join('')||`<div class="muted">${t('noPhotos')}</div>`;
 $('#content').innerHTML=head(t('jobCard'),`<button class="btn ghost" id="backRep">${t('back')}</button>`)+`
 <div class="card">
  <div class="row" style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
    <div><b>${esc(vehicleName(r.vehicleId))}</b><div class="muted">${esc(c?.name||'')} · ${esc(c?.phone||'')}</div>${(window.WP&&WP.Staff)?WP.Staff.actorLine(r):''}</div>
    ${v&&v.photo?`<img class="car-thumb" src="${v.photo}">`:''}
  </div>
  ${WP.Tyres?.button({vehicleId:r.vehicleId})||''}
  <div class="steps">${sts.map(s=>`<button class="btn small ${r.status===s?'primary':''}" onclick="setRepairStatus('${r.id}','${s}')">${stLabel(s)}</button>`).join('')}</div>
  <div class="field"><label>${t('kmNow')}</label>
    <div class="toolbar"><input id="deskKm" class="latnum" inputmode="decimal" lang="de" value="${esc(r.km||'')}">
    <button class="btn primary" id="saveKm">${t('saveKm')}</button></div>
  </div>
  <p><b>${t('complaint')}:</b> ${esc(dLabel(r.complaint||'-'))}<br><b>${t('work')}:</b> ${esc(dLabel(r.description||'-'))}<br>
  <b>${t('fuel')}:</b> ${esc(fuelLabel(r.fuel||'-'))} · <b>${t('tech')}:</b> ${esc(dLabel(r.tech||'-'))}</p>
  <p><b>${t('jobsList')}</b><br>${(r.jobs||[]).map(j=>'• '+esc((window.WP&&WP.InvoiceLifecycle)?WP.InvoiceLifecycle.formatJob(dLabel(j)):dLabel(j))).join('<br>')||'-'}</p>
  ${(window.WP&&WP.MaxiDiagnose)?WP.MaxiDiagnose.cardHtml(r.id, companyRows('maxiDiagnosen').concat((r.maxiDiagnosen||[]).map(x=>({...x,repairId:r.id}))), db.settings.uiLang):''}
  ${(()=>{ const L=window.WP&&WP.InvoiceLifecycle; if(!L) return ''; const a=L.activeInvoiceForRepair(db.invoices, r.id);
    if(a) return `<p><b>${t('invoice')}:</b> ${esc(a.number)} · ${money(a.total)} · ${a.paid?t('paid'):t('payOpen')} <button class="btn small" onclick="previewInvoice('${a.id}')">${t('preview')||'Vorschau'}</button></p>`;
    return `<p><b>${t('invoice')}:</b> ${t('notBilledYet')}${r.noInvoiceReason?' · '+t('nirReason')+': '+t('nir'+r.noInvoiceReason.charAt(0).toUpperCase()+r.noInvoiceReason.slice(1)):''}</p>`; })()}
  <h3>${t('issuePart')}</h3>
  <div class="toolbar">
    <select id="stockPick">${stock.map(i=>`<option value="${i.id}">${esc(i.sku||'')} ${esc(dLabel(i.name))} (${i.qty})</option>`).join('')}</select>
    <input id="stockQty" class="latnum" inputmode="decimal" lang="de" value="1" min="1" style="width:80px">
    <button class="btn primary" id="addStock">${t('issue')}</button>
  </div>
  <p>${(r.parts||[]).map(p=>esc(dLabel(p.name))+' × '+(p.qty||1)+' — '+money(p.price)+(p.consumed?' ✓':'')).join('<br>')||'-'}</p>
  ${r.invoiceId && (r.parts||[]).some(p=>!p.consumed)?'<button id="retryStock" class="btn">'+(db.settings.uiLang==='ar'?'إعادة تسجيل المخزون':'Lagerbuchung wiederholen')+'</button>':''}
  <p>${t('labor')}: ${money(repairLaborTotal(r))} · ${t('parts')}: ${money(repairPartsTotal(r))}</p>
  <h3>${t('photosBA')}</h3>
  <div class="form-grid">
    <div class="field"><label>${t('before')}</label>${img(before)}
      <input id="phBefore" type="file" accept="image/*,application/pdf,.pdf" class="hidden" onchange="addRepairPhoto('${r.id}','before',this)">
      <button type="button" class="btn small" onclick="document.getElementById('phBefore').click()">${t('pickFile')}</button>
      ${waBtn("#phBefore","small")}
      <button type="button" class="btn small" onclick="openCamera('#phBefore')">📷 ${t('openCam')}</button></div>
    <div class="field"><label>${t('after')}</label>${img(after)}
      <input id="phAfter" type="file" accept="image/*,application/pdf,.pdf" class="hidden" onchange="addRepairPhoto('${r.id}','after',this)">
      <button type="button" class="btn small" onclick="document.getElementById('phAfter').click()">${t('pickFile')}</button>
      ${waBtn("#phAfter","small")}
      <button type="button" class="btn small" onclick="openCamera('#phAfter')">📷 ${t('openCam')}</button></div>
  </div>
  <div class="toolbar">
    <button class="btn" onclick="openRepair('${r.id}')">${t('edit')}</button>
    <button class="btn ok" onclick="convertRepairToInvoice('${r.id}')">${t('toInvoice')}</button>
    <button class="btn" onclick="whatsappReady('${r.id}')">${t('waReady')}</button>
  </div>
  ${shareBar('repairs', r.id)}
 </div>`;
 $('#backRep').onclick=()=>{session.repairId=null;render()};
 const kmBtn=$('#saveKm');
 if(kmBtn) kmBtn.onclick=()=>{
   r.km=$('#deskKm').value;
   if(v){ v.km=Number(r.km||0); upsertVehicleCloud(v); }
   upsertRepairCloud(r); save(); toast(t('kmSaved')); render();
 };
 const retry=$('#retryStock');
 if(retry) retry.onclick=async()=>{
   if(!await consumePartsFromRepair(r)) return toast(db.settings.uiLang==='ar'?'لم يتأكد تسجيل المخزون. زامن البيانات وتحقق من الكمية.':'Lagerbuchung nicht bestätigt. Bitte synchronisieren und Bestand prüfen.');
   render();
 };
 const add=$('#addStock');
 if(add) add.onclick=async()=>{
   const item=db.inventory.find(x=>x.companyId===r.companyId && x.id===$('#stockPick').value);
   if(!item) return toast(t('noStockItem'));
   const qty=latNum($('#stockQty').value||1);
   if(Number(item.qty||0)<qty) return toast(t('qtyLow'));
   add.disabled=true;
   const ok=await consumePartsFromRepair(r,{sku:item.sku,name:item.name,qty,price:Number(item.sell||item.buy||0)},item);
   add.disabled=false;
   if(!ok) return toast(db.settings.uiLang==='ar'?'لم يتأكد تسجيل المخزون. زامن البيانات وتحقق من الكمية.':'Lagerbuchung nicht bestätigt. Bitte synchronisieren und Bestand prüfen.');
   audit('repair.part', item.name); render();
 };
}
window.addRepairPhoto=async function(rid,kind,input){
  const r=db.repairs.find(x=>x.id===rid); if(!r||!input.files||!input.files[0]) return;
  let file=input.files[0];
  try{ file=await WP.pdfToImage(file); }catch(e){ return toast(t('photoFail')); }
  let url=await uploadWorkshopFile(file,'repairs');
  if(!url){ try{ url=await compressVehiclePhoto(file);}catch(e){ return toast(t('photoFail')); } }
  r.photos=r.photos||[]; r.photos.push({kind,url});
  save(); upsertRepairCloud(r); render(); toast(t('photoSaved')||t('shotOk'));
};
window.setRepairStatus=function(rid,st){
  const r=db.repairs.find(x=>x.id===rid); if(!r) return;
  const L=window.WP&&WP.InvoiceLifecycle;
  const apply=()=>{ r.status=st; save(); upsertRepairCloud(r); audit('repair.status',st); render(); };
  const billed=L?L.activeInvoiceForRepair(db.invoices, r.id):null;
  // "Ready for handover": the invoice is PREPARED from the order and opened
  // for review. It is issued only by the user's confirmation there.
  if(st==='ready'){
    if(!r.readyAt) r.readyAt=new Date().toISOString();
    apply();
    if(!billed && canEdit()) convertRepairToInvoice(rid);
    return;
  }
  // "Handed over" without an issued invoice: allowed, but with a recorded
  // reason, so that unbilled work cannot simply be forgotten.
  if(st==='delivered' && !billed && L){
    const opts=[['later',t('nirLater')],['collective',t('nirCollective')],['warranty',t('nirWarranty')],['goodwill',t('nirGoodwill')]];
    modal(t('deliverNoInvoice'),
      `<p>${t('deliverNoInvoiceHint')}</p>
       <div class="field"><label>${t('nirReason')}</label><select id="nir">${opts.map(([v,p])=>`<option value="${v}" ${r.noInvoiceReason===v?'selected':''}>${p}</option>`).join('')}</select></div>
       <div class="toolbar"><button type="button" class="btn ok" id="nirInvoice">${t('toInvoice')}</button></div>`,
      ()=>{ r.noInvoiceReason=$('#nir').value; r.deliveredAt=r.deliveredAt||new Date().toISOString(); closeModal(); apply(); },
      t('deliverAnyway'));
    if($('#nirInvoice')) $('#nirInvoice').onclick=()=>{ closeModal(); convertRepairToInvoice(rid); };
    return;
  }
  if(st==='delivered' && !r.deliveredAt) r.deliveredAt=new Date().toISOString();
  apply();
};

function repairModal(existing){
 if(existing&&existing.id&&WP.Fenster&&WP.Fenster.again('repair:'+existing.id)) return;
 const r=existing||{};
 const jobs=(r.jobs||[]).join('\n');
 const parts=(r.parts||[]).map(p=>[p.sku||'',p.name||'',p.qty||1,p.price||0].join('|')).join('\n');
 modal(existing?t('editOrder'):t('newOrder'),`<div class="form-grid">
 <div class="field"><label>${t('vehicle')}</label><select id="rv">${companyRows('vehicles').map(v=>`<option value="${v.id}" ${v.id===r.vehicleId?'selected':''}>${esc(v.plate||v.vin)} · ${esc(v.make)} ${esc(v.model)}</option>`).join('')}</select></div>
 <div class="field"><label>${t('tech')}</label><input id="rt" value="${esc(r.tech||'')}"></div>
 <div class="field"><label>${t('km')}</label><input id="rkm" class="latnum" inputmode="decimal" lang="de" value="${r.km||''}"></div>
 <div class="field"><label>${t('fuel')}</label><select id="rfuel">
  <option value="empty" ${r.fuel==='empty'||r.fuel==='فارغ'?'selected':''}>${t('fuelEmpty')}</option>
  <option value="quarter" ${r.fuel==='quarter'||r.fuel==='ربع'?'selected':''}>${t('fuelQ')}</option>
  <option value="half" ${!r.fuel||r.fuel==='half'||r.fuel==='نصف'?'selected':''}>${t('fuelH')}</option>
  <option value="full" ${r.fuel==='full'||r.fuel==='ممتلئ'?'selected':''}>${t('fuelF')}</option>
 </select></div>
 <div class="field span2"><label>${t('complaint')}</label><textarea id="rc">${esc(r.complaint||'')}</textarea></div>
 <div class="field span2"><label>${t('work')}</label><textarea id="rd">${esc(r.description||'')}</textarea></div>
 <div class="field span2"><label>${t('jobsOnePerLine')}</label><textarea id="rjobs">${esc(jobs)}</textarea></div>
 <div class="field span2"><label>${t('partsLineFmt')}</label><textarea id="rparts">${esc(parts)}</textarea></div>
 <div class="field"><label>${t('hours')}</label><input id="rh" class="latnum" inputmode="decimal" lang="de" step=".25" value="${r.hours||1}"></div>
 <div class="field"><label>${t('status')}</label><select id="rs">
  ${['intake','diag','wait_parts','working','ready','delivered'].map(s=>`<option value="${s}" ${r.status===s?'selected':''}>${stLabel(s)}</option>`).join('')}
 </select></div>
 </div>`,()=>{
  const parsedParts=$('#rparts').value.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
    const [sku,name,qty,price]=l.split('|');
    return {sku:(sku||'').trim(), name:(name||sku||'').trim(), qty:Number(qty||1), price:Number(price||0)};
  });
  // The text editor omits the stock marker. Match each booked occurrence once,
  // even when identical lines are reordered or only prices change.
  for(const old of (r.parts||[]).filter(p=>p.consumed)){
    const line=parsedParts.find(p=>!p.consumed && p.qty===Number(old.qty) &&
      (old.sku?p.sku===old.sku:!p.sku && p.name===old.name));
    if(!line) return toast('Bereits gebuchte Lagerpositionen dürfen nicht entfernt oder geändert werden.');
    line.consumed=true;
  }
  const obj={
    id:r.id||id('r'), cloudId:r.cloudId, companyId:session.company.id, vehicleId:$('#rv').value,
    complaint:$('#rc').value, description:$('#rd').value,
    jobs:$('#rjobs').value.split('\n').map(x=>x.trim()).filter(Boolean),
    parts:parsedParts, invoiceId:r.invoiceId, tech:$('#rt').value, hours:$('#rh').value,
    status:$('#rs').value, km:$('#rkm').value, fuel:$('#rfuel').value,
    photos:r.photos||[], date:r.date||todayISO(), number:r.number||nextAuftragNumber()
  };
  const v=vehicleOf(obj.vehicleId);
  if(v && obj.km){ v.km=Number(obj.km); }
  if(existing){
    const i=db.repairs.findIndex(x=>x.id===r.id);
    if(i>=0) db.repairs[i]=obj;
    upsertRepairCloud(obj);
    audit('repair.update', obj.description);
  } else {
    db.repairs.push(obj);
    upsertRepairCloud(obj);
    audit('repair.create', obj.description);
  }
  save(); closeModal(); render();
 }, existing?t('saveEdit'):t('createOrder'));
}
function repairEditModal(rid){
  const r=db.repairs.find(x=>x.id===rid);
  if(!r) return toast(t('jobMissing'));
  repairModal(r);
}
window.openRepair=openRepairDesk;
