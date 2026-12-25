// Expense categories as a tax advisor books them (owner 03.12.2026: expenses, purchase invoices and miscellaneous).
const EXPENSE_CATS=['Miete / Pacht','Strom, Wasser, Heizung','Versicherungen','Werkzeug & Geräte','Werkstattbedarf','Fahrzeugkosten','Telefon / Internet','Büro & Software','Werbung','Gebühren & Beiträge','Steuerberatung','Bewirtung','Entsorgung','Löhne / Fremdleistung','Sonstiges'];
function expenses(){
 const rows=companyRows('expenses').slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
 const sum=k=>rows.reduce((a,x)=>a+expenseAmounts(x)[k],0);
 const ar=db.settings.uiLang==='ar', T=(de,a)=>ar?a:de;
$('#content').innerHTML=head(t('expensesTitle'),`<button class="btn primary" id="scanExpense">📷 ${t('scanBill')}</button> <button class="btn primary" id="add">${t('newExpense')}</button>`)+
 `<div class="grid" style="margin-bottom:14px">
   <div class="card"><div class="muted">${T('Netto','الصافي')}</div><div class="metric">${money(sum('net'))}</div></div>
   <div class="card"><div class="muted">${T('Vorsteuer','ضريبة المشتريات')}</div><div class="metric">${money(sum('tax'))}</div></div>
   <div class="card"><div class="muted">${T('Brutto','الإجمالي')}</div><div class="metric">${money(sum('total'))}</div></div>
 </div>`+
 table([t('date'),T('Empfänger','المستلم'),t('statement'),t('category'),T('Netto','الصافي'),T('USt','الضريبة'),T('Brutto','الإجمالي'),t('action')],rows.map(x=>{ const a=expenseAmounts(x); return [esc(x.date),esc(x.supplier_name||'—'),(x.cashPending?'⚠ '+T('Kasse offen','الصندوق معلّق')+' · ':'')+esc(x.note)+(x.receipt_number?' · '+esc(x.receipt_number):'')+originalButton(x,'expenses')+(x.receipt_url?` <button class="btn small" data-rc="${esc(x.receipt_url)}" onclick="viewReceipt(this.dataset.rc)">📄</button>`:''),esc(x.category),money(a.net),(x.taxRate===undefined&&!a.tax)?'<span class="badge warn">?</span>':money(a.tax),money(a.total),
   canEditBooks()?`<button class="btn small" onclick="editExpense('${x.id}')">${t('edit')}</button> <button class="btn small bad" onclick="deleteExpense('${x.id}')">${t('deleteBtn')}</button>`:'']; }),'expenses');
 $('#add').onclick=()=>expenseModal();
$('#scanExpense').onclick=scanExpenseDocument;
}
// "1.234,50", "1234,5" and "1234.50" all mean the same amount.
// Booked: signed by the till when it was a cash expense, checked, not discarded. Tax book, reports and Maxi use this one rule.
function expenseBooked(x){ return !!x && !x.cashPending && !x.original?.review && !x.original?.void; }
window.expenseBooked=expenseBooked;
function parseAmount(v){ v=String(v==null?'':v).trim(); if(/[^\d.,\s€-]/.test(v)) return 0;   /* "12x34" is not an amount (review 14.12.2026, H05) */ v=v.replace(/[^\d.,-]/g,''); if(v.includes(',')) v=v.replace(/\./g,'').replace(',','.'); return Math.round((Number(v)||0)*100)/100; }
// <expense-cash>
// A cash expense paid out of the till is booked once as a withdrawal in the signed cash book. After that the
// amount, the payment method and the date are fixed. An old cash expense that is only being relabelled is left alone.
// cashState: 'off' (no cash book in use), 'on' (cash book ready), 'down' (cash book is set up but not available now).
function expenseCashPlan(old,next,cashState,today){
  const same=Math.abs(Number(old.total_amount)-Number(next.total_amount))<0.005;
  if(old.cashOperation) return next.payment_method==='cash' && same && next.date===old.date?{}:{error:'booked'};
  // Saved before signing and not finished: only the same booking may be completed, on any day.
  if(old.cashPending) return next.payment_method==='cash' && same?(cashState==='on'?{book:true}:{error:'down'}):{error:'pending'};
  if(next.payment_method!=='cash' || cashState==='off') return {};
  if(old.id && old.payment_method==='cash' && same) return {};
  if(cashState==='down') return {error:'down'};
  return next.date===today?{book:true}:{error:'date'};
}
// 'off' only when nothing says a cash register is in use: not ready, not switched on, no provider set up, no book.
function expenseCashState(status,settings,book){
  if(status && status.enabled) return 'on';
  if(status && status.known===false) return 'down';   // the server has not answered yet: unknown is never "no cash register"
  const unused=!status || !status.reason || status.reason==='cash_off' || status.reason==='NOT_CONFIGURED';
  const used=(settings && settings.cashMode==='tse') || !!(book && (book.registerId || book.server || (book.entries||[]).length));
  return unused && !used?'off':'down';
}
// </expense-cash>
// What the server knows about the withdrawal of a draft: none, reserved, finished, aborted, or unknown (not reachable).
async function expenseCashServerState(company,key){
  try{
    const r=await window.supabaseClient.from('cash_operations').select('id,state,business_date,kind,amount').eq('company_id',company).eq('idempotency_key',key);
    if(r.error || !Array.isArray(r.data)) return {state:'unknown'};
    return r.data.length?{state:r.data[0].state,id:r.data[0].id,businessDate:r.data[0].business_date,kind:r.data[0].kind,amount:Number(r.data[0].amount)}:{state:'none'};
  }catch(e){ return {state:'unknown'}; }
}
// A draft whose withdrawal is not settled is deleted only when the server says that nothing was booked:
// the operation does not exist or was aborted. Reserved or finished: reconcile or save again first.
async function deletePendingExpense(x){
  const ar=db.settings.uiLang==='ar', T=(de,a)=>ar?a:de, sb=window.supabaseClient;
  const key=(x.cashPending&&x.cashPending.key)||('expense:'+x.id);
  const state=(await expenseCashServerState(x.companyId,key)).state;
  if(state==='unknown') return toast(T('Server nicht erreichbar. Offene Barausgabe erst löschen, wenn die Kassenbuchung geklärt ist.','الخادم غير متاح. لا تُحذف النفقة المعلّقة قبل حسم قيد الصندوق.'));
  if(state==='reserved') return toast(T('Die Kassenbuchung ist noch offen. Zuerst im Kassenbuch abgleichen.','قيد الصندوق ما زال مفتوحاً. طابقه أولاً في دفتر الصندوق.'));
  if(state==='finished') return toast(T('Die Entnahme ist in der Kasse gebucht. Ausgabe erneut speichern, nicht löschen.','السحب مسجل في الصندوق. أعد حفظ النفقة ولا تحذفها.'));
  askConfirm(t('deleteBtn')+': '+(x.note||''), money(expenseAmounts(x).total), ()=>{
    if(session?.company?.id!==x.companyId || !canEditBooks()) return;
    expenseJournalOut(x);
    deleteExpenseCloud(x);
    audit('expense.delete',(x.date||'')+' '+(x.note||'')+' '+expenseAmounts(x).total+' (Kassenbuchung '+state+')'); save(); render(); toast(t('deleted'));
  });
}
// A deleted expense leaves the journal with a reversing entry; the first entry stays (review 14.12.2026, B06).
// A draft that never reached the journal (noJournal) has nothing to reverse.
function expenseJournalOut(x){
  const total=Math.round(Number(expenseAmounts(x).total||0)*100)/100;
  if(x.noJournal || !total) return;
  db.journal.push({id:id('j'),companyId:x.companyId,date:todayISO(),account:t('expenses'),debit:0,credit:total,note:'Gelöscht: '+(x.note||'')});
}
function editExpense(xid){ const x=db.expenses.find(e=>e.id===xid); if(x) expenseModal(x); }
function deleteExpense(xid){
  const x=companyRows('expenses').find(e=>e.id===xid); if(!x || !canEditBooks()) return;
  if(x.original) return toast(db.settings.uiLang==='ar'?'المصروف له مستند أصلي ولا يُحذف. استخدم الإلغاء مع سبب مؤرخ.':'Mit Originalbeleg: kann nicht gelöscht werden. Bitte mit datiertem Grund stornieren.');
  if(x.cashPending) return deletePendingExpense(x);
  if(x.cashOperation) return toast(db.settings.uiLang==='ar'?'هذه النفقة مسجلة في الصندوق ولا تُحذف. أنشئ قيد تصحيح في الصندوق.':'In der Kasse gebucht: kann nicht gelöscht werden. Bitte in der Kasse korrigieren.');
  askConfirm(t('deleteBtn')+': '+(x.note||''), money(expenseAmounts(x).total), ()=>{
    if(session?.company?.id!==x.companyId || !canEditBooks()) return;
    expenseJournalOut(x);
    deleteExpenseCloud(x);
    audit('expense.delete',(x.date||'')+' '+(x.note||'')+' '+expenseAmounts(x).total); save(); render(); toast(t('deleted'));
  });
}
window.editExpense=editExpense; window.deleteExpense=deleteExpense;
// One expense with everything the bookkeeping needs: date, who was paid, receipt number, text, category,
// gross amount with VAT rate (net and VAT are calculated) and how it was paid.
function expenseModal(existing, keepId){
  if(existing&&existing.id&&WP.Fenster&&WP.Fenster.again('expense:'+existing.id)) return;
  const x=existing||{}, ar=db.settings.uiLang==='ar', T=(de,a)=>ar?a:de;
  const newId=existing?existing.id:(keepId||id('x'));   // the same id on every save attempt: a retry never books a second withdrawal
  const rate=x.taxRate===undefined?19:Number(x.taxRate), tot=existing?expenseAmounts(x).total:'';
  const cats=EXPENSE_CATS.includes(x.category||'')||!x.category?EXPENSE_CATS:[x.category].concat(EXPENSE_CATS);
  modal(existing?t('edit'):t('newExpense'),`<div class="form-grid">
    <div class="field"><label>${t('date')}</label><input id="xDate" class="latnum" lang="de" inputmode="numeric" value="${esc(x.date||todayISO())}" placeholder="2026-09-01"></div>
    <div class="field"><label>${T('Empfänger / Lieferant','المستلم / المورّد')}</label><input id="xSupp" value="${esc(x.supplier_name||'')}"></div>
    <div class="field"><label>${T('Belegnummer','رقم الإيصال')}</label><input id="xNo" dir="ltr" value="${esc(x.receipt_number||'')}"></div>
    <div class="field"><label>${t('category')}</label><select id="xCat">${cats.map(c=>`<option ${c===(x.category||'Sonstiges')?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
    <div class="field span2"><label>${t('statement')}</label><input id="xNote" value="${esc(x.note||'')}"></div>
    <div class="field"><label>${T('Betrag brutto','المبلغ الإجمالي')}</label><input id="xTotal" class="latnum" inputmode="decimal" lang="de" value="${esc(String(tot).replace('.',','))}"></div>
    <div class="field"><label>${T('Umsatzsteuer','ضريبة القيمة المضافة')}</label><select id="xRate"><option value="19" ${rate===19?'selected':''}>19 %</option><option value="7" ${rate===7?'selected':''}>7 %</option><option value="0" ${rate===0?'selected':''}>0 % / ${T('keine','بدون')}</option></select></div>
    <div class="field"><label>${T('Zahlungsart','طريقة الدفع')}</label><select id="xPay">${(existing&&!x.payment_method?[['',T('— bitte wählen —','— اختر —')]]:[]).concat([['bank',T('Überweisung / Lastschrift','تحويل بنكي')],['card',T('Karte','بطاقة')],['cash',T('Bar','نقداً')]]).map(o=>`<option value="${o[0]}" ${(x.payment_method||(existing?'':'bank'))===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></div>
    <div class="field"><label>${T('Netto / Vorsteuer','الصافي / الضريبة')}</label><div class="hint" id="xSplit" style="padding-top:10px">—</div></div>
    ${x.receipt_url?`<div class="field span2"><button type="button" class="btn small" data-rc="${esc(x.receipt_url)}" onclick="viewReceipt(this.dataset.rc)">📄 ${T('Beleg ansehen','عرض الإيصال')}</button></div>`:''}
    ${x.original?originalButton(x,'expenses'):originalField()}
    ${receiptField('xRc')}
  </div>`,async ()=>{
    const total=parseAmount($('#xTotal').value);
    const note=$('#xNote').value.trim()||$('#xSupp').value.trim();
    if(!note) return toast(t('needName'));
    if(!(total>0)) return toast(t('needQtyPrice'));
    if(!$('#xPay').value) return toast(T('Bitte die Zahlungsart wählen.','اختر طريقة الدفع.'));
    const sp=splitGross(total, Number($('#xRate').value));
    const o=Object.assign({}, x, {id:x.id||newId, companyId:x.companyId||session.company.id, date:$('#xDate').value.trim()||todayISO(), note, category:$('#xCat').value,
      supplier_name:$('#xSupp').value.trim(), receipt_number:$('#xNo').value.trim(), taxRate:Number($('#xRate').value), amount:sp.total, total_amount:sp.total, net_amount:sp.net, tax_amount:sp.tax, payment_method:$('#xPay').value});
    const stored=db.expenses.find(e=>e.id===o.id);          // also a draft saved by an earlier attempt
    const before=stored||x, isNew=!stored;
    // Stored by an earlier attempt that ended before the journal entry (receipt upload or cash booking failed):
    // the entry is written now, once (review 14.12.2026, H03).
    const unbooked=isNew || !!before.noJournal;
    const put=()=>{ const i=db.expenses.findIndex(e=>e.id===o.id); if(i>=0) db.expenses[i]=o; else db.expenses.push(o); };
    if($('#xPay').value==='cash' && window.cashStatus && window.cashStatus().known===false && WP.Fiscal && WP.Fiscal.observe){ try{ await WP.Fiscal.observe(true); }catch(e){} }
    const cashState=expenseCashState(window.cashStatus&&window.cashStatus(),db.settings,window.cashBook&&window.cashBook());
    const plan=expenseCashPlan(before,o,cashState,todayISO());
    if(plan.error==='booked') return toast(T('Diese Barausgabe ist in der Kasse gebucht. Betrag, Zahlungsart und Datum sind gesperrt.','هذه النفقة النقدية مسجلة في الصندوق، ومبلغها وطريقة دفعها وتاريخها مقفلة.'));
    if(plan.error==='pending') return toast(T('Die Kassenbuchung dieser Barausgabe ist noch offen. Erst mit gleichem Betrag als Bar speichern.','تسجيل هذه النفقة في الصندوق لم يكتمل. احفظها أولاً نقداً بالمبلغ نفسه.'));
    if(plan.error==='down') return toast(T('Die Kasse ist eingerichtet, aber gerade nicht verfügbar. Barausgabe jetzt nicht speichern: erst die Kasse verbinden.','الصندوق مُعدّ لكنه غير متاح الآن. لا تُحفظ النفقة النقدية قبل ربط الصندوق.'));
    if(plan.error==='date') return toast(T('Barausgaben aus der Kasse nur mit dem heutigen Datum buchen.','تُسجَّل النفقات النقدية من الصندوق بتاريخ اليوم فقط.'));
    if(plan.book){
      const book=window.cashBook&&window.cashBook();
      if(!roleCan('cashbook') || !book || book.companyId!==o.companyId) return toast(T('Kasse nicht verfügbar. Barausgabe nicht gebucht.','الصندوق غير متاح. لم تُسجَّل النفقة النقدية.'));
      const btn=$('#msave'); if(btn) btn.disabled=true;
      // The expense is stored on the device before anything is signed. If the app closes in between, the draft
      // keeps its id and booking text, and saving it again completes the same withdrawal instead of a second one.
      o.cashPending=before.cashPending||{note:'Barausgabe: '+note,key:'expense:'+o.id+':'+Date.now()};   // the key travels with the draft: a restored copy has another id
      if(unbooked) o.noJournal=true;
      put(); save();
      try{
        const entry=await WP.Cash.record(book,{type:'withdrawal',amount:o.total_amount,at:new Date().toISOString(),user:session.user.name,
          note:o.cashPending.note,idempotencyKey:o.cashPending.key||('expense:'+o.id),requireServer:true},WP.CashTse);
        if(!entry.operationId) throw Error('Kassenbuchung ohne Server-Beleg');
        o.cashOperation=entry.operationId;
        o.date=entry.businessDate||o.date;
        delete o.cashPending;
      }catch(e){
        if(btn) btn.disabled=false;
        // Only the server decides what happened. A missing local reservation proves nothing: the withdrawal may
        // have been signed and only the saving afterwards failed.
        const key=o.cashPending.key||('expense:'+o.id);
        const known=await expenseCashServerState(o.companyId,key);
        if(known.state==='finished' && known.id && !(known.kind==='withdrawal' && Math.abs(known.amount+Number(o.total_amount))<0.005)){
          render();
          return toast(T('Die gebuchte Entnahme passt nicht zu dieser Ausgabe (Betrag oder Art). Im Kassenbuch prüfen.','السحب المسجل لا يطابق هذه النفقة (المبلغ أو النوع). راجع دفتر الصندوق.'));
        }
        if(known.state==='finished' && known.id){
          o.cashOperation=known.id; o.date=known.businessDate||o.date; delete o.cashPending;
        }else if(known.state==='none' || known.state==='aborted'){
          const i=db.expenses.findIndex(e=>e.id===o.id);
          // An aborted withdrawal is over: the earlier draft loses its marker, so the next attempt gets a new key.
          const back=stored&&known.state==='aborted'?Object.assign({},stored,{cashPending:null}):stored;
          if(i>=0){ if(back) db.expenses[i]=back; else db.expenses.splice(i,1); }
          if(back && back!==stored && typeof upsertExpenseCloud==='function') upsertExpenseCloud(back);
          save(); render();
          return toast(T('Kassenbuchung nicht gebucht: ','لم يُسجَّل قيد الصندوق: ')+((e&&e.message)||''));
        }else{
          if(typeof upsertExpenseCloud==='function') upsertExpenseCloud(o); render();
          return toast(T('Kassenbuchung nicht abgeschlossen: ','لم يكتمل تسجيل الصندوق: ')+((e&&e.message)||'')+T(' Die Ausgabe ist als offen gespeichert. Erneut speichern, nicht neu anlegen.',' النفقة محفوظة كمعلّقة. أعد حفظها ولا تنشئ نفقة جديدة.'));
        }
      }
    }
    await saveOriginal(o);
    if(o.original) touch(o);
    const rf=getExpReceipt&&getExpReceipt();
    if(rf){ try{ $('#msave').disabled=true; o.receipt_url=await uploadReceipt(rf,'expense'); }catch(e){ $('#msave').disabled=false; if(unbooked) o.noJournal=true; put(); save(); return toast((t('errorGeneric')||'Fehler')+': '+(e.message||'')); } }
    delete o.noJournal;
    put();
    if(unbooked){ db.journal.push({id:id('j'),companyId:session.company.id,date:o.date,account:t('expenses'),debit:sp.total,credit:0,note:o.note}); audit('expense.create',o.note); }
    else{
      // The journal is never rewritten: a changed amount gets a correcting entry (review 14.12.2026, B06).
      const was=Math.round(Number(before.total_amount!=null?before.total_amount:before.amount||0)*100), now=Math.round(Number(sp.total||0)*100), diff=(now-was)/100;
      if(diff) db.journal.push({id:id('j'),companyId:session.company.id,date:todayISO(),account:t('expenses'),debit:diff>0?diff:0,credit:diff<0?-diff:0,note:'Korrektur: '+o.note});
      audit('expense.update',o.note+' '+o.total_amount);
    }
    // The editor closes only after the device has stored the expense (review 14.12.2026, H06).
    if(await save(true)===false) return;
    if(typeof upsertExpenseCloud==='function') upsertExpenseCloud(o); closeModal(); render();
  });
  if(!existing && WP.Fenster) WP.Fenster.how('expenseModal',[null,newId]);   // reopened after a restart under the same id: a withdrawal is never booked twice
  const getExpReceipt=bindReceiptField('xRc');
  const show=()=>{ const v=parseAmount($('#xTotal').value), sp=splitGross(v, Number($('#xRate').value)); if($('#xSplit')) $('#xSplit').textContent=money(sp.net)+' / '+money(sp.tax); };
  $('#xTotal').oninput=show; $('#xRate').onchange=show; show();
  const saveOriginal=bindOriginal('expense',existing);
}
   // ready: a photo taken elsewhere (Maxi). The user still checks and saves here.
   async function scanExpenseDocument(ready){
modal(t('scanExp'),`
<div class="field">
<label>${t('pickSchein')}</label>
<input id="doc" type="file" accept="image/*,application/pdf,.pdf" class="hidden">
<div class="toolbar">
<button type="button" class="btn" id="pickExp">${t('pickFile')}</button>
${waBtn("#doc")}
<button type="button" class="btn primary" onclick="openCamera()">📷 ${t('openCam')}</button>
</div>
<div class="hint">${t('ocrHint')}</div>
<img id="expenseImg" class="ocr-preview hidden">
<div id="expenseStatus" class="hint"></div>
</div>
`,async()=>{
let f=ready instanceof Blob?ready:$('#doc').files[0];
if(!f)return toast(t('pickScheinFirst'));
try{ f=await WP.pdfToImage(f); }catch(e){ return toast(t('ocrFail')); }

try{
$('#msave').disabled=true;
$('#expenseStatus').textContent=t('readingInv2');

const imageData=await new Promise((resolve,reject)=>{
const reader=new FileReader();
reader.onload=()=>resolve(reader.result);
reader.onerror=reject;
reader.readAsDataURL(f);
});

$('#expenseImg').src=imageData;
$('#expenseImg').classList.remove('hidden');

const response=await fetch(
`${window.SUPABASE_URL}/functions/v1/expense-ocr`,
{
method:'POST',
headers:{
'Content-Type':'application/json',
'apikey':window.SUPABASE_KEY,
'Authorization':`Bearer ${window.SUPABASE_KEY}`
},
body:JSON.stringify({image:imageData,userToken:await WP.userToken()})
}
);

const ai=await response.json();

if(!response.ok){
console.error(ai);
throw new Error(ai.error||t('ocrFail'));
}

const amount=Number(
String(ai.total_amount||ai.net_amount||'0')
.replace(',','.')
.replace(/[^\d.-]/g,'')
)||0;

const scanNum=v=>Number(String(v||'0').replace(',','.').replace(/[^\d.-]/g,''))||0;
const expense={
id:id('x'),
companyId:session.company.id,
date:ai.expense_date||todayISO(),
note:ai.description||ai.supplier_name||t('expenseDefault'),
amount:amount,
category:ai.category||t('expenseDefault'),
supplier_name:ai.supplier_name||'',
net_amount:scanNum(ai.net_amount)||(amount-scanNum(ai.tax_amount)),
tax_amount:scanNum(ai.tax_amount),
total_amount:amount,
payment_method:ai.payment_method==='cash'?'':(ai.payment_method||''),   // cash is chosen by hand so it reaches the cash book
receipt_number:ai.receipt_number||'',
notes:ai.notes||''
};

try{ expense.receipt_url=await uploadReceipt(f,'expense'); }catch(e){ console.warn('receipt',e); toast((db.settings.uiLang==='ar'?'لم يُحفظ الإيصال: ':'Beleg nicht gespeichert: ')+(e.message||'')); }
db.expenses.push(expense);
// Same journal entry as a typed expense (review 14.12.2026, H04).
if(amount>0) db.journal.push({id:id('j'),companyId:session.company.id,date:expense.date,account:t('expenses'),debit:Math.round(amount*100)/100,credit:0,note:expense.note});
if(await save(true)===false) return;
if(typeof upsertExpenseCloud==='function')upsertExpenseCloud(expense);
audit('expense.create',expense.note);
closeModal();
render();
toast(t('expAdded'));

}catch(e){
console.error(e);
$('#expenseStatus').textContent=t('ocrFail');
toast(e.message||t('errorGeneric'));
$('#msave').disabled=false;
}
},t('readAdd2'));
if(ready instanceof Blob){ const img=$('#expenseImg'); if(img){ img.src=URL.createObjectURL(ready); img.onload=()=>URL.revokeObjectURL(img.src); img.classList.remove('hidden'); } }
if($('#pickExp')) $('#pickExp').onclick=()=>{ ready=null; $('#doc').click(); };
if($('#pickExpWa')) $('#pickExpWa').onclick=()=>pickWhatsApp('#doc');
}
