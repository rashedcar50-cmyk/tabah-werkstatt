/* Camera + WhatsApp ingest */
async function openCameraForPurchase(onCapture){
  return openProCamera({ onFile:onCapture, title:t('scanPurchase') });
}
async function openProCamera(opts){
  opts=opts||{};
  if(typeof opts==='string') opts={target:opts};
  if(opts.target) window._camInput=opts.target;
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    return toast(t('camUnsupported')||t('openCam'));
  }
  document.querySelectorAll('.procam').forEach(n=>n.remove());
  const box=document.createElement('div');
  box.className='procam';
  box.innerHTML=`
    <div class="procam-stage">
      <video id="pcVideo" autoplay playsinline muted></video>
      <div class="procam-mask"><div class="procam-frame"></div></div>
      <div class="procam-hint">${t('alignSchein')}</div>
    </div>
    <div class="procam-bar">
      <button type="button" class="ico-btn" id="pcClose">✕</button>
      <button type="button" class="ico-btn" id="pcFlash">⚡</button>
      <button type="button" class="procam-shutter" id="pcShot" aria-label="Capture"></button>
      <input type="range" id="pcZoom" min="1" max="3" step="0.1" value="1">
    </div>
    <div class="procam-review hidden" id="pcReview">
      <img id="pcPrev" alt="">
      <div class="procam-bar">
        <button type="button" class="btn" id="pcRetake">${t('retake')}</button>
        <button type="button" class="btn primary" id="pcUse">${t('usePhoto')}</button>
      </div>
    </div>`;
  document.body.appendChild(box);
  const video=box.querySelector('#pcVideo');
  if(video){
    video.setAttribute('playsinline','');
    video.setAttribute('webkit-playsinline','');
    video.muted=true;
    video.setAttribute('muted','');
    video.autoplay=true;
  }
  let stream=null, track=null, blobFile=null;
  const stop=()=>{ try{ if(stream) stream.getTracks().forEach(tr=>tr.stop()); }catch(e){} };
  const close=()=>{ stop(); box.remove(); };
  try{
    stream=await navigator.mediaDevices.getUserMedia({
      audio:false,
      video:{ facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1080} }
    }).catch(()=>navigator.mediaDevices.getUserMedia({ audio:false, video:{ facingMode:'environment' } }));
    video.srcObject=stream;
    await new Promise(res=>{
      if(video.readyState>=2) return res();
      video.onloadedmetadata=()=>res();
      setTimeout(res, 800);
    });
    try{ await video.play(); }catch(e){}
    track=stream.getVideoTracks()[0];
    const caps=track.getCapabilities ? track.getCapabilities() : {};
    if(caps.zoom){
      const z=box.querySelector('#pcZoom');
      z.min=caps.zoom.min||1; z.max=Math.min(caps.zoom.max||3,4); z.value=caps.zoom.min||1;
      z.oninput=()=>{ try{ track.applyConstraints({advanced:[{zoom:Number(z.value)}]}); }catch(e){} };
    } else box.querySelector('#pcZoom').style.display='none';
    const flash=box.querySelector('#pcFlash');
    if(!(caps.torch)) flash.style.opacity='.35';
    let torch=false;
    flash.onclick=async()=>{
      if(!(caps.torch)) return toast(t('noFlash'));
      torch=!torch;
      try{ await track.applyConstraints({advanced:[{torch}]}); flash.classList.toggle('on',torch); }catch(e){}
    };
    box.querySelector('#pcClose').onclick=close;
    const captureStill=async()=>{
      let blob=null;
      try{
        if(window.ImageCapture && track){
          const ic=new ImageCapture(track);
          blob=await ic.takePhoto();
        }
      }catch(e){}
      if(!blob){
        const c=document.createElement('canvas');
        c.width=video.videoWidth||1920; c.height=video.videoHeight||1080;
        c.getContext('2d').drawImage(video,0,0);
        blob=await new Promise(res=>c.toBlob(res,'image/jpeg',0.92));
      }
      blobFile=new File([blob],'fahrzeugschein.jpg',{type:blob.type||'image/jpeg'});
      box.querySelector('#pcPrev').src=URL.createObjectURL(blobFile);
      box.querySelector('#pcReview').classList.remove('hidden');
    };
    box.querySelector('#pcShot').onclick=captureStill;
    box.querySelector('#pcRetake').onclick=()=>{
      blobFile=null;
      box.querySelector('#pcReview').classList.add('hidden');
    };
    box.querySelector('#pcUse').onclick=()=>{
      if(!blobFile) return;
      if(typeof opts.onFile==='function'){ opts.onFile(blobFile); close(); toast(t('shotOk')); return; }
      const dt=new DataTransfer(); dt.items.add(blobFile);
      const input=document.querySelector(window._camInput||opts.target||'#doc') || document.querySelector('#vphoto,#scanInvFile,#purchaseFile,#phBefore');
      if(input){ input.files=dt.files; input.dispatchEvent(new Event('change',{bubbles:true})); }
      close(); toast(t('shotOk'));
    };
  }catch(e){
    close();
    toast(t('camDenied'));
    console.error(e);
  }
}
window.openProCamera=openProCamera;
window.openCamera=function(target){ return openProCamera({target:typeof target==='string'?target:'#doc'}); };
// Entry point for scans that arrive with a file already in hand (WhatsApp
// share-target, PWA share-target). Opens the SAME unified wizard used by
// the Customers/Vehicles pages (openScheinWizard), just pre-loaded with
// this file instead of asking the user to pick one -- identical
// matching/dedup/save behavior regardless of how the scan started.
function ingestScheinFile(file){
  if(!file) return;
  openScheinWizard({ file });
}
window.ingestScheinFile=ingestScheinFile;
function waFileInput(){
  let inp=document.getElementById('waPickInput');
  if(inp) return inp;
  inp=document.createElement('input');
  inp.id='waPickInput';
  inp.type='file';
  inp.accept='image/*,application/pdf,.pdf';
  inp.className='hidden';
  document.body.appendChild(inp);
  inp.addEventListener('change', async function(){
    const f=this.files&&this.files[0];
    if(!f) return;
    if(!document.querySelector(window._camInput||'#doc') && document.querySelector('#waFile') && typeof closeModal==='function') closeModal();
    const target=document.querySelector(window._camInput||'#doc');
    let forwarded=false;
    if(target){
      try{ const dt=new DataTransfer(); dt.items.add(f); target.files=dt.files; target.dispatchEvent(new Event('change',{bubbles:true})); forwarded=true; }catch(e){}
    }
    if(!forwarded && typeof ingestScheinFile==='function' && !window._scheinBusy) await ingestScheinFile(f);
    this.value='';
  });
  return inp;
}
function openWhatsAppApp(){
  const deep='whatsapp://';
  const web='https://wa.me/';
  const a=document.createElement('a');
  a.href=deep;
  a.style.display='none';
  document.body.appendChild(a);
  a.click();
  setTimeout(()=>{ try{ a.remove(); }catch(e){} window.open(web,'_blank','noopener'); }, 700);
}
function pickWhatsApp(sel){
  window._camInput=sel||'#doc';
  try{ sessionStorage.setItem('waTarget', window._camInput); }catch(e){}
  const hint=t('waGoHint')||t('waPickHint')||'';
  if(typeof modal==='function'){
    window.WP&&WP.Fenster&&WP.Fenster.over();        // the window that waits for the photo comes back with it
    modal(t('fromWhatsApp')||'WhatsApp',
      `<p class="hint">${t('waNoShareIcon')||hint}</p>
       <ol class="hint" style="padding-inline-start:18px;line-height:1.55">
         <li>${t('openWhatsApp')}</li>
         <li>${t('waSaveInChat')}</li>
         <li>${t('waThenPick')}</li>
       </ol>
       <div class="toolbar" style="flex-direction:column;margin-top:12px">
         <button type="button" class="btn btn-wa full" id="waOpen">${t('openWhatsApp')}</button>
         <button type="button" class="btn primary full" id="waFile">${t('waThenPick')}</button>
       </div>`, null, t('closeBtn')||t('cancel'));
    if($('#waOpen')) $('#waOpen').onclick=()=>{ openWhatsAppApp(); };
    if($('#waFile')) $('#waFile').onclick=()=>{ waFileInput().click(); };
    return;
  }
  toast(hint);
  openWhatsAppApp();
  setTimeout(()=>waFileInput().click(), 400);
}
window.pickWhatsApp=pickWhatsApp;
function applySharedFileTo(sel){
  const file=window._sharedWaFile; if(!file) return false;
  try{ sel=sel||sessionStorage.getItem('waTarget')||'#doc'; }catch(e){ sel=sel||'#doc'; }
  const input=document.querySelector(sel||'#doc');
  if(!input) return false;
  const dt=new DataTransfer(); dt.items.add(file);
  input.files=dt.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
  window._sharedWaFile=null;
  return true;
}
window.applySharedFileTo=applySharedFileTo;
async function consumeSharedWhatsApp(){
  try{
    const cache=await caches.open('share-inbox');
    const res=await cache.match('latest');
    if(!res) return false;
    const blob=await res.blob();
    await cache.delete('latest');
    // A picture left over from an earlier day is dropped, not opened (review 14.12.2026, H20).
    const at=Number(res.headers.get('x-received')||0);
    if(at && Date.now()-at>60*60*1000) return false;
    window._sharedWaFile=new File([blob],'whatsapp.jpg',{type:blob.type||'image/jpeg'});
    return true;
  }catch(e){ return false; }
}
window.consumeSharedWhatsApp=consumeSharedWhatsApp;
// Logout: nothing handed over for one user waits for the next one on a shared device.
async function clearHandovers(){
  window._sharedWaFile=null;
  try{ if(window.WP&&WP.TeiltoolImport&&WP.TeiltoolImport.clear) WP.TeiltoolImport.clear(); }catch(e){}
  try{ const c=await caches.open('share-inbox'); await c.delete('latest'); }catch(e){}
}
window.clearHandovers=clearHandovers;

