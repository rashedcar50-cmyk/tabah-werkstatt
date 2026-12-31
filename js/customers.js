/* Customers + vehicles + Schein bind */
// Mobile sync-diagnosis bugfix (2026-11-12): the original badge spelled
// out the full "pending sync" phrase inline on every row -- fine on a
// desktop table, but on a narrow phone screen that text wraps/bloats
// every row, and its reason was only reachable via a `title` tooltip,
// which doesn't exist on touch at all (no hover). Now a single small
// tappable icon per record, STRICTLY based on that record's own
// cloudId/syncError (never a page-wide status), opening a real tap
// panel with the exact reason and a per-record retry -- not a guess,
// not a global state applied to every row alike.
function syncBadge(row, table){
  if(!row) return '';
  if(row.syncError || !row.cloudId){
    return ` <button type="button" class="status warn sync-badge" onclick="event.stopPropagation();showSyncDetail('${table}','${row.id}')">⏳</button>`;
  }
  return '';
}
// Opens the tap-accessible detail for ONE record (never a shared/global
// status) -- its own cloud id (or lack of one) and its own last error,
// with a retry limited to that single record via the SAME upsert
// function a normal save already uses (no reimplementation, no risk of
// re-uploading/duplicating anything else).
async function showSyncDetail(table, id){
  const row=(db[table]||[]).find(x=>x.id===id);
  if(!row) return;
  const label = table==='vehicles' ? (row.plate||row.vin||'-') : (row.companyName||row.name||'-');
  const synced = !!row.cloudId && !row.syncError;
  const body = `
    <div class="okbox">${esc(label)}</div>
    <div class="field"><label>${t('syncDetailCloudId')}</label><div>${row.cloudId ? esc(String(row.cloudId)) : t('syncDetailNotSynced')}</div></div>
    ${row.syncError ? `<div class="alert">${esc(row.syncError)}</div>` : (synced?`<div class="okbox">${t('syncDetailSynced')}</div>`:'')}
    <div id="syncDetailMsg" class="muted"></div>
  `;
  if(synced){ modal(t('syncDetailTitle'), body, null, t('closeBtn')); return; }
  const upsertFn = table==='vehicles' ? upsertVehicleCloud : (table==='customers' ? upsertCustomerCloud : null);
  modal(t('syncDetailTitle'), body, upsertFn ? (async()=>{
    const msg=$('#syncDetailMsg'); if(msg) msg.textContent=t('cloudSyncingNow');
    await upsertFn(row);
    closeModal();
    toast(row.syncError ? t('syncDetailRetryFail') : t('syncDetailRetryOk'));
    render();
  }) : null, t('syncDetailRetryBtn'));
}
window.showSyncDetail=showSyncDetail;
function customers(){
 const rows=companyRows('customers');
 $('#content').innerHTML=head(t('customers'),canEdit()?`<button class="btn ok" id="scanCust">📷 ${t('scanSchein')}</button><button class="btn primary" id="add">${t('newCustomer')}</button>`:'')+
 listShareBar('customers')+
 table([t('name'),t('phone'),t('taxId'),t('address'),t('cars'),t('action')],rows.map(c=>[
  esc(c.companyName? (c.companyName+' · '+(c.contact||c.name||'')) : (c.name||'-'))+syncBadge(c,'customers'),
  esc(c.phone||'-'),esc(c.taxId||c.ustId||'-'),esc(c.address||'-'),
  db.vehicles.filter(v=>v.customerId===c.id).length,
  canEdit()?`<button class="btn small" onclick="editCustomer('${c.id}')">${t('edit')}</button>
  <button class="btn small primary" onclick="invoiceForCustomer('${c.id}')">${t('newInvoice')}</button>
  <button class="btn small" onclick="invoicesForCustomer('${c.id}')">${t('invoicesOf')}</button>`+(WP.Tyres?.button({customerId:c.id})||'')+rowDeleteButton('customers',c):'—'
 ]), 'customers');
 if(canEdit() && $('#add')) $('#add').onclick=()=>customerModal();
 if(canEdit() && $('#scanCust')) $('#scanCust').onclick=()=>openScheinWizard({onDone:(c,v)=>afterCustomerVehicle(c,v)});
}
function afterCustomerVehicle(c,v){
  if(!v){ render(); return; }
  modal(t('nextForCar'),`<div class="okbox">${esc(c.name||c.companyName||'')} · ${esc(v.plate||v.vin||'')}</div>
    <div class="toolbar" style="flex-direction:column;margin-top:12px">
      <button type="button" class="btn primary full" id="goAppt">${t('newAppt')}</button>
      <button type="button" class="btn primary full" id="goInv">${t('newInvoice')}</button>
      <button type="button" class="btn full" id="goEst">${t('createQuote')}</button>
    </div>`,()=>render(), t('closeBtn'));
  if($('#goAppt')) $('#goAppt').onclick=()=>{ closeModal(); session.page='appointments'; render(); setTimeout(()=>{
    const add=$('#add'); if(add) add.click();
    setTimeout(()=>{ const sel=$('#av'); if(sel && v.id) sel.value=v.id; }, 80);
  }, 40); };
  if($('#goInv')) $('#goInv').onclick=()=>{ closeModal(); session.page='invoices'; invoiceDesigner('invoice', c.id, null, v.id); };
  if($('#goEst')) $('#goEst').onclick=()=>{ closeModal(); session.page='estimates'; financeModal('estimate', v.id, c.id); };
}
// Owner 03.12.2026: salutation Herr / Frau / neutral; number plates always in capitals;
// names and address words start with a capital letter (letters are only raised, never lowered).
function salutationOptions(cur){
  return [['herr','salHerr'],['frau','salFrau'],['','salNone']].map(o=>`<option value="${o[0]}" ${String(cur||'')===o[0]?'selected':''}>${t(o[1])}</option>`).join('');
}
function salutationText(c){ return c&&c.salutation==='herr'?'Herr':(c&&c.salutation==='frau'?'Frau':''); }
function joinAddress(street,zip,city){ return [street,[zip,city].filter(Boolean).join(' ')].filter(Boolean).join(', '); }
function capWords(s){ return String(s||'').replace(/(^|[\s\-\/(])(\p{Ll})/gu,(m,a,b)=>a+b.toLocaleUpperCase('de-DE')); }
const UPPER_FIELDS='#pl,#vplate,#w_plate';
const CAPS_FIELDS='#cuNewName,#cuNewStreet,#cuNewCity,#n,#cfirma,#ad,#m_addr,#w_addr,#w_owner';
if(typeof document!=='undefined' && document.addEventListener) document.addEventListener('input',e=>{
  const el=e.target; if(!el||!el.matches||e.isComposing) return;
  const up=el.matches(UPPER_FIELDS), cap=!up&&el.matches(CAPS_FIELDS); if(!up&&!cap) return;
  const nv=up?el.value.toLocaleUpperCase('de-DE'):capWords(el.value);
  if(nv===el.value) return;
  const a=el.selectionStart,b=el.selectionEnd; el.value=nv;
  try{ if(nv.length>=b) el.setSelectionRange(a,b); }catch(x){}
});
// Owner 03.12.2026: dates get their dots by themselves (11122015 -> 11.12.2015), also when typed with other separators.
function dateTyping(v,month){
  const raw=String(v||''), d=raw.replace(/\D/g,'').slice(0,month?6:8);
  const cand=month?(d.length>2?d.slice(0,2)+'.'+d.slice(2):d):(d.length>4?d.slice(0,2)+'.'+d.slice(2,4)+'.'+d.slice(4):(d.length>2?d.slice(0,2)+'.'+d.slice(2):d));
  if(/[^\d.]/.test(raw)) return raw;                       // other separators: tidied when the field is left
  for(let i=0;i<raw.length;i++) if(raw[i]==='.' && i!==2 && !(i===5&&!month)) return raw;   // own dots (1.2.2015): tidied when the field is left
  return cand;
}
function dateTidy(v,month){
  const raw=String(v||'').trim(); if(!raw) return '';
  let p=raw.split(/[^\d]+/).filter(Boolean);
  if(p.length===1){ const d=p[0]; if(month){ if(d.length===6) p=[d.slice(0,2),d.slice(2)]; else if(d.length===4) p=[d.slice(0,2),d.slice(2)]; } else { if(d.length===8) p=[d.slice(0,2),d.slice(2,4),d.slice(4)]; else if(d.length===6) p=[d.slice(0,2),d.slice(2,4),d.slice(4)]; } }
  if(p.length!==(month?2:3)) return raw;
  const yy=p[p.length-1], nowYY=new Date().getFullYear()%100;
  const year=yy.length===4?yy:(yy.length===2?String((Number(yy)<=nowYY+(month?5:0)?2000:1900)+Number(yy)):'');
  const mo=Number(p[p.length-2]), day=month?1:Number(p[0]);
  if(!year||mo<1||mo>12||day<1||day>31) return raw;
  const z=n=>String(n).padStart(2,'0');
  return (month?'':z(day)+'.')+z(mo)+'.'+year;
}
const DATE_FIELDS='#firstreg,#w_firstreg', MONTH_FIELDS='#vhu,#w_hu';
if(typeof document!=='undefined' && document.addEventListener){
  const kind=el=>el&&el.matches?(el.matches(DATE_FIELDS)?'d':(el.matches(MONTH_FIELDS)?'m':'')):'';
  document.addEventListener('input',e=>{ const el=e.target,k=kind(el); if(!k||e.isComposing||(e.inputType||'').startsWith('delete')) return;
    const atEnd=el.selectionStart===el.value.length, nv=dateTyping(el.value,k==='m'); if(nv!==el.value&&atEnd) el.value=nv; });
  document.addEventListener('change',e=>{ const el=e.target,k=kind(el); if(!k) return;
    const nv=dateTidy(el.value,k==='m'); if(nv!==el.value) el.value=nv; });
}
function customerModal(existing){
 if(existing&&existing.id&&WP.Fenster&&WP.Fenster.again('customer:'+existing.id)) return;
 const c0=existing||{};
 modal(existing?t('editCustomer'):t('newCustomer'),`<div class="form-grid">
 ${existing?`<div class="field span2">
   <button type="button" class="btn ok full" id="custScanVehicle">📷 ${t('scanSchein')} — ${t('addVehicleToCustomer')||t('newVehicle')}</button>
 </div>`:''}
 <div class="field"><label>${t('customerType')}</label><select id="ctype"><option value="person" ${c0.type!=='company'?'selected':''}>${t('person')}</option><option value="company" ${c0.type==='company'?'selected':''}>${t('company')}</option></select></div>
 <div class="field"><label>${t('salutation')}</label><select id="csal">${salutationOptions(c0.salutation)}</select></div>
 <div class="field"><label>${t('contact')}</label><input id="n" value="${esc(c0.name||c0.contact||'')}"></div>
 <div class="field"><label>${t('companyName')}</label><input id="cfirma" value="${esc(c0.companyName||'')}"></div>
 <div class="field"><label>Rechnungsland (ISO 2)</label><input id="ccountry" maxlength="2" value="${esc(c0.country||'')}"></div>
 <div class="field"><label>USt-IdNr. / Steuernummer</label><input id="ctax" value="${esc(c0.taxId||c0.ustId||'')}" placeholder="DE..."></div>
 <div class="field"><label>${t('custNo')}</label><input id="kd" value="${esc(c0.kdNr||c0.number||'')}"></div>
 <div class="field"><label>${t('phone')}</label><input id="ph" value="${esc(c0.phone||'')}"></div>
 <div class="field"><label>${t('email')}</label><input id="em" value="${esc(c0.email||'')}"></div>
 <div class="field span2"><label>${t('address')}</label><input id="ad" value="${esc(c0.address||'')}"></div>
 <div class="field span2"><b>${t('custVehicle')}</b></div>
 <div class="field"><label>${t('plate')}</label><input id="vplate" placeholder="HH-AB 1234"></div>
 <div class="field"><label>${t('vinLbl')}</label><input id="vvin" maxlength="17" placeholder="W0L..."></div>
 <div class="field span2"><label>${t('kbaKey')}</label>
  <div class="kba-row">
    <input id="vhsn" maxlength="4" inputmode="numeric" placeholder="HSN 2.1">
    <input id="vtsn" maxlength="3" placeholder="TSN 2.2">
    <button type="button" class="btn small" id="ttKbaC">🔎 ${t('ttKbaBtn')}</button>
  </div>
  <div id="ttKbaCOut" class="hint tt-kba-out"></div>
 </div>
 <div class="field"><label>${t('make')}</label><input id="vmake"></div>
 <div class="field"><label>${t('model')}</label><input id="vmodel"></div>
 <div class="field"><label>${t('year')}</label><input id="vyear"></div>
 <div class="field"><label>${t('km')}</label><input id="vkm" class="latnum" inputmode="decimal" lang="de"></div>
 </div>`,()=>{
  const firma=$('#cfirma').value.trim();
  const person=$('#n').value.trim();
  let c={id:c0.id||id('c'),companyId:c0.companyId||session.company.id,cloudId:c0.cloudId,
    type:$('#ctype').value, salutation:$('#csal')?$('#csal').value:'', name:firma||person, contact:person, companyName:firma,
    country:$('#ccountry').value.trim().toUpperCase(), taxId:$('#ctax').value.trim(), phone:$('#ph').value, email:$('#em').value, address:$('#ad').value, kdNr:$('#kd').value.trim()};
  if(!c.kdNr) c.kdNr=nextKdNr();
  if(!c.name)return toast(t('needName'));
  if(existing){
    const i=db.customers.findIndex(x=>x.id===c0.id);
    if(i>=0){ db.customers[i]={...db.customers[i],...c}; c=db.customers[i]; }
    audit('customer.update',c.name);
  }
  else { db.customers.push(c); audit('customer.create',c.name); }
  const plate=$('#vplate').value.trim().toUpperCase(), vin=$('#vvin').value.trim();
  let veh=null;
  if(plate||vin){
    const vm=WP.ScheinEngine.findVehicleMatch(vin, plate, companyRows('vehicles'));
    const already=vm.strong||vm.weak;
    if(already){
      toast(t('vehicleExists'));
      save();upsertCustomerCloud(c);closeModal();
      session.page='vehicles'; render();
      setTimeout(()=>vehicleModal(already), 80);
      return;
    }
    veh={id:id('v'),companyId:session.company.id,customerId:c.id,plate,vin,hsn:$('#vhsn').value.trim(),tsn:$('#vtsn').value.trim().toUpperCase(),kba:($('#vhsn').value.trim()+' '+$('#vtsn').value.trim().toUpperCase()).trim(),make:$('#vmake').value.trim(),model:$('#vmodel').value.trim(),year:$('#vyear').value.trim(),km:$('#vkm').value};
    db.vehicles.push(veh); if(typeof upsertVehicleCloud==='function') upsertVehicleCloud(veh);
  }
  save();upsertCustomerCloud(c);closeModal();
  if(veh && !existing) afterCustomerVehicle(c,veh);
  else render();
 });
 bindVinEnter('#vvin',{vin:'#vvin',make:'#vmake',model:'#vmodel',year:'#vyear'});
 bindKbaEnter('#vhsn','#vtsn',{make:'#vmake',model:'#vmodel',year:'#vyear'});
 if($('#custScanVehicle')) $('#custScanVehicle').onclick=()=>{
   closeModal();
   openScheinWizard({ contextCustomerId:c0.id, onDone:(c,v)=>{ toast((c.name||'')+' · '+(v.plate||v.vin||'')); editCustomer(c0.id); } });
 };
}
function editCustomer(cid){ const c=db.customers.find(x=>x.id===cid); if(c) customerModal(c); }
window.editCustomer=editCustomer;


function carThumb(v){
  if(v && v.photo) return `<img class="car-thumb" src="${v.photo}" alt="">`;
  return `<div class="car-thumb empty">${t('noPhoto')}</div>`;
}
// Vehicle (and repair) photos are kept as small JPEG data: the device storage keeps a picture only up to
// PHOTO_MAX characters (slimForStorage), so the picture is made smaller step by step until it fits.
const PHOTO_MAX=22000;
function shrinkPhoto(img, sizes, qualities, max){
  for(const size of sizes){
    let w=img.width,h=img.height;
    if(w>size||h>size){const s=size/Math.max(w,h);w=Math.round(w*s);h=Math.round(h*s)}
    const c=document.createElement('canvas'); c.width=w;c.height=h;
    c.getContext('2d').drawImage(img,0,0,w,h);
    for(const q of qualities){
      const out=c.toDataURL('image/jpeg',q);
      if(out.length<=max) return out;
    }
  }
  return '';
}
function compressVehiclePhoto(file){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const url=URL.createObjectURL(file);
    img.onload=()=>{
      URL.revokeObjectURL(url);
      const out=shrinkPhoto(img,[640,560,480,400,340,280,220],[0.55,0.45,0.35],PHOTO_MAX);
      out ? resolve(out) : reject(new Error('photo too large'));
    };
    img.onerror=reject;
    img.src=url;
  });
}
function addVehiclePhoto(vid){
  const v=db.vehicles.find(x=>x.id===vid);
  if(!v) return toast(t('carMissing'));
  modal(t('photo'),`
    <div class="field">
      <label>${t('pickPhoto')}</label>
      <input id="vphoto" type="file" accept="image/*,application/pdf,.pdf" class="hidden">
      <button type="button" class="btn" id="pickVphoto">${t('pickFile')||t('pickPhoto')}</button>
      ${waBtn("#vphoto")}
      <button type="button" class="btn primary" onclick="openCamera('#vphoto')">📷 ${t('openCam')}</button>
      ${v.photo?`<img class="ocr-preview" src="${v.photo}">`:''}
    </div>
  `, async()=>{
    const f=$('#vphoto').files[0];
    if(!f) return toast(t('pickPhoto'));
    try{
      v.photo=await compressVehiclePhoto(await WP.pdfToImage(f));
      v.updatedAt=new Date().toISOString();
      save(); audit('vehicle.photo', v.plate||v.vin);
      if(typeof upsertVehicleCloud==='function') upsertVehicleCloud(v);   // the photo also goes to the cloud
      closeModal(); render(); toast(t('photoSaved'));
    }catch(e){ toast(t('photoFail')); }
  }, t('savePhoto'));
  if($('#pickVphoto')) $('#pickVphoto').onclick=()=>$('#vphoto').click();
}
window.addVehiclePhoto=addVehiclePhoto;

function vehicles(){
 const rows=companyRows('vehicles');
 const addBtn=canEdit()?`<button class="btn primary" id="add">${t('newVehicle')}</button><button class="btn ok" id="scan">📷 ${t('scanSchein')}</button>`:`<span class="muted">—</span>`;
 $('#content').innerHTML=head(t('vehicles'),`<div class="toolbar">${addBtn}</div>`)+
 listShareBar('vehicles')+
 table([t('photo'),t('customer'),t('plate'),'VIN',t('make'),t('model'),t('year'),t('action')],rows.map(v=>[
   carThumb(v),
   esc(customerName(v.customerId)),esc(v.plate||'-')+syncBadge(v,'vehicles'),esc(v.vin||'-'),esc(v.make||'-'),esc(v.model||'-'),esc(v.year||'-'),
   `<button class="btn small" onclick="WP.VehicleCard&&WP.VehicleCard.open('${v.id}')" title="Fahrzeugdaten anzeigen und drucken" aria-label="Fahrzeugdaten">ⓘ</button> `+
   `<button class="btn small" onclick="openTeiltool('${v.id}')" title="Teile für dieses Fahrzeug bei Teiltool24">🛒 Teiltool24</button> `+(typeof roleCan==='function'&&roleCan('ttKatalog')&&WP.Katalog?`<button class="btn small" onclick="WP.Katalog.open('${v.id}')" title="Teile mit Werkstattpreis und Lieferzeit">🔎 Katalog</button> `:'')+(canEdit()?`<button class="btn small" onclick="editVehicle('${v.id}')">${t('edit')}</button> <button class="btn small" onclick="addVehiclePhoto('${v.id}')">${t('photo')}</button>`+rowDeleteButton('vehicles',v):'')
 ]), 'vehicles');
 if(canEdit()){
   $('#add').onclick=()=>vehicleModal();
   $('#scan').onclick=()=>openScheinWizard({onDone:(c,v)=>{ render(); toast((c.name||'')+' · '+(v.plate||v.vin||'')); }});
 }
}
function editVehicle(vid){ const v=db.vehicles.find(x=>x.id===vid); if(v) vehicleModal(v); }
window.editVehicle=editVehicle;
// Maxi wrote into a vehicle whose window is open or folded: the window gets the new values into its empty fields, so that
// saving it later does not wipe them.
const VEHICLE_FIELDS={plate:'pl',vin:'vin',make:'mk',model:'mo',year:'yr',firstRegistration:'firstreg',hsn:'hsn',tsn:'tsn',engine:'en',engine_power_kw:'kw',engine_displacement_cm3:'cc',fuel_type:'fuel',km:'vkm',nextHu:'vhu',paint:'pa',gearboxCode:'vgear',brakeCodeFront:'vbrkf',brakeCodeRear:'vbrkr',seats:'vseats',maxWeight:'vmaxw',unladenWeight:'vunladen',vehicleClass:'vklass',emissionClass:'vemclass',emissionCode:'vemcode',ratedRpm:'vrpm',tireAxle1:'vtire1',tireAxle2:'vtire2',nextServiceKm:'vnext'};
function openVehicle(v){
  const F=WP.Fenster&&WP.Fenster.inner, key='vehicle:'+v.id;
  const m=F&&[F.box(),...F.list.map(w=>w.box)].find(x=>x&&x._key===key);
  if(m){
    for(const [k,id] of Object.entries(VEHICLE_FIELDS)){ const el=m.querySelector('#'+id); if(el && v[k] && (!String(el.value||'').trim()||el.value==='0')) el.value=v[k]; }
    const fd=v.factoryData||{}, id=fd.ident||{};
    for(const [q,x] of [['#vengno',id.engineNumber],['#vprod',fd.productionDate],['#vmcode',id.modelCode],['#vbody',id.bodyCode],['#vtrim',id.trimCode]]){ const el=m.querySelector(q); if(el && x && !el.value.trim()) el.value=x; }
    const h=m.querySelector('#vpl24'), p=m.querySelector('#pl24Panel');
    if(h) h.value=v.factoryData?JSON.stringify(v.factoryData):''; if(p) p.innerHTML=pl24PanelHtml(v.factoryData);
    if(F.box()===m) return;
  }
  vehicleModal(v);
}
window.openVehicle=openVehicle;
function vehicleModal(prefill={}){
 if(prefill.id&&WP.Fenster&&WP.Fenster.again('vehicle:'+prefill.id)) return;
 const customers=companyRows('customers');
 prefill.make=prefill.make||prefill.brand||'';
 prefill.paint=prefill.paint||prefill.color||'';
 prefill.engine=prefill.engine||prefill.engine_code||'';
 // Owner 03.12.2026: a new vehicle opens with the complete customer fields (salutation, name, phone, address).
 const newCust=!prefill.customerId && !prefill.id;
 if(!prefill.hsn && prefill.kba){ const p=String(prefill.kba).trim().split(/\s+/); prefill.hsn=p[0]||''; prefill.tsn=p[1]||''; }
 modal(t('addVehicle'),`<div class="vf">
 <div class="vf-sec">
  <div class="vf-h vf-h-row"><span>${t('vfOwner')}</span>${!prefill.id&&canEdit()?`<button type="button" class="btn small ok vf-scan" id="vfScan" title="${t('scanSchein')}" aria-label="${t('scanSchein')}">📷</button>`:''}</div>
  <div class="vf-grid">
   <div class="field vf-2"><label>${t('customer')} *</label><select id="cu"><option value="">${t('vfPickCustomer')}</option><option value="__new" ${newCust?'selected':''}>＋ ${t('newCustomer')}</option>${customers.map(c=>`<option value="${c.id}" ${c.id===prefill.customerId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
   <div class="field"><label>${t('plate')}</label><input id="pl" dir="ltr" value="${esc(prefill.plate||'')}"></div>
   <div class="field"><label>${t('km')}</label><input id="vkm" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.km||'')}"></div>
   <div class="field vf-newc" ${newCust?'':'hidden'}><label>${t('salutation')}</label><select id="cuNewSal">${salutationOptions('')}</select></div>
   <div class="field vf-2 vf-newc" id="cuNewBox" ${newCust?'':'hidden'}><label>${t('vfNewCustName')} *</label><input id="cuNewName" autocomplete="off"></div>
   <div class="field vf-newc" id="cuNewBox2" ${newCust?'':'hidden'}><label>${t('vfPhone')}</label><input id="cuNewPhone" dir="ltr" inputmode="tel" autocomplete="off"></div>
   <div class="field vf-2 vf-newc" ${newCust?'':'hidden'}><label>${t('vfStreet')}</label><input id="cuNewStreet" autocomplete="off"></div>
   <div class="field vf-newc" ${newCust?'':'hidden'}><label>${t('vfZip')}</label><input id="cuNewZip" dir="ltr" inputmode="numeric" maxlength="5" autocomplete="off"></div>
   <div class="field vf-newc" ${newCust?'':'hidden'}><label>${t('vfCity')}</label><input id="cuNewCity" autocomplete="off"></div>
  </div>
  <div id="cuErr" class="vf-err" hidden></div>
  <div class="vf-btns" style="margin-top:8px">${prefill.id&&WP.OldInvoices?.button({vehicleId:prefill.id})||''}${prefill.id&&WP.Tyres?.button({vehicleId:prefill.id},true)||''}</div>
 </div>
 <div class="vf-sec vf-find">
  <div class="vf-h">${t('vfFind')}</div>
  <div class="vf-grid">
   <div class="field vf-2"><label>${t('kbaKey')}</label>
    <div class="kba-row">
     <input id="hsn" dir="ltr" value="${esc(prefill.hsn||'')}" maxlength="4" inputmode="numeric" placeholder="HSN 2.1">
     <input id="tsn" dir="ltr" value="${esc(prefill.tsn||'')}" maxlength="3" placeholder="TSN 2.2">
     <button type="button" class="btn small" id="ttKba">🔎 ${t('ttKbaBtn')}</button>
    </div>
   </div>
   <div class="field vf-2"><label>${t('vinLbl')}</label><input id="vin" dir="ltr" value="${esc(prefill.vin||'')}" maxlength="17" placeholder="W0L..."></div>
   <div class="field vf-4 vf-or"><span>${t('vfOr')}</span></div>
   <div class="field"><label><b class="vf-n">1</b> ${t('make')}</label><input id="ttMake" list="ttMakeList" autocomplete="off" placeholder="${t('vfPickMake')}"><datalist id="ttMakeList"></datalist></div>
   <div class="field"><label><b class="vf-n">2</b> ${t('model')}</label><select id="ttModel" disabled><option value="">—</option></select></div>
   <div class="field vf-2"><label><b class="vf-n">3</b> ${t('vfEngine')}</label><select id="ttEngine" disabled><option value="">—</option></select></div>
  </div>
  <div id="ttKbaOut" class="hint tt-kba-out"></div>
  <input type="hidden" id="ttCatId" value="${esc(prefill.catalogVehicleId||'')}">
  <div class="pl24-box">
   <button type="button" class="btn small" id="pl24Pick">📄 ${plT('btn')}</button>
   <input id="pl24File" type="file" accept="image/*,application/pdf,.pdf,.txt,text/plain" class="hidden">
   <details class="pl24-paste"><summary>${plT('paste')}</summary>
    <textarea id="pl24Text" rows="4" dir="ltr" placeholder="Fahrgestellnummer … Modell … Motor-Typ … Getriebe …"></textarea>
    <button type="button" class="btn small" id="pl24Apply">${plT('apply')}</button>
   </details>
   <div id="pl24Out" class="hint"></div>
   <input type="hidden" id="vpl24" value="${esc(prefill.factoryData?JSON.stringify(prefill.factoryData):'')}">
  </div>
  <div id="pl24Panel">${pl24PanelHtml(prefill.factoryData)}</div>
 </div>
 <div class="vf-sec">
  <div class="vf-h">${t('vfData')}</div>
  <div class="vf-grid">
   <div class="field vf-2"><label>${t('make')}</label><input id="mk" autocomplete="off" value="${esc(prefill.make||'')}"></div>
   <div class="field vf-2"><label>${t('model')}</label><input id="mo" autocomplete="off" value="${esc(prefill.model||'')}"></div>
   <div class="field"><label>${t('firstReg')}</label><input id="firstreg" dir="ltr" value="${esc(prefill.firstRegistration||'')}" placeholder="TT.MM.JJJJ"></div>
   <div class="field"><label>${t('year')}</label><input id="yr" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.year||'')}"></div>
   <div class="field"><label>${t('displacement')}</label><input id="cc" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.engine_displacement_cm3||'')}"></div>
   <div class="field"><label>${t('powerKw')}</label><input id="kw" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.engine_power_kw||'')}"></div>
   <div class="field"><label>${t('fuel')}</label><input id="fuel" value="${esc(prefill.fuel_type||'')}"></div>
   <div class="field"><label>${t('engineCode')}</label><input id="en" dir="ltr" value="${esc(prefill.engine||'')}"></div>
   <div class="field"><label>${t('paintCode')}</label><input id="pa" value="${esc(prefill.paint||'')}"></div>
   <div class="field"><label>${t('gearboxCode')}</label><input id="vgear" dir="ltr" value="${esc(prefill.gearboxCode||'')}"></div>
   <div class="field"><label>${t('brakeCodeFront')}</label><input id="vbrkf" dir="ltr" value="${esc(prefill.brakeCodeFront||'')}"></div>
   <div class="field"><label>${t('brakeCodeRear')}</label><input id="vbrkr" dir="ltr" value="${esc(prefill.brakeCodeRear||'')}"></div>
   ${(()=>{ const ar=db.settings.uiLang==='ar', fd=prefill.factoryData||{}, id=fd.ident||{}, f=(i,de,a,v)=>`<div class="field"><label>${ar?a:de}</label><input id="${i}" dir="ltr" value="${esc(v||'')}"></div>`;
     // Owner 25.12.2026 22:13: what identifies the car beyond the registration paper, for parts and for the maker's catalogue.
     return f('vengno','Motornummer','رقم المحرك',id.engineNumber)+f('vprod','Produktionsdatum','تاريخ الإنتاج',fd.productionDate)+f('vmcode','Modell-Code','كود الموديل',id.modelCode)+f('vbody','Karosserie','الهيكل',id.bodyCode)+f('vtrim','Polster / Innenausstattung','كود الفرش',id.trimCode); })()}
   <div class="field"><label>${t('nextService')}</label><input id="vnext" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.nextServiceKm||'')}"></div>
  </div>
 </div>
 <details class="form-grid-details vf-more"><summary>${t('vfMore')}</summary>
  <div class="vf-grid">
   <div class="field"><label>${t('ratedRpm')}</label><input id="vrpm" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.engine_rated_rpm||prefill.ratedRpm||'')}" placeholder="U/min"></div>
   <div class="field"><label>${t('maxWeight')}</label><input id="vmaxw" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.maxWeight||'')}"></div>
   <div class="field"><label>${t('seats')}</label><input id="vseats" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.seats||'')}"></div>
   <div class="field"><label>${t('vClass')}</label><input id="vklass" value="${esc(prefill.vehicleClass||'')}" placeholder="M1"></div>
   <div class="field vf-4"><label>${t('partsCat')}</label>
    <div class="vf-btns">
     <button type="button" class="btn small" id="partslinkBtn">PartsLink24</button>
     <button type="button" class="btn small" id="vehTeiltoolBtn" title="Teile für dieses Fahrzeug bei Teiltool24">🛒 Teiltool24</button>
    </div>
   </div>
  </div>
 </details>
 </div>
 <details class="form-grid-details"><summary>${t('scheinExtraFields')}</summary>
 <div class="form-grid">
 <div class="field"><label>HU</label><input id="vhu" value="${esc(prefill.nextHu||'')}" placeholder="MM.JJJJ"></div>
 <div class="field"><label>VSN</label><input id="vvsn" value="${esc(prefill.vsn||'')}"></div>
 <div class="field"><label>Feld 2.2</label><input id="vtsnfull" value="${esc(prefill.tsnFull||'')}"></div>
 <div class="field"><label>Feld 3</label><input id="vvincheck" value="${esc(prefill.vinCheckDigit||'')}"></div>
 <div class="field"><label>D.2.1</label><input id="vtyp1" value="${esc(prefill.typ1||'')}"></div>
 <div class="field"><label>D.2.2</label><input id="vtyp2" value="${esc(prefill.typ2||'')}"></div>
 <div class="field"><label>D.2.3</label><input id="vtyp3" value="${esc(prefill.typ3||'')}"></div>
 <div class="field"><label>D.2.4</label><input id="vtyp4" value="${esc(prefill.typ4||'')}"></div>
 <div class="field"><label>Feld 14</label><input id="vemclass" value="${esc(prefill.emissionClass||'')}"></div>
 <div class="field"><label>Feld 14.1</label><input id="vemcode" value="${esc(prefill.emissionCode||'')}"></div>
 <div class="field"><label>F.2</label><input id="vweightnat" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.maxWeightNational||'')}"></div>
 <div class="field"><label>G</label><input id="vunladen" class="latnum" inputmode="decimal" lang="de" value="${esc(prefill.unladenWeight||'')}"></div>
 <div class="field"><label>Feld 15.1</label><input id="vtire1" value="${esc(prefill.tireAxle1||'')}"></div>
 <div class="field"><label>Feld 15.2</label><input id="vtire2" value="${esc(prefill.tireAxle2||'')}"></div>
 <div class="field"><label>Feld 6</label><input id="vdatek" value="${esc(prefill.dateK||'')}"></div>
 <div class="field span2"><label>Feld 22</label><textarea id="vnotes" rows="2">${esc(prefill.specialNotes||'')}</textarea></div>
 </div>
 </details>`,()=>{
  // A vehicle belongs to a customer. Nothing is saved silently without one:
  // the reason is shown inside the form, at the field, and the form stays open.
  const fail=(msg,el)=>{ const e=$('#cuErr'); if(e){ e.textContent=msg; e.hidden=false; } if(el){ el.classList.add('vf-bad'); try{ el.scrollIntoView({block:'center'}); el.focus(); }catch(x){} } toast(msg); };
  if(!$('#cu').value) return fail(t('pickCustomerFirst'), $('#cu'));
  if($('#cu').value==='__new'){
    const nm=$('#cuNewName').value.trim();
    if(!nm) return fail(t('needName'), $('#cuNewName'));
    const val=q=>String(($(q)&&$(q).value)||'').trim();
    const nc={id:id('c'),companyId:session.company.id,type:'private',salutation:val('#cuNewSal'),name:nm,contact:nm,companyName:'',taxId:'',phone:val('#cuNewPhone'),email:'',address:joinAddress(val('#cuNewStreet'),val('#cuNewZip'),val('#cuNewCity')),kdNr:nextKdNr()};
    db.customers.push(nc); audit('customer.create',nc.name); save();
    if(typeof upsertCustomerCloud==='function') upsertCustomerCloud(nc);
    const o=document.createElement('option'); o.value=nc.id; o.textContent=nc.name; $('#cu').appendChild(o); $('#cu').value=nc.id;
  }
  const v={id:prefill.id||id('v'),companyId:prefill.companyId||session.company.id,cloudId:prefill.cloudId,customerId:$('#cu').value,plate:$('#pl').value.trim().toUpperCase(),vin:$('#vin').value.trim().toUpperCase(),hsn:$('#hsn').value.trim(),tsn:$('#tsn').value.trim().toUpperCase(),kba:($('#hsn').value.trim()+' '+$('#tsn').value.trim().toUpperCase()).trim(),make:$('#mk').value.trim(),model:$('#mo').value.trim(),firstRegistration:dateTidy($('#firstreg')?.value),year:$('#yr').value,engine:$('#en').value.trim(),paint:$('#pa').value.trim(),engine_displacement_cm3:$('#cc').value,fuel_type:$('#fuel').value,engine_power_kw:$('#kw').value,ratedRpm:$('#vrpm')?.value||'',maxWeight:$('#vmaxw')?.value||'',seats:$('#vseats')?.value||'',vehicleClass:$('#vklass')?.value||'',ocrSource:prefill.ocrSource||'',km:kmNum($('#vkm').value),nextServiceKm:kmNum($('#vnext').value),photo:prefill.photo||'',
   nextHu:dateTidy($('#vhu')?.value,true),vsn:$('#vvsn')?.value.trim().toUpperCase()||'',tsnFull:$('#vtsnfull')?.value.trim()||'',vinCheckDigit:$('#vvincheck')?.value.trim()||'',
   typ1:$('#vtyp1')?.value.trim()||'',typ2:$('#vtyp2')?.value.trim()||'',typ3:$('#vtyp3')?.value.trim()||'',typ4:$('#vtyp4')?.value.trim()||'',
   emissionClass:$('#vemclass')?.value.trim()||'',emissionCode:$('#vemcode')?.value.trim()||'',
   specialNotes:$('#vnotes')?.value.trim()||'',maxWeightNational:$('#vweightnat')?.value||'',unladenWeight:$('#vunladen')?.value||'',
   tireAxle1:$('#vtire1')?.value.trim()||'',tireAxle2:$('#vtire2')?.value.trim()||'',dateK:$('#vdatek')?.value.trim()||'',
   gearboxCode:$('#vgear')?.value.trim().toUpperCase()||'',brakeCodeFront:$('#vbrkf')?.value.trim().toUpperCase()||'',brakeCodeRear:$('#vbrkr')?.value.trim().toUpperCase()||'',
   catalogVehicleId:$('#ttCatId')?.value||'',catalogProvider:$('#ttCatId')?.value?'tecdoc':'',
   factoryData:(()=>{ let fd=null; try{ const s=$('#vpl24')&&$('#vpl24').value; fd=s?JSON.parse(s):(prefill.factoryData||null); }catch(e){ fd=prefill.factoryData||null; }
     const val=q=>String(($(q)&&$(q).value)||'').trim(), ident={engineNumber:val('#vengno').toUpperCase(),modelCode:val('#vmcode').toUpperCase(),bodyCode:val('#vbody'),trimCode:val('#vtrim')}, prod=val('#vprod');
     if(!fd && !prod && !Object.values(ident).some(Boolean)) return null;
     return Object.assign({source:'manuell',importedAt:new Date().toISOString()}, fd, {ident, productionDate:prod}); })(),
   ocrRaw:prefill.ocrRaw||''};
  if(prefill.id){ const i=db.vehicles.findIndex(x=>x.id===prefill.id); if(i>=0 && WP.MaxiDatei){ const typed=v.factoryData&&{ident:v.factoryData.ident,productionDate:v.factoryData.productionDate}; v.factoryData=WP.MaxiDatei.join(v.factoryData,db.vehicles[i].factoryData); if(typed) Object.assign(v.factoryData,typed); }   // what stands in the window counts, also an emptied field   // a file that came while this window was open stays
   if(i>=0) db.vehicles[i]=v; audit('vehicle.update',v.plate||v.vin); save(); upsertVehicleCloud(v); closeModal(); render(); }
  else { db.vehicles.push(v);save();upsertVehicleCloud(v);audit('vehicle.create',v.plate||v.vin);closeModal();render(); if(window.WP&&WP.TeiltoolImport&&WP.TeiltoolImport.resume(v)){} else if(canEdit()) setTimeout(()=>addVehiclePhoto(v.id), 200); }
 });
  if($('#cu')) $('#cu').onchange=()=>{ const n=$('#cu').value==='__new'; document.querySelectorAll('.vf-newc').forEach(el=>{ el.hidden=!n; }); $('#cu').classList.remove('vf-bad'); if($('#cuErr')) $('#cuErr').hidden=true; if(n&&$('#cuNewName')) $('#cuNewName').focus(); };
  // Owner 03.12.2026: small camera button at the top scans the registration document instead of typing.
  if($('#vfScan')) $('#vfScan').onclick=()=>{ closeModal(); openScheinWizard({onDone:(c,v)=>{ render(); toast((c.name||'')+' · '+(v.plate||v.vin||'')); }}); };
  $('#partslinkBtn').onclick=()=>window.open('https://www.partslink24.com/','_blank');
  // Owner 29.11.2026: no link to a competing parts shop; the workshop's parts shop is Teiltool.
  if($('#vehTeiltoolBtn')) $('#vehTeiltoolBtn').onclick=()=>{
    const val=id=>String(($(id)&&$(id).value)||'').trim();
    openTeiltool({hsn:val('#hsn'), tsn:val('#tsn'), make:val('#mk'), model:val('#mo'), year:val('#yr'), catalogVehicleId:val('#ttCatId'),
      engine_power_kw:val('#kw'), engine_displacement_cm3:val('#cc'), fuel_type:val('#fuel')});
  };
  bindVinEnter('#vin',{vin:'#vin',make:'#mk',model:'#mo',year:'#yr',cc:'#cc',fuel:'#fuel',kw:'#kw',en:'#en',pa:'#pa'});
  bindPl24Import();
  // An existing vehicle is edited, not added: the heading says so and names it (Maxi and the owner took it for a new one, 25.12.2026).
  if(prefill.id){ const h=document.querySelector('#modalRoot .modal-head h2'); if(h) h.textContent=(db.settings.uiLang==='ar'?'تعديل السيارة':'Fahrzeug bearbeiten')+' · '+(prefill.plate||prefill.vin||''); }
  bindKbaEnter('#hsn','#tsn',{make:'#mk',model:'#mo',kw:'#kw',cc:'#cc',fuel:'#fuel',seats:'#vseats',weight:'#vmaxw',klass:'#vklass'});
}
// Low-friction entry point for places (like the invoice designer's quick
// scan field) that already have a file and no room for the full wizard
// UI. Uses the SAME engine (WP.ScheinEngine + WP.ScheinWizard.executeSave)
// so results are never inconsistent with the Customers/Vehicles pages --
// it only auto-decides the UNAMBIGUOUS cases (VIN match, or 0/1 confident
// customer candidate); anything ambiguous (vehicle plate-only match,
// several/uncertain customer candidates) opens the same wizard instead of
// guessing silently.
// ---- partslink24 vehicle data (owner 10.12.2026): PDF or copied text of the "Fahrzeugidentifikation" page ----
function plT(k){
  const ar=((db.settings||{}).uiLang)==='ar';
  const T={btn:['partslink24: PDF laden','partslink24: تحميل PDF'], paste:['oder Text einfügen','أو الصق النص'], apply:['Übernehmen','تطبيق'],
    taken:['Übernommen','أُخذ'], differs:['Abweichend (nicht geändert)','مختلف (لم يُغيَّر)'], none:['Keine Fahrzeugdaten erkannt. Bitte die Seite „Fahrzeugidentifikation“ von partslink24 als PDF speichern.','لم أجد بيانات سيارة. احفظ صفحة «Fahrzeugidentifikation» من partslink24 كملف PDF.'],
    reading:['Wird gelesen …','جارٍ القراءة …'], panel:['Werksdaten (partslink24)','بيانات المصنع (partslink24)'], prod:['Produktionsdatum','تاريخ الإنتاج'],
    version:['Version','النسخة'], engine:['Motor','المحرك'], gearbox:['Getriebe','ناقل الحركة'], equip:['Ausstattung','التجهيزات'], fail:['Datei konnte nicht gelesen werden.','تعذّرت قراءة الملف.']};
  return (T[k]||[k,k])[ar?1:0];
}
// The files of this vehicle (data sheets that Maxi read) and what else stood in them (owner 25.12.2026 20:51).
function vehicleFilesHtml(fd){
  const ar=((db.settings||{}).uiLang)==='ar', files=(fd&&fd.files)||[], extra=(fd&&fd.extra)||[];
  return (files.length?`<div class="veh-files"><b>📎 ${ar?'ملفات السيارة':'Dateien zum Fahrzeug'}</b> ${files.map(f=>`<button type="button" class="btn small" data-rc="${esc(f.ref)}" onclick="viewReceipt(this.dataset.rc)">📄 ${esc(f.name)}${f.at?' · '+esc(deDate(f.at)):''}</button>`).join(' ')}</div>`:'')+
    (extra.length?`<details class="pl24-panel"><summary>${ar?'معلومات إضافية من الملف':'Weitere Angaben aus der Datei'} (${extra.length})</summary>${extra.map(e=>`<div><b>${esc(e.label)}:</b> <span dir="auto">${esc(e.value)}</span></div>`).join('')}</details>`:'');
}
function pl24PanelHtml(fd){
  if(!fd || !fd.source) return '';
  if(!(fd.productionDate||fd.version||fd.engine||fd.gearbox||(fd.equipment||[]).length)) return vehicleFilesHtml(fd);
  const row=(l,v)=>v?`<div><b>${esc(l)}:</b> ${esc(v)}</div>`:'';
  const eq=(fd.equipment||[]).map(e=>`<tr><td dir="ltr">${esc(e.code)}</td><td>${esc(e.text)}</td></tr>`).join('');
  return vehicleFilesHtml(fd)+`<details class="pl24-panel"><summary>${fd.source==='partslink24'?plT('panel'):(((db.settings||{}).uiLang)==='ar'?'بيانات المصنع':'Werksdaten')}${fd.productionDate?' · '+esc(fd.productionDate):''}</summary>
    ${row(plT('prod'),fd.productionDate)}${row(plT('version'),fd.version)}${row(plT('engine'),fd.engine)}${row(plT('gearbox'),fd.gearbox)}
    ${eq?`<div class="table-wrap"><table class="table pl24-eq"><thead><tr><th>Code</th><th>${plT('equip')}</th></tr></thead><tbody>${eq}</tbody></table></div>`:''}
  </details>`;
}
function bindPl24Import(){
  if(!window.WP || !WP.PL24 || !$('#pl24Pick')) return;
  const out=$('#pl24Out');
  const use=info=>{
    if(!info || (!info.vin && !info.model && !info.engineCode)){ out.textContent=plT('none'); return; }
    const r=WP.PL24.apply(info,{vin:'#vin',make:'#mk',model:'#mo',year:'#yr',fuel:'#fuel',engine:'#en',gearbox:'#vgear',paint:'#pa',brakeFront:'#vbrkf',brakeRear:'#vbrkr',L:k=>t(k)});
    let old=null; try{ old=JSON.parse($('#vpl24').value||'null'); }catch(e){}
    const fd=Object.assign(WP.PL24.factoryData(info), old&&old.files?{files:old.files}:{}, old&&old.extra?{extra:old.extra}:{});   // files and facts of the vehicle stay
    $('#vpl24').value=JSON.stringify(fd);
    $('#pl24Panel').innerHTML=pl24PanelHtml(fd);
    out.innerHTML=(r.taken.length?`<b>${plT('taken')}:</b> ${esc(r.taken.join(' · '))}`:'')+(r.differs.length?`<br><b>${plT('differs')}:</b> ${esc(r.differs.join(' · '))}`:'')+((info.equipment||[]).length?`<br>${plT('equip')}: ${(info.equipment||[]).length}`:'');
    if(typeof audit==='function') audit('vehicle.pl24', info.vin||'');
  };
  $('#pl24Pick').onclick=()=>$('#pl24File').click();
  $('#pl24File').onchange=async e=>{
    const f=e.target.files&&e.target.files[0]; if(!f) return;
    out.textContent=plT('reading');
    try{ use(WP.PL24.parse(await WP.PL24.linesFromFile(f))); }catch(x){ console.warn('pl24',x); out.textContent=plT('fail'); }
    e.target.value='';
  };
  $('#pl24Apply').onclick=()=>use(WP.PL24.parse($('#pl24Text').value||''));
}
async function scheinFileToCustomerVehicle(file){
  const ai=await (window.WP&&WP.OCR&&WP.OCR.read? WP.OCR.read(file): Promise.reject(new Error('ocr-module-missing')));
  const clean=(WP.OCR&&WP.OCR.stripDemo)?WP.OCR.stripDemo(ai||{}):(ai||{});
  const form={
    owner_name:clean.owner_name||clean.holder||'', address:clean.address||'',
    license_plate:clean.license_plate||clean.plate||'', vin:(clean.vin||'').toUpperCase(),
    hsn:clean.hsn||'', tsn:clean.tsn||'', vsn:clean.vsn||'', brand:clean.brand||clean.make||'', model:clean.model||'',
    first_registration:clean.first_registration||'', year:clean.year||'',
    engine_displacement_cm3:clean.engine_displacement_cm3||'', engine_power_kw:clean.engine_power_kw||'',
    engine_rated_rpm:clean.engine_rated_rpm||'', fuel_type:clean.fuel_type||'', maxWeight:clean.maxWeight||'',
    seats:clean.seats||'', color:clean.color||clean.paint||'', vehicleClass:clean.vehicleClass||'',
    nextHu:clean.nextHu||'', tsnFull:clean.tsnFull||'', vinCheckDigit:clean.vinCheckDigit||'',
    typ1:clean.typ1||'', typ2:clean.typ2||'', typ3:clean.typ3||'', typ4:clean.typ4||'',
    emissionClass:clean.emissionClass||'', emissionCode:clean.emissionCode||'', specialNotes:clean.specialNotes||'',
    maxWeightNational:clean.maxWeightNational||'', unladenWeight:clean.unladenWeight||'',
    tireAxle1:clean.tireAxle1||'', tireAxle2:clean.tireAxle2||'', dateK:clean.dateK||'',
    ocrRaw: clean.raw ? JSON.stringify(clean.raw) : ''
  };
  const vehicles=companyRows('vehicles'), customers=companyRows('customers');
  const {strong,weak}=WP.ScheinEngine.findVehicleMatch(form.vin, form.license_plate, vehicles);
  if(strong){
    const {customer,vehicle}=await WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'update',id:strong.id}, customerDecision:{mode:'existing', id:strong.customerId}});
    return {c:customer, v:vehicle, ai:clean};
  }
  if(weak){
    return new Promise(resolve=>{
      openScheinWizard({ onDone:(customer,vehicle)=>resolve({c:customer,v:vehicle,ai:clean}), onCancel:()=>resolve({c:null,v:null,ai:clean,cancelled:true}) });
    });
  }
  const candidates=WP.ScheinEngine.findCustomerCandidates({name:form.owner_name,address:form.address}, customers);
  if(candidates.length>1 || (candidates.length===1 && candidates[0].score<70)){
    return new Promise(resolve=>{
      openScheinWizard({ onDone:(customer,vehicle)=>resolve({c:customer,v:vehicle,ai:clean}), onCancel:()=>resolve({c:null,v:null,ai:clean,cancelled:true}) });
    });
  }
  const customerDecision=candidates.length===1 ? {mode:'existing', id:candidates[0].customer.id} : {mode:'new'};
  const {customer,vehicle}=await WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision});
  return {c:customer, v:vehicle, ai:clean};
}
function fillInvoicePartySelects(c,v){
  const fv=$('#fv'), fc=$('#fcust');
  if(fv && v){
    if(fv.options && ![...fv.options].some(o=>o.value===v.id)){
      const o=document.createElement('option');
      o.value=v.id; o.textContent=(v.plate||v.vin||v.id)+' · '+(v.make||'')+' '+(v.model||'');
      fv.appendChild(o);
    }
    fv.value=v.id;
    const vt=$('#fvText'); if(vt) vt.value=v.plate||v.vin||'';      // the invoice editor types its vehicle and customer
  }
  if(fc && c){
    if(fc.options && ![...fc.options].some(o=>o.value===c.id)){
      const o=document.createElement('option');
      o.value=c.id; o.textContent=(c.kdNr||'')+' · '+(c.companyName||c.name||c.id);
      fc.appendChild(o);
    }
    fc.value=c.id;
    const cn=$('#fcustName'); if(cn) cn.value=c.companyName||c.name||'';
  }
}
