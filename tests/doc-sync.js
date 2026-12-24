// Owner 24.12.2026: what is done in the program belongs to the account, not to the device. Two devices and a server
// in memory: estimates, journal and remembered articles made on one appear on the other, changes and removals too.
const fs=require('fs'), vm=require('vm'), path=require('path');
module.exports=async function(assert, root){
  const src=fs.readFileSync(path.join(root,'js/doc-sync.js'),'utf8');
  const server={rows:new Map(), clock:0, calls:0, fail:false, denied:new Set()};
  const client=(dev)=>({from(){
    const f={}, q={
      select(){ return q; }, order(){ return q; },
      eq(k,v){ f[k]=v; return q; }, gte(k,v){ f.since=v; return q; },
      in(k,v){ f.ids=v; return q; }};
    q.range=async function(a,b){
        if(server.fail || server.denied.has(f.kind)) return {data:null,error:{message:'refused'}};
        const all=[...server.rows.values()].filter(r=>r.company_id===f.company_id && r.kind===f.kind && (!f.since || r.updated_at>=f.since) && (!f.ids || f.ids.includes(r.id)))
          .filter(r=>r.kind!=='prefs' || r.id===dev.me())
          .sort((x,y)=>x.updated_at.localeCompare(y.updated_at));
        return {data:all.slice(a,b+1).map(r=>JSON.parse(JSON.stringify(r))),error:null};
    };
    return q; },
    async rpc(name, args){
      server.calls++;
      if(name!=='workshop_docs_put' || server.fail || server.denied.has(args.p_kind)) return {data:null,error:{message:'refused'}};
      const done=[], refused=[];
      for(const r of args.p_rows){
        const key=[args.p_company,args.p_kind,r.id].join('|'), old=server.rows.get(key);
        if(args.p_kind==='prefs' && r.id!==dev.me()) return {data:null,error:{message:'row level security'}};
        if(r.rev ? !old || old.rev!==r.rev : !!old){ refused.push(r.id); continue; }
        const rev=old?old.rev+1:1;
        server.rows.set(key,{company_id:args.p_company,kind:args.p_kind,id:r.id,data:JSON.parse(JSON.stringify(r.data)),deleted:!!r.deleted,rev,updated_at:'2026-12-24T00:00:'+String(++server.clock).padStart(6,'0')});
        done.push({id:r.id,rev});
      }
      return {data:{done,refused},error:null};
    }});
  function device(name, role='manager'){
    const s={console, navigator:{onLine:true}, document:{querySelector:()=>null}, saved:0, drawn:0, setTimeout:()=>0, clearTimeout(){} };
    s.window=s; s.db={settings:{},estimates:[],journal:[],katyCache:[],customers:[],vehicles:[]};
    s.session={company:{id:'w'},user:{role},page:'estimates'};
    s.save=()=>{ s.saved++; }; s.render=()=>{ s.drawn++; };
    s.supabaseClient=client({me:()=>String(s.session.authId||'')}); s.toasts=[]; s.toast=(m)=>{ s.toasts.push(m); }; s.tx=(de)=>de; s.estimateRecalc=(x)=>{ if(Array.isArray(x.lines)&&x.lines.length){ x.net=Math.round((x.lines.reduce((a,l)=>a+l.qty*l.price,0)-(x.discount||0))*100)/100; x.total=Math.round(x.net*119)/100; } return x; };
    vm.createContext(s); vm.runInContext('var db=window.db, session=window.session;\n'+src,s);
    return s;
  }
  const A=device('laptop'), B=device('phone');
  const both=async()=>{ assert(await A.WP.DocSync.run(true)===true && await B.WP.DocSync.run(true)===true,'DS: a round runs without an error'); };
  // The same customer has another name on every device, the server number is the same.
  A.db.customers.push({id:'c_local',companyId:'w',cloudId:7,name:'Erika'}); A.db.vehicles.push({id:'v_local',companyId:'w',cloudId:9,plate:'B-XY 1'});
  B.db.customers.push({id:'c_cloud_7',companyId:'w',cloudId:7,name:'Erika'}); B.db.vehicles.push({id:'v_cloud_9',companyId:'w',cloudId:9,plate:'B-XY 1'});
  A.db.estimates.push({id:'e1',companyId:'w',customerId:'c_local',vehicleId:'v_local',number:'KV-2026-0001',total:167.2,lines:[{sku:'A1',name:'Bremsbelag',qty:2,price:50.25}]});
  A.db.journal.push({id:'j1',companyId:'w',date:'2026-12-24',account:'Umsatz',debit:0,credit:50,note:'RE-1'});
  A.db.katyCache.push({companyId:'w',sku:'a1',name:'Bremsbelag',price:50.25,ts:1});
  B.db.estimates.push({id:'e9',companyId:'w',customerId:'',vehicleId:'',number:'',parts:10,labor:5,total:17.85});
  A.db.estimates.push({id:'other',companyId:'x',total:1});
  await A.WP.DocSync.run(true); await both(); await A.WP.DocSync.run(true);
  const e1=B.db.estimates.find(e=>e.id==='e1');
  assert(e1 && e1.customerId==='c_cloud_7' && e1.vehicleId==='v_cloud_9' && e1.lines[0].sku==='A1' && e1.total===167.2 && e1.companyId==='w', 'DS: an estimate written on the laptop is on the phone, with its customer and vehicle');
  assert(A.db.estimates.some(e=>e.id==='e9') && B.db.journal.length===1 && B.db.katyCache[0]?.sku==='a1', 'DS: what the phone had goes to the laptop, journal and remembered articles travel too');
  assert(![...server.rows.keys()].some(k=>k.startsWith('x|')) && A.db.estimates.some(e=>e.id==='other'), 'DS: only the open workshop is sent');
  const writes=server.clock;
  await both(); await both();
  assert(server.clock===writes, 'DS: without a change nothing is sent again');
  // A change on the phone reaches the laptop and keeps the laptop's own name for the customer.
  e1.total=226.7; e1.lines[0].qty=3;
  await B.WP.DocSync.run(false); await A.WP.DocSync.run(true);
  const back=A.db.estimates.find(e=>e.id==='e1');
  assert(back.total===226.7 && back.lines[0].qty===3 && back.customerId==='c_local' && server.clock===writes+1, 'DS: a change on the phone reaches the laptop, sent once');
  // Removed on the laptop: gone on the phone. Changed on the phone at the same time: kept and back on the laptop.
  A.db.estimates=A.db.estimates.filter(e=>e.id!=='e9');
  await both();
  assert(!B.db.estimates.some(e=>e.id==='e9') && !A.db.estimates.some(e=>e.id==='e9'), 'DS: a removal reaches the other device');
  A.db.journal=[]; B.db.journal[0].note='RE-1 geändert';
  await A.WP.DocSync.run(true); await B.WP.DocSync.run(true); await A.WP.DocSync.run(true);
  assert(A.db.journal[0]?.note==='RE-1 geändert' && B.db.journal.length===1, 'DS: removed here, changed there: the change is kept');
  // The estimate arrives before its customer: linked as soon as the customer is there, and never sent back without it.
  const C=device('tablet');
  await C.WP.DocSync.run(true);
  const early=C.db.estimates.find(e=>e.id==='e1'), before=server.clock;
  assert(early && early.customerId==='' && early.customerCloud==='7', 'DS: an estimate without its customer yet keeps the server number');
  await C.WP.DocSync.run(true);
  assert(server.clock===before && JSON.parse(JSON.stringify(server.rows.get('w|estimates|e1'))).data.customerCloud==='7', 'DS: the missing customer is not wiped at the server');
  C.db.customers.push({id:'c_cloud_7',companyId:'w',cloudId:7}); C.db.vehicles.push({id:'v_cloud_9',companyId:'w',cloudId:9});
  await C.WP.DocSync.run(true);
  assert(early.customerId==='c_cloud_7' && early.vehicleId==='v_cloud_9' && server.clock===before, 'DS: linked when the customer arrives');
  // A customer that is not at the server yet: the estimate waits.
  A.db.customers.push({id:'c_new',companyId:'w',name:'Neu'});
  A.db.estimates.push({id:'e2',companyId:'w',customerId:'c_new',vehicleId:'',total:1});
  await A.WP.DocSync.run(true);
  assert(!server.rows.has('w|estimates|e2'), 'DS: an estimate waits for its customer to reach the server');
  A.db.customers.at(-1).cloudId=11;
  await A.WP.DocSync.run(true);
  assert(server.rows.get('w|estimates|e2').data.customerCloud==='11', 'DS: then it follows');
  // Roles: the mechanic syncs none of it, the accountant only the journal. A refusal loses nothing.
  const M=device('mechanic','mechanic'), K=device('books','accountant');
  await M.WP.DocSync.run(true); await K.WP.DocSync.run(true);
  assert(!M.db.estimates.length && !M.db.journal.length && !K.db.estimates.length && K.db.journal.length===1, 'DS: mechanic nothing, accountant the journal only');
  server.fail=true;
  A.db.estimates.push({id:'e3',companyId:'w',customerId:'',vehicleId:'',total:3});
  assert(await A.WP.DocSync.run(true)===false && A.db.estimates.some(e=>e.id==='e3'), 'DS: a failed round is reported and loses nothing');
  server.fail=false;
  await both();
  assert(B.db.estimates.some(e=>e.id==='e3'), 'DS: sent with the next round');
  // The person's own settings follow the account, the mute button and a running call stay with the device.
  const P1=device('laptop2'), P2=device('phone2');
  for(const d of [P1,P2]){ vm.runInContext('session.authId="u-1"',d); d.applied=0; d.applyUiLang=()=>{ d.applied++; }; }
  Object.assign(P1.db.settings,{uiLang:'ar',font:18,maxiFace:'mann',maxiPractice:false,maxiMuted:true,maxiCall:{id:'x'},searchSites:[{name:'A',url:'https://a.example/?q={q}'}]});
  Object.assign(P2.db.settings,{uiLang:'ar',font:18,maxiFace:'mann',maxiPractice:false,searchSites:[{name:'A',url:'https://a.example/?q={q}'}]});
  await P1.WP.DocSync.run(true); await P2.WP.DocSync.run(true);
  P1.db.settings.uiLang='de'; P1.db.settings.font=20; P1.db.settings.maxiFace='frau';
  await P1.WP.DocSync.run(true); await P2.WP.DocSync.run(true);
  const sentPrefs=server.rows.get('w|prefs|u-1').data;
  assert(P2.db.settings.uiLang==='de' && P2.db.settings.font===20 && P2.db.settings.maxiFace==='frau' && P2.applied===1 && P2.drawn>0, 'DS: language, font and Maxi\'s face set on one device arrive on the other and are applied');
  assert(!('maxiMuted' in sentPrefs) && !('maxiCall' in sentPrefs) && P2.db.settings.maxiMuted===undefined && !('_prefs' in P1.db) && !('_prefs' in P2.db), 'DS: mute and a running call stay with the device, nothing temporary is stored');
  const other=device('colleague'); vm.runInContext('session.authId="u-2"',other); other.db.settings.uiLang='tr';
  await other.WP.DocSync.run(true); await P1.WP.DocSync.run(true);
  assert(P1.db.settings.uiLang==='de' && server.rows.get('w|prefs|u-2').data.uiLang==='tr', 'DS: every person has their own settings');
  assert(/checked\('workshop_docs',\(\)=>window\.WP\.DocSync\.run\(true\)\)/.test(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8')), 'DS: part of every sync pass');
  // ---- Review A2 ----
  // B01: two devices change different fields of the same estimate: both changes survive.
  const L=device('L'), H=device('H');
  L.db.estimates=[]; H.db.estimates=[];
  await L.WP.DocSync.run(true);
  L.db.estimates.push({id:'m1',companyId:'w',customerId:'',vehicleId:'',number:'KV-2026-0100',note:'',lines:[{sku:'A',qty:1,price:10}],total:11.9});
  await L.WP.DocSync.run(true); await H.WP.DocSync.run(true);
  const onL=()=>L.db.estimates.find(e=>e.id==='m1'), onH=()=>H.db.estimates.find(e=>e.id==='m1');
  onL().lines=[{sku:'A',qty:3,price:10}]; onL().total=35.7; onH().note='ABC';
  await L.WP.DocSync.run(false); await H.WP.DocSync.run(false); await L.WP.DocSync.run(true); await H.WP.DocSync.run(true);
  for(const e of [onL(),onH()]) assert(e.lines[0].qty===3 && e.total===35.7 && e.note==='ABC', 'A2 B01: quantity from the laptop and note from the phone both survive');
  assert(server.rows.get('w|estimates|m1').data.note==='ABC' && server.rows.get('w|estimates|m1').data.lines[0].qty===3 && !L.toasts.length && !H.toasts.length, 'A2 B01: the account holds the merged estimate, nobody is bothered');
  // Both change the same field: the account's version stays, the other device keeps its version as a copy and is told.
  onL().note='vom Laptop'; onH().note='vom Telefon';
  await L.WP.DocSync.run(false); await H.WP.DocSync.run(false); await L.WP.DocSync.run(true); await H.WP.DocSync.run(true); await L.WP.DocSync.run(true);
  const copyH=H.db.estimates.find(e=>e.copyOf==='KV-2026-0100');
  assert(onL().note==='vom Laptop' && onH().note==='vom Laptop' && copyH && copyH.note==='vom Telefon' && copyH.id!=='m1' && H.toasts.length===1, 'A2 B01: a real clash loses nothing: the second version is kept as a copy and the person is told');
  assert(L.db.estimates.some(e=>e.copyOf==='KV-2026-0100' && e.note==='vom Telefon'), 'A2 B01: the copy reaches the other device too');
  // A device that still has the marks of 1.78.64 (text only) reads everything once and goes on.
  const O=device('old');
  await O.WP.DocSync.run(true);
  for(const k of Object.keys(O.db.settings.docBases.w.estimates)) O.db.settings.docBases.w.estimates[k]=O.db.settings.docBases.w.estimates[k].m;
  O.db.settings.docCursor.w.estimates={at:O.db.settings.docCursor.w.estimates.at};
  O.db.estimates.find(e=>e.id==='m1').note='alt';
  assert(await O.WP.DocSync.run(false)===true && server.rows.get('w|estimates|m1').data.note==='alt', 'A2: a device with the marks of the version before learns the versions and sends its change');
  // B08: two devices without a connection give the same number: the later one gets the next free number, everywhere.
  const N1=device('N1'), N2=device('N2');
  await N1.WP.DocSync.run(true); await N2.WP.DocSync.run(true);
  N1.db.estimates.push({id:'n_a',companyId:'w',customerId:'',vehicleId:'',number:'KV-2026-0500',date:'2026-12-24',total:1});
  N2.db.estimates.push({id:'n_b',companyId:'w',customerId:'',vehicleId:'',number:'KV-2026-0500',date:'2026-12-24',total:2});
  await N1.WP.DocSync.run(false); await N2.WP.DocSync.run(false); await N1.WP.DocSync.run(true); await N2.WP.DocSync.run(true); await N1.WP.DocSync.run(true);
  for(const d of [N1,N2]) assert(d.db.estimates.find(e=>e.id==='n_a').number==='KV-2026-0500' && d.db.estimates.find(e=>e.id==='n_b').number==='KV-2026-0501', 'A2 B08: the same number twice: the later estimate gets the next free one on both devices');
  assert(new Set([...server.rows.values()].filter(r=>r.kind==='estimates' && !r.deleted && r.data.number).map(r=>r.data.number)).size===[...server.rows.values()].filter(r=>r.kind==='estimates' && !r.deleted && r.data.number).length, 'A2 B08: no number twice in the account');
  // B20: the 401st remembered article pushes the oldest out of the device, not out of the account.
  const R1=device('R1'), R2=device('R2');
  await R1.WP.DocSync.run(true); await R2.WP.DocSync.run(true);
  R1.db.katyCache.push({companyId:'w',sku:'OLD1',name:'alt',price:1,ts:5});
  await R1.WP.DocSync.run(false); await R2.WP.DocSync.run(true);
  R1.db.katyCache=R1.db.katyCache.filter(x=>x.sku!=='OLD1');
  await R1.WP.DocSync.run(true); await R2.WP.DocSync.run(true); await R1.WP.DocSync.run(true);
  assert(server.rows.get('w|articles|OLD1').deleted===false && R2.db.katyCache.some(x=>x.sku==='OLD1') && !R1.db.katyCache.some(x=>x.sku==='OLD1'), 'A2 B20: an article that falls out of the short memory stays in the account and on the other device');
  R2.db.katyCache.find(x=>x.sku==='OLD1').price=2; R2.db.katyCache.find(x=>x.sku==='OLD1').ts=9;
  R1.db.katyCache.push({companyId:'w',sku:'OLD1',name:'alt',price:3,ts:7});
  await R2.WP.DocSync.run(false); await R1.WP.DocSync.run(true); await R1.WP.DocSync.run(true);
  assert(R1.db.katyCache.find(x=>x.sku==='OLD1').price===2, 'A2: remembered on both: the later one counts');
  // B21: a new device with the German defaults takes the Arabic settings of the account, it does not replace them.
  const F=device('fresh'); vm.runInContext('session.authId="u-1"',F); F.applied=0; F.applyUiLang=()=>{ F.applied++; };
  P1.db.settings.uiLang='ar'; await P1.WP.DocSync.run(true);
  Object.assign(F.db.settings,{uiLang:'de',font:16,theme:'light'});
  await F.WP.DocSync.run(true); await P1.WP.DocSync.run(true);
  assert(F.db.settings.uiLang==='ar' && F.db.settings.font===20 && P1.db.settings.uiLang==='ar' && server.rows.get('w|prefs|u-1').data.uiLang==='ar' && F.applied===1, 'A2 B21: a new device takes the settings of the account');
  // B22: a second person on the same device: nobody's settings are removed, the round is not refused.
  vm.runInContext('session.authId="u-2"',F);
  assert(await F.WP.DocSync.run(true)===true && server.rows.get('w|prefs|u-1').deleted===false && server.rows.get('w|prefs|u-1').data.uiLang==='ar' && F.db.settings.uiLang==='tr', 'A2 B22: the next person on the device gets the own settings, the first person\'s stay');
  // B07: practice or real mode changed on another device: the page is told, so open cards are closed.
  const Q1=device('Q1'), Q2=device('Q2');
  for(const d of [Q1,Q2]){ vm.runInContext('session.authId="u-9"',d); d.events=[]; d.CustomEvent=function(n){ this.type=n; }; d.dispatchEvent=(e)=>{ d.events.push(e.type); }; d.db.settings.maxiPractice=false; }
  await Q1.WP.DocSync.run(true); await Q2.WP.DocSync.run(true);
  Q1.db.settings.maxiPractice=true;
  await Q1.WP.DocSync.run(false); await Q2.WP.DocSync.run(true);
  assert(Q2.db.settings.maxiPractice===true && Q2.events.join()==='maxi-mode' && !Q1.events.length, 'A2 B07: a mode change that arrives with the sync is announced to Maxi');
  const waiSrc=fs.readFileSync(path.join(root,'js/werkstatt-ai.js'),'utf8');
  assert(/W\.addEventListener\('maxi-mode', modeChanged\)/.test(waiSrc) && /W\.removeEventListener\('maxi-mode', modeChanged\)/.test(waiSrc) && /const modeChanged = \(\) => \{\s*expire\(\);/.test(waiSrc) && /end\(current\(\) && setting\('maxiPractice'\) === false \? act\(\) : false\)/.test(waiSrc), 'A2 B07: Maxi closes open cards on that event and checks the mode again at the tap');
  // ---- Review A3, C01 ----
  // A clash in the journal: the account's version counts, the other version is kept in the account, not on one device.
  const J1=device('J1'), J2=device('J2');
  for(const d of [J1,J2]) vm.runInContext('session.authId="u-j"',d);
  await J1.WP.DocSync.run(true);
  J1.db.journal.push({id:'jc1',companyId:'w',date:'2026-12-24',text:'Miete',amount:100});
  await J1.WP.DocSync.run(true); await J2.WP.DocSync.run(true);
  J1.db.journal.find(x=>x.id==='jc1').amount=120; J2.db.journal.find(x=>x.id==='jc1').amount=90;
  await J1.WP.DocSync.run(false); await J2.WP.DocSync.run(false); await J1.WP.DocSync.run(true);
  const clashRows=[...server.rows.values()].filter(r=>r.kind==='clash' && r.data.of==='jc1');
  assert(J2.db.journal.find(x=>x.id==='jc1').amount===120 && clashRows.length===1 && clashRows[0].data.data.amount===90 && J2.toasts.length===1 && (J1.db.docClashes||[]).some(c=>c.of==='jc1'), 'A3 C01: the losing journal line is kept in the account and reaches the other device');
  // A setting changed while a round is on its way is not put back.
  const S1=device('S1'); vm.runInContext('session.authId="u-s"',S1);
  S1.db.settings.theme='light'; await S1.WP.DocSync.run(true);
  const going=S1.WP.DocSync.run(true); S1.db.settings.theme='dark'; await going; await S1.WP.DocSync.run(true);
  assert(S1.db.settings.theme==='dark' && server.rows.get('w|prefs|u-s').data.theme==='dark', 'A3 C01: a setting changed during a round stays and reaches the account');
  // Reading one refused document does not move the mark over other changes.
  const C1=device('C1'), C2=device('C2'), C3=device('C3');
  await C1.WP.DocSync.run(true);
  C1.db.estimates.push({id:'cu1',companyId:'w',customerId:'',vehicleId:'',number:'KV-2026-0900',note:'a',total:1});
  await C1.WP.DocSync.run(true); await C2.WP.DocSync.run(true); await C3.WP.DocSync.run(true);
  C3.db.estimates.push({id:'cu2',companyId:'w',customerId:'',vehicleId:'',number:'KV-2026-0901',note:'other',total:2});
  await C3.WP.DocSync.run(false);
  C1.db.estimates.find(e=>e.id==='cu1').note='b'; await C1.WP.DocSync.run(false);
  C2.db.estimates.find(e=>e.id==='cu1').total=5; await C2.WP.DocSync.run(false);
  await C2.WP.DocSync.run(true);
  assert(C2.db.estimates.some(e=>e.id==='cu2') && C2.db.estimates.find(e=>e.id==='cu1').note==='b' && C2.db.estimates.find(e=>e.id==='cu1').total===5, 'A3 C01: after a refused write the other changes still arrive');
  // B22: a third person on a shared device, without settings in the account: the program's defaults, nothing inherited.
  vm.runInContext('session.authId="u-3"',F);
  await F.WP.DocSync.run(true); await F.WP.DocSync.run(true);
  assert(F.db.settings.uiLang===undefined && F.db.settings.theme===undefined && F.db.settings.prefsOwner==='u-3' && server.rows.get('w|prefs|u-3') && !('uiLang' in server.rows.get('w|prefs|u-3').data) && server.rows.get('w|prefs|u-2').data.uiLang==='tr', 'A3 B22: a new person on a shared device starts from the defaults and inherits nothing');
  F.db.settings.uiLang='en'; await F.WP.DocSync.run(false);
  vm.runInContext('session.authId="u-2"',F); await F.WP.DocSync.run(true);
  assert(F.db.settings.uiLang==='tr' && server.rows.get('w|prefs|u-3').data.uiLang==='en', 'A3 B22: everybody finds the own settings again');
  // ---- Review A4 ----
  // D02/D21: quantity on one device, discount on the other: both stay, the sums follow the lines, no copy because of sums or time.
  const M1=device('M1'), M2=device('M2');
  await M1.WP.DocSync.run(true);
  M1.db.estimates.push({id:'d2',companyId:'w',customerId:'',vehicleId:'',number:'KV-2026-0700',lines:[{sku:'A',qty:1,price:50}],discount:0,net:50,total:59.5,updatedAt:'2026-12-24T08:00:00Z'});
  await M1.WP.DocSync.run(true); await M2.WP.DocSync.run(true);
  Object.assign(M1.db.estimates.find(e=>e.id==='d2'),{lines:[{sku:'A',qty:3,price:50}],net:150,total:178.5,updatedAt:'2026-12-24T09:00:00Z'});
  Object.assign(M2.db.estimates.find(e=>e.id==='d2'),{discount:10,net:40,total:47.6,updatedAt:'2026-12-24T09:05:00Z'});
  await M1.WP.DocSync.run(false); await M2.WP.DocSync.run(false); await M1.WP.DocSync.run(true); await M2.WP.DocSync.run(true);
  for(const d of [M1,M2]){ const e=d.db.estimates.find(x=>x.id==='d2'); assert(e.lines[0].qty===3 && e.discount===10 && e.net===140 && e.total===166.6 && e.updatedAt==='2026-12-24T09:05:00Z' && !d.db.estimates.some(x=>x.copyOf==='KV-2026-0700') && !d.toasts.length, 'A4 D02/D21: 3 x 50 with 10 discount is 166,60 on both devices, stored as printed: '+JSON.stringify(e)); }
  assert(server.rows.get('w|estimates|d2').data.total===166.6, 'A4 D02: the account holds the recomputed sum');
  // D07: the next person on the device has only a language in the account: real mode and the consent to speak are not taken over.
  const SH=device('SH'); vm.runInContext('session.authId="u-a"',SH);
  Object.assign(SH.db.settings,{uiLang:'de',maxiPractice:false,maxiSpeechOk:true});
  await SH.WP.DocSync.run(true);
  server.rows.set('w|prefs|u-b',{company_id:'w',kind:'prefs',id:'u-b',data:{uiLang:'ar'},deleted:false,rev:1,updated_at:'2026-12-24T00:00:'+String(++server.clock).padStart(6,'0')});
  vm.runInContext('session.authId="u-b"',SH);
  await SH.WP.DocSync.run(true);
  assert(SH.db.settings.uiLang==='ar' && SH.db.settings.maxiPractice===undefined && SH.db.settings.maxiSpeechOk===undefined, 'A4 D07: real mode and speech consent of the person before are gone: '+JSON.stringify([SH.db.settings.maxiPractice,SH.db.settings.maxiSpeechOk]));
  vm.runInContext('session.authId="u-a"',SH); await SH.WP.DocSync.run(true);
  assert(SH.db.settings.maxiPractice===false && SH.db.settings.maxiSpeechOk===true && SH.db.settings.uiLang==='de', 'A4 D07: the first person finds the own choices again');
  for(const f of ['index.html','sw.js']) assert(/js\/doc-sync\.js\?v=/.test(fs.readFileSync(path.join(root,f),'utf8')), 'DS: loaded and kept for offline use in '+f);
};
