import {createRequire} from 'node:module';
import {resolve, sep} from 'node:path';
import {mkdir} from 'node:fs/promises';

export function seed() {
  const companyId = 'perf';
  const rows = (n, build) => Array.from({length:n}, (_, i) => ({companyId, ...build(i)}));
  const companies = [{id:companyId, name:'Testwerkstatt West', country:'DE', currency:'EUR'}];
  const customers = rows(5000, i => ({id:'c_'+i, name:'Testkunde '+i, address:'Testweg '+i}));
  const vehicles = rows(7000, i => ({id:'v_'+i, customerId:customers[i%5000].id,
    make:'Testauto', model:'Modell '+i%12, plate:'TEST '+i}));
  const invoices = rows(20000, i => {
    const v = vehicles[i%7000];
    return {id:'inv_'+i, vehicleId:v.id, customerId:v.customerId, number:'TEST-'+(i+1),
      date:'2026-12-15', type:'Rechnung', lifecycle:'issued', payment:'Rechnung',
      lines:[{name:'Ölwechsel', qty:1, price:100, tax:19, sum:100, kind:'parts'}], subtotal:100, tax:19, total:119};
  });
  return {companies, customers, vehicles, invoices, settings:{uiLang:'de'}};
}

// Serve only local static resources to a disposable, offline browser context.
async function measure() {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM});
  console.log(browser.version());
  await mkdir('docs/perf',{recursive:true});
  try {
    for (const [width,height] of [[390,844],[820,1180],[1440,900]]) {
      const page = await browser.newPage({viewport:{width,height}, serviceWorkers:'block'});
      page.on('pageerror', e => console.error(e.message));
      await page.route('**/*', route => {
        const u = new URL(route.request().url());
        const path = resolve('.'+u.pathname);
        if(u.origin!=='http://localhost' || !path.startsWith(process.cwd()+sep)) return route.abort();
        return route.fulfill({path}).catch(()=>route.abort());
      });
      const url='http://localhost/index.html';
      await page.goto(url);
      await page.evaluate(async data => {
        await window.storageReady;
        data.companies[0].profile={...Object.fromEntries(WORKSHOP_KEYS.map(k=>[k,""])),workshopName:"Testwerkstatt West",workshopAddress:"Testweg 1",currency:"EUR",docLang:"de"};
        await new Promise((ok,fail)=>{
          const req=indexedDB.open('baymeister_v1',1);
          req.onsuccess=()=>{
            const tx=req.result.transaction('state','readwrite');
            tx.objectStore('state').put(data,'db');
            tx.oncomplete=()=>{req.result.close();ok()};
            tx.onabort=()=>fail(tx.error);
          };
        });
      },seed());
      await page.reload();
      const cdp=await page.context().newCDPSession(page);
      for(const screen of ['dashboard','customers','search','invoices','invoice']){
        const result=await page.evaluate(async screen=>{
          const start=screen==='dashboard'?0:performance.now();
          if(screen==='dashboard'){
            await window.storageReady;
            if(db.invoices.length!==20000) throw Error('Missing fixture');
            session={company:db.companies.find(c=>c.id==='perf'),user:{role:'manager',name:'Testleitung',id:'test'},page:screen};
            render(true);
          } else if(screen==='search'){
            const q=document.querySelector('#qsearch');
            q.value='Testkunde 4999';
            q.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
          } else if(screen==='invoice'){
            document.querySelector('#content [onclick^="previewInvoice"]').click();
            const frame=document.querySelector("#prevHost iframe");
            await new Promise(done=>frame.addEventListener("load",done,{once:true}));
            if(!frame.contentDocument.body.innerText.includes("TEST-1")) throw Error("Preview missing");
          } else document.querySelector('[data-page="'+screen+'"]').click();
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
          const ms=Math.round(performance.now()-start);
          const root=document.querySelector(screen==='invoice'?'#prevHost':'#content');
          if(!root || (screen==='search'&&!root.innerText.includes('4999')) ||
             (!['invoice','search'].includes(screen)&&session.page!==screen)) throw Error(screen);
          const frame=document.querySelector("#prevHost iframe")?.contentDocument.documentElement;
          return {ms,frame:frame&&[frame.clientWidth,frame.scrollWidth],scrollWidth:document.documentElement.scrollWidth,title:root.innerText.slice(0,40)};
        },screen);
        const {usedSize}=await cdp.send('Runtime.getHeapUsage');
        console.log(width,screen,JSON.stringify(result),Math.round(usedSize/1048576));
        await page.screenshot({path:'docs/perf/'+width+'-'+screen+'.png'});
      }
      await page.close();
    }
  } finally {await browser.close()}
}
if(process.argv.includes('--measure')) await measure();
