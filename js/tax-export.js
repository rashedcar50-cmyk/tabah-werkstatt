// Read-only package builder. The app supplies the browser prompts and file reader.
(function(W){
  const WP=W.WP, T=WP.TaxBook;
  const deviceWarning='Nur Daten dieses Geräts – kein Serverexport. Vollständigkeit nicht prüfbar.';
  const disclaimer='Kein zertifizierter DSFinV-K-Export. Arbeitsunterlagen für die Steuerberatung.';
  const keys={
    workshop_profiles:['company_id'], invoices:['id'], invoice_payments:['id'], purchases:['id'], expenses:['id'],
    cash_registers:['register_id','valid_from'], cash_operations:['register_id','seq'],
    cash_entries:['register_id','seq'], cash_closings:['register_id','number'],
    fiscal_transactions:['operation_id','position'], issued_invoice_xml:['invoice_number']
  };
  const key=(...v)=>JSON.stringify(v);
  function grouped(rows,field){
    const map=new Map();
    for(const row of rows){
      if(!map.has(row[field])) map.set(row[field],[]);
      map.get(row[field]).push(row);
    }
    return map;
  }

  // Stable composite ordering and exact counts also detect a server page cap below 1000.
  // Never downgrade to local data after a failed page, denied read or partial installation.
  async function pages(ctx,table,ids){
    const rows=[], seen=new Set();
    let expected;
    while(true){
      ctx.guard();
      let q=ctx.sb.from(table).select('*',{count:'exact'});
      q=ids?q.in('operation_id',ids):q.eq('company_id',ctx.cid);
      for(const field of keys[table]) q=q.order(field,{ascending:true});
      const {data,error,count}=await q.range(rows.length,rows.length+999);
      if(!rows.length && table==='invoice_payments' && ['42P01','PGRST205'].includes(error?.code)) return null;
      const fail=()=>{throw Error(table+' nicht vollständig lesbar. Bitte erneut versuchen.');};
      if(error || !Array.isArray(data) || !Number.isSafeInteger(count)) fail();
      expected ??= count;
      if(expected!==count || rows.length+data.length>expected) fail();
      for(const r of data){
        if(ids?!ids.includes(r.operation_id):r.company_id!==ctx.cid) fail();
        const id=key(...keys[table].map(k=>r[k]));
        if(seen.has(id)) fail();
        seen.add(id);
        rows.push(r);
      }
      if(rows.length===expected) return rows;
      if(!data.length) fail();
    }
  }

  async function readServer(ctx){
    if(!ctx.sb) return null;
    const invoice_payments=await pages(ctx,'invoice_payments');
    if(invoice_payments===null) return null;
    const raw={invoice_payments,fiscal_transactions:[]};
    for(const table of Object.keys(keys)) if(!(table in raw)) raw[table]=await pages(ctx,table);
    // fiscal_transactions has no company_id. Restrict its FK to already scoped operations.
    const ids=raw.cash_operations.filter(o=>T.inPeriod(o.business_date,ctx.period)).map(o=>o.id);
    for(let i=0;i<ids.length;i+=40){
      const batch=await pages(ctx,'fiscal_transactions',ids.slice(i,i+40));
      for(const row of batch) raw.fiscal_transactions.push(row);
    }
    return raw;
  }

  const issued=x=>!['draft','void'].includes(x.lifecycle);
  function fromServer(ctx,raw,problems){
    const {period:p,cid,totals}=ctx;
    const profile=raw.workshop_profiles[0]?.profile;
    if(!profile) problems.push('Werkstattprofil auf dem Server fehlt.');
    const w=profile||{};
    const workshop={brand:w.workshopBrand,name:w.workshopName,address:w.workshopAddress,taxId:w.workshopTaxId,
      steuerNr:w.workshopSteuerNr,taxLegalForm:w.taxLegalForm,taxVaPeriod:w.taxVaPeriod,taxMethod:w.taxMethod};
    const movements=grouped(raw.invoice_payments.filter(x=>x.payment_date<=p.to),'invoice_id');
    const allInvoices=raw.invoices.map(r=>{
      const m=r.metadata||{};
      const payments=(movements.get(r.id)||[]).map(v=>({id:v.id,atIssue:v.idempotency_key==='issue',amount:v.amount,date:v.payment_date,method:v.method}));
      return {...m,id:r.id,number:r.invoice_number,date:r.issue_date,tax:m.taxPercent,lines:m.lines||[],
        status:m.lifecycleStatus,total:r.total_amount,net:r.subtotal,vat:r.tax_amount,payments,paid:r.status==='paid'};
    });
    const purchases=raw.purchases.map(r=>({...r,date:r.purchase_date,original:r.original_invoice}));
    const expenses=raw.expenses.map(r=>({...r,date:r.expense_date,original:r.original_invoice,note:r.notes||r.description,
      supplier_name:r.metadata?.supplier_name,receipt_url:r.metadata?.receipt_url,taxRate:r.metadata?.taxRate,cashPending:r.metadata?.cashPending||null,cashOperation:r.metadata?.cashOperation||''}));
    const entries=raw.cash_entries.map(e=>({...e,registerId:e.register_id,invoiceNumber:e.invoice_number}));
    const sales=T.salesRows(allInvoices,p,totals,x=>x.snapshot?.customer?.companyName||x.snapshot?.customer?.name||'');
    const byId=new Map(allInvoices.map(x=>[x.id,x]));
    for(const row of sales){
      const x=byId.get(row.id);
      if([['net',x.net],['vat',x.vat],['total',x.total]].some(([k,v])=>v==null || T.r2(v)!==row[k])){
        problems.push('Rechnungsbeträge oder Steuersätze prüfen: '+x.number);
        for(const k of ['net','vat','total']) if(x[k]!=null) row[k]=Number(x[k]);
      }
    }
    const d={workshop,period:p,companyId:cid,createdAt:new Date().toISOString(),allInvoices,sales,cashEnabled:true,
      purchases:T.purchaseRows(purchases,p),expenses:T.expenseRows(expenses,p),cash:T.cashRows({entries},p),
      documents:{purchases,expenses}};
    d.summary=T.summary(sales,d.purchases,d.expenses,d.cash);
    d.elster=T.elster(d.summary);
    d.checks=T.checks(d);
    return d;
  }

  // Server extracts deliberately avoid printDocMarkup's local invoice/customer lookups.
  function invoiceExtract(x){
    const escape=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const label='Rechnungsdaten · '+escape(x.number);
    const seller=x.snapshot?.company||{}, customer=x.snapshot?.customer||{};
    const party=p=>[p.companyName,p.name,p.address||p.street,p.zip,p.city,p.country].filter(Boolean).map(escape).join(' · ');
    const rows=x.lines.map(l=>'<tr>'+[l.sku||l.number,l.name||l.desc,l.qty,l.price,l.tax??x.tax]
      .map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>').join('');
    return '<!doctype html><html lang="de"><meta charset="utf-8"><title>'+label+'</title>'+
      '<style>body{font:16px sans-serif;max-width:60em;margin:2em auto}table{width:100%;text-align:left}td,th{padding:.5em;border-bottom:1px solid #ccc}</style>'+
      '<h1>'+label+'</h1><p>Serverauszug · kein Rechnungsoriginal</p>'+
      '<p>Aussteller: '+party(seller)+'</p><p>Empfänger: '+party(customer)+'</p>'+
      '<p>Rechnungsdatum: '+escape(x.date)+' · Leistungsdatum: '+escape(x.serviceDate)+'</p>'+
      '<table><tr><th>Artikelnr.</th><th>Position</th><th>Menge</th><th>Preis</th><th>USt %</th></tr>'+rows+'</table>'+
      '<p>Rabatt: '+escape(x.discount)+' · Netto: '+escape(x.net)+' · USt: '+escape(x.vat)+
      ' · <strong>Brutto: '+escape(x.total)+' EUR</strong></p></html>';
  }
  async function outgoing(ctx,d,raw,docs,files,report){
    const xml=new Map((raw?.issued_invoice_xml||[]).map(x=>[x.invoice_number,x]));
    const all=new Set(d.allInvoices.filter(issued).map(x=>x.number));
    if(raw && ctx.knownInvoices){
      for(const doc of ctx.knownInvoices()){
        if(!issued(doc) || !doc.number || !T.inPeriod(doc.date,d.period)) continue;
        if(!all.has(doc.number)) report.problems.push('Ausgestellte Rechnung fehlt auf dem Server: '+doc.number);
        if(doc.sha256 && xml.get(doc.number)?.sha256!==doc.sha256)
          report.problems.push('Bekannte XML fehlt auf dem Server oder weicht ab: '+doc.number);
      }
    }
    for(const row of xml.values()){
      if(!all.has(row.invoice_number) && T.inPeriod(row.created_at,d.period)){
        report.problems.push('Rechnung zu XML fehlt: '+row.invoice_number);
        docs.push({number:row.invoice_number,id:'ohne-Rechnung',orphan:true});
      }
    }
    for(const [i,x] of docs.entries()){
      const name='Ausgangsrechnungen/', base=(i+1)+'_'+T.safeName(x.number||x.id).slice(0,100);
      if(!x.orphan){
        try{
          const data=raw?invoiceExtract(x):ctx.localPrint(x.id);
          if(!data) throw Error();
          files.push({name:name+base+'.html',data});
        }catch{ report.problems.push('Rechnungsansicht fehlt: '+x.number); }
      }
      const copy=raw?xml.get(x.number):x.issuedXml;
      if(!copy){
        report.noXml.push(x.number||x.id);
        continue;
      }
      if(!copy.xml || !copy.sha256 || await ctx.hash(copy.xml)!==copy.sha256){
        report.problems.push('XML fehlt oder SHA-256 falsch: '+x.number);
        continue;
      }
      const path=name+'E-Rechnung/'+base+'.xml';
      files.push({name:path,data:copy.xml});
      report.hashes.push([path,copy.sha256]);
    }
  }

  function scoped(ref,cid){
    return typeof ref==='string' && ref.startsWith('storage:'+cid+'/') && !/(^|\/)\.{1,2}(\/|$)|[%\\?#]/.test(ref);
  }
  async function addReceipts(ctx,d,files,report){
    const used={};
    for(const [table,folder] of [['purchases','Eingangsrechnungen/Belege/'],['expenses','Ausgaben/Belege/']]){
      for(const row of d.documents[table]){
        if(!T.inPeriod(row.date,d.period)) continue;
        const label=table+' '+row.id, original=row.original;
        if(original){
          ctx.guard();
          try{
            if(!scoped(original.ref,ctx.cid)) throw Error();
            const file=await ctx.receipt(original.ref);
            const bytes=new Uint8Array(await file.arrayBuffer());
            if(!bytes.length || await ctx.hash(bytes)!==original.sha256) throw Error();
            const path=folder+'Original_'+T.safeName(row.id)+'_'+original.sha256+(original.type==='application/pdf'?'.pdf':'.xml');
            files.push({name:path,data:bytes});
            report.hashes.push([path,original.sha256]);
          }catch{ report.problems.push('Original fehlt oder SHA-256 falsch: '+label); }
        }
        const ref=row.receipt_url;
        if(!ref || ref===original?.ref) continue;
        ctx.guard();
        try{
          if(ref.startsWith('storage:') && !scoped(ref,ctx.cid)) throw Error();
          const blob=await ctx.receipt(ref);
          const data=new Uint8Array(await blob.arrayBuffer());
          if(!data.length) throw Error();
          files.push({name:folder+T.receiptName({date:row.date,supplier:row.supplier||row.supplier_name,
            number:row.invoice_number||row.receipt_number},blob.type,used),data});
        }catch{ report.problems.push('Beleg fehlt: '+label); }
      }
    }
  }

  function periodData(raw,d,docs,report){
    const p=d.period, problems=report.problems;
    const inside=x=>T.inPeriod(x.business_date,p);
    const ops=raw.cash_operations.filter(inside), entries=raw.cash_entries.filter(inside);
    const closings=raw.cash_closings.filter(inside), payments=raw.invoice_payments.filter(x=>T.inPeriod(x.payment_date,p));
    const invoices=new Map(d.allInvoices.filter(issued).map(x=>[x.id,x]));
    const opMap=new Map(ops.map(o=>[o.id,o]));
    const fiscal=grouped(raw.fiscal_transactions,'operation_id');
    const linked=new Map(entries.map(e=>[e.operation_id,e]));
    const paid=new Map(payments.filter(v=>v.operation_id).map(v=>[v.operation_id,v]));
    const histories=grouped(raw.cash_registers,'register_id'), registers=new Set();
    for(const r of raw.cash_registers){
      if(T.businessDay(r.valid_from)<=p.to && (!r.valid_to || T.businessDay(r.valid_to)>=p.from)) registers.add(r);
    }
    function registerAt(x,at){
      const time=Date.parse(at);
      const versions=(histories.get(x.register_id)||[]).filter(r=>Date.parse(r.valid_from)<=time &&
        (!r.valid_to || time<Date.parse(r.valid_to)));
      if(versions.length!==1 || (x.register_version && Date.parse(x.register_version)!==Date.parse(versions[0].valid_from))){
        problems.push('Kassenversion fehlt oder uneindeutig: '+x.register_id+' / '+(x.seq??x.number));
        return;
      }
      registers.add(versions[0]);
    }
    // Include the predecessor history for the gap check only. Never assume each month starts at 1.
    const sequence=new Map();
    for(const row of [...raw.cash_operations,...raw.cash_entries]){
      if(!row.business_date){ problems.push('Geschäftstag fehlt: '+row.register_id+' / '+row.seq); continue; }
      if(row.business_date>p.to) continue;
      if(!sequence.has(row.register_id)) sequence.set(row.register_id,new Set());
      sequence.get(row.register_id).add(row.seq);
    }
    for(const [register,numbers] of sequence){
      let next=1;
      for(const seq of [...numbers].sort((a,b)=>a-b)){
        if(seq!==next) problems.push('Nummernlücke '+register+' / '+next+'–'+(seq-1));
        next=seq+1;
      }
    }
    for(const o of ops){
      const label=o.register_id+' / '+o.seq;
      registerAt(o,o.created_at);
      if(o.state==='aborted'){
        report.aborted.push(label+' · '+(o.abort_reason||''));
        if(!o.abort_reason?.trim()) problems.push('Abbruchgrund fehlt: '+label);
      }else if(o.state==='reserved') report.reserved.push(label);
      else if(o.state!=='finished' || !linked.has(o.id)) problems.push('Kassenbuchung fehlt: '+label);
      if(o.invoice_id!=null){
        if(!invoices.has(o.invoice_id)) problems.push('Rechnung fehlt: '+label);
        const pay=paid.get(o.id);
        if(o.state==='finished' && (!pay || pay.invoice_id!==o.invoice_id || Number(pay.amount)!==Number(o.amount)))
          problems.push('Barzahlung fehlt oder weicht ab: '+label);
      }
    }
    for(const e of entries){
      const label=e.register_id+' / '+e.seq, o=opMap.get(e.operation_id);
      registerAt(e,e.at);
      if(!o || o.state!=='finished' || e.seq!==o.seq || e.register_id!==o.register_id ||
          e.business_date!==o.business_date || Number(e.amount)!==Number(o.amount) || e.type!==o.kind)
        problems.push('Kassenvorgang fehlt oder weicht ab: '+label);
      const txs=fiscal.get(e.operation_id)||[];
      const expected=e.receipt?.transactions;
      if(!txs.length || (Array.isArray(expected) && expected.length!==txs.length) ||
        txs.some((t,i)=>t.position!==i+1 || t.state!=='finished' || !t.signature || !t.serial || !t.counter ||
          !t.tx_number || !t.started_at || !t.finished_at || !t.provider || !t.process_type ||
          (expected && expected[i]?.signature!==t.signature)))
        problems.push('TSE-Nachweis fehlt oder weicht ab: '+label);
    }
    for(const v of payments){
      if(!invoices.has(v.invoice_id)) problems.push('Rechnung zu Zahlung fehlt: '+v.id);
      if(v.method==='cash' && (!v.operation_id || !linked.has(v.operation_id))) problems.push('Kassenbezug fehlt: Zahlung '+v.id);
    }
    for(const c of closings){
      registerAt(c,c.at);
      if(!sequence.get(c.register_id)?.has(c.to_seq)) problems.push('Abschluss ohne letzte Buchung: '+c.register_id+' / '+c.to_seq);
      if(c.counted==null || c.difference==null) problems.push('Zählbestand oder Differenz fehlt: '+c.register_id+' / '+c.number);
    }
    const ids=new Set(docs.map(x=>x.id));
    return {
      invoices:raw.invoices.filter(x=>ids.has(x.id)),invoice_payments:payments,
      cash_operations:ops,cash_entries:entries,cash_closings:closings,cash_registers:[...registers],
      fiscal_transactions:raw.fiscal_transactions,
      purchases:raw.purchases.filter(x=>T.inPeriod(x.purchase_date,p)),
      expenses:raw.expenses.filter(x=>T.inPeriod(x.expense_date,p))
    };
  }

  // GV_TYP decision table. No inference from free text or company form. The withdrawal
  // category must be explicitly supplied for this export (especially for a UG/GmbH).
  const GV={
    issueCredit:'Forderungsentstehung', // invoice issued on account
    settleCredit:'Forderungsaufloesung', // subsequent cash collection of that receivable
    sale:'Umsatz', refund:'Umsatz', // only an identified sale or its reversal
    deposit:'Einzahlung', withdrawal:'Auszahlung', transfer:'Geldtransit',
    difference:'DifferenzSollIst'
  };
  function dsfinvk(ctx,d,period,files,report){
    const open=report.open, tables={};
    function table(name,columns){
      const rows=[];
      tables[name]={columns:columns.split(' '),rows};
      return (...values)=>rows.push(values);
    }
    const transaction=table('transactions','BON_ID KASSE_ID BON_NR BUSINESS_DATE BON_TYP QUELLART GV_TYP BRUTTO DSFINVK_VERSION STATUS ABBRUCHGRUND Z_NR');
    const line=table('lines','BON_ID POS_ZEILE GV_TYP ARTIKELTEXT MENGE NETTO');
    const vat=table('transactions_vat','BON_ID UST_SATZ NETTO UST');
    const lineVat=table('lines_vat','BON_ID POS_ZEILE UST_SATZ NETTO UST');
    const payment=table('datapayment','BON_ID ZAHLART_TYP BETRAG ZAHLUNG_ID DATUM');
    const reference=table('references','BON_ID REF_TYP REF_ID');
    const tse=table('transactions_tse','BON_ID TSE_ID TSE_SERIAL TSE_TANR TSE_TA_START TSE_TA_ENDE TSE_TA_VORGANGSART TSE_TA_SIGZ TSE_TA_SIG TSE_TA_VORGANGSDATEN');
    const register=table('cashregister','KASSE_ID KASSE_SERIENNR KASSE_NAME STANDORT GUELTIG_AB GUELTIG_BIS');
    const location=table('location','KASSE_ID STANDORT GUELTIG_AB GUELTIG_BIS STRASSE PLZ ORT');
    const closing=table('cashpointclosing','KASSE_ID Z_NR BUSINESS_DATE Z_ERSTELLUNG VON BIS SOLL IST DIFFERENZ GV_TYP');
    const invoices=new Map(d.allInvoices.filter(issued).map(x=>[x.id,x]));
    const byReg=grouped(period.cash_closings,'register_id');
    const money=n=>n==null?'':T.de(n);
    const credit=x=>!x.stornoOf && !x.stornoOfNumber && Number(x.total)>0 &&
      (['bank','open'].includes(x.payment) || x.payments.some(p=>p.method==='cash' && p.date>x.date)) &&
      !x.payments.some(p=>p.atIssue || (p.method==='card' && p.date===x.date));
    const gvByOp=new Map();
    for(const r of period.cash_registers){
      register(r.register_id,r.serial,r.name,r.location,r.valid_from,r.valid_to);
      location(r.register_id,r.location,r.valid_from,r.valid_to,'','','');
    }
    if(period.cash_registers.length) open.push('location: strukturierte Anschrift je Standort fehlt.');
    for(const c of period.cash_closings){
      closing(c.register_id,c.number,c.business_date,c.at,c.from_seq,c.to_seq,money(c.report?.expected),
        money(c.counted),money(c.difference),Number(c.difference)?GV.difference:'');
    }
    for(const o of period.cash_operations){
      const inv=invoices.get(o.invoice_id), label=o.register_id+' / '+o.seq;
      const z=(byReg.get(o.register_id)||[]).find(c=>o.seq>=c.from_seq && o.seq<=c.to_seq);
      let gv='';
      if(o.state==='finished'){
        if(o.kind==='withdrawal'){
          ctx.guard();
          const answer=ctx.category?.(label+' · '+money(o.amount)+' EUR',GV.withdrawal);
          if([GV.withdrawal,GV.transfer].includes(answer)) gv=answer;
          else report.problems.push('Auszahlung: ausdrückliche Kategorie fehlt · '+label);
        }else if(o.kind==='deposit' && o.idempotency_key?.startsWith('teiltool:')){
          // A separate shop issued the receivable. Its accounting treatment isn't established by this register.
          open.push('Teiltool24 · Steuerberatung: Forderungsaufloesung und Zuordnung zum selben Steuerpflichtigen prüfen · '+label);
        }else if(o.kind==='deposit'){
          ctx.guard();
          const answer=ctx.category?.(label+' · '+money(o.amount)+' EUR',GV.deposit);
          gv=answer===GV.transfer?GV.transfer:GV.deposit;
        }
        else if(o.kind==='sale' && inv){
          if(inv.date<o.business_date || credit(inv)) gv=GV.settleCredit;
          else if(inv.date===o.business_date && inv.payment==='cash') gv=GV.sale;
        }else if(o.kind==='refund' && o.reverses){
          gv=gvByOp.get(key(o.register_id,o.reverses))||'';
        }
        if(!gv) open.push('GV_TYP offen: '+label);
        if(!z) open.push('Z_NR fehlt: '+label);
        gvByOp.set(key(o.register_id,o.seq),gv);
      }
      transaction(o.id,o.register_id,o.seq,o.business_date,'',o.kind,gv,o.state==='finished'?money(o.amount):'',
        o.dsfinvk_version||'2.4',o.state,o.abort_reason,z?.number);
      if(o.invoice_id!=null) reference(o.id,'Rechnung',inv?.number||o.invoice_number);
      if(o.reverses) reference(o.id,'Gegenbuchung',o.register_id+' / '+o.reverses);
      if(o.state==='finished' && !o.invoice_id) payment(o.id,'Bar',money(o.amount),'',o.business_date);
    }
    for(const t of period.fiscal_transactions){
      tse(t.operation_id,'',t.serial,t.tx_number,t.started_at,t.finished_at,t.process_type,t.counter,t.signature,t.payload?.processData);
      if(!t.payload?.processData) open.push('TSE-Vorgangsdaten fehlen: '+t.operation_id+' / '+t.position);
    }
    for(const v of period.invoice_payments){
      const inv=invoices.get(v.invoice_id);
      const id=v.operation_id||('RE-'+v.invoice_id);
      payment(id,({cash:'Bar',card:'Unbar',bank:'Unbar'})[v.method]||'',money(v.amount),v.id,v.payment_date);
      if(!v.operation_id) reference(id,'Rechnung',inv?.number);
    }
    for(const row of period.invoices){
      const x=invoices.get(row.id);
      if(!x || !T.inPeriod(x.date,d.period)) continue;
      const id='RE-'+x.id, gv=credit(x)?GV.issueCredit:'';
      // Invoice rows carry the VAT breakdown once. Linked settlement rows never repeat it.
      transaction(id,'',x.number,x.date,'','Rechnung',gv,money(x.total),'','','','');
      if(!gv) open.push('Rechnung ohne eindeutigen GV_TYP: '+x.number);
      if(!x.lines.length){ open.push('Rechnungspositionen fehlen: '+x.number); continue; }
      const totals=ctx.totals(x.lines,x.discount,x.tax,Number(x.calc)>=2 || x.lifecycle==='draft' || !x.number);
      if(totals.total!==Number(x.total)){ open.push('USt-Aufteilung ungeklärt: '+x.number); continue; }
      for(const r of totals.taxRows) vat(id,r.rate,money(r.basis),money(r.tax));
      const rates=grouped(totals.lineRows,'rate');
      totals.lineRows.forEach((v,i)=>{
        const source=x.lines[i], rate=totals.taxRows.find(t=>t.rate===v.rate);
        const exact=rates.get(v.rate).length===1 && !rate.allowance;
        line(id,i+1,gv,source.name||source.desc,source.qty,money(v.net));
        lineVat(id,i+1,v.rate,money(v.net),exact?money(rate.tax):'');
        if(!exact) open.push('Positionssteuer/Rabattverteilung offen: '+x.number+' / '+(i+1));
      });
    }
    open.push('DSFinV-K: BON_TYP und TSE_ID offen. QUELLART und TSE_SERIAL aus Quelldaten. Amtliche Feldcodes, Prüfindex, Kassenbezug von Rechnungen und TSE-Zertifikate prüfen. Rechnungs- und Zahlungsebene getrennt auswerten.');
    const index=['<?xml version="1.0" encoding="UTF-8"?>','<Index><Comment>'+disclaimer+'</Comment>'];
    for(const [name,{columns,rows}] of Object.entries(tables)){
      files.push({name:'DSFinV-K/'+name+'.csv',data:T.csv(columns,rows)});
      index.push('<Table><URL>'+name+'.csv</URL><Name>'+name+'</Name><Rows>'+rows.length+'</Rows></Table>');
    }
    files.push({name:'DSFinV-K/index.xml',data:index.concat('</Index>').join('\n')});
  }

  async function prepare(ctx){
    ctx.guard();
    const raw=await readServer(ctx);
    ctx.guard();
    const report={problems:[],open:[],noXml:[],hashes:[],aborted:[],reserved:[]};
    const d=raw?fromServer(ctx,raw,report.problems):ctx.local();
    const source=raw?'Server · Werkstatt '+ctx.cid:deviceWarning;
    if(!raw) report.problems.push(deviceWarning);
    const issuedInPeriod=new Set((raw?.issued_invoice_xml||[]).filter(x=>T.inPeriod(x.created_at,d.period)).map(x=>x.invoice_number));
    const docs=d.allInvoices.filter(x=>issued(x) && (T.inPeriod(x.date,d.period) ||
      T.inPeriod(x.serviceDate,d.period) || issuedInPeriod.has(x.number)));
    for(const x of d.allInvoices.filter(issued)){
      if(!T.businessDay(x.date)) report.problems.push('Rechnungsdatum fehlt: '+(x.number||x.id));
    }
    for(const table of ['purchases','expenses']){
      for(const row of d.documents[table]){
        if(row.original && !T.businessDay(row.date)) report.problems.push('Original ohne Datum: '+table+' '+row.id);
      }
    }
    for(const check of d.checks){
      if(['gaps','dups','nonum'].includes(check.code)) report.problems.push(check.text);
    }
    if(raw) report.notes=['Umsatz nach Leistungsdatum, Belege auch nach Rechnungs- oder XML-Ausstellungsdatum. Zahlungsstatus zum Periodenende. Server-JSON enthält den aktuellen Belegstand.'];
    const files=T.packageFiles(d);
    files[0].data+='\r\n'+source+'\r\n'+disclaimer+'\r\nSiehe MANIFEST/problems.txt\r\n';
    if(raw){
      const data=periodData(raw,d,docs,report);
      for(const [name,rows] of Object.entries(data)) files.push({name:'Server/'+name+'.json',data:JSON.stringify(rows,null,2)});
      dsfinvk(ctx,d,data,files,report);
    }
    await outgoing(ctx,d,raw,docs,files,report);
    await addReceipts(ctx,d,files,report);
    ctx.guard();
    const messages=[...report.problems,...report.noXml.map(n=>'Keine E-Rechnung ausgestellt (kein archiviertes XML): '+n)];
    if(messages.length && await ctx.approve(messages)!==true) return null;
    ctx.guard();
    const section=(name,rows)=>[name,...(rows.length?rows:['—']),''];
    const manifest=[source,disclaimer,d.period.from+' – '+d.period.to+' · Europe/Berlin',
      messages.length?'Unvollständigkeit ausdrücklich bestätigt':'Keine Prüffehler festgestellt',
      ...(report.notes||[]),...section('Probleme',report.problems),...section('Keine E-Rechnung ausgestellt (kein archiviertes XML)',report.noXml),
      ...section('Abgebrochene Nummern',report.aborted),...section('Reservierte Nummern',report.reserved),
      ...section('Offen',report.open),...section('SHA-256',report.hashes.map(([path,h])=>h+'  '+path)),
      ...section('Dateien',files.map(f=>f.name))];
    files.push({name:'MANIFEST/problems.txt',data:manifest.join('\r\n')});
    return {d,files,report};
  }
  WP.TaxExport={prepare};
})(window);
