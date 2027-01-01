/* Invoice designer + preview */
function importHenryArticles(text){
  const lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(!lines.length) return 0;
  const sep=lines[0].includes(';')?';':(lines[0].includes('\t')?'\t':',');
  let n=0;
  lines.forEach((line,idx)=>{
    const c=line.split(sep).map(x=>x.replace(/^"|"$/g,'').trim());
    if(!c.length) return;
    if(idx===0 && /artikel|nr|bezeich|name|sku/i.test(line) && !/\d{4,}/.test(c[0])) return;
    const sku=c[0];
    if(!sku) return;
    const name=c[1]||sku;
    let price=0;
    for(const x of c.slice(2)){
      const v=Number(String(x).replace(/\./g,'').replace(',','.').replace(/[^0-9.-]/g,''));
      if(v>0){ price=v; break; }
    }
    rememberKatyArticle({sku,name,price});
    let inv=(db.inventory||[]).find(x=>x.companyId===session.company.id && String(x.sku||'').toUpperCase()===sku.toUpperCase());
    if(!inv){
      inv={id:id('n'),companyId:session.company.id,sku,name,qty:0,buy:price,sell:price,minQty:3};
      db.inventory.push(inv);
    } else {
      if(price) inv.sell=price;
      if(name) inv.name=name;
    }
    n++;
  });
  save();
  return n;
}
function lookupKatyArticle(sku){
  sku=String(sku||'').trim();
  if(!sku) return null;
  const up=sku.toUpperCase();
  const cid=session.company.id;                                              // stock, memory and old invoices of the open workshop only
  const inv=(db.inventory||[]).find(x=>x.companyId===cid && (String(x.sku||'').toUpperCase()===up || String(x.name||'').toUpperCase()===up));
  if(inv) return {sku:inv.sku||sku,name:inv.name,qty:1,price:Number(inv.sell||inv.buy||0),source:'stock'};
  const cache=(db.katyCache||[]).find(x=>x.companyId===cid && String(x.sku||'').toUpperCase()===up);
  if(cache) return {sku:cache.sku,name:cache.name,qty:1,price:Number(cache.price||0),source:'Katy'};
  const fromInv=(db.invoices||[]).filter(i=>i.companyId===cid).flatMap(i=>i.lines||[]).find(l=>String(l.sku||'').toUpperCase()===up);
  if(fromInv) return {sku:fromInv.sku,name:fromInv.name,qty:1,price:Number(fromInv.price||0),source:'invoice'};
  return null;
}
function rememberKatyArticle(art){
  if(!art||!art.sku) return;
  db.katyCache=db.katyCache||[];
  const cid=session.company.id;
  const i=db.katyCache.findIndex(x=>x.companyId===cid && String(x.sku).toUpperCase()===String(art.sku).toUpperCase());
  const row={companyId:cid,sku:art.sku,name:art.name,price:Number(art.price||0),ts:Date.now()};
  if(i>=0) db.katyCache[i]=row; else db.katyCache.unshift(row);
  db.katyCache=db.katyCache.slice(0,400);
  save();
}
function openKatySearch(sku){
  const base=(db.settings.katyUrl||'https://www.matthies.de/software/katy.html').trim();
  const q=encodeURIComponent(sku||'');
  window.open(q? (base + (base.includes('?')?'&':'?') + 'q='+q) : base, '_blank');
}
// Web search for a part number: the workshop chooses the site -- built-in
// general ones plus its own list (db.settings.searchSites, {q} = search term).
const WP_SEARCH_SITES=[
  {name:'Teiltool24',url:'https://teiltool24.de/search?q={q}'}
];
function searchSites(){
  const own=(db.settings.searchSites||[]).filter(x=>x&&x.name&&/^https:\/\//i.test(x.url||''));
  return WP_SEARCH_SITES.concat(own.map(x=>({name:x.name,url:x.url,own:true})));
}
function searchSiteUrl(site,q){
  const enc=encodeURIComponent(String(q||'').trim());
  if(site.url.includes('{q}')) return site.url.replace('{q}',enc);
  return enc ? site.url+(site.url.includes('?')?'&':'?')+'q='+enc : site.url;
}
function addSearchSite(name,url){
  name=String(name||'').trim(); url=String(url||'').trim();
  if(url && !/^[a-z]+:\/\//i.test(url)) url='https://'+url;
  if(!name || !/^https:\/\/[^\s]+\.[^\s]+/i.test(url)) return false;
  db.settings.searchSites=(db.settings.searchSites||[]).filter(x=>x.name!==name).concat([{name,url}]);
  save(); return true;
}
function removeSearchSite(name){ db.settings.searchSites=(db.settings.searchSites||[]).filter(x=>x.name!==name); save(); }
function renderWebSearch(q){
  const box=$('#webSearch'); if(!box) return;
  if(q!==undefined && $('#wsQ')) $('#wsQ').value=q;
  const list=$('#wsSites'); if(!list) return;
  list.innerHTML=searchSites().map((x,i)=>`<span class="ws-site"><button type="button" class="btn small" data-ws="${i}">${esc(x.name)}</button>${x.own?`<button type="button" class="ws-x" data-wsx="${esc(x.name)}" title="${t('del')}">×</button>`:''}</span>`).join('');
  list.querySelectorAll('[data-ws]').forEach(b=>b.onclick=()=>{
    const site=searchSites()[Number(b.dataset.ws)]; if(!site) return;
    window.open(searchSiteUrl(site,$('#wsQ').value),'_blank','noopener');
  });
  list.querySelectorAll('[data-wsx]').forEach(b=>b.onclick=()=>{ removeSearchSite(b.dataset.wsx); renderWebSearch(); });
}
function openWebSearch(q){
  const box=$('#webSearch'); if(!box) return openKatySearch(q);
  box.hidden=false; renderWebSearch(q||''); const i=$('#wsQ'); if(i){ i.focus(); i.select&&i.select(); }
}
function parseInvoiceLine(l){
  const parts=l.split('|').map(x=>x.trim());
  if(parts.length>=4) return {sku:parts[0],name:parts[1],qty:Number(parts[2]||1),price:Number(parts[3]||0)};
  if(parts.length===3){
    const hit=lookupKatyArticle(parts[0]);
    if(hit && !isNaN(parts[1]) && !isNaN(parts[2])) return {sku:parts[0],name:hit.name,qty:Number(parts[1]),price:Number(parts[2])};
    return {sku:'',name:parts[0],qty:Number(parts[1]||1),price:Number(parts[2]||0)};
  }
  if(parts.length===1){
    const hit=lookupKatyArticle(parts[0]);
    if(hit) return hit;
    return {sku:parts[0],name:parts[0],qty:1,price:0};
  }
  return {sku:'',name:parts[0]||'Position',qty:Number(parts[1]||1),price:Number(parts[2]||0)};
}

// ---- The workshop's own margin on parts bought from Teiltool ----
// A part that comes from the shop (cart or part-number lookup) carries the
// shop price as the workshop's PURCHASE price (line.buy). The selling price
// on the invoice is purchase price + the workshop's own margin, which each
// workshop sets itself and which is remembered for that workshop. Nothing is
// locked: every price can be typed by hand at any time, and changing the
// margin recalculates all shop parts again -- the last action wins. The
// purchase price is internal: it is stored with the line but never printed.
// Default description of a labour line (owner 06.12.2026): written in when "Arbeitslohn" is chosen, can be changed
// on the line; the workshop sets its own text in the settings.
const LABOR_TEXT_DEFAULT='Arbeitswert: Aus- und Einbau, Funktionsprüfung';
function laborText(){ const s=String(workshop().laborText||'').trim(); return s||LABOR_TEXT_DEFAULT; }
// Default 40 % (owner 13.12.2026) for a workshop that has not set its own margin; a set 0 % stays 0 % (review 14.12.2026, B02).
function partsMarkup(){ const v=workshop().partsMarkup; if(v==null||v==='') return 40; const m=Number(v); return Number.isFinite(m)&&m>=0&&m<=500?m:40; }
// Default VAT rate of the open editor. 0 % is a valid rate and must not fall back to 19 % (review 14.12.2026, B07).
function invDefTax(){ const el=document.querySelector('#ft'); const raw=el?String(el.value).trim():''; if(raw==='') return 19; const v=latNum(raw); return Number.isFinite(v)&&v>=0&&v<=100?v:19; }
// One issue at a time: the confirmation runs after the modal's own save guard has ended (review 14.12.2026, B01).
let invIssuing=false;
// Rule 2 (commercial rounding) for everything written now; an invoice issued under the earlier rule keeps it (H14).
let invCalcExact=true;
function applyMarkup(buy,m){ return Math.round(Number(buy||0)*(1+(Number(m)||0)/100)*100)/100; }
function setPartsMarkup(v){
  let m=latNum(v); if(!Number.isFinite(m)||m<0) m=0; if(m>500) m=500;
  workshop().partsMarkup=m; save();
  document.querySelectorAll('#invRows tr').forEach(tr=>{
    if(tr.dataset.buy==null || tr.dataset.buy==='') return;
    const p=tr.querySelector('.c-price'); if(p) p.value=String(applyMarkup(tr.dataset.buy,m));
  });
  refreshInvoiceSums();
  return m;
}
function collectInvoiceRows(){
  return [...document.querySelectorAll('#invRows tr')].map(tr=>{
    const sku=tr.querySelector('.c-sku')?.value.trim()||'';
    const name=tr.querySelector('.c-name')?.value.trim()||'';
    const qty=latNum(tr.querySelector('.c-qty')?.value||1);
    const price=latNum(tr.querySelector('.c-price')?.value||0);
    const tax=latNum(tr.querySelector('.c-tax')?.value||19);
    const kind=tr.querySelector('.c-kind')?.value||'parts';
    const line={sku,name,qty,price,tax,kind,sum:qty*price};
    // Small business: no VAT on any line, with the category and the sentence the invoice is issued with.
    if(typeof isSmallBusiness==='function' && isSmallBusiness()){ line.tax=0; line.vatCategory='E'; line.vatReason=SMALL_BUSINESS_NOTE; }
    if(tr.dataset.buy!=null && tr.dataset.buy!=='') line.buy=Number(tr.dataset.buy);
    return line;
  }).filter(x=>x.name||x.sku);
}
function refreshInvoiceVat(){
  // Per row (also rows still without a name, which collectInvoiceRows skips).
  document.querySelectorAll('#invRows tr').forEach(tr=>{
    const b=tr.querySelector('.c-vat'); if(!b) return;
    const sum=latNum(tr.querySelector('.c-qty')?.value||0)*latNum(tr.querySelector('.c-price')?.value||0);
    const rate=latNum(tr.querySelector('.c-tax')?.value||19);
    b.textContent=(Math.round(sum*rate)/100).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
    b.title=t('taxPct')+': '+String(rate).replace('.',',');
    b.dataset.rate=String(rate).replace('.',',')+' %';
  });
}
function refreshInvoiceSums(){
  refreshInvoiceVat();
  const lines=collectInvoiceRows();
  lines.forEach((l,i)=>{
    const tr=document.querySelectorAll('#invRows tr')[i];
    if(tr && tr.querySelector('.c-sum')) tr.querySelector('.c-sum').textContent=(l.qty*l.price).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
  });
  const disc=latNum($('#fd')?.value||0);
  // Correctness fix (audit 2026-11-08): this running total, shown while
  // still editing, used a flat header tax rate -- now it matches the exact
  // per-line-tax computation the save and print paths use, via
  // computeInvoiceTotals (js/invoice-print.js), so the number on screen
  // never disagrees with what gets saved or printed for mixed-rate lines.
  const totals=computeInvoiceTotals(lines, disc, undefined, invCalcExact);
  const net=totals.net, gross=totals.total;
  const fmt=n=>(Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
  if($('#hySub')) $('#hySub').textContent=fmt(totals.teile+totals.leist);
  if($('#henryEK')) $('#henryEK').textContent=fmt(net);
  if($('#hyVat')) $('#hyVat').textContent=fmt(totals.vat);
  if($('#hyVatLbl')){ const rates=[...new Set(lines.map(l=>Number(l.tax)))]; $('#hyVatLbl').textContent=t('tax')+(rates.length===1?' '+String(rates[0]).replace('.',',')+' %':''); }
  if($('#hyCount')) $('#hyCount').textContent=lines.length;
  // internal: what the Teiltool parts cost the workshop and what it earns on them
  const bought=lines.filter(l=>l.buy!=null);
  if($('#hyMarginBox')){
    $('#hyMarginBox').hidden=!bought.length;
    if($('#hyBuy')) $('#hyBuy').textContent=fmt(bought.reduce((a,l)=>a+l.qty*l.buy,0));
    if($('#hyProfit')) $('#hyProfit').textContent=fmt(bought.reduce((a,l)=>a+l.qty*(l.price-l.buy),0));
  }
  if($('#henryGross')) $('#henryGross').textContent=fmt(gross);
}
// Typed text in the invoice editor is upper-cased automatically (ß stays).
// A part number keeps its original spelling when it was pasted or when a
// known article (stock, catalog cache, earlier invoices) is spelled with
// lower-case letters -- some manufacturers' numbers are case-sensitive.
function invUpper(v){ return String(v||'').replace(/[^ß]+/g,m=>m.toUpperCase()); }
function invOriginalSku(v){
  const hit=typeof lookupKatyArticle==='function'?lookupKatyArticle(v):null;
  const o=hit&&String(hit.sku||'');
  return (o && o.toUpperCase()===String(v||'').trim().toUpperCase() && o!==o.toUpperCase()) ? o : '';
}
// + / − next to a quantity: one step up or down, never to zero or below.
function stepQty(v,dir){
  const n=Number(v)||0, nv=Math.round((n+dir)*100)/100;
  return nv>0?nv:n;
}
function wireInvoiceUppercase(desk){
  if(!desk||desk.dataset.upper) return; desk.dataset.upper='1';
  desk.addEventListener('click',e=>{
    const b=e.target.closest&&e.target.closest('.q-btn'); if(!b) return;
    const inp=b.parentNode.querySelector('input'); if(!inp) return;
    const nv=stepQty(latNum(inp.value||0),Number(b.dataset.q));
    inp.value=inp.id==='katyQty'?nv.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2}):String(nv);
    refreshInvoiceSums();
  });
  const isText=el=>el&&el.matches&&el.matches('.c-name,.c-sku,#katySku,#qName');
  const isSku=el=>el.matches('.c-sku,#katySku');
  desk.addEventListener('input',e=>{
    const el=e.target; if(!isText(el)||e.isComposing) return;
    if(isSku(el)){
      if(!el.value) delete el.dataset.keepCase;
      if(e.inputType==='insertFromPaste'||e.inputType==='insertFromDrop') el.dataset.keepCase='1';
      if(el.dataset.keepCase) return;
    }
    const up=invUpper(el.value); if(up===el.value) return;
    const a=el.selectionStart,b=el.selectionEnd; el.value=up;
    try{ el.setSelectionRange(a,b); }catch(_){}
  });
  desk.addEventListener('focusout',e=>{
    const el=e.target; if(!isText(el)||!isSku(el)) return;
    const o=invOriginalSku(el.value); if(o && o!==el.value) el.value=o;
  });
}
function addInvoiceRow(data){
  const d=Object.assign({sku:'',name:'',qty:1,price:0,tax:19,kind:'parts'},data||{});
  const small=typeof isSmallBusiness==='function' && isSmallBusiness(); if(small) d.tax=0;
  const tb=$('#invRows'); if(!tb) return;
  const tr=document.createElement('tr');
  tr.innerHTML=`<td class="c-pos"></td>
    <td class="k"><select class="c-kind"><option value="parts" ${d.kind!=='labor'?'selected':''}>${t('kindParts')}</option><option value="labor" ${d.kind==='labor'?'selected':''}>${t('kindLabor')}</option></select></td>
    <td class="s"><input class="c-sku" dir="ltr" value="${esc(d.sku)}" placeholder="${t('sku')}"></td>
    <td class="d"><textarea class="c-name" rows="1" placeholder="${t('desc')}">${esc(d.name)}</textarea></td>
    <td class="n" data-l="${t('colQty')}"><div class="qty-step"><button type="button" class="q-btn" data-q="-1" tabindex="-1" aria-label="−">−</button><input class="c-qty latnum" inputmode="decimal" lang="de" value="${Number(d.qty)}"><button type="button" class="q-btn" data-q="1" tabindex="-1" aria-label="+">+</button></div></td>
    <td class="n" data-l="${t('unitNet')}"><input class="c-price latnum" inputmode="decimal" lang="de" value="${Number(d.price)}"></td>
    <td class="c-sum n" data-l="${t('sumNet')}">${(Number(d.qty||0)*Number(d.price||0)).toLocaleString('de-DE',{minimumFractionDigits:2})}</td>
    <td class="n c-vatcell" data-l="${t('colVat')}"><button type="button" class="c-vat" title="${t('taxPct')}"></button><input class="c-tax latnum" inputmode="decimal" lang="de" value="${taxRate(d.tax)}" hidden></td>
    <td class="x"><button type="button" class="c-del" title="${t('del')}" aria-label="${t('del')}">×</button></td>`;
  tb.appendChild(tr);
  if(d.buy!=null && d.buy!=='' && Number.isFinite(Number(d.buy))) tr.dataset.buy=String(Number(d.buy));
  tr.querySelector('.c-del').onclick=()=>{tr.remove(); numberInvoiceRows(); refreshInvoiceSums();};
  tr.querySelectorAll('input,textarea,select').forEach(inp=>inp.addEventListener('input',refreshInvoiceSums));
  // The description wraps and grows with its text instead of being cut off.
  const nameEl=tr.querySelector('.c-name');
  const grow=()=>{ nameEl.style.height='auto'; nameEl.style.height=Math.max(32,nameEl.scrollHeight+2)+'px'; };
  nameEl.addEventListener('input',grow); nameEl.addEventListener('focus',grow); setTimeout(grow,0); setTimeout(grow,250);
  if(window.ResizeObserver){ let w=0; new ResizeObserver(()=>{ if(nameEl.clientWidth!==w){ w=nameEl.clientWidth; grow(); } }).observe(nameEl); }
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(grow).catch(()=>{});
  // The VAT column shows the line's VAT amount; a click on it opens the
  // rate (%) for this line, leaving the field shows the amount again.
  const vatBtn=tr.querySelector('.c-vat'), taxEl=tr.querySelector('.c-tax');
  vatBtn.onclick=()=>{ if(small) return; vatBtn.hidden=true; taxEl.hidden=false; taxEl.focus(); taxEl.select&&taxEl.select(); };
  taxEl.addEventListener('blur',()=>{ taxEl.hidden=true; vatBtn.hidden=false; refreshInvoiceSums(); });
  const order=['.c-sku','.c-name','.c-qty','.c-price'];
  tr.querySelectorAll('input,textarea').forEach(inp=>{
    inp.addEventListener('keydown',e=>{
      if(e.key!=='Enter') return;
      e.preventDefault();
      if(inp===taxEl){ taxEl.blur(); return; }
      const i=order.findIndex(sel=>tr.querySelector(sel)===inp);
      if(i>=0 && i<order.length-1){
        const next=tr.querySelector(order[i+1]);
        if(next){ next.focus(); next.select&&next.select(); }
        return;
      }
      addInvoiceRow({tax:invDefTax(),kind:'parts'});
      const rows=document.querySelectorAll('#invRows tr');
      const last=rows[rows.length-1];
      const sku=last&&last.querySelector('.c-sku');
      if(sku) sku.focus();
    });
  });
  numberInvoiceRows();
  refreshInvoiceVat();
}
function numberInvoiceRows(){
  [...document.querySelectorAll('#invRows tr')].forEach((tr,i)=>{
    const p=tr.querySelector('.c-pos'); if(p) p.textContent=i+1;
  });
}
// <invoice-parties>
// Customer and vehicle are typed into the invoice, not only chosen: a new name creates a customer, a licence plate or a
// key number (HSN+TSN, e.g. "0035 asl", any case/spacing) finds the vehicle among ours or in the Teiltool catalogue.
const InvoiceParties=(function(){
  const norm=s=>String(s==null?'':s).toUpperCase().replace(/[^0-9A-ZÄÖÜ]/g,'');
  function parseKey(s){ const m=/^(\d{4})([0-9A-Z]{3})$/.exec(norm(s)); return m?{hsn:m[1],tsn:m[2]}:null; }
  function findCustomer(text,customers){
    const n=norm(text); if(!n) return null;
    return (customers||[]).find(c=>[c.companyName,c.name,c.contact,(c.kdNr?c.kdNr+c.name:'')].some(x=>x&&norm(x)===n))||null;
  }
  function findVehicles(text,vehicles){
    const n=norm(text); if(!n) return [];
    const key=parseKey(text);
    return (vehicles||[]).filter(v=>norm(v.plate)===n || (v.vin&&norm(v.vin)===n) ||
      (key && ((norm(v.hsn)===key.hsn && norm(v.tsn).slice(0,3)===key.tsn) || norm(v.kba)===key.hsn+key.tsn)));
  }
  function newCustomer(name,companyId,cid){
    const nm=String(name||'').trim().replace(/\s+/g,' ');
    return {id:cid,companyId,type:'person',salutation:'',name:nm,contact:nm,companyName:'',country:'',taxId:'',phone:'',email:'',address:'',kdNr:''};   // number only when an invoice is issued
  }
  function newVehicle(src,companyId,vid,customerId){
    const k=src&&src.key||null, cat=src&&src.hit||{};
    return {id:vid,companyId,customerId:customerId||'',plate:src&&src.plate?String(src.plate).toUpperCase().trim():'',vin:'',
      hsn:k?k.hsn:'',tsn:k?k.tsn:'',kba:k?k.hsn+' '+k.tsn:'',make:cat.make||'',model:[cat.model,cat.engine].filter(Boolean).join(' '),
      engine:Array.isArray(cat.engineCodes)?cat.engineCodes.join(', '):(cat.engineCodes||''),
      engine_displacement_cm3:cat.ccm?String(Math.round(cat.ccm)):'',fuel_type:cat.fuel||'',engine_power_kw:cat.kw?String(Math.round(cat.kw)):'',
      catalogVehicleId:cat.vehicleId||'',km:0,nextServiceKm:0,photo:''};
  }
  return {norm,parseKey,findCustomer,findVehicles,newCustomer,newVehicle};
})();
window.WP=window.WP||{}; WP.InvoiceParties=InvoiceParties;
// </invoice-parties>
// Issue and pay in one step: the invoice is issued first (number, server copy), then the payment is booked the same way
// as in the payments dialog. Cash goes through the signed cash book; if that is refused (closed day, no TSE, offline) the
// invoice stays issued and open and the reason is shown.
async function settleOnIssue(inv){
  const ar=db.settings.uiLang==='ar', method=inv.payment;
  const amount=Math.round(Number(inv.total)*100)/100;
  if(!['cash','bank'].includes(method) || !(amount>0)) return;
  const open=ar?'الفاتورة صدرت لكن الدفع لم يُسجَّل، وهي مفتوحة. سجّله من «الدفعات».':'Die Rechnung ist ausgestellt, die Zahlung wurde nicht gebucht. Unter Zahlungen buchen.';
  try{
    if(!inv.cloudId && typeof upsertInvoiceCloud==='function') await upsertInvoiceCloud(inv);
    const target=db.invoices.find(x=>x.id===inv.id)||inv;
    const updated=await WP.Payments.record(target,{amount,date:WP.Payments.today(),method,note:''});
    audit('invoice.payment',updated.number);
    const saved=await save(true);
    if(saved!==false && session?.company?.id===updated.companyId){
      if(updated.paymentLedger){
        if(method==='cash' && WP.Fiscal){
          const entry=window.cashBook()?.entries.slice().reverse().find(e=>e.operationId && e.invoiceId===updated.cloudId &&
            updated.payments.some(p=>p.operationId===e.operationId));
          if(entry) WP.Fiscal.print(entry);
        }
      }else{
        if(method==='cash' && window.cashPushCloud) window.cashPushCloud();
        await upsertInvoiceCloud(updated);
      }
    }
    render();
    toast(ar?'صدرت الفاتورة وسُجّل الدفع.':'Rechnung ausgestellt und Zahlung gebucht.');
  }catch(e){
    render();
    toast(((e&&e.message)||'')+'\n'+open);
  }
}
window.settleOnIssue=settleOnIssue;
function invoiceDesigner(kind='invoice', customerId='', existing=null, vehicleId='', template=null){
  if(existing && existing.id && window.WP && WP.Fenster && WP.Fenster.again((kind==='estimate'?'estimate:':'invoice:')+existing.id)) return;   // folded: the same window again, never a second one
  // An estimate (owner 23.12.2026) is written exactly like an invoice: customer, vehicle, part numbers, descriptions,
  // quantities. It gets no invoice number, books nothing and can be changed at any time.
  const est=kind==='estimate', arEst=db.settings.uiLang==='ar';
  invCalcExact=!(existing && existing.number && existing.lifecycle!=='draft' && !(Number(existing.calc)>=2));
  if(est) invCalcExact=true;
  const title = est ? (existing ? (arEst?'تعديل عرض السعر':'Kostenvoranschlag bearbeiten')+' '+(existing.number||'') : (arEst?'عرض سعر جديد':'Neuer Kostenvoranschlag'))
    : existing ? (t('editInvoice')+' '+(existing.number||'')) : (kind==='bar' ? t('cashSale') : t('createInv'));
  const rate=workshop().hourlyRate||db.settings.hourlyRate||100;
  if(existing){ customerId=customerId||existing.customerId||''; vehicleId=vehicleId||existing.vehicleId||''; }
  const issueLabel=est?(arEst?'حفظ عرض السعر':'Kostenvoranschlag speichern'):db.settings.uiLang==='ar'?'إصدار الفاتورة':'Rechnung ausstellen';
  modal(title, `<div class="hy-desk">
    <div class="hy-bar">
      <label class="hy-f hy-f-w"><span>${t('customer')}</span><input id="fcustName" list="fcustList" autocomplete="off" placeholder="${esc(db.settings.uiLang==='ar'?'اكتب اسم العميل (جديد أو موجود)':'Kundenname eintippen (neu oder vorhanden)')}" value="${esc((()=>{const c=customerId&&customerOf(customerId); return c?(c.companyName||c.name||''):''; })())}"><datalist id="fcustList">${companyRows('customers').map(c=>`<option value="${esc(c.companyName||c.name)}">${esc(c.kdNr||'')}</option>`).join('')}</datalist><input type="hidden" id="fcust" value="${esc(customerId||'walkin')}"></label>
      <label class="hy-f hy-f-w"><span>${t('vehicle')}</span><input id="fvText" list="fvList" autocomplete="off" dir="ltr" placeholder="${esc(db.settings.uiLang==='ar'?'رقم اللوحة أو رقم المفتاح (مثل 0035 ASL)':'Kennzeichen oder Schlüsselnummer (z. B. 0035 ASL)')}" value="${esc((()=>{const v=vehicleId&&vehicleOf(vehicleId); return v?(v.plate||v.vin||''):(existing&&existing.vehicleId&&vehicleOf(existing.vehicleId)?(vehicleOf(existing.vehicleId).plate||vehicleOf(existing.vehicleId).vin||''):''); })())}"><datalist id="fvList">${companyRows('vehicles').map(v=>`<option value="${esc(v.plate||v.vin)}">${esc(v.make||'')} ${esc(v.model||'')}</option>`).join('')}</datalist><input type="hidden" id="fv" value="${esc(vehicleId||(existing&&existing.vehicleId)||'')}"><div id="fvHits" class="hint"></div></label>
      <div class="hy-f"><span>${t('invDate')}</span><output>${new Date().toLocaleDateString('de-DE')}</output></div>
      ${existing&&existing.lifecycle==='draft'?`<div class="hy-f"><span>${t('serviceDate')}</span><output>${esc(deDate(existing.serviceDate||existing.date))}</output></div>`:''}
      ${existing?'':`<label class="hy-f"><span>${t('serviceDate')}</span><input id="fsd" type="date" value="${esc(String((template&&template.serviceDate)||todayISO()).slice(0,10))}"></label>`}
      <label class="hy-f"><span>${t('payMethod')}</span><select id="pay">${[['open',t('payOpen')],['cash',t('payCash')],['card',t('payCard')],['bank',t('payBank')]].map(([v,p])=>`<option value="${v}" ${((existing&&existing.lifecycle!=='draft'&&existing.payment)||(existing&&existing.lifecycle==='draft'&&existing.payment!=='open'&&existing.payment)||'cash')===v?'selected':''}>${p}</option>`).join('')}</select></label>
      <div class="hy-scan">
        <button type="button" class="btn small" id="scanInvCam" title="${t('openCam')}">📷 ${t('openCam')}</button>
        ${waBtn("#scanInvFile","small")}
        <input id="scanInvFile" type="file" accept="image/*,application/pdf,.pdf" class="hidden">
      </div>
    </div>
    <div class="hy-split">
      <div class="hy-main">
        <div class="table-wrap">
          <table class="inv-edit henry-pos">
            <colgroup><col class="w-pos"><col class="w-kind"><col class="w-sku"><col><col class="w-qty"><col class="w-price"><col class="w-sum"><col class="w-tax"><col class="w-del"></colgroup>
            <thead><tr><th>${t('colPos')}</th><th>${t('colArt')}</th><th>${t('sku')}</th><th>${t('desc')}</th><th class="n">${t('colQty')}</th><th class="n">${t('unitNet')}</th><th class="n">${t('sumNet')}</th><th class="n">${t('colVat')}</th><th></th></tr></thead>
            <tbody id="invRows"></tbody>
          </table>
        </div>
        <div class="hy-cap">${t('quickEntry')}</div>
        <div class="hy-entry">
          <select id="qArt"><option value="parts">${t('kindParts')}</option><option value="labor">${t('kindLabor')}</option></select>
          <div class="qty-step"><button type="button" class="q-btn" data-q="-1" tabindex="-1" aria-label="−">−</button><input id="katyQty" class="latnum" inputmode="decimal" lang="de" value="1,00"><button type="button" class="q-btn" data-q="1" tabindex="-1" aria-label="+">+</button></div>
          <input id="katySku" dir="ltr" placeholder="${t('orderNo')}">
          <input id="qName" placeholder="${t('desc')}">
          <button type="button" class="btn primary" id="katyFetch">${t('apply')}</button>
        </div>
        <div id="katyHint" class="hint">${t('henryHint')}</div>
        <div id="scanInvHint" class="hint"></div>
        <div class="hy-tools">
          <button type="button" class="btn small" id="addRow">+ ${t('kindParts')}</button>
          <button type="button" class="btn small" id="addLabor">+ ${t('kindLabor')}</button>
          <button type="button" class="btn small" id="katyOpen">🔎 ${t('webSearch')}</button>
          <button type="button" class="btn small" id="teiltoolOpen">🛒 Teiltool24</button>
        </div>
        <div id="webSearch" class="hy-web" hidden>
          <div class="hy-cap">${t('webSearch')}</div>
          <input id="wsQ" dir="ltr" placeholder="${t('orderNo')}">
          <div id="wsSites" class="ws-sites"></div>
          <details><summary>${t('wsAdd')}</summary>
            <div class="ws-add"><input id="wsName" placeholder="${t('wsName')}"><input id="wsUrl" dir="ltr" placeholder="https://…/suche?q={q}"><button type="button" class="btn small" id="wsSave">${t('save')}</button></div>
            <div class="hint">${t('wsHint')}</div>
          </details>
        </div>
        <textarea id="katyPaste" rows="2" placeholder="${t('pasteHint')}"></textarea>
        <button type="button" class="btn small" id="katyPasteBtn">${t('paste')}</button>
      </div>
      <aside class="hy-side">
        <div class="hy-margin" id="hyMarginBox" hidden>
          <div class="hy-cap">${t('mkTitle')}</div>
          <label class="hy-tot hy-in"><span>${t('mkPct')}</span><input id="fmk" class="latnum" inputmode="decimal" lang="de" value="${String(partsMarkup()).replace('.',',')}"></label>
          <div class="hy-tot"><span>${t('mkBuy')}</span><b id="hyBuy">0,00</b></div>
          <div class="hy-tot"><span>${t('mkProfit')}</span><b id="hyProfit">0,00</b></div>
          <div class="hint">${t('mkHint')}</div>
        </div>
        <div class="hy-cap">${t('sumTitle')} · <span id="hyCount">0</span> ${t('positions')}</div>
        <div class="hy-tot"><span>${t('sumItems')}</span><b id="hySub">0,00</b></div>
        <label class="hy-tot hy-in"><span>${t('discount')}</span><input id="fd" class="latnum" inputmode="decimal" lang="de" value="${existing?Number(existing.discount||0):0}"></label>
        <div class="hy-tot"><span>${t('netTotal')}</span><b id="henryEK">0,00</b></div>
        <div class="hy-tot"><span id="hyVatLbl">${t('tax')}</span><b id="hyVat">0,00</b></div>
        <div class="hy-tot hy-gross"><span>${t('total')}</span><b><span id="henryGross">0,00</span> €</b></div>
        <label class="hy-tot hy-in hy-def"><span>${t('taxDefault')}</span><input id="ft" class="latnum" inputmode="decimal" lang="de" value="${existing?Number(existing.tax):19}"></label>
      </aside>
    </div>
  </div>`,async ()=>{
    // An issued invoice is never overwritten -- see js/invoice-lifecycle.js.
    if(existing && !est && window.WP && WP.InvoiceLifecycle && WP.InvoiceLifecycle.isIssued(existing)) return toast(t('invLocked'));
    // A window can stay folded for long: a draft that was issued meanwhile (other device) is not overwritten.
    if(existing && !est && window.WP && WP.InvoiceLifecycle && WP.InvoiceLifecycle.isIssued(db.invoices.find(x=>x.id===existing.id))) return toast(t('invLocked'));
    const lines=collectInvoiceRows();
    if(window.WP&&WP.Quality) WP.Quality.legalToast();
    if(!lines.length) return toast(t('needLine'));
    if(lines.some(l=>!l.name)) return toast(t('needDesc'));
    if(lines.some(l=>!(Number(l.qty)>0))) return toast(t('needQtyPrice'));
    let custId=$('#fcust')?.value||'';
    if(custId==='walkin') custId='';
    // A typed name that matches nobody becomes a new customer, a typed plate/key number a new vehicle: both are created
    // only when the invoice is saved or issued, never while typing or when the dialog is cancelled.
    const typedCust=($('#fcustName')&&$('#fcustName').value||'').trim();
    const newCustName=(!custId && typedCust && !WP.InvoiceParties.findCustomer(typedCust,companyRows('customers')) &&
      WP.InvoiceParties.norm(typedCust)!==WP.InvoiceParties.norm(t('walkIn')||t('cashSale'))) ? typedCust : '';
    const pendingVeh=(!($('#fv')&&$('#fv').value) && window.__invPendingVehicle && window.__invPendingVehicle.text===($('#fvText')&&$('#fvText').value||'').trim()) ? window.__invPendingVehicle : null;
    const veh=vehicleOf($('#fv')&&$('#fv').value)||{};
    const discount=latNum($('#fd')?.value), tax=invDefTax();
    // Correctness fix (audit 2026-11-08): computeInvoiceTotals (js/invoice-print.js)
    // derives net/total per line's own tax rate, exactly like the print/preview
    // path -- so a mixed-rate invoice books the same total here that it prints.
    const totals=computeInvoiceTotals(lines, discount, undefined, invCalcExact);
    const parts=totals.teile, labor=totals.leist, net=totals.net, total=totals.total;
    // A normal invoice never ends below zero; a credit goes through the cancellation (review 14.12.2026, B03).
    if(!(total>=0) || !(net>=0)) return toast((typeof db!=='undefined'&&db.settings&&db.settings.uiLang==='ar')?'المجموع سالب: الخصم أكبر من قيمة البنود. صحّح الخصم أو الأسعار.':'Der Rechnungsbetrag ist negativ: Der Rabatt ist höher als die Positionen. Bitte Rabatt oder Preise korrigieren.');
    let custIdFinal=custId||veh.customerId||'';
    // Drafts (js/invoice-drafts.js): "save as draft" keeps number and Leistungsdatum; issuing needs working time.
    const draftMode=!!window.__invDraftMode; window.__invDraftMode=false;
    const previewMode=!!window.__invPreview; window.__invPreview=false;                // "Vorschau": show only, nothing is saved
    const payLater=!!window.__invPayLater; window.__invPayLater=false;                 // "Zahlung später": issued, nothing paid
    const payMethod=payLater?'open':payCode($('#pay')&&$('#pay').value);
    if(!est && !previewMode && !draftMode && !payLater && payMethod==='open' && !(existing&&existing.lifecycle!=='draft'))
      return toast(db.settings.uiLang==='ar'?'اختر طريقة الدفع، أو اضغط «الدفع الآجل».':'Bitte Zahlungsart wählen oder „Zahlung später“ drücken.');
    const wasDraft=!!(existing && existing.lifecycle==='draft');
    const obj={id:existing?existing.id:id('i'),cloudId:existing&&existing.cloudId,companyId:session.company.id,vehicleId:$('#fv').value,km:veh.km||existing&&existing.km||'',customerId:custIdFinal,parts,labor,discount,tax,net,total,date:existing?existing.date:new Date().toISOString(),
      type:kind==='bar'?'Barverkauf':'Rechnung', payment:payMethod, paid:payMethod==='card',
      number:existing?existing.number:'', calc:invCalcExact?2:undefined, lines, repairId:existing?existing.repairId:(template&&template.repairId)||undefined, auftrag:existing?existing.auftrag:(template&&template.auftrag)||undefined, tyreSet:existing?existing.tyreSet:(template&&template.tyreSet)||undefined, updatedAt:new Date().toISOString()};
    if(!existing){ const sd=$('#fsd')&&$('#fsd').value; if(sd) obj.serviceDate=sd; if(template&&template.km) obj.km=template.km; }
    if(wasDraft){ obj.serviceDate=existing.serviceDate; obj.draftAt=existing.draftAt; if(existing.source) obj.source=existing.source; }
    const arUi=db.settings.uiLang==='ar';
    let madeCust=null, madeVeh=null;
    const materializeParties=()=>{
      if(newCustName && !madeCust){
        madeCust=WP.InvoiceParties.newCustomer(newCustName,session.company.id,id('c'));
        db.customers.push(madeCust); audit('customer.create',madeCust.name);
        try{ if(typeof upsertCustomerCloud==='function') upsertCustomerCloud(madeCust); }catch(e){}
        custIdFinal=madeCust.id; obj.customerId=custIdFinal;
      }
      if(pendingVeh && !madeVeh){
        madeVeh=WP.InvoiceParties.newVehicle(pendingVeh,session.company.id,id('v'),custIdFinal);
        db.vehicles.push(madeVeh); audit('vehicle.create',madeVeh.plate||madeVeh.kba||'');
        try{ if(typeof upsertVehicleCloud==='function') upsertVehicleCloud(madeVeh); }catch(e){}
        obj.vehicleId=madeVeh.id;
      }
    };
    if(est){
      const doc={id:obj.id,companyId:obj.companyId,vehicleId:obj.vehicleId,customerId:obj.customerId,km:obj.km,parts,labor,discount,tax,net,total,lines,
        date:existing?existing.date:new Date().toISOString(),number:(existing&&existing.number)||'',fee:Number(existing&&existing.fee||0),calc:2,updatedAt:obj.updatedAt};
      if(previewMode){ showInvoiceDraftPreview(Object.assign({},doc,{estimate:true,number:doc.number||nextEstimateNumber()}), newCustName, pendingVeh, existing); return; }
      materializeParties();
      doc.customerId=obj.customerId; doc.vehicleId=obj.vehicleId;
      if(!doc.number) doc.number=nextEstimateNumber();
      const at=db.estimates.findIndex(x=>x.id===doc.id);
      // Another device changed this estimate while it was open here (review A4, D01): what only one side changed is
      // kept from that side. If both changed the same thing, the account's version stays and this one becomes a copy.
      const opened=window.__estOpen&&window.__estOpen.id===doc.id?window.__estOpen.doc:null, now=at>=0?db.estimates[at]:null;
      let final=doc;
      if(opened && now && window.WP&&WP.DocSync&&JSON.stringify(now)!==JSON.stringify(opened)){
        const three=WP.DocSync.merge(opened, doc, now, Array.isArray(now.lines)&&now.lines.length?WP.DocSync.SUMS.concat(['calc']):[]);
        if(three.clash.length){
          final=Object.assign({},doc,{id:'e_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),number:'',copyOf:doc.number||doc.id});
          final.number=nextEstimateNumber();
          db.estimates.push(final);
          toast(tx('Dieser Kostenvoranschlag wurde inzwischen auf einem anderen Gerät geändert. Ihre Fassung liegt als eigene Kopie in der Liste: bitte vergleichen.','هالعرض تعدّل بهالأثناء على جهاز تاني. نسختك محفوظة كنسخة مستقلة بالقائمة: قارن بينهم.'));
        }else{
          final=estimateRecalc(three.out);
          db.estimates[at]=final;
        }
      }else if(at>=0) db.estimates[at]=doc; else db.estimates.push(doc);
      window.__estOpen=null;
      audit(existing?'estimate.update':'estimate.create',final.number+' '+money(final.total));
      save(); closeModal(); render();
      setTimeout(()=>previewEstimate(doc.id),200);
      return;
    }
    if(previewMode){ showInvoiceDraftPreview(obj, newCustName, pendingVeh, existing); return; }
    if(draftMode){
      materializeParties();
      // No number for a draft (owner 06.12.2026): it gets the next free number when it is issued.
      if(existing&&existing.number){ obj.numberRequest=existing.numberRequest; obj.numberSource=existing.numberSource; }
      obj.lifecycle='draft'; obj.paid=false; obj.draftAt=obj.draftAt||new Date().toISOString(); obj.date=obj.draftAt; obj.serviceDate=obj.serviceDate||todayISO();
      const di=db.invoices.findIndex(x=>x.id===obj.id); if(di>=0) db.invoices[di]=obj; else db.invoices.push(obj);
      upsertInvoiceCloud(obj); audit(wasDraft?'invoice.draft.update':'invoice.draft', obj.number||'Entwurf');
      save(); closeModal(); render(); toast((arUi?'حُفظت المسودة':'Entwurf gespeichert')+(obj.number?' · '+obj.number:''));
      if(window.__invAfterDraft){ const f=window.__invAfterDraft; window.__invAfterDraft=null; try{ f(obj); }catch(e){ console.error(e); } }
      return;
    }
    // Owner 13.12.2026: no working time is not an error. The invoice is issued; the confirmation only warns once
    // ("Zurück" returns to the editor to add the labour).
    const noLabor=!!(WP.InvoiceDrafts && WP.InvoiceDrafts.needsLabor(obj, kind));
    if(wasDraft){ delete obj.lifecycle; obj.date=new Date().toISOString(); }
    const issue=async ()=>{
      materializeParties();
      lines.forEach(rememberKatyArticle);
      // Customer numbers are assigned only when an invoice is actually saved
      // for that customer -- never as a side effect of preview (see
      // js/invoice-print.js's ensureKd/assignKdNr).
      if(custIdFinal) assignKdNr(custIdFinal);
      if(existing && !wasDraft){
        const i=db.invoices.findIndex(x=>x.id===existing.id);
        if(i>=0) db.invoices[i]=obj; else db.invoices.push(obj);
        upsertInvoiceCloud(obj); audit('invoice.update',obj.number);
      } else {
        if(!obj.number){ obj.number=await reserveInvoiceNumber(obj); }
        if(!obj.number){                                                       // no confirmed number: nothing is issued or booked
          obj.lifecycle='draft'; obj.paid=false; obj.draftAt=obj.draftAt||new Date().toISOString(); obj.date=obj.draftAt;
          const di=db.invoices.findIndex(x=>x.id===obj.id); if(di>=0) db.invoices[di]=obj; else db.invoices.push(obj);
          try{ upsertInvoiceCloud(obj); }catch(e){}
          audit('invoice.draft.nonumber', obj.numberError||'');
          save(); closeModal(); render();
          toast(obj.numberError==='DENIED'
            ? (arUi?'لا صلاحية لإصدار الفاتورة. حُفظت كمسودة.':'Keine Berechtigung zum Ausstellen. Die Rechnung wurde als Entwurf gespeichert.')
            : (arUi?'لا اتصال بالخادم: حُفظت الفاتورة كمسودة بلا رقم. أصدرها عند عودة الاتصال.':'Keine Verbindung zum Server: Die Rechnung wurde als Entwurf ohne Nummer gespeichert. Bitte ausstellen, sobald die Verbindung wieder steht.'));
          return;
        }
        WP.Payments.initialize(obj);
        if(typeof freezeInvoiceParties==='function') freezeInvoiceParties(obj);
        // A new invoice written from a cancelled one replaces it: link both ways.
        const LC=window.WP&&WP.InvoiceLifecycle;
        const orig=template&&db.invoices.find(x=>x.id===template.id);
        if(LC && orig && LC.isReplacementFor(orig)){
          Object.assign(obj, LC.replacementLinks(orig));
          Object.assign(orig, LC.replacedMarks(obj));
          if(WP.Engine && WP.Engine.touch) WP.Engine.touch(orig);
          try{ upsertInvoiceCloud(orig); }catch(e){}
          audit('invoice.replace', orig.number+' → '+obj.number);
        }
        if(wasDraft){ const di=db.invoices.findIndex(x=>x.id===obj.id); if(di>=0) db.invoices[di]=obj; else db.invoices.push(obj); } else db.invoices.push(obj);
        upsertInvoiceCloud(obj);
        db.journal.push({id:id('j'),companyId:session.company.id,date:todayISO(),account:t('sales'),debit:0,credit:total,note:obj.number});
        audit(wasDraft?'invoice.issue':'invoice.create',obj.number);
      }
      // Issued from a repair order: link it and book the parts out of stock
      // (once -- consumePartsFromRepair skips parts already booked).
      if((!existing||wasDraft) && obj.repairId){
        const rr=db.repairs.find(x=>x.companyId===obj.companyId && x.id===obj.repairId);
        if(rr){
          rr.invoiceId=obj.id; delete rr.noInvoiceReason;
          consumePartsFromRepair(rr).then(ok=>{
            if(!ok) toast('Lagerbuchung nicht bestätigt. Bitte synchronisieren und im Auftrag prüfen.');
          });
        }
      }
      archiveBeleg(obj);
      save(); closeModal(); render();
      const settle=(!existing||wasDraft) && !payLater && ['cash','bank'].includes(obj.payment);
      if(settle) await settleOnIssue(obj);
      if(obj.tyreSet) WP.Tyres?.billed(obj);   // storage or mounting of tyres (js/reifenlager.js)
      setTimeout(()=>previewInvoice(obj.id), 200);
    };
    const issueOnce=async ()=>{
      if(invIssuing) return;
      invIssuing=true;
      const sb=document.querySelector('#msave'), db2=document.querySelector('#mdraft');
      if(sb) sb.disabled=true; if(db2) db2.disabled=true;
      try{ await issue(); }
      catch(e){ console.error(e); toast((t('errorGeneric')||'Fehler')+': '+((e&&e.message)||'')); }
      finally{ invIssuing=false; if(sb&&sb.isConnected) sb.disabled=false; if(db2&&db2.isConnected) db2.disabled=false; }
    };
    if(invIssuing) return;
    if(existing && !wasDraft) return issueOnce();
    // Nothing gets a number before this confirmation: an issued invoice can
    // no longer be changed, only cancelled.
    const cName=(()=>{ const c=db.customers.find(x=>x.id===custIdFinal); return c?(c.companyName||c.name||''):(t('walkIn')||''); })();
    askConfirm(issueLabel,
      [cName, t('serviceDate')+': '+(obj.serviceDate?deDate(obj.serviceDate):'-'), t('netTotal')+': '+money(net), t('tax')+': '+money(total-net), t('total')+': '+money(total), '', t('issueHint')].filter((x,i)=>x||i===5).concat(noLabor?['',arUi?'⚠ بدون أجور عمالة. إلغاء = رجوع لإضافتها، حفظ = إصدار بدونها.':'⚠ Ohne Arbeitslohn. Abbrechen = zurück, um ihn einzutragen; Speichern = ohne ausstellen.']:[]).join('\n'),
      issueOnce);
  }, !est&&existing&&existing.lifecycle!=='draft'?t('saveEdit'):issueLabel);
  if(est){ for(const id of ['pay','fsd']){ const el=$('#'+id); if(el&&el.closest('label')) el.closest('label').style.display='none'; } }
  // "Save as draft": next to the issue button for a new invoice or a draft.
  if(!est && (!existing || existing.lifecycle==='draft') && $('#msave')){
    const b=document.createElement('button'); b.type='button'; b.className='btn'; b.id='mdraft';
    b.textContent=db.settings.uiLang==='ar'?'حفظ كمسودة (بدون إصدار)':'Als Entwurf speichern';
    b.onclick=()=>{ window.__invDraftMode=true; try{ $('#msave').click(); } finally{ window.__invDraftMode=false; } };   // the flag lives only for this click, even when validation stops the save
    $('#msave').insertAdjacentElement('afterend', b);
    const lb=document.createElement('button'); lb.type='button'; lb.className='btn'; lb.id='mlater';
    lb.textContent=db.settings.uiLang==='ar'?'الدفع الآجل':'Zahlung später';
    lb.onclick=()=>{ window.__invPayLater=true; try{ $('#msave').click(); } finally{ window.__invPayLater=false; } };
    $('#msave').insertAdjacentElement('afterend', lb);
  }
  // "Vorschau": the whole invoice as it will print, without saving or issuing anything.
  if($('#msave')){
    const pb=document.createElement('button'); pb.type='button'; pb.className='btn'; pb.id='mpreview';
    pb.textContent=db.settings.uiLang==='ar'?'معاينة':'Vorschau';
    pb.onclick=()=>{ window.__invPreview=true; try{ $('#msave').click(); } finally{ window.__invPreview=false; } };
    $('#msave').insertAdjacentElement('beforebegin', pb);
  }
  guardUnsavedInvoice(!existing);
  if(existing && existing.lines && existing.lines.length){
    existing.lines.forEach(l=>addInvoiceRow(l));
    // Totals of a saved draft (e.g. a Teiltool cart) right away, not only after the first edit (fix 06.12.2026).
    if(typeof refreshInvoiceSums==='function') refreshInvoiceSums();
  } else if(!existing && template && template.lines && template.lines.length){
    // New invoice pre-filled from a cancelled one ("cancel and create new").
    template.lines.forEach(l=>addInvoiceRow(Object.assign({}, l)));
    if($('#fd')) $('#fd').value=String(Number(template.discount||0)).replace('.',',');
    if($('#ft') && template.tax) $('#ft').value=String(Number(template.tax)).replace('.',',');
    if(typeof refreshInvoiceSums==='function') refreshInvoiceSums();
  } else if(!existing){
    addInvoiceRow({sku:'',name:'',qty:1,price:0,tax:19,kind:'parts'});
    setTimeout(()=>{
      const sku=document.querySelector('#invRows tr .c-sku');
      if(sku){ sku.focus(); if(sku.select) sku.select(); }
    }, 40);
  }
  ['fd','ft'].forEach(id=>{ const el=$('#'+id); if(el) el.addEventListener('input',refreshInvoiceSums); });
  window.__invPendingVehicle=null;
  { const P=WP.InvoiceParties, ar=db.settings.uiLang==='ar';
    const cn=$('#fcustName'), ct=$('#fcust'), vt=$('#fvText'), vi=$('#fv'), hits=$('#fvHits');
    const setCust=c=>{ if(!c) return; ct.value=c.id; cn.value=c.companyName||c.name||''; };
    if(cn) cn.addEventListener('input',()=>{
      const c=P.findCustomer(cn.value,companyRows('customers'));
      ct.value=c?c.id:'walkin';
    });
    const say=(txt)=>{ if(hits) hits.textContent=txt; };
    const pick=(v)=>{ vi.value=v.id; window.__invPendingVehicle=null; vt.value=v.plate||v.vin||vt.value;
      if(v.customerId && ct.value==='walkin' && !(cn.value||'').trim()) setCust(customerOf(v.customerId));
      say('✓ '+[v.plate||v.vin,v.make,v.model].filter(Boolean).join(' · ')); };
    const choices=(items,onPick)=>{ if(!hits) return; hits.textContent=''; items.forEach(it=>{
      const b=document.createElement('button'); b.type='button'; b.className='btn small'; b.style.margin='2px'; b.textContent=it.label; b.onclick=()=>onPick(it); hits.appendChild(b); }); };
    let seq=0, timer=null;
    const search=async()=>{
      const text=(vt.value||'').trim(), mine=++seq;
      vi.value=''; window.__invPendingVehicle=null;
      if(!text){ say(''); return; }
      const own=P.findVehicles(text,companyRows('vehicles'));
      if(own.length===1) return pick(own[0]);
      if(own.length>1) return choices(own.map(v=>({v,label:[v.plate||v.vin,v.make,v.model].filter(Boolean).join(' · ')})),it=>pick(it.v));
      const key=P.parseKey(text);
      if(key){
        say(ar?'أبحث عن السيارة…':'Fahrzeug wird gesucht …');
        let list=[]; try{ const r=window.WP&&WP.Teiltool?await WP.Teiltool.kba(key.hsn,key.tsn):null; list=(r&&r.vehicles)||[]; }catch(e){}
        if(mine!==seq) return;
        if(!list.length && typeof lookupKbaLocal==='function'){ const l=lookupKbaLocal(key.hsn,key.tsn); if(l&&l.make) list=[{make:l.make,model:l.model}]; }
        const take=(hit)=>{ window.__invPendingVehicle={text,key,hit:hit||{}}; vt.value=text;
          say('✓ '+(ar?'سيُنشأ ويُحفظ مع الفاتورة: ':'Wird mit der Rechnung angelegt: ')+[key.hsn+' '+key.tsn,hit&&hit.make,hit&&hit.model,hit&&hit.engine,hit&&hit.kw?Math.round(hit.kw)+' kW':''].filter(Boolean).join(' · ')); };
        if(!list.length){ take(null); say((ar?'لم أجد تفاصيل، سيُحفظ رقم المفتاح فقط: ':'Keine Details gefunden, nur die Schlüsselnummer wird gespeichert: ')+key.hsn+' '+key.tsn); return; }
        if(list.length===1) return take(list[0]);
        return choices(list.slice(0,12).map(h=>({h,label:[h.make,h.model,h.engine,h.kw?Math.round(h.kw)+' kW':'',h.fuel].filter(Boolean).join(' · ')})),it=>take(it.h));
      }
      window.__invPendingVehicle={text,plate:text};
      say('✓ '+(ar?'سيُنشأ ويُحفظ مع الفاتورة (لوحة): ':'Wird mit der Rechnung angelegt (Kennzeichen): ')+text.toUpperCase());
    };
    if(vt) vt.addEventListener('input',()=>{ clearTimeout(timer); timer=setTimeout(search,450); });
    if(vt && vt.value && vi.value){ const v=vehicleOf(vi.value); if(v) say('✓ '+[v.plate||v.vin,v.make,v.model].filter(Boolean).join(' · ')); }
  }
  if($('#scanInvCam')) $('#scanInvCam').onclick=()=>openCamera('#scanInvFile');
  if($('#scanInvWa')) $('#scanInvWa').onclick=()=>pickWhatsApp('#scanInvFile');
  if($('#scanInvFile')) $('#scanInvFile').onchange=async function(){
    const f=this.files&&this.files[0]; if(!f) return;
    const hint=$('#scanInvHint'); if(hint) hint.textContent=t('readingSchein');
    try{
      const {c,v,cancelled}=await scheinFileToCustomerVehicle(f);
      if(cancelled){ if(hint) hint.textContent=t('scanAborted')||''; this.value=''; return; }
      fillInvoicePartySelects(c,v);
      if(hint) hint.textContent=(v.plate||v.vin||'')+' · '+(c.name||'');
      toast((v.plate||v.vin||'')+' OK');
    }catch(e){
      if(hint) hint.textContent=t('readFailClear');
    }
    this.value='';
  };
  if($('#addRow')) $('#addRow').onclick=()=>addInvoiceRow({tax:invDefTax(),kind:'parts'});
  if($('#addLabor')) $('#addLabor').onclick=()=>{ addInvoiceRow({name:laborText(),qty:1,price:rate,tax:invDefTax(),kind:'labor'}); refreshInvoiceSums(); };
  // Quick entry: choosing labour writes the default text into the description (selected, so typing replaces it);
  // back to parts removes it again if it was not changed.
  const qArt=$('#qArt'), qName=$('#qName');
  const fillLabor=()=>{ if(!qArt||!qName) return;
    if(qArt.value==='labor'){ if(!qName.value.trim()){ qName.value=laborText(); try{ qName.focus(); qName.select(); }catch(e){} } }
    else if(qName.value.trim()===laborText()) qName.value='';
  };
  if(qArt) qArt.addEventListener('change',fillLabor);
  const doFetch=()=>{
    const sku=$('#katySku').value.trim();
    const kind=$('#qArt')?.value||'parts';
    const qty=latNum($('#katyQty')?.value||1);
    const typed=$('#qName')?.value.trim()||'';
    if(!sku && !typed) return toast(t('needSku'));
    const hit=sku?lookupKatyArticle(sku):null;
    if(hit){
      addInvoiceRow({sku:hit.sku||sku,name:typed||hit.name,qty,price:hit.price,tax:invDefTax(),kind});
      $('#katyHint').textContent=(hit.source||'OK')+' — '+hit.name;
      rememberKatyArticle(hit);
      refreshInvoiceSums();                                   // the total stood at 0,00 until the next key press
    } else {
      const tax=invDefTax();
      const plain=()=>{
        addInvoiceRow({sku,name:typed||sku,qty,price:kind==='labor'?rate:0,tax,kind});
        if($('#katyHint')) $('#katyHint').textContent=sku?t('notFoundLocal'):'';
        if(sku) openWebSearch(sku);
        refreshInvoiceSums();
      };
      // Unknown here: ask the Teiltool shop for its title and selling price.
      if(sku && kind!=='labor' && window.WP && WP.Teiltool){
        $('#katyHint').textContent='Teiltool24 …';
        WP.Teiltool.article(sku,tax).then(a=>{
          if(!document.querySelector('#invRows')) return;
          if(!a) return plain();
          addInvoiceRow({sku:a.sku,name:typed||a.name,qty,buy:a.price,price:applyMarkup(a.price,partsMarkup()),autoPrice:true,tax,kind});
          if($('#katyHint')) $('#katyHint').textContent='Teiltool24 — '+a.name;
          refreshInvoiceSums();
        }).catch(plain);
      } else plain();
    }
    $('#katySku').value=''; if($('#qName')) $('#qName').value=''; fillLabor(); $('#katySku').focus();
  };
  if($('#katyFetch')) $('#katyFetch').onclick=doFetch;
  // Typing a part number shows our selling price in the Teiltool shop (net, gross, and the invoice price with the
  // workshop margin) before anything is added. Debounced; a slow answer for an older entry is ignored.
  { let timer=null, seq=0;
    const desk=document.querySelector('.hy-desk');
    const show=(sku)=>{
      const hint=$('#katyHint'); if(!hint) return;
      const mine=++seq, tax=invDefTax();
      if(String(sku||'').trim().length<3 || !(window.WP&&WP.Teiltool)){ if(String(sku||'').trim().length<3) hint.textContent=t('henryHint'); return; }
      hint.textContent='Teiltool24 …';
      WP.Teiltool.article(sku,tax).then(a=>{
        if(mine!==seq || !document.querySelector('#invRows')) return;
        if(!a){ hint.textContent=(db.settings.uiLang==='ar'?'غير موجودة في تايلتول 24: ':'Nicht im Teiltool24-Shop gefunden: ')+sku; return; }
        const own=applyMarkup(a.price,partsMarkup()), gross=x=>Math.round(x*(1+tax/100)*100)/100;
        hint.textContent='Teiltool24 · '+a.sku+' · '+a.name+' — '+(db.settings.uiLang==='ar'?'سعر البيع: ':'Verkaufspreis: ')+money(a.price)+' netto · '+money(gross(a.price))+' brutto'+
          (Math.abs(own-a.price)>0.004?' · '+(db.settings.uiLang==='ar'?'في الفاتورة: ':'Rechnung: ')+money(own)+' netto':'');
      }).catch(()=>{ if(mine===seq) hint.textContent=''; });
    };
    if(desk) desk.addEventListener('input',e=>{
      const el=e.target; if(!el || !(el.id==='katySku' || (el.classList&&el.classList.contains('c-sku')))) return;
      clearTimeout(timer); const v=el.value; timer=setTimeout(()=>show(v),600);
    });
  }
  // A part number typed straight into an invoice row fills that row (name and price) like the quick entry does:
  // our own article list first, then the Teiltool shop. Only an empty row (no name, no price) is filled.
  { const desk=document.querySelector('.hy-desk');
    const setVal=(el,v)=>{ if(!el) return; el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); };
    if(desk) desk.addEventListener('change',e=>{
      const el=e.target; if(!el || !el.classList || !el.classList.contains('c-sku')) return;
      const tr=el.closest('tr'), sku=el.value.trim();
      if(!tr || sku.length<3) return;
      const nameEl=tr.querySelector('.c-name'), priceEl=tr.querySelector('.c-price');
      const empty=()=>!(nameEl&&nameEl.value.trim()) && !(latNum(priceEl&&priceEl.value||0)>0);
      if(!empty()) return;
      const tax=invDefTax();
      const hit=lookupKatyArticle(sku);
      if(hit){ setVal(nameEl,hit.name||''); setVal(priceEl,String(hit.price||0).replace('.',',')); refreshInvoiceSums(); return; }
      if(window.WP && WP.Teiltool) WP.Teiltool.article(sku,tax).then(a=>{
        if(!a || !tr.isConnected || !empty() || el.value.trim()!==sku) return;
        tr.dataset.buy=String(a.price);
        setVal(nameEl,a.name||''); setVal(priceEl,String(applyMarkup(a.price,partsMarkup())).replace('.',','));
        refreshInvoiceSums();
      }).catch(()=>{});
    });
  }
  if($('#fmk')){ $('#fmk').addEventListener('input',()=>setPartsMarkup($('#fmk').value)); }
  wireInvoiceUppercase(document.querySelector('.hy-desk'));
  ['katySku','katyQty','qName'].forEach(id=>{
    const el=$('#'+id); if(el) el.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); doFetch(); }});
  });
  if($('#katyOpen')) $('#katyOpen').onclick=()=>{
    const box=$('#webSearch');
    if(box && !box.hidden) { box.hidden=true; return; }
    const cur=document.activeElement&&document.activeElement.classList&&document.activeElement.classList.contains('c-sku')?document.activeElement.value:'';
    openWebSearch(($('#katySku').value||cur||'').trim());
  };
  if($('#wsSave')) $('#wsSave').onclick=()=>{
    if(!addSearchSite($('#wsName').value,$('#wsUrl').value)) return toast(t('wsBad'));
    $('#wsName').value=''; $('#wsUrl').value=''; renderWebSearch();
  };
  if($('#wsQ')) $('#wsQ').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); const b=document.querySelector('#wsSites [data-ws]'); if(b) b.click(); }});
  // "Teiltool" from an open invoice: the invoice is saved as a draft first (parts typed so far are kept), then the shop opens on
  // the invoice's vehicle. The cart's "An Werkstattprogramm senden" adds its parts to this same draft. Nothing is bought or booked.
  if($('#teiltoolOpen')) $('#teiltoolOpen').onclick=()=>{
    const plain=()=>{
      let v=$('#fv')?$('#fv').value:'';
      // A typed key number / plate that is not saved yet: open the shop on exactly this vehicle.
      if(!v){ const pv=window.__invPendingVehicle; if(pv && pv.text===(($('#fvText')&&$('#fvText').value)||'').trim()){ try{ v=WP.InvoiceParties.newVehicle(pv,session.company.id,'tmp',''); }catch(e){ v=''; } } }
      openTeiltool(v||'');
    };
    if((existing && existing.lifecycle && existing.lifecycle!=='draft') || !collectInvoiceRows().length || !$('#mdraft')) return plain();
    window.__invAfterDraft=(o)=>openTeiltool(o.vehicleId||'', o.id);
    try{ $('#mdraft').click(); } finally{ window.__invAfterDraft=null; }
  };
  if($('#katyPasteBtn')) $('#katyPasteBtn').onclick=()=>{
    const raw=$('#katyPaste').value||'';
    const rows=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(!rows.length) return toast(t('needLine'));
    let n=0;
    rows.forEach(line=>{
      const parsed=parseInvoiceLine(line.replace(/\t/g,'|').replace(/\s{2,}/g,'|'));
      if(!parsed.name && !parsed.sku) return;
      addInvoiceRow({sku:parsed.sku,name:parsed.name,qty:parsed.qty||1,price:parsed.price||0,tax:invDefTax(),kind:'parts'});
      rememberKatyArticle(parsed);
      n++;
    });
    $('#katyPaste').value='';
    toast(t('addedFrom')+' '+n);
  };
  if($('#katySku')) $('#katySku').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); doFetch(); }});
}
// Bar above an opened invoice: every document that belongs to it
// (original, cancellation document, replacement), one click each.
function relatedDocsBar(iid){
  const L=window.WP&&WP.InvoiceLifecycle;
  const inv=(db.invoices||[]).find(x=>x.id===iid);
  if(!L || !inv) return '';
  const docs=L.relatedDocs(db.invoices, inv), tyres=inv.tyreSet&&WP.Tyres?.invoiceBar(inv)||'';
  if(docs.length<2) return tyres;
  const label={invoice:'Rechnung', storno:'Stornorechnung', replacement:'Neue Rechnung (Korrektur)'};
  return tyres+`<div class="toolbar rel-docs" style="flex-wrap:wrap;gap:6px;margin:0 0 8px"><span style="align-self:center;font-weight:600">Zugehörige Belege:</span>`+
    docs.map(d=>`<button type="button" class="btn small${d.id===iid?' primary':''}" ${d.id===iid?'disabled':''} onclick="previewInvoice('${d.id}')">${esc(label[L.docRole(d)])} ${esc(d.number||'')}${d.status==='storno'?' · storniert':''}</button>`).join('')+`</div>`;
}
// Closing an invoice that is not saved (owner 06.12.2026: the parts of a Teiltool cart were lost with one tap on
// "Cancel"): ask first – save as draft, discard, or go back. A new invoice with lines is always unsaved; an
// opened one only when its lines, customer or discount changed.
function invoiceState(){
  return JSON.stringify([collectInvoiceRows(), $('#fcust')?.value||'', $('#fcustName')?.value||'', $('#fvText')?.value||'', $('#fd')?.value||'']);
}
function guardUnsavedInvoice(isNew){
  let start='';
  setTimeout(()=>{ start=invoiceState(); },0);
  const unsaved=()=>{ if(!document.querySelector('#invRows')) return false;
    return (isNew && collectInvoiceRows().length>0) || (start!=='' && invoiceState()!==start); };
  const ar=db.settings.uiLang==='ar';
  const ask=()=>{
    if(!unsaved()) return closeModal();
    document.querySelectorAll('.ask-overlay').forEach(n=>n.remove());
    const box=document.createElement('div'); box.className='ask-overlay';
    box.innerHTML=`<div class="ask-box" role="dialog"><h3>${ar?'الفاتورة غير محفوظة':'Rechnung nicht gespeichert'}</h3>
      <p>${ar?'إذا أغلقت الآن تضيع البنود (مثل قطع سلة Teiltool24). احفظها كمسودة لتكمل لاحقاً.':'Wenn Sie jetzt schließen, gehen die Positionen verloren (z. B. die Teile aus dem Teiltool24-Warenkorb). Als Entwurf speichern, um später weiterzumachen?'}</p>
      <div class="ask-actions"><button type="button" class="btn ghost" id="uvBack">${ar?'رجوع':'Zurück'}</button>
      <button type="button" class="btn bad" id="uvDrop">${ar?'إغلاق بدون حفظ':'Ohne Speichern schließen'}</button>
      ${$('#mdraft')?`<button type="button" class="btn primary" id="uvDraft">${ar?'حفظ كمسودة':'Als Entwurf speichern'}</button>`:''}</div></div>`;
    document.body.appendChild(box);
    const close=()=>box.remove();
    box.querySelector('#uvBack').onclick=close;
    box.querySelector('#uvDrop').onclick=()=>{ close(); closeModal(); };
    const d=box.querySelector('#uvDraft'); if(d) d.onclick=()=>{ close(); $('#mdraft').click(); };
    box.addEventListener('click',e=>{ if(e.target===box) close(); });
  };
  ['#mcancel','#xmod'].forEach(sel=>{ const b=$(sel); if(b) b.onclick=ask; });
  const box=document.querySelector('#modalRoot .modal'); if(box) box._unsaved=unsaved;   // js/fenster.js
}
// Preview of an unsaved invoice: a temporary copy is rendered and removed again at once (nothing is stored,
// no number, no customer or vehicle is created, no customer number assigned).
function showInvoiceDraftPreview(obj, newCustName, pendingVeh, existing){
  const ar=db.settings.uiLang==='ar';
  const tmp=Object.assign({}, obj, {id:'preview-'+obj.id, lifecycle:'draft', number:'', paid:false,
    serviceDate:obj.serviceDate||todayISO(), date:new Date().toISOString()});
  if(obj.estimate){ delete tmp.lifecycle; tmp.number=obj.number||''; tmp.date=obj.date||tmp.date; }
  if(existing && existing.number && existing.lifecycle!=='draft') tmp.number=existing.number;
  let tc=null, tv=null, page='';
  try{
    if(newCustName){ tc=WP.InvoiceParties.newCustomer(newCustName,session.company.id,'preview-c'); db.customers.push(tc); tmp.customerId=tc.id; }
    if(pendingVeh){ tv=WP.InvoiceParties.newVehicle(pendingVeh,session.company.id,'preview-v',tmp.customerId); db.vehicles.push(tv); tmp.vehicleId=tv.id; }
    db.invoices.push(tmp);
    page=printDocMarkup('invoices', tmp.id);
  }catch(e){ console.error(e); toast(String(e&&e.message||e)); }
  finally{
    db.invoices=db.invoices.filter(x=>x!==tmp);
    if(tc) db.customers=db.customers.filter(x=>x!==tc);
    if(tv) db.vehicles=db.vehicles.filter(x=>x!==tv);
  }
  if(!page) return;
  document.querySelectorAll('.inv-preview-overlay').forEach(n=>n.remove());
  const box=document.createElement('div'); box.className='ask-overlay inv-preview-overlay';
  box.innerHTML=`<div class="ask-box" role="dialog" style="width:min(900px,98vw);height:94vh;display:flex;flex-direction:column;padding:10px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin:0 0 8px"><h3 style="margin:0">${ar?'معاينة (غير محفوظة)':'Vorschau (nicht gespeichert)'}</h3>
    <button type="button" class="btn primary" id="ivpClose">${ar?'رجوع للفاتورة':'Zurück zur Rechnung'}</button></div>
    <iframe title="Vorschau" style="flex:1;width:100%;border:0;background:#fff"></iframe></div>`;
  document.body.appendChild(box);
  fitPreview(box.querySelector('iframe')).srcdoc=page;
  box.querySelector('#ivpClose').onclick=()=>box.remove();
  box.addEventListener('click',e=>{ if(e.target===box) box.remove(); });
}
window.showInvoiceDraftPreview=showInvoiceDraftPreview;
// ---- Estimates (Kostenvoranschlag): the invoice editor and the invoice sheet under another name ----
function nextEstimateNumber(){
  const year=(typeof todayISO==='function'?todayISO():String(new Date().getFullYear())).slice(0,4), head='KV-'+year+'-';   // the year in Germany (review A3, B25)
  const used=companyRows('estimates').map(x=>String(x.number||'')).filter(n=>n.startsWith(head)).map(n=>parseInt(n.slice(head.length),10)||0);
  return head+String(Math.max(0,...used)+1).padStart(4,'0');
}
// An estimate from before (two amounts, no lines) opens with one line for parts and one for labour.
// The stored sums of an estimate always follow its lines, discount and tax: also after two devices' changes were put
// together (review A4, D02). Old estimates without lines keep their two sums.
function estimateRecalc(x){
  if(!x || !Array.isArray(x.lines) || !x.lines.length || typeof computeInvoiceTotals!=='function') return x;
  const t=computeInvoiceTotals(x.lines, Number(x.discount||0), undefined, true);
  x.parts=t.teile; x.labor=t.leist; x.net=t.net; x.total=t.total;
  return x;
}
window.estimateRecalc=estimateRecalc;
function estimateLines(x){
  if(Array.isArray(x.lines) && x.lines.length) return x.lines.map(l=>Object.assign({},l));
  const tax=Number(x.tax==null?19:x.tax), out=[];
  if(Number(x.parts)) out.push({sku:'',name:'Ersatzteile',qty:1,price:Number(x.parts),tax,kind:'parts'});
  if(Number(x.labor)) out.push({sku:'',name:laborText(),qty:1,price:Number(x.labor),tax,kind:'labor'});
  return out;
}
// The sheet of an estimate: built by the invoice printer from a copy that never stays among the invoices.
function estimateMarkup(eid){
  const x=companyRows('estimates').find(e=>e.id===eid);
  if(!x) return '';
  const tmp=Object.assign({},x,{id:'estimate-'+x.id,estimate:true,calc:2,lines:estimateLines(x),paid:false,payment:'open'});
  db.invoices.push(tmp);
  try{ return printDocMarkup('invoices', tmp.id); }
  finally{ db.invoices=db.invoices.filter(i=>i!==tmp); }
}
function previewEstimate(eid){
  const ar=db.settings.uiLang==='ar';
  let page='';
  try{ page=estimateMarkup(eid); }catch(e){ console.error(e); toast(String(e&&e.message||e)); }
  if(!page) return;
  document.querySelectorAll('.inv-preview-overlay').forEach(n=>n.remove());
  const box=document.createElement('div'); box.className='ask-overlay inv-preview-overlay';
  box.innerHTML=`<div class="ask-box" role="dialog" style="width:min(900px,98vw);height:94vh;display:flex;flex-direction:column;padding:10px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 8px"><h3 style="margin:0">${ar?'عرض سعر':'Kostenvoranschlag'}</h3>
    <span><button type="button" class="btn primary" id="evpPrint">🖨️ ${t('print')}</button> <button type="button" class="btn" id="evpClose">${ar?'إغلاق':'Schließen'}</button></span></div>
    <iframe title="Kostenvoranschlag" style="flex:1;width:100%;border:0;background:#fff"></iframe></div>`;
  document.body.appendChild(box);
  const frame=fitPreview(box.querySelector('iframe'));
  frame.srcdoc=page;
  box.querySelector('#evpPrint').onclick=()=>{ try{ frame.contentWindow.focus(); frame.contentWindow.print(); }catch(e){ toast(String(e&&e.message||e)); } };
  box.querySelector('#evpClose').onclick=()=>box.remove();
  box.addEventListener('click',e=>{ if(e.target===box) box.remove(); });
}
function editEstimate(eid){
  const x=companyRows('estimates').find(e=>e.id===eid);
  if(!x || !canEdit()) return;
  if(window.WP&&WP.Fenster&&WP.Fenster.again('estimate:'+x.id)) return;
  window.__estOpen={id:x.id, doc:JSON.parse(JSON.stringify(x))};   // what it was when it was opened, for the save (review A4, D01)
  invoiceDesigner('estimate', x.customerId||'', Object.assign({},x,{lines:estimateLines(x)}), x.vehicleId||'');
}
// The customer agreed: the same lines open as a new invoice. The estimate stays as it is.
function estimateToInvoice(eid){
  const x=companyRows('estimates').find(e=>e.id===eid);
  if(!x || !canEdit()) return;
  session.page='invoices'; render();
  setTimeout(()=>invoiceDesigner('invoice', x.customerId||'', null, x.vehicleId||'', {lines:estimateLines(x), discount:Number(x.discount||0), tax:Number(x.tax==null?19:x.tax)}),80);
}
function deleteEstimate(eid){
  const x=companyRows('estimates').find(e=>e.id===eid), ar=db.settings.uiLang==='ar';
  if(!x || !canEdit()) return;
  askConfirm(ar?'حذف عرض السعر؟':'Kostenvoranschlag löschen?', [x.number||'', vehicleName(x.vehicleId), money(x.total)].filter(Boolean), ()=>{
    db.estimates=db.estimates.filter(e=>e!==x); audit('estimate.delete',x.number||money(x.total)); save(); render();
  });
}
Object.assign(window,{nextEstimateNumber,estimateLines,estimateMarkup,previewEstimate,editEstimate,estimateToInvoice,deleteEstimate});
function previewInvoice(iid){
  try{
    modal(t('showDesign')||t('preview')||'Preview',
      `${relatedDocsBar(iid)}<div id="prevHost" class="prev-full"></div>
       <div class="toolbar prev-actions">
         <button type="button" class="btn primary" id="printNow">${t('print')}</button>
         <button type="button" class="btn" id="pdfNow">${t('pdf')}</button>
         <button type="button" class="btn" id="dlNow">${t('download')||'Download'}</button>
         <button type="button" class="btn" id="xmlNow" title="Strukturierte E-Rechnung (EN 16931) für Geschäftskunden">EN 16931 (CII XML)</button>
         <button type="button" class="btn" id="xrNow">XRechnung (CII XML)</button>
         <button type="button" class="btn" id="zfNow" title="Rechnungs-PDF mit eingebetteter E-Rechnung (EN 16931)">ZUGFeRD (PDF)</button>
         <small>Lokale Prüfung · nicht durch KoSIT validiert</small>
         <button type="button" class="btn" id="mailNow">${t('email')}</button>
       </div>`, null);
    const box=document.querySelector('#modalRoot .modal');
    if(box) box.classList.add('full');
    let page='';
    try{ page=printDocMarkup('invoices', iid); }
    catch(e){
      console.error(e);
      const inv=(db.invoices||[]).find(x=>x.id===iid);
      page='<pre style="padding:16px;white-space:pre-wrap">'+(inv?esc(JSON.stringify({number:inv.number,total:inv.total,lines:inv.lines},null,2)):String(e))+'</pre>';
    }
    const host=$('#prevHost');
    if(host){
      const fr=document.createElement('iframe');
      fr.setAttribute('title','Rechnung');
      fr.style.cssText='width:100%;height:100%;border:0;background:#fff';
      fitPreview(fr);
      fr.srcdoc=page||'<p>Keine Vorschau</p>';
      host.appendChild(fr);
    }
    // The document buttons sit in one row with "Cancel" under the invoice, not over it (owner 06.12.2026).
    const acts=document.querySelector('#modalRoot .prev-actions'), cancel=$('#mcancel');
    if(acts && cancel && cancel.parentElement){ [...acts.children].forEach(c=>cancel.parentElement.insertBefore(c,cancel)); cancel.parentElement.classList.add('prev-foot'); acts.remove(); }
    const b=$('#printNow'); if(b) b.onclick=()=>{ try{ exportPrint('invoices', iid); }catch(e){ toast(String(e.message||e)); } };
    const p=$('#pdfNow'); if(p) p.onclick=()=>{ try{ exportPDF('invoices', iid); }catch(e){ toast(String(e.message||e)); } };
    const d=$('#dlNow'); if(d) d.onclick=()=>downloadInvoiceFile(iid);
    const xr=$('#xrNow');
    if(xr) xr.onclick=()=>downloadEInvoice(iid,{profile:'xrechnung'});
    const xb=$('#xmlNow'); if(xb) xb.onclick=()=>{ if(typeof downloadEInvoice==='function') downloadEInvoice(iid); };
    const zf=$('#zfNow'); if(zf) zf.onclick=()=>{ if(typeof exportInvoiceZugferd==='function') exportInvoiceZugferd(iid); };
    const m=$('#mailNow'); if(m) m.onclick=()=>{ try{ exportEmail('invoices', iid); }catch(e){ toast(String(e.message||e)); } };
  }catch(e){
    console.error(e);
    toast((e&&e.message)||t('invMissing'));
  }
}
window.previewInvoice=previewInvoice;
window.invoiceDesigner=invoiceDesigner;
