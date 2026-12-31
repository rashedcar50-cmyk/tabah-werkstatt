/* E-Rechnung (added 2026-11-29).
 *
 * Builds the structured electronic invoice that German law asks for between
 * businesses (EN 16931, syntax UN/CEFACT Cross Industry Invoice, profile
 * "urn:cen.eu:en16931:2017"). The XML carries exactly the amounts of the
 * printed invoice; when the two cannot be made to agree to the cent, or a
 * mandatory field is missing, NO file is produced and the reason is returned.
 *
 * Everything here is pure (no DOM, no globals) so it is tested in Node.
 * The glue to the app is at the end of the file.
 */
(function(W){
  var WP = W.WP = W.WP || {};

  function r2(n){ return Math.round((Number(n)||0)*100+Number.EPSILON)/100; }
  function amt(n){ var v=r2(n); if(v===0) v=0; return v.toFixed(2); }
  function num(n){ var s=String(Math.round((Number(n)||0)*10000)/10000); return s; }
  function x(s){ return String(s==null?'':s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').trim(); }
  function d102(d){ var m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[1]+m[2]+m[3] : ''; }

  // "Hans-Muster-Weg 12, 21493 Musterstadt" -> {street, zip, city}
  function splitAddress(a){
    var s=String(a||'').replace(/\s+/g,' ').trim(); if(!s) return {};
    var m=s.match(/^(.*?)[,;\n]?\s*(?:D-|DE-)?(\d{5})\s+(.+)$/);
    if(m) return {street:m[1].replace(/[,;]\s*$/,'').trim(), zip:m[2], city:m[3].trim()};
    return {street:s};
  }
  function party(p){
    p=p||{};
    var a=splitAddress(p.address);
    return {
      name: String(p.companyName||p.name||'').trim(),
      street: String(p.street||a.street||'').trim(),
      zip: String(p.zip||a.zip||'').trim(),
      city: String(p.city||a.city||'').trim(),
      country: String(p.country||'').trim().toUpperCase(),
      vatId: String(p.vatId||p.taxId||'').replace(/\s+/g,'').toUpperCase(),
      taxNo: String(p.steuerNr||'').trim()
    };
  }

  const EN='urn:cen.eu:en16931:2017';
  const XR=EN+'#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';
  function validIban(iban){
    if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban||'')) return false;
    const digits=(iban.slice(4)+iban.slice(0,4)).replace(/[A-Z]/g,c=>String(c.charCodeAt(0)-55));
    let remainder=0;
    for(const digit of digits) remainder=(remainder*10+Number(digit))%97;
    return remainder===1;
  }
  // Validate the CII semantic model before serialization. This exporter has no document charges.
  function validate(m){
    const rules=new Set();
    const check=(id,ok)=>{ if(!ok) rules.add('BR-'+id); };
    const present=v=>typeof v==='string' && !!v.trim();
    const money=v=>Number.isFinite(v) && Number.isSafeInteger(Math.round(v*100)) && Math.round(v*100)/100===v;
    const cents=v=>money(v)?Math.round(v*100):NaN;
    const sum=(rows,key)=>rows.reduce((n,r)=>n+cents(r[key]),0);
    const seller=m.seller||{}, buyer=m.buyer||{};
    const lines=Array.isArray(m.lines)?m.lines:[], allowances=m.allowances||[], taxes=m.taxRows||[];
    check('01',present(m.guideline));
    check('02',present(m.number));
    const iso=String(m.date||'').replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
    check('03',/^\d{4}-\d\d-\d\d$/.test(iso) && Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0,10)===iso);
    check('04',['380','381'].includes(m.type));
    check('05',m.currency==='EUR');
    check('06',present(seller.name));
    check('07',present(buyer.name));
    check('08',present(seller.street) && present(seller.zip) && present(seller.city));
    check('09',/^[A-Z]{2}$/.test(seller.country));
    check('10',present(buyer.street) && present(buyer.zip) && present(buyer.city));
    check('11',/^[A-Z]{2}$/.test(buyer.country));
    check('12',money(m.lineTotal));
    check('13',money(m.taxBasis));
    check('14',money(m.grand));
    check('15',money(m.due));
    check('16',lines.length>0);
    check('CO-10',cents(m.lineTotal)===sum(lines,'net'));
    check('CO-11',cents(m.allowanceTotal)===sum(allowances,'amount'));
    check('CO-13',cents(m.taxBasis)===cents(m.lineTotal)-cents(m.allowanceTotal));
    check('CO-14',cents(m.taxTotal)===sum(taxes,'tax'));
    check('CO-15',cents(m.grand)===cents(m.taxBasis)+cents(m.taxTotal));
    check('CO-16',cents(m.due)===cents(m.grand)-cents(m.prepaid));
    check('CO-25',m.due<=0 || present(m.dueDate) || present(m.terms));
    for(const rate of new Set([...lines,...allowances,...taxes].map(r=>r.rate))){
      const matches=r=>r.rate===rate, rows=taxes.filter(matches), category=rate>0?'S':(m.zeroCat||'Z');
      const basis=sum(lines.filter(matches),'net')-sum(allowances.filter(matches),'amount');
      check(category+'-08',rows.length===1 && rows[0].cat===category && cents(rows[0].basis)===basis);
      // A half-cent tie in legacy single-rate print totals may round in either direction.
      if(rows.length) check(category+'-09',Math.abs(cents(rows[0].tax)*100-basis*rate)<=50);
      if(rows.length && (category==='E' || category==='AE')) check(category+'-10',present(rows[0].reason));
    }
    if(m.profile==='xrechnung' || m.guideline===XR){
      check('01',m.guideline===XR);
      check('DE-1',present(m.means));
      check('DE-2',!!m.contact);
      check('DE-5',present(m.contact?.name));
      check('DE-6',present(m.contact?.phone));
      check('DE-7',present(m.contact?.email));
      check('DE-15',present(m.buyerReference));
      if(m.means==='58') check('61',validIban(m.iban));
      if(!present(m.buyerEmail)) rules.add('PEPPOL-EN16931-R010');
      if(!present(m.contact?.email)) rules.add('PEPPOL-EN16931-R020');
    }
    return [...rules];
  }

  /* inv: the stored invoice. seller: workshopInfo(). buyer: customer (snapshot).
     opts: {isLabor(line) -> bool, dueDate 'YYYY-MM-DD', printedTotal, precedingNumber, precedingDate}
     Returns {ok:true, xml, fileName, totals} or {ok:false, errors:[...]} */
  function build(inv, seller, buyer, opts){
    opts=opts||{}; inv=inv||{};
    var errors=[];
    var S=party(seller), B=party(buyer);
    var credit = inv.type==='Stornorechnung' || !!inv.stornoOf;
    var sign = credit ? -1 : 1;                       // a cancellation document is sent as a credit note with positive amounts
    var isLabor = typeof opts.isLabor==='function' ? opts.isLabor : function(l){ return l.kind==='labor'; };

    if(!inv.number) errors.push('Rechnungsnummer fehlt');
    var issue=d102(inv.date); if(!issue) errors.push('Rechnungsdatum fehlt');
    if(!S.name) errors.push('Werkstatt: Name fehlt');
    if(!S.street || !S.zip || !S.city) errors.push('Werkstatt: Anschrift unvollständig (Straße, PLZ, Ort)');
    var sVat=/^[A-Z]{2}[A-Z0-9]{2,12}$/.test(S.vatId) ? S.vatId : '';
    if(!sVat && !S.taxNo) errors.push('Werkstatt: USt-IdNr. oder Steuernummer fehlt');
    if(!B.name) errors.push('Kunde: Name fehlt');
    if(!B.street || !B.zip || !B.city) errors.push('Kunde: Anschrift unvollständig (Straße, PLZ, Ort)');

    const source=Array.isArray(inv.lines)?Array.from(inv.lines):[];
    const ZERO={Z:1,E:1,AE:1}, zeroCats=new Set(); var zeroReason='';
    const numeric=v=>['number','string'].includes(typeof v) && String(v).trim()!=='' && Number.isFinite(Number(v));
    for(const [i,l] of source.entries()){
      const rate=l?.tax??inv.tax;
      if(!l || !String(l.name||l.desc||'').trim() || !numeric(l.qty) || sign*Number(l.qty)<=0 ||
         !numeric(l.price) || !numeric(rate) || Number(rate)<0)
        errors.push('Position '+(i+1)+': Bezeichnung, Menge, Preis oder Steuersatz fehlt oder ist ungültig.');
      else if(Number(rate)===0 && !ZERO[l.vatCategory])
        errors.push('Position '+(i+1)+': 0 % erfordert eine eindeutige Steuerkategorie. Unterstützt werden ausdrücklich bestätigtes Z, E (steuerbefreit, z. B. § 19 UStG) und AE (§ 13b UStG), nicht K, G oder O.');
      else if(Number(rate)===0){ zeroCats.add(l.vatCategory); if(!zeroReason) zeroReason=String(l.vatReason||'').trim(); }
    }
    // One invoice carries one kind of 0 %: the tax summary of the printed invoice has one row per rate.
    var zeroCat=zeroCats.size===1 ? Array.from(zeroCats)[0] : 'Z';
    if(zeroCats.size>1) errors.push('Positionen mit 0 % haben verschiedene Steuerkategorien ('+Array.from(zeroCats).join(', ')+'). Je Rechnung ist nur eine zulässig.');
    if(zeroCat!=='Z'){
      zeroReason=String(opts.exemptionReason||inv.vatReason||zeroReason||'').trim();
      // BR-E-10 / BR-AE-10: the reason is mandatory. It is the sentence of the printed invoice, never a guess of the program.
      if(!zeroReason) errors.push('Befreiungsgrund fehlt (Kategorie '+zeroCat+'): der Hinweis der gedruckten Rechnung, z. B. der Verweis auf § 19 UStG.');
      // BR-AE-02: reverse charge needs the VAT number of both sides.
      if(zeroCat==='AE' && !(sVat && /^[A-Z]{2}[A-Z0-9]{2,12}$/.test(B.vatId)))
        errors.push('§ 13b UStG (Kategorie AE): USt-IdNr. der Werkstatt und des Kunden erforderlich.');
    }
    if(errors.length && source.some(l=>!l || typeof l!=='object')) return {ok:false,errors,rules:['BR-16']};
    // CII type 381 uses positive amounts. Change signs only at this serialization boundary.
    var totals=W.computeInvoiceTotals(source,inv.discount,inv.tax,W.invoiceCalcExact?W.invoiceCalcExact(inv):false);
    var lines=source.map(function(l,i){
      var qty=sign*Number(l.qty==null||l.qty===''?1:l.qty), price=Number(l.price||0);
      if(price<0) errors.push('Position '+(i+1)+': negativer Einzelpreis');
      return {id:i+1, sku:String(l.sku||l.number||''), name:String(l.name||l.desc||'Position '+(i+1)), qty:qty, price:price, rate:totals.lineRows[i].rate,
              unit:isLabor(l)?'HUR':'C62', net:sign*totals.lineRows[i].net};
    });
    if(!lines.length) errors.push('Keine Positionen');
    var lineTotal=sign*totals.lineTotal, allowanceTotal=sign*totals.allowanceTotal;
    var taxBasis=sign*totals.net, taxTotal=sign*totals.vat, grand=sign*totals.total;
    if(allowanceTotal<0) errors.push('Negativer Rabatt');
    var allowances=[];
    var taxRows=totals.taxRows.map(function(t){
      if(t.allowance) allowances.push({rate:t.rate,amount:sign*t.allowance});
      return {rate:t.rate,basis:sign*t.basis,tax:sign*t.tax,cat:t.rate>0?'S':zeroCat,reason:t.rate>0?'':zeroReason};
    });
    var printed = opts.printedTotal===undefined ? undefined : r2(sign*Number(opts.printedTotal));
    if(printed!==undefined && Math.abs(printed-grand)>0.004)
      errors.push('Summe der E-Rechnung ('+amt(grand)+') weicht von der gedruckten Rechnung ('+amt(printed)+') ab');
    if(lineTotal<0 || grand<0) errors.push('Negativer Rechnungsbetrag');

    var prepaid=credit?0:WP.Payments.balance(inv,grand).paidAmount;
    if(!Number.isFinite(prepaid) || prepaid<0 || prepaid>grand) errors.push('Zahlungen und Erstattungen prüfen');
    var due=r2(grand-prepaid);
    var iban=String((seller&&seller.iban)||'').replace(/\s+/g,'').toUpperCase();
    const xr=opts.profile==='xrechnung';
    var means = inv.payment==='cash' ? '10' : inv.payment==='card' ? '48' : (xr || iban ? '58' : '1');
    var dueDate=d102(opts.dueDate);
    var terms = credit ? ('Storno'+(opts.precedingNumber?' der Rechnung Nr. '+opts.precedingNumber:'')+'. Kein Zahlbetrag offen.') : due>0 ? (dueDate ? 'Zahlbar bis '+String(opts.dueDate).slice(0,10).split('-').reverse().join('.')+' ohne Abzug.' : 'Zahlbar sofort ohne Abzug.') : (xr?'Kein Zahlbetrag offen.':'');
    var delivery=d102(inv.serviceDate||inv.date);

    const contactName=String(seller?.contact||seller?.owner||'').trim();
    const contact=contactName?{name:contactName,phone:seller.phone,email:seller.email}:null;
    const model={profile:opts.profile,guideline:xr?XR:EN,number:inv.number,date:issue,type:credit?'381':'380',currency:'EUR',
      seller:S,buyer:B,zeroCat,lines,allowances,taxRows,lineTotal,allowanceTotal,taxBasis,taxTotal,grand,prepaid,due,means,iban,terms,dueDate,
      contact,buyerReference:opts.buyerReference||inv.buyerReference,buyerEmail:opts.buyerEmail||buyer?.email};
    const rules=validate(model);
    const hints={'BR-09':'Werkstatt: Ländercode fehlt oder ist ungültig','BR-11':'Kunde: Ländercode fehlt oder ist ungültig','BR-DE-1':'Zahlungsart','BR-DE-2':'Verkäuferkontakt','BR-DE-5':'Ansprechpartner','BR-DE-6':'Telefon',
      'BR-DE-7':'E-Mail','BR-DE-15':'Käuferreferenz (BT-10)','BR-61':'IBAN','PEPPOL-EN16931-R010':'E-Mail des Käufers'};
    if(rules.length) errors.unshift(...rules.map(id=>id+(hints[id]?' '+hints[id]:'')));
    if(errors.length) return {ok:false, errors:errors, rules};

    var o=[];
    o.push('<?xml version="1.0" encoding="UTF-8"?>');
    o.push('<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100">');
    o.push('<rsm:ExchangedDocumentContext>'+
      (xr?'<ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>':'')+
      '<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>'+model.guideline+'</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>');
    o.push('<rsm:ExchangedDocument><ram:ID>'+x(inv.number)+'</ram:ID><ram:TypeCode>'+(credit?'381':'380')+'</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">'+issue+'</udt:DateTimeString></ram:IssueDateTime>'+
      (opts.note?'<ram:IncludedNote><ram:Content>'+x(opts.note)+'</ram:Content></ram:IncludedNote>':'')+'</rsm:ExchangedDocument>');
    o.push('<rsm:SupplyChainTradeTransaction>');
    lines.forEach(function(l){
      o.push('<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>'+l.id+'</ram:LineID></ram:AssociatedDocumentLineDocument>'+
        '<ram:SpecifiedTradeProduct>'+(l.sku?'<ram:SellerAssignedID>'+x(l.sku)+'</ram:SellerAssignedID>':'')+'<ram:Name>'+x(l.name)+'</ram:Name></ram:SpecifiedTradeProduct>'+
        '<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>'+num(l.price)+'</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>'+
        '<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="'+l.unit+'">'+num(l.qty)+'</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>'+
        '<ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>'+(l.rate>0?'S':zeroCat)+'</ram:CategoryCode><ram:RateApplicablePercent>'+num(l.rate)+'</ram:RateApplicablePercent></ram:ApplicableTradeTax>'+
        '<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>'+amt(l.net)+'</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>');
    });
    function addr(p){ return '<ram:PostalTradeAddress><ram:PostcodeCode>'+x(p.zip)+'</ram:PostcodeCode><ram:LineOne>'+x(p.street)+'</ram:LineOne><ram:CityName>'+x(p.city)+'</ram:CityName><ram:CountryID>'+x(p.country)+'</ram:CountryID></ram:PostalTradeAddress>'; }
    const endpoint=email=>xr?'<ram:URIUniversalCommunication><ram:URIID schemeID="EM">'+x(email)+'</ram:URIID></ram:URIUniversalCommunication>':'';
    o.push('<ram:ApplicableHeaderTradeAgreement>'+
      (xr?'<ram:BuyerReference>'+x(model.buyerReference)+'</ram:BuyerReference>':'')+
      // BR-CO-26: a seller without a VAT number (small business with a tax number only) needs a seller identifier (BT-29):
      // the tax number it is known by. The official validator rejects the file without it.
      '<ram:SellerTradeParty>'+(!sVat && S.taxNo?'<ram:ID>'+x(S.taxNo)+'</ram:ID>':'')+'<ram:Name>'+x(S.name)+'</ram:Name>'+
        (xr?'<ram:DefinedTradeContact><ram:PersonName>'+x(contact.name)+'</ram:PersonName>'+
          '<ram:TelephoneUniversalCommunication><ram:CompleteNumber>'+x(contact.phone)+'</ram:CompleteNumber></ram:TelephoneUniversalCommunication>'+
          '<ram:EmailURIUniversalCommunication><ram:URIID>'+x(contact.email)+'</ram:URIID></ram:EmailURIUniversalCommunication></ram:DefinedTradeContact>':'')+
        addr(S)+endpoint(seller.email)+
        (sVat?'<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">'+x(sVat)+'</ram:ID></ram:SpecifiedTaxRegistration>':'')+
        (S.taxNo?'<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">'+x(S.taxNo)+'</ram:ID></ram:SpecifiedTaxRegistration>':'')+'</ram:SellerTradeParty>'+
      '<ram:BuyerTradeParty><ram:Name>'+x(B.name)+'</ram:Name>'+addr(B)+endpoint(model.buyerEmail)+
        (/^[A-Z]{2}[A-Z0-9]{2,12}$/.test(B.vatId)?'<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">'+x(B.vatId)+'</ram:ID></ram:SpecifiedTaxRegistration>':'')+'</ram:BuyerTradeParty>'+
      '</ram:ApplicableHeaderTradeAgreement>');
    o.push('<ram:ApplicableHeaderTradeDelivery>'+(delivery?'<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">'+delivery+'</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>':'')+'</ram:ApplicableHeaderTradeDelivery>');
    o.push('<ram:ApplicableHeaderTradeSettlement><ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>'+
      '<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>'+means+'</ram:TypeCode>'+
        (means==='58'?'<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>'+x(iban)+'</ram:IBANID>'+((seller&&seller.accountHolder)?'<ram:AccountName>'+x(seller.accountHolder)+'</ram:AccountName>':'')+'</ram:PayeePartyCreditorFinancialAccount>'+
          ((seller&&seller.bic)?'<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>'+x(String(seller.bic).replace(/\s+/g,''))+'</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>':''):'')+
      '</ram:SpecifiedTradeSettlementPaymentMeans>'+
      taxRows.map(function(t){ return '<ram:ApplicableTradeTax><ram:CalculatedAmount>'+amt(t.tax)+'</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>'+(t.reason?'<ram:ExemptionReason>'+x(t.reason)+'</ram:ExemptionReason>':'')+'<ram:BasisAmount>'+amt(t.basis)+'</ram:BasisAmount><ram:CategoryCode>'+t.cat+'</ram:CategoryCode><ram:RateApplicablePercent>'+num(t.rate)+'</ram:RateApplicablePercent></ram:ApplicableTradeTax>'; }).join('')+
      allowances.map(function(a){ return '<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator><ram:ActualAmount>'+amt(a.amount)+'</ram:ActualAmount><ram:Reason>Rabatt</ram:Reason><ram:CategoryTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>'+(a.rate>0?'S':zeroCat)+'</ram:CategoryCode><ram:RateApplicablePercent>'+num(a.rate)+'</ram:RateApplicablePercent></ram:CategoryTradeTax></ram:SpecifiedTradeAllowanceCharge>'; }).join('')+
      (terms?'<ram:SpecifiedTradePaymentTerms><ram:Description>'+x(terms)+'</ram:Description>'+(dueDate&&!credit&&due>0?'<ram:DueDateDateTime><udt:DateTimeString format="102">'+dueDate+'</udt:DateTimeString></ram:DueDateDateTime>':'')+'</ram:SpecifiedTradePaymentTerms>':'')+
      '<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>'+amt(lineTotal)+'</ram:LineTotalAmount>'+
        (allowanceTotal>0?'<ram:AllowanceTotalAmount>'+amt(allowanceTotal)+'</ram:AllowanceTotalAmount>':'')+
        '<ram:TaxBasisTotalAmount>'+amt(taxBasis)+'</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">'+amt(taxTotal)+'</ram:TaxTotalAmount><ram:GrandTotalAmount>'+amt(grand)+'</ram:GrandTotalAmount>'+
        (due!==grand?'<ram:TotalPrepaidAmount>'+amt(prepaid)+'</ram:TotalPrepaidAmount>':'')+
        '<ram:DuePayableAmount>'+amt(due)+'</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>'+
      (opts.precedingNumber?'<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>'+x(opts.precedingNumber)+'</ram:IssuerAssignedID>'+(d102(opts.precedingDate)?'<ram:FormattedIssueDateTime><qdt:DateTimeString format="102">'+d102(opts.precedingDate)+'</qdt:DateTimeString></ram:FormattedIssueDateTime>':'')+'</ram:InvoiceReferencedDocument>':'')+
      '</ram:ApplicableHeaderTradeSettlement>');
    o.push('</rsm:SupplyChainTradeTransaction>');
    o.push('</rsm:CrossIndustryInvoice>');
    return {ok:true, model, rules, xml:o.join('\n'), fileName:String(inv.number).replace(/[^A-Za-z0-9._-]+/g,'_')+(xr?'-xrechnung':'')+'.xml',
            totals:{lineTotal:lineTotal, allowanceTotal:allowanceTotal, taxBasis:taxBasis, taxTotal:taxTotal, grand:grand, prepaid:prepaid, due:due, taxRows:taxRows}};
  }

  WP.EInvoice={ validate, build:build, splitAddress:splitAddress };

  /* ---------------- glue to the app (browser only) ---------------- */
  if(typeof document==='undefined') return;

  W.eInvoiceFor=function(iid,options={}){
    var inv=typeof rowById==='function'?rowById('invoices',iid):(db.invoices||[]).find(function(i){ return i.id===iid; });
    if(!inv) return {ok:false, errors:['Rechnung nicht gefunden']};
    if(inv.issuedXml) return {ok:true,xml:inv.issuedXml.xml,sha256:inv.issuedXml.sha256};
    if(Array.isArray(inv.lines) && Array.from(inv.lines).some(l=>!l)) return {ok:false,errors:['Unvollständige Rechnungsposition'],rules:['BR-16']};
    var m=typeof invoiceModel==='function' ? invoiceModel(inv) : null;
    var snap=inv.snapshot||{};
    var seller=m ? m.w : ((snap.company && snap.company.name) ? snap.company : workshopInfo());
    var buyer=(m&&m.cust) || snap.customer || {};
    var dueIso=Number(seller.paymentDays)>0
      ? (m ? m.dueIso : snap.dueDate || WP.InvoiceLifecycle.dueDateIso(inv.date,seller.paymentDays)) : '';
    return build(inv, seller, buyer, {
      profile:options.profile, buyerReference:options.buyerReference, buyerEmail:options.buyerEmail,
      isLabor: typeof isLaborLine==='function' ? isLaborLine : undefined,
      dueDate: dueIso, printedTotal: inv.total??m?.total,
      precedingNumber: inv.stornoOfNumber || inv.replacesNumber || '', precedingDate: inv.stornoOfDate || inv.replacesDate || ''
    });
  };
  // One first export per workshop and invoice number, across both buttons.
  // Read before prompting. A competing insert must return the winner's bytes.
  const exporting=new Set();
  async function issuedCopy(inv,options,generate){
    const sb=W.supabaseClient, cid=inv.companyId, number=inv.number;
    if(!cid || !number || ['draft','void'].includes(inv.lifecycle)) throw Error('Nur ausgestellte Rechnungen können exportiert werden.');
    const current=()=>session?.company?.id===cid && db.invoices.includes(inv) && inv.number===number;
    const check=async copy=>{
      if(!copy?.xml || await WP.Backup.sha256(copy.xml)!==copy.sha256)
        throw Error('Archivierte E-Rechnung: SHA-256 stimmt nicht.');
      return copy;
    };
    let copy=inv.issuedXml, localOnly=!sb;
    if(copy) await check(copy);
    if(!current()) throw Error('Werkstatt oder Rechnung gewechselt.');
    if(sb && !copy?.shared){
      const read=()=>sb.from('issued_invoice_xml').select('xml,sha256,profile').eq('company_id',cid).eq('invoice_number',number).maybeSingle();
      const {data,error}=await read();
      if(error){
        if(!['42P01','PGRST205'].includes(error.code)) throw Error('XML-Archiv nicht erreichbar.');
        localOnly=true;
      }
      if(data){
        await check(data);
        if(copy && data.sha256!==copy.sha256) throw Error('Lokale und archivierte XML unterscheiden sich. Bitte prüfen.');
        copy={...data,shared:true};
      }
    }
    if(!current()) throw Error('Werkstatt oder Rechnung gewechselt.');
    if(!copy){
      const result=generate();
      if(!result) return null;
      if(!result.ok){
        WP.Diagnostics?.record('invoice','invoices',result.rules);
        throw Error('E-Rechnung nicht möglich:\n'+result.errors.join('\n'));
      }
      copy={xml:result.xml,sha256:await WP.Backup.sha256(result.xml),profile:options.profile==='xrechnung'?'xrechnung':'en16931'};
    }
    if(!localOnly && !copy.shared){
      if(!current()) throw Error('Werkstatt oder Rechnung gewechselt.');
      const {error}=await sb.from('issued_invoice_xml').insert({company_id:cid,invoice_number:number,
        xml:copy.xml,sha256:copy.sha256,profile:copy.profile});
      if(error){
        if(error.code!=='23505') throw Error('XML konnte nicht archiviert werden. Bitte Rechnung synchronisieren.');
        const winner=await sb.from('issued_invoice_xml').select('xml,sha256,profile').eq('company_id',cid).eq('invoice_number',number).single();
        if(winner.error) throw Error('Archivierte XML nicht lesbar.');
        await check(winner.data);
        if(inv.issuedXml && inv.issuedXml.sha256!==winner.data.sha256) throw Error('XML-Archivkonflikt. Bitte prüfen.');
        copy=winner.data;
      }
      copy={...copy,shared:true};
    }
    if(!current()) throw Error('Werkstatt oder Rechnung gewechselt.');
    inv.issuedXml=copy;
    if(await save(true)===false) throw Error('XML konnte nicht lokal gespeichert werden.');
    if(!current()) throw Error('Werkstatt oder Rechnung gewechselt.');
    if(sb && localOnly) toast('XML nur lokal archiviert. Migration 0014 fehlt. Bis dahin nur auf diesem Gerät exportieren.');
    return copy;
  }
  // The archived XML of an invoice for another export (ZUGFeRD, js/print.js): the same copy the XML button gives.
  W.issuedEInvoice=async function(iid,options={}){
    const inv=typeof rowById==='function'?rowById('invoices',iid):null;
    if(!inv || exporting.has(inv)) return null;
    exporting.add(inv);
    try{ return await issuedCopy(inv,options,()=>W.eInvoiceFor(iid,options)); }
    finally{ exporting.delete(inv); }
  };
  W.downloadEInvoice=async function(iid,options={}){
    const inv=typeof rowById==='function'?rowById('invoices',iid):null;
    if(!inv || exporting.has(inv)) return false;
    exporting.add(inv);
    try{
      const copy=await issuedCopy(inv,options,()=>{
        if(options.profile==='xrechnung' && options.buyerReference===undefined){
          const buyerReference=W.prompt('Käuferreferenz (BT-10 / Leitweg-ID)');
          if(buyerReference===null) return null;
          const buyerEmail=W.prompt('Elektronische Adresse des Käufers (E-Mail)',invoiceModel(inv).cust?.email||'');
          if(buyerEmail===null) return null;
          options={...options,buyerReference,buyerEmail};
        }
        return W.eInvoiceFor(iid,options);
      });
      if(!copy) return false;
      const xr=copy.profile==='xrechnung';
      if(xr!==(options.profile==='xrechnung')) toast('Archiviertes Format: '+(xr?'XRechnung':'EN 16931'));
      const blob=new Blob([copy.xml],{type:'application/xml'}), a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download=String(inv.number).replace(/[^A-Za-z0-9._-]+/g,'_')+(xr?'-xrechnung':'')+'.xml';
      document.body.appendChild(a); a.click();
      setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },1000);
      if(typeof audit==='function') audit('invoice.einvoice',a.download);
      return true;
    }catch(e){ toast(e.message); return false; }
    finally{ exporting.delete(inv); }
  };
})(typeof window!=='undefined' ? window : this);
