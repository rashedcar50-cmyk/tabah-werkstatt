// Owner 24.12.2026: what is done in the program belongs to the account, not to the device. Two devices and a server
// in memory: estimates, journal and remembered articles made on one appear on the other, changes and removals too.
const fs=require('fs'), vm=require('vm'), path=require('path');
module.exports=async function(assert, root){
  const src=fs.readFileSync(path.join(root,'js/doc-sync.js'),'utf8');
  const server={rows:new Map(), clock:0, fail:false, denied:new Set()};
  const client=(dev)=>({from(table){
    const f={}, q={
      select(){ return q; }, order(){ return q; },
      eq(k,v){ f[k]=v; return q; }, gte(k,v){ f.since=v; return q; },
      async range(a,b){
        if(server.fail || server.denied.has(f.kind)) return {data:null,error:{message:'refused'}};
        const all=[...server.rows.values()].filter(r=>r.company_id===f.company_id && r.kind===f.kind && (!f.since || r.updated_at>=f.since))
          .sort((x,y)=>x.updated_at.localeCompare(y.updated_at));
        return {data:all.slice(a,b+1).map(r=>JSON.parse(JSON.stringify(r))),error:null};
      },
      async upsert(list){
        if(table!=='workshop_docs' || server.fail) return {error:{message:'refused'}};
        for(const r of list){ if(server.denied.has(r.kind)) return {error:{message:'refused'}};
          server.rows.set([r.company_id,r.kind,r.id].join('|'),{...JSON.parse(JSON.stringify(r)),updated_at:'2026-12-24T00:00:'+String(++server.clock).padStart(6,'0')}); }
        return {error:null};
      }};
    return q; }});
  function device(name, role='manager'){
    const s={console, navigator:{onLine:true}, document:{querySelector:()=>null}, saved:0, drawn:0, setTimeout:()=>0, clearTimeout(){} };
    s.window=s; s.db={settings:{},estimates:[],journal:[],katyCache:[],customers:[],vehicles:[]};
    s.session={company:{id:'w'},user:{role},page:'estimates'};
    s.save=()=>{ s.saved++; }; s.render=()=>{ s.drawn++; };
    s.supabaseClient=client(name);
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
  for(const f of ['index.html','sw.js']) assert(/js\/doc-sync\.js\?v=/.test(fs.readFileSync(path.join(root,f),'utf8')), 'DS: loaded and kept for offline use in '+f);
};
