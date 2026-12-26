/* Invoice lifecycle (added 2026-11-24).
 *
 * An issued invoice is never overwritten. A change is only possible as a
 * cancellation document of its own (Stornorechnung, own number series
 * "ST-") that mirrors the original's amounts with negative quantities and
 * refers to it; the original stays in the list and in the archive.
 *
 * The data of customer, vehicle and workshop that the invoice was issued
 * with is frozen into the invoice (snapshot), so a later edit of the
 * customer card does not change an invoice that already left the house.
 *
 * Everything in the first half is pure (no DOM, no globals) so that it can
 * be tested in Node. The second half is the glue to the app.
 */
(function(W){
  var WP = W.WP = W.WP || {};

  function round2(n){ return Math.round(Number(n||0)*100)/100; }
  function neg(n){ var v=round2(-Number(n||0)); return v===0 ? 0 : v; }

  function isStornoDoc(inv){ return !!inv && (inv.type==='Stornorechnung' || !!inv.stornoOf || !!inv.stornoOfNumber); }
  function isCancelled(inv){ return !!inv && inv.status==='storno'; }
  // Every invoice that carries a number has been issued. (A draft state
  // without a number comes with server-side numbering.)
  function isIssued(inv){ return !!inv && !!inv.number && inv.lifecycle!=='draft'; }
  function canCancel(inv){ return isIssued(inv) && !isStornoDoc(inv) && !isCancelled(inv); }

  var CUSTOMER_KEYS=['id','kdNr','name','companyName','address','street','zip','city','country','email','phone','vatId'];
  var VEHICLE_KEYS=['id','plate','vin','make','model','year','firstRegistration','kba','hsn','tsn','km','nextHu'];
  function pick(src, keys){ var o={}; if(!src) return o; keys.forEach(function(k){ if(src[k]!==undefined && src[k]!==null && src[k]!=='') o[k]=src[k]; }); return o; }

  // The invoice date is a calendar date, independent of the viewing device's time zone.
  function dueDateIso(issueDate, days){
    var d=new Date(String(issueDate||'').slice(0,10)+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+Number(days||0));
    return isNaN(d.getTime()) ? '' : d.toISOString().slice(0,10);
  }

  // Copy of the parties as they were when the invoice was issued.
  function buildSnapshot(customer, vehicle, company, nowIso, issueDate){
    var frozenAt=nowIso || new Date().toISOString();
    var seller=company ? JSON.parse(JSON.stringify(company)) : {};
    seller.paymentDays=Number(seller.paymentDays||0);
    return {
      frozenAt: frozenAt,
      dueDate: dueDateIso(issueDate||frozenAt, seller.paymentDays),
      customer: pick(customer, CUSTOMER_KEYS),
      vehicle: pick(vehicle, VEHICLE_KEYS),
      company: seller
    };
  }

  // The cancellation document for one issued invoice. It mirrors the
  // ORIGINAL's stored lines and amounts (never today's prices or tax
  // rates) with the sign reversed.
  function buildStornoDoc(inv, number, nowIso, newId){
    if(!canCancel(inv)) return null;
    var lines=(inv.lines||[]).map(function(l){
      var c={}; for(var k in l) c[k]=l[k];
      // The quantity is mirrored exactly, not rounded to cents: 0,125 l stays 0,125 l (review 14.12.2026, M16).
      c.qty = (function(q){ return q===0 ? 0 : -q; })(Number(l.qty===undefined||l.qty===''?1:l.qty));
      return c;
    });
    return {
      id: newId, companyId: inv.companyId,
      type: 'Stornorechnung', number: number,
      stornoOf: inv.id, stornoOfNumber: inv.number, stornoOfDate: inv.date||'',
      vehicleId: inv.vehicleId||'', customerId: inv.customerId||'', km: inv.km||'',
      repairId: inv.repairId||'', auftrag: inv.auftrag||'',
      lines: lines, tax: inv.tax, calc: inv.calc, discount: neg(inv.discount),
      parts: neg(inv.parts), labor: neg(inv.labor), net: neg(inv.net), total: neg(inv.total),
      // Nothing is owed on a cancellation document. Whether money that was
      // already received is paid back is a separate matter.
      payment: inv.payment||'', paid: true,
      date: nowIso, serviceDate: inv.serviceDate||inv.date||'',
      snapshot: inv.snapshot ? JSON.parse(JSON.stringify(inv.snapshot)) : undefined,
      updatedAt: nowIso
    };
  }

  // What has to change on the original when it is cancelled.
  function cancelMarks(stornoDoc, nowIso){
    return { status:'storno', stornoAt: nowIso, stornoBy: stornoDoc.number, stornoById: stornoDoc.id };
  }

  // Correction = cancellation document + a NEW invoice with its own number
  // (owner, 29.11.2026). The three documents stay linked both ways, so that
  // opening any of them shows the others.
  function isReplacementFor(template){ return !!template && isIssued(template) && isCancelled(template) && !isStornoDoc(template) && !template.replacedById && !template.replacedBy; }
  function replacementLinks(orig){ return { replaces: orig.id, replacesNumber: orig.number, replacesDate: orig.date||'' }; }
  function replacedMarks(newInv){ return { replacedBy: newInv.number, replacedById: newInv.id }; }
  // All documents that belong to one invoice: the first original, each
  // cancellation document and each replacement, oldest first.
  function relatedDocs(invoices, inv){
    if(!inv) return [];
    var all=(invoices||[]).filter(x=>x && (!inv.companyId || !x.companyId || x.companyId===inv.companyId));
    var byId=new Map(), byNumber=new Map(), parents=new Map(), children=new Map();
    all.forEach(function(x){
      if(x.id) byId.set(x.id,x);
      if(x.number && x.companyId===inv.companyId && x.companyId) byNumber.set(x.number,x);
    });
    function link(parent,child,field){
      if(!parent || !child || parent===child || parents.has(child)) return;
      if(parent.companyId && child.companyId && parent.companyId!==child.companyId) return;
      parents.set(child,parent);
      if(!children.has(parent)) children.set(parent,[]);
      children.get(parent).push({child,field});
    }
    // Resolve both local directions before considering workshop-scoped numbers.
    all.forEach(function(x){
      link(byId.get(x.stornoOf),x,'stornoOfNumber');
      link(byId.get(x.replaces),x,'replacesNumber');
    });
    all.forEach(function(x){
      link(x,byId.get(x.stornoById),'stornoOfNumber');
      link(x,byId.get(x.replacedById),'replacesNumber');
    });
    all.forEach(function(x){
      if(!x.companyId || x.companyId!==inv.companyId) return;
      link(byNumber.get(x.stornoOfNumber),x,'stornoOfNumber');
      link(byNumber.get(x.replacesNumber),x,'replacesNumber');
      link(x,byNumber.get(x.stornoBy),'stornoOfNumber');
      link(x,byNumber.get(x.replacedBy),'replacesNumber');
    });
    var root=byId.get(inv.id)||inv, seen=new Set(), out=[];
    while(parents.has(root) && !seen.has(root)){
      seen.add(root); root=parents.get(root);
    }
    seen.clear();
    (function walk(x,view){
      if(seen.has(x)) return;
      seen.add(x); out.push(view);
      (children.get(x)||[]).forEach(function({child,field}){
        // Supply missing role information to the preview without mutating stored invoices.
        walk(child, child[field] ? child : Object.assign({},child,{[field]:x.number}));
      });
    })(root,root);
    return out;
  }
  function docRole(x){ return isStornoDoc(x) ? 'storno' : (x.replaces || x.replacesNumber ? 'replacement' : 'invoice'); }

  var META_KEYS=['tyreSet','stornoAt','stornoBy','stornoById','stornoOf','stornoOfNumber','stornoOfDate','serviceDate','km','auftrag','replaces','replacesNumber','replacesDate','replacedBy','replacedById','stornoRequest','lifecycle','draftAt','voidReason','voidAt','source','calc'];
  // Fields that travel in the cloud row's metadata, so a second device
  // sees the same lifecycle state.
  function toMeta(inv){
    var m={};
    if(inv.status) m.lifecycleStatus=inv.status;
    META_KEYS.forEach(function(k){ if(inv[k]) m[k]=inv[k]; });
    if(inv.snapshot) m.snapshot=inv.snapshot;
    return m;
  }
  function fromMeta(meta){
    var o={}; meta=meta||{};
    if(meta.lifecycleStatus) o.status=meta.lifecycleStatus;
    META_KEYS.forEach(function(k){ if(meta[k]) o[k]=meta[k]; });
    if(meta.snapshot) o.snapshot=meta.snapshot;
    return o;
  }

  /* ---- repair order -> invoice ---- */

  // A job line may be plain text, or "Text|hours|amount" (amount = price of
  // the whole job). Returns {name, hours, price} with price per hour.
  function parseJob(job, hourlyRate){
    var s=String(job==null?'':job).trim(); if(!s) return null;
    var p=s.split('|').map(function(x){ return x.trim(); });
    if(p.length>=3 && p[0]){
      var h=Number(String(p[1]).replace(',','.')), amount=Number(String(p[2]).replace(',','.'));
      if(h>0 && amount>=0) return {name:p[0], hours:h, price:round2(amount/h), priced:true};
    }
    return {name:s, hours:0, price:Number(hourlyRate||0), priced:false};
  }
  function formatJob(job){
    var j=parseJob(job, 0); if(!j) return '';
    if(!j.priced) return j.name;
    var de=function(n){ return Number(n).toFixed(2).replace('.',','); };
    return j.name+' · '+String(j.hours).replace('.',',')+' Std. · '+de(j.hours*j.price)+' €';
  }
  // Invoice lines for a repair order: the parts issued to it, the priced
  // jobs one by one, and the remaining hours as one labour line that names
  // the unpriced jobs.
  function repairToLines(r, hourlyRate){
    r=r||{}; var rate=Number(hourlyRate||0), lines=[];
    (r.parts||[]).forEach(function(p){
      if(!p || !(p.name||p.sku)) return;
      lines.push({sku:String(p.sku||''), name:String(p.name||''), qty:Number(p.qty||1)||1, price:Number(p.price||0), tax:19, kind:'parts'});
    });
    var plain=[], pricedHours=0;
    (r.jobs||[]).forEach(function(job){
      var j=parseJob(job, rate); if(!j) return;
      if(j.priced){ pricedHours+=j.hours; lines.push({sku:'', name:j.name, qty:j.hours, price:j.price, tax:19, kind:'labor'}); }
      else plain.push(j.name);
    });
    var rest=round2(Number(r.hours||0)-pricedHours);
    if(rest>0 || (plain.length && !pricedHours)){
      var name=plain.length ? plain.join('; ') : (String(r.description||r.complaint||'').trim() || 'Arbeitswert');
      lines.push({sku:'', name:name.slice(0,240), qty:rest>0?rest:1, price:rate, tax:19, kind:'labor'});
    }
    return lines;
  }
  // The invoice that currently bills a repair order: issued, not cancelled,
  // not itself a cancellation document.
  function activeInvoiceForRepair(invoices, repairId){
    if(!repairId) return null;
    return (invoices||[]).find(function(x){ return x && x.repairId===repairId && isIssued(x) && !isCancelled(x) && !isStornoDoc(x); }) || null;
  }
  var NO_INVOICE_REASONS=['warranty','goodwill','collective','later'];
  // Handed over, not billed, and not settled by warranty or goodwill, nor in an earlier program (js/maxi-datei.js).
  function needsBilling(r, invoices){
    if(!r || r.status!=='delivered') return false;
    if(activeInvoiceForRepair(invoices, r.id)) return false;
    return !(r.noInvoiceReason==='warranty' || r.noInvoiceReason==='goodwill' || r.noInvoiceReason==='earlier');
  }

  WP.InvoiceLifecycle={ parseJob:parseJob, formatJob:formatJob, repairToLines:repairToLines, activeInvoiceForRepair:activeInvoiceForRepair,
    needsBilling:needsBilling, NO_INVOICE_REASONS:NO_INVOICE_REASONS, isStornoDoc:isStornoDoc, isCancelled:isCancelled, isIssued:isIssued, canCancel:canCancel,
    dueDateIso:dueDateIso, buildSnapshot:buildSnapshot, isReplacementFor:isReplacementFor, replacementLinks:replacementLinks, replacedMarks:replacedMarks, relatedDocs:relatedDocs, docRole:docRole, buildStornoDoc:buildStornoDoc, cancelMarks:cancelMarks, toMeta:toMeta, fromMeta:fromMeta };

  /* ---------------- glue to the app (browser only) ---------------- */

  // Own number series for cancellation documents: ST-<company>-<year>-0001.
  W.nextStornoNumber=function(){
    if(W.supabaseClient) return "";
    var y=new Date().getFullYear();
    var w=workshop();
    w.stornoSeq=Number(w.stornoSeq||0)+1;
    save();
    var prefix=typeof invoicePrefix==='function'?invoicePrefix():((typeof session!=='undefined'&&session&&session.company&&session.company.id)||'ST').toString().slice(0,4).toUpperCase();
    return 'ST-'+prefix+'-'+y+'-'+String(w.stornoSeq).padStart(4,'0');
  };

  // Freeze the parties into a freshly issued invoice (no-op if present).
  W.freezeInvoiceParties=function(inv){
    if(!inv || inv.snapshot) return inv;
    var veh=(typeof vehicleOf==='function' && vehicleOf(inv.vehicleId)) || null;
    var cust=(db.customers||[]).find(function(c){ return c.id===inv.customerId; }) || (veh && (db.customers||[]).find(function(c){ return c.id===veh.customerId; })) || null;
    var company=(typeof workshopInfo==='function') ? workshopInfo() : {};
    inv.snapshot=buildSnapshot(cust, veh, company, new Date().toISOString(), inv.date);
    return inv;
  };

  // The state of the cancellation in progress is kept per original (request id), so a repeated click, a lost
  // answer or a reopened app repeats the SAME request and never creates a second document.
  var busy={};

  // Applies a cancellation document to the books of this device (only after it is safe).
  function applyStorno(inv, doc, now){
    db.invoices.push(doc);
    var marks=cancelMarks(doc, now);
    for(var k in marks) inv[k]=marks[k];
    if(WP.Engine && WP.Engine.touch) WP.Engine.touch(inv);
    db.journal=db.journal||[];
    db.journal.push({id:id('j'),companyId:inv.companyId,date:todayISO(),account:t('sales'),debit:Math.abs(Number(inv.total||0)),credit:0,note:doc.number+' → '+inv.number});
    audit('invoice.storno', inv.number+' → '+doc.number);
    if(typeof archiveBeleg==='function') archiveBeleg(doc);
    save();
  }

  // Cancels one issued invoice. Resolves with {doc} on success or {error} with one of:
  //   NOT_POSSIBLE (cannot be cancelled / already cancelled), BUSY, OFFLINE (nothing was changed), ALREADY (another
  //   device cancelled it), DENIED.
  // With a connection the server does it in one transaction (number, document and mark on the original); the
  // result is shown only after the server confirmed it. Only standalone installations may use the local ST counter.
  W.stornoInvoice=async function(iid){
    var inv=(db.invoices||[]).find(function(x){ return x.id===iid; });
    if(!canCancel(inv)) return {error:'NOT_POSSIBLE'};
    if((db.invoices||[]).find(function(x){ return x.stornoOf===inv.id; })) return {error:'NOT_POSSIBLE'};
    if(busy[iid]) return {error:'BUSY'};
    busy[iid]=true;
    try{
      var now=new Date().toISOString(), N=WP.Numbers, sb=W.supabaseClient, year=new Date().getFullYear();
      var prefix=typeof invoicePrefix==='function'?invoicePrefix():'ST';
      if(!inv.stornoRequest){ inv.stornoRequest=N?N.uuid():id('r'); save(); }          // persisted BEFORE the call: a retry repeats it
      var draft=buildStornoDoc(inv, '', now, id('i'));
      if(!draft) return {error:'NOT_POSSIBLE'};
      if(sb && inv.cloudId && N){
        var meta=Object.assign({type:'Stornorechnung', lines:draft.lines, taxPercent:(draft.tax===undefined||draft.tax===null||draft.tax==='')?19:Number(draft.tax), payment:draft.payment||''}, toMeta(draft));
        var r=await N.cancelOnServer(sb, {company:inv.companyId, original:inv.cloudId, request:inv.stornoRequest, year:year, prefix:prefix, doc:meta});
        if(r.ok){
          draft.number=r.number; draft.cloudId=r.id; draft.numberSource='server'; draft.date=r.at||now; draft.updatedAt=r.at||now;
          applyStorno(inv, draft, r.at||now);
          return {doc:draft};
        }
        if(r.code==='ALREADY') return {error:'ALREADY'};
        if(r.code==='DENIED') return {error:'DENIED'};
      }
      if(sb) return {error:'OFFLINE'};
      draft.number=W.nextStornoNumber(); draft.numberSource='local';
      applyStorno(inv, draft, now);
      if(typeof upsertInvoiceCloud==='function'){
        try{ upsertInvoiceCloud(inv); }catch(e){}
        try{ upsertInvoiceCloud(draft); }catch(e){}
      }
      return {doc:draft};
    } finally { delete busy[iid]; }
  };
})(typeof window!=='undefined' ? window : this);
