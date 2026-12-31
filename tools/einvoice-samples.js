// Writes e-invoices produced by the real generator (js/e-invoice.js) for the official KoSIT validator (CI job "kosit").
// Usage: node tools/einvoice-samples.js <output directory>
'use strict';
const fs=require('fs'), path=require('path'), vm=require('vm');
const root=path.join(__dirname,'..'), out=process.argv[2];
if(!out){ console.error('output directory missing'); process.exit(2); }
fs.mkdirSync(out,{recursive:true});
const s={console,document:{},db:{invoices:[]}}; s.window=s; vm.createContext(s);
for(const n of ['payments','invoice-print','e-invoice']) vm.runInContext(fs.readFileSync(path.join(root,'js',n+'.js'),'utf8'),s);
const E=s.WP.EInvoice;
const seller={country:'DE',name:'Muster Werkstatt UG (haftungsbeschränkt)',address:'Hauptstraße 1, 21493 Schwarzenbek',taxId:'DE123456789',
  owner:'Max Muster',phone:'+49 4151 123456',email:'werkstatt@example.org',iban:'DE89370400440532013000'};
const buyer={country:'DE',name:'Kunde & Söhne GmbH',address:'Weg 2, 20095 Hamburg',taxId:'DE987654321',email:'kunde@example.org'};
const cases={
  'simple-19':{number:'RE-2026-0001',date:'2026-12-01',lines:[{name:'Ölwechsel',price:89.9,qty:1,tax:19}]},
  'mixed-rates-discount':{number:'RE-2026-0002',date:'2026-12-01',discount:6,
    lines:[{name:'Bremsscheibe',price:100,qty:2,tax:19},{name:'Fachbuch',price:20,qty:1,tax:7}]},
  'many-lines':{number:'RE-2026-0003',date:'2026-12-02',
    lines:[{name:'Arbeitszeit',price:79.5,qty:1.5,tax:19},{name:'Ölfilter',price:12.34,qty:1,tax:19},{name:'Motoröl 5W-30',price:9.99,qty:4.5,tax:19}]},
  'half-cent-tie':{number:'RE-2026-0004',date:'2026-12-03',lines:[{name:'Diagnose',price:42.5,qty:1,tax:19}]},
  'paid-cash':{number:'RE-2026-0005',date:'2026-12-03',payment:'cash',paid:true,lines:[{name:'Reifenwechsel',price:35,qty:1,tax:19}]},
  // Cancellation documents (type 381) and a replacement invoice, as js/invoice-lifecycle.js writes them: negative quantities,
  // the number and date of the invoice they belong to.
  'storno-simple':{number:'RE-2026-0006',date:'2026-12-04',type:'Stornorechnung',stornoOf:'inv1',lines:[{name:'Ölwechsel',price:89.9,qty:-1,tax:19}],
    opts:{precedingNumber:'RE-2026-0001',precedingDate:'2026-12-01'}},
  'storno-mixed-rates-discount':{number:'RE-2026-0007',date:'2026-12-04',type:'Stornorechnung',stornoOf:'inv2',discount:-6,
    lines:[{name:'Bremsscheibe',price:100,qty:-2,tax:19},{name:'Fachbuch',price:20,qty:-1,tax:7}],
    opts:{precedingNumber:'RE-2026-0002',precedingDate:'2026-12-01'}},
  'storno-labor-parts':{number:'RE-2026-0008',date:'2026-12-05',type:'Stornorechnung',stornoOf:'inv3',
    lines:[{name:'Arbeitszeit',kind:'labor',price:79.5,qty:-1.5,tax:19},{name:'Motoröl 5W-30',price:9.99,qty:-4.5,tax:19}],
    opts:{precedingNumber:'RE-2026-0003',precedingDate:'2026-12-02'}},
  'replacement':{number:'RE-2026-0009',date:'2026-12-05',lines:[{name:'Ölwechsel',price:79.9,qty:1,tax:19}],
    opts:{precedingNumber:'RE-2026-0001',precedingDate:'2026-12-01'}},
  // Tax-exempt invoices: a small business (§ 19 UStG, category E, tax number only) and reverse charge (§ 13b UStG, AE).
  'exempt-paragraph-19':{number:'RE-2026-0011',date:'2026-12-07',vatReason:'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
    seller:{country:'DE',name:'Kleine Werkstatt Muster',address:'Nebenweg 3, 21493 Schwarzenbek',steuerNr:'22/123/45678',owner:'Mia Muster',phone:'+49 4151 654321',email:'klein@example.org',iban:'DE89370400440532013000'},
    lines:[{name:'Ölwechsel',kind:'labor',price:60,qty:1,tax:0,vatCategory:'E'},{name:'Ölfilter',price:12.5,qty:1,tax:0,vatCategory:'E'}]},
  'exempt-paragraph-19-storno':{number:'RE-2026-0012',date:'2026-12-08',type:'Stornorechnung',stornoOf:'inv11',vatReason:'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
    seller:{country:'DE',name:'Kleine Werkstatt Muster',address:'Nebenweg 3, 21493 Schwarzenbek',steuerNr:'22/123/45678',owner:'Mia Muster',phone:'+49 4151 654321',email:'klein@example.org',iban:'DE89370400440532013000'},
    lines:[{name:'Ölwechsel',kind:'labor',price:60,qty:-1,tax:0,vatCategory:'E'}],opts:{precedingNumber:'RE-2026-0011',precedingDate:'2026-12-07'}},
  'reverse-charge-13b':{number:'RE-2026-0013',date:'2026-12-08',vatReason:'Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG).',discount:5,
    lines:[{name:'Montageleistung',kind:'labor',price:400,qty:1,tax:0,vatCategory:'AE'}]},
  'tax-number-only-19':{number:'RE-2026-0014',date:'2026-12-09',
    seller:{country:'DE',name:'Werkstatt ohne USt-IdNr.',address:'Nebenweg 5, 21493 Schwarzenbek',steuerNr:'22/123/45679',owner:'Tom Muster',phone:'+49 4151 654322',email:'tom@example.org',iban:'DE89370400440532013000'},
    lines:[{name:'Inspektion',kind:'labor',price:120,qty:1,tax:19}]},
  'zero-rate-z':{number:'RE-2026-0010',date:'2026-12-06',lines:[{name:'Diagnose',price:42.5,qty:1,tax:19},{name:'Nullsatz-Position',price:10,qty:1,tax:0,vatCategory:'Z'}]}
};
let failed=0;
for(const [name,inv] of Object.entries(cases)){
  for(const [profile,opts] of [['en16931',{}],['xrechnung',{profile:'xrechnung',buyerReference:'04011000-12345-06',buyerEmail:'kunde@example.org'}]]){
    const r=E.build(inv,inv.seller||seller,buyer,Object.assign({},opts,inv.opts));
    if(!r.ok){ failed++; console.error(name+' '+profile+': generator refused: '+(r.errors||[]).join('; ')); continue; }
    fs.writeFileSync(path.join(out,name+'-'+profile+'.xml'),r.xml);
  }
}
console.log('written to '+out+(failed?' ('+failed+' refused)':''));
process.exit(failed?1:0);
