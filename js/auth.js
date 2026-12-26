/* Cloud (Supabase Auth) identity layer -- added 2026-11-08, made the
 * SOLE login gate on 2026-11-13 (see js/app.js's login()/completeLogin()).
 *
 * Design: logging into the app IS signing into this real Supabase Auth
 * identity -- there is no separate local username/password check left
 * (the old dual system was the root cause of the original cross-device
 * report: each device's own, independently-set local password only
 * coincidentally matched the shared cloud password on the one device
 * that first created it). RLS (row level security) on the Supabase side
 * can therefore always tell who is asking, never trusting an anon
 * request (see supabase/rls-fix-proposal/).
 *
 * Company/role scoping is carried in the Supabase Auth user's own
 * app_metadata (company_ids: string[], role: string) -- settable only
 * via the Admin API (a service_role key), never by the signed-in user's
 * own client calls, so a user can never grant themselves access to a
 * company by signing up or changing their own password. See
 * supabase/rls-fix-proposal/provision-user.js for how an owner (using
 * their OWN service_role key, never this process's) assigns that.
 */
/* One sign-in per tab (owner 26.12.2026 00:40: he signed in to a test workshop in one tab, and his other tab left his
 * own account and opened the test workshop at its next reload -- "every page on its own").
 * Until now the SDK kept the session once per browser, so every tab followed the account that signed in last.
 * Now: a tab remembers WHO it is (sessionStorage: survives a reload, belongs to this tab alone). The session of a
 * person is kept once per person on this device, so several tabs of the SAME person still share every refreshed
 * token exactly as before (a refresh token is used once; two copies would end the session). A new tab, or the app
 * opened again, continues with the account that signed in last on this device. Signing out ends that person's session
 * here and never touches a tab of somebody else.
 * The SDK tells other tabs about sign-ins through a channel named after its storage key; with one key per tab no tab
 * is told about another account. Tabs of the same person need no message: each reads the shared session when it asks.
 */
(function(W){
  const WP = W.WP = W.WP || {};
  const TAB = 'tabahAuthTab', WHO = 'tabahAuthWho', LAST = 'tabahAuthLast', PER = 'tabahAuth:';
  // Storage can be closed (private mode, blocked): then this page keeps the value itself, as the SDK would.
  const box = (name) => {
    const spare = new Map();
    return {
      get(k){ try{ const v = W[name].getItem(k); return v === null ? (spare.has(k) ? spare.get(k) : null) : v; }catch(e){ return spare.has(k) ? spare.get(k) : null; } },
      set(k, v){ try{ W[name].setItem(k, v); spare.delete(k); }catch(e){ spare.set(k, v); } },
      del(k){ spare.delete(k); try{ W[name].removeItem(k); }catch(e){} },
    };
  };
  const tab = box('sessionStorage'), device = box('localStorage');
  const parsed = (text) => { try{ const o = JSON.parse(text); return o && typeof o === 'object' ? o : null; }catch(e){ return null; } };
  const idOf = (text) => { const id = parsed(text)?.user?.id; return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : ''; };
  const until = (text) => Number(parsed(text)?.expires_at) || 0;
  // Where versions before 1.90.0 kept the one session of the browser. A page of an old version may still write there.
  function oldKey(){ try{ return 'sb-' + new URL(W.SUPABASE_URL).hostname.split('.')[0] + '-auth-token'; }catch(e){ return ''; } }
  function old(){ const k = oldKey(), v = k ? device.get(k) : null; return v && idOf(v) ? v : null; }
  function key(){
    let k = tab.get(TAB);
    if(!k){ k = 'sb-tab-' + Array.from(W.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''); tab.set(TAB, k); }
    return k;
  }
  // The session of one person on this device; the newer one when an old page has refreshed it meanwhile.
  function sessionOf(id){
    const mine = device.get(PER + id), before = old();
    if(before && idOf(before) === id && until(before) > until(mine)){ device.set(PER + id, before); return before; }
    return mine;
  }
  // Every tab shows the others whose account it has open (a shared lock, gone when the tab closes), so signing out
  // can ask "only this tab or all of them" when the same person works in another tab.
  let held = '', free = null;
  function hold(id){
    if(held === id) return;
    if(free){ free(); free = null; }
    held = id;
    if(!id || !W.navigator?.locks?.request) return;
    try{
      W.navigator.locks.request('tabah-who:' + id, { mode: 'shared' }, () => new Promise((done) => { if(held === id) free = done; else done(); })).catch(() => {});
    }catch(e){}
  }
  async function others(){
    const id = who();
    if(!id || !W.navigator?.locks?.query) return 0;
    try{ return Math.max(0, ((await W.navigator.locks.query()).held || []).filter((l) => l.name === 'tabah-who:' + id).length - 1); }catch(e){ return 0; }
  }
  // Who this tab is: '' = signed out here. A tab that never had an account takes the one that signed in last.
  function who(){
    const mine = tab.get(WHO);
    if(mine !== null){ hold(mine); return mine; }
    const last = device.get(LAST) || idOf(old());
    if(!last || !sessionOf(last)) return '';
    tab.set(WHO, last); hold(last);
    return last;
  }
  // This tab alone leaves its account: the session stays for the other tabs of the same person.
  function leave(){ tab.set(WHO, ''); hold(''); }
  const storage = {
    getItem(k){ if(k !== key()) return tab.get(k); const id = who(); return id ? sessionOf(id) : null; },
    setItem(k, v){
      if(k !== key()) return tab.set(k, v);
      const id = idOf(v);
      if(!id) return;
      device.set(PER + id, v); device.set(LAST, id); tab.set(WHO, id); hold(id);
    },
    removeItem(k){
      if(k !== key()) return tab.del(k);
      const id = who();
      if(id){
        device.del(PER + id);
        if(device.get(LAST) === id) device.del(LAST);
        if(idOf(old()) === id) device.del(oldKey());
      }
      tab.set(WHO, ''); hold('');
    },
  };
  WP.AuthTab = { storage, who, others, leave, options: () => ({ auth: { storage, storageKey: key() } }) };
})(window);

(function(W){
  function client(){ return window.supabaseClient || null; }
  function cloudAuthAvailable(){ return !!client(); }

  function redirectBase(){
    // Works unchanged on localhost during testing and on the real
    // GitHub Pages URL in production -- it's just "this page, with no
    // query/hash", so Supabase's own recovery query/hash params land
    // on top of it. The exact origin+path must also be present in the
    // Supabase project's Auth -> URL Configuration -> Redirect URLs
    // allow-list, or Supabase will refuse to honor it (see
    // fix-report-07's "email delivery & redirect config" section).
    return location.origin + location.pathname;
  }

  // Owner 20.12.2026: sign in with a user name or the e-mail, password at least 4 characters, nothing required.
  // The server function pin-auth checks the short password (5 wrong tries lock the name for 15 minutes) and
  // hands out the long password the auth server knows (supabase/migrations/0024_pin_login.sql). A login that
  // has no short password yet signs in the old way by e-mail and gets it stored right after (same password).
  async function pinAuth(body){
    const sb = client();
    try{
      const r = await sb.functions.invoke('pin-auth', {body});
      if(!r.error) return {ok:true, data:r.data||{}};
      let j=null; try{ j=await r.error.context.json(); }catch(e){}
      return {ok:false, status:(r.error.context&&r.error.context.status)||0, data:j||{}};
    }catch(e){ return {ok:false, status:0, data:{}}; }
  }
  // The short password checked by pin-auth, then the long one at the auth server.
  async function signInPin(name, pin){
    const sb = client();
    const p = await pinAuth({action:'login', name, pin});
    if(!p.ok && p.data.error==='locked') return {ok:false, error:{message:'locked', minutes:p.data.minutes||15}};
    if(!p.ok && p.data.error==='invalid') return {ok:false, error:{message:'Invalid login credentials'}};
    if(p.ok && p.data.email && p.data.password){
      const {data, error} = await sb.auth.signInWithPassword({email:p.data.email, password:p.data.password});
      return error ? {ok:false, error} : {ok:true, user:data.user};
    }
    return {ok:false, legacy:!!(p.ok && p.data.legacy), email:(p.ok && p.data.email) || '', reachable:p.ok};
  }
  async function signInCloud(name, password){
    const sb = client();
    if(!sb || !name) return {ok:false, skipped:true};
    try{
      const first = await signInPin(name, password);
      if(first.ok || first.error) return first;
      // the old sign-in by e-mail (no short password stored yet, or the function cannot be reached)
      const email = first.email || (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(name) ? name : '');
      if(!email) return {ok:false, error:{message:first.reachable?'Invalid login credentials':'offline'}};
      const {data, error} = await sb.auth.signInWithPassword({email, password});
      if(error) return {ok:false, error};
      // From now on the same password goes through pin-auth. Storing it ends this session (the auth server
      // signs a login out everywhere when its password changes), so sign in again right away.
      if(first.reachable && String(password).length>=4){
        const set = await pinAuth({action:'set', pin:password});
        if(set.ok){
          const again = await signInPin(email, password);
          return again.ok ? again : {ok:false, error:{message:'relogin'}};
        }
      }
      return {ok:true, user:data.user};
    }catch(e){ return {ok:false, error:e}; }
  }
  // Store a new password of the signed-in login (settings, set-password link) and sign in again with it.
  async function setPassword(newPassword){
    const sb = client();
    let email = '';
    try{ const {data} = await sb.auth.getUser(); email = (data && data.user && data.user.email) || ''; }catch(e){}
    const p = await pinAuth({action:'set', pin:newPassword});
    if(!p.ok) return {ok:false, error:{message:p.data.error||'offline'}};
    if(email){
      const again = await signInPin(email, newPassword);
      if(!again.ok) return {ok:true, relogin:true};
    }
    return {ok:true};
  }

  // Owner 21.12.2026, settings «Anmeldung»: the user name of this login, and changing user name / password
  // after the current password was checked on the server.
  async function myLogin(){
    const r = await pinAuth({action:'me'});
    return r.ok ? {ok:true, username:String(r.data.username||'')} : {ok:false, error:(r.data&&r.data.error)||'offline'};
  }
  async function changeLogin(o){
    const sb = client();
    let email = '';
    try{ const {data} = await sb.auth.getUser(); email = (data && data.user && data.user.email) || ''; }catch(e){}
    const body = {action:'set', current:String((o&&o.current)||'')};
    if(o && o.username) body.username = String(o.username);
    if(o && o.pin) body.pin = String(o.pin);
    const p = await pinAuth(body);
    if(!p.ok) return {ok:false, error:(p.data&&p.data.error)||'offline', minutes:p.data&&p.data.minutes};
    if(body.pin && email){
      const again = await signInPin(email, body.pin);
      if(!again.ok) return {ok:true, relogin:true};
    }
    return {ok:true};
  }

  // Session restore: a browser that is still signed in (until "logout") does
  // not ask for the password again on every page load. getUser() asks the
  // SERVER whether the stored session is still valid -- a merely stored,
  // expired or revoked session never opens the app.
  async function restoreCloudSession(){
    const sb = client();
    if(!sb) return {ok:false, skipped:true};
    try{
      const {data:s} = await sb.auth.getSession();
      if(!s || !s.session) return {ok:false};
      const {data, error} = await sb.auth.getUser();
      if(error || !data || !data.user || !data.user.email) return {ok:false, error};
      return {ok:true, user:data.user};
    }catch(e){ return {ok:false, error:e}; }
  }

  // The signed-in user's own workshop memberships (RLS returns only its rows).
  // Workshop names come from the login's own metadata (see workshop-admin).
  async function loadMemberships(){
    const sb = client();
    if(!sb) return {ok:false, rows:[], companies:[]};
    try{
      const m = await sb.from('company_memberships').select('company_id,role,active');
      if(!m || m.error || !Array.isArray(m.data)) return {ok:false, rows:[], companies:[]};   // failed is not "no memberships"
      return {ok:true, rows:m.data, companies:[]};
    }catch(e){ return {ok:false, rows:[], companies:[]}; }
  }

  async function signOutCloud(){
    const sb = client();
    if(!sb) return;
    try{ await sb.auth.signOut(); }catch(e){}
  }

  // Login-unification (2026-11-13): there is no "link this device"
  // step anymore -- login (above) already is the cloud sign-in, so the
  // old linkAccountToCloud()/syncCloudPassword() dance (sending THIS
  // device's local password as a guess at the cloud password, then
  // trying to keep a separate local hash in sync with it forever after)
  // is gone outright, not just unused. That guesswork was the actual
  // root cause of the original cross-device report: a second device's
  // independently-set local password only ever coincidentally matched
  // the real cloud password on the one device that first created it.
  //
  // Now that login IS the cloud session,
  // "change password" has exactly one real target -- the cloud account's
  // own password -- instead of a local hash that then had to be kept in
  // sync with it. Only does anything if a cloud session already exists,
  // which it always does for a logged-in user under the new flow.
  async function changeCloudPassword(newPassword){
    const sb = client();
    if(!sb) return {ok:false, skipped:true};
    try{ return await setPassword(newPassword); }catch(e){ return {ok:false, error:e}; }
  }

  // Anti-enumeration by construction: Supabase's resetPasswordForEmail
  // returns the same generic success for a registered or unregistered
  // email (it only errors on things like malformed input or rate
  // limiting), so the caller never learns which case it was -- never
  // branch the UI message on whether this "succeeded" vs not for an
  // unknown-email reason.
  async function requestPasswordReset(email){
    const sb = client();
    if(!sb) return {ok:false, skipped:true};
    try{
      const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: redirectBase()});
      if(error && error.status && error.status!==429) return {ok:false, error};
      return {ok:true};
    }catch(e){ return {ok:false, error:e}; }
  }

  // Supabase redirects back to redirectTo with either a `#access_token=
  // ...&type=recovery` hash (implicit flow) or a `?code=...` query
  // param (PKCE flow) depending on the project's Auth settings. Detect
  // either so the app can show the "set a new password" screen instead
  // of the normal login screen.
  // Owner 04.12.2026: the e-mails link to the app with ?th=<token hash>&type=invite|recovery
  // (supabase/auth-templates/). Opening the page alone consumes nothing -- mail scanners
  // that "click" links in advance no longer use up the one-time link; the token is
  // checked by the server only when the person saves the password (verifyOtp).
  function linkInfo(){
    const hash = location.hash || '';
    const qs = String(location.search || '');
    const param = (k)=>{ const m=qs.match(new RegExp('[?&]'+k+'=([^&#]*)')); try{ return m?decodeURIComponent(m[1]):''; }catch(e){ return ''; } };
    const q = {get:param};
    const th = q.get('th') || '';
    const qtype = q.get('type') || '';
    if(/^[A-Za-z0-9_-]{10,200}$/.test(th) && /^(invite|recovery)$/.test(qtype)) return {kind:'hash', th, type:qtype, invite:qtype==='invite'};
    if(q.get('code')) return {kind:'code', type:'recovery', invite:false};
    if(/type=(recovery|invite)/.test(hash)) return {kind:'implicit', type:/type=invite/.test(hash)?'invite':'recovery', invite:/type=invite/.test(hash)};
    if(/error_code=(otp_expired|access_denied)|error=access_denied/.test(hash) || /error_code=otp_expired/.test(location.search||'')) return {kind:'expired', type:'', invite:false, expired:true};
    return null;
  }
  function isRecoveryLink(){ return !!linkInfo(); }

  // Confirmation link of a self-registered workshop: ?th=<token hash>&type=signup (owner 16.12.2026).
  function signupLinkToken(){
    const m=String(location.search||'').match(/[?&]th=([A-Za-z0-9_-]{10,200})/);
    return (m && /[?&]type=signup(&|$)/.test(String(location.search||''))) ? m[1] : '';
  }
  async function confirmSignup(th){
    const sb = client();
    if(!sb || !th) return {ok:false, skipped:true};
    try{
      const {error} = await sb.auth.verifyOtp({token_hash: th, type: 'signup'});
      return error ? {ok:false, error} : {ok:true};
    }catch(e){ return {ok:false, error:e}; }
  }
  // New workshop registers itself; the server answers the same for every e-mail address.
  async function registerWorkshop(f){
    const sb = client();
    if(!sb) return {ok:false, error:'offline'};
    try{
      const r = await sb.functions.invoke('workshop-signup', {body:f});
      if(r.error){
        let code='offline'; try{ const j=await r.error.context.json(); code=j.error||code; }catch(e){}
        return {ok:false, error:code};
      }
      return {ok:!!(r.data&&r.data.ok), error:''};
    }catch(e){ return {ok:false, error:'offline'}; }
  }

  async function completePasswordReset(newPassword){
    const sb = client();
    if(!sb) return {ok:false, skipped:true};
    try{
      const qs = new URLSearchParams(location.search);
      const code = qs.get('code');
      const info = linkInfo() || {};
      let viaFreshRecovery = false;
      if(info.expired) return {ok:false, error:{message:'expired'}};
      if(info.kind==='hash'){
        // The server checks the one-time token (signature, expiry, not yet used).
        // 17.12.2026: the token is used up by the FIRST successful check. If saving the password
        // then fails (e.g. "same as the old password"), a second try must not check it again --
        // that wrongly showed "link expired". The proven session of this very link is reused.
        if(window._wpRecoveryVerifiedTh===info.th){
          viaFreshRecovery = true;
        } else {
          const {error:vErr} = await sb.auth.verifyOtp({token_hash: info.th, type: info.type});
          if(vErr) return {ok:false, error:vErr};
          window._wpRecoveryVerifiedTh = info.th;
          viaFreshRecovery = true;
        }
      } else if(code){
        // exchangeCodeForSession itself talks to the server, so a
        // bogus/tampered/reused code fails here with a real error --
        // this branch alone proves the link was genuine.
        const {error:exErr} = await sb.auth.exchangeCodeForSession(code);
        if(exErr) return {ok:false, error:exErr};
        viaFreshRecovery = true;
      }
      // Security fix (2026-11-08): for the implicit-flow hash format,
      // merely finding a session (getSession()) is NOT proof the link
      // in THIS URL was valid -- it would just as happily return an
      // unrelated, already-valid session sitting in this browser from
      // something else entirely, letting a garbage/expired/tampered
      // link "succeed" by accident. window._wpRecoveryConfirmed is only
      // ever set by the SDK's own PASSWORD_RECOVERY event, which it
      // fires only after validating the token's signature and expiry
      // against the server -- so require it here.
      if(!viaFreshRecovery && !window._wpRecoveryConfirmed){
        return {ok:false, error:{message:'no-recovery-session'}};
      }
      const {data:sessionData} = await sb.auth.getSession();
      if(!sessionData || !sessionData.session) return {ok:false, error:{message:'no-recovery-session'}};
      const email = sessionData.session.user && sessionData.session.user.email;
      const set = await setPassword(newPassword);
      if(!set.ok) return {ok:false, error:set.error};
      window._wpRecoveryConfirmed=false; // one-time use, like the link itself
      window._wpRecoveryVerifiedTh='';
      return {ok:true, email};
    }catch(e){ return {ok:false, error:e}; }
  }

  function clearRecoveryParamsFromUrl(){
    try{ history.replaceState(null, '', redirectBase()); }catch(e){}
  }

  W.CloudAuth = {
    cloudAuthAvailable, signInCloud, setPassword, myLogin, changeLogin, signOutCloud, restoreCloudSession, loadMemberships,
    changeCloudPassword, requestPasswordReset, isRecoveryLink, linkInfo,
    completePasswordReset, clearRecoveryParamsFromUrl, redirectBase,
    signupLinkToken, confirmSignup, registerWorkshop
  };
})(window.WP=window.WP||{});
