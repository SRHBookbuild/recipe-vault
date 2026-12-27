/* Recipe Vault uses its own browser session key and owner-scoped Supabase state. */
const RV_URL = 'https://srkmqaprzqgvwsnzofhi.supabase.co';
const RV_KEY = 'sb_publishable_-27XgckckbIlYF5gCEcnJA_XKw1kvNA';
const RV_TABLE = 'recipe_vault_state';
let rvClient, rvUser = null, rvEpoch = 0, rvRevision = 0, rvTitles = Object.create(null);
let rvBusy = false, rvReady = false, rvLoading = false;
const el = id => document.getElementById(id);
const showStatus = s => { el('syncStatus').textContent = s; };
const loginStatus = s => { el('loginStatus').textContent = s; };
function lockVault(message) {
  rvEpoch++; rvUser = null; rvReady = false; rvBusy = false; rvLoading = false;
  cust = []; groc = []; base = []; rvTitles = Object.create(null); rvRevision = 0;
  el('privateApp').hidden = true; el('privateApp').inert = true;
  el('authPanel').hidden = false; el('grid').replaceChildren();
  for (const modal of document.querySelectorAll('.bg')) modal.classList.remove('open');
  el('vBody').replaceChildren(); el('gBody').replaceChildren();
  el('vTit').textContent='Recipe'; el('titleInput').value=''; el('q').value='';
  document.querySelector('#mAdd form').reset();
  el('account').textContent = ''; loginStatus(message);
}
function applyVault(row) {
  cust = Array.isArray(row.custom_recipes) ? row.custom_recipes : [];
  groc = Array.isArray(row.grocery) ? row.grocery : [];
  rvTitles = Object.assign(Object.create(null), row.titles || {});
  rvRevision = row.revision;
}
async function readVault(uid) {
  const {data,error} = await rvClient.from(RV_TABLE).select('custom_recipes,grocery,titles,revision').eq('user_id',uid).maybeSingle();
  if(error) throw error;
  if(!data) throw new Error('Vault not found. Sign in again to initialise it.');
  return data;
}
async function enterVault(session) {
  if(!session?.user) { lockVault('Sign in to access your recipes.'); return; }
  if(rvUser?.id === session.user.id && (rvReady || rvLoading)) return;
  lockVault('Verifying account…');
  const epoch = rvEpoch;
  rvUser = session.user; rvLoading = true;
  try {
    const {data,error} = await rvClient.auth.getUser();
    if(epoch !== rvEpoch) return;
    if(error || !data.user || data.user.id !== session.user.id || data.user.is_anonymous) throw new Error('Unable to verify this account.');
    rvUser = data.user;
    const uid = rvUser.id;
    const created = await rvClient.from(RV_TABLE).upsert({user_id:uid},{onConflict:'user_id',ignoreDuplicates:true});
    if(created.error) throw created.error;
    const row = await readVault(uid);
    const response = await fetch('recipes.json',{cache:'no-cache'});
    if(!response.ok) throw new Error('Could not load the recipe catalogue.');
    const catalogue = getArr(await response.json());
    if(epoch !== rvEpoch) return;
    applyVault(row); base = catalogue; rvReady = true; rvLoading = false;
    el('account').textContent = rvUser.email || 'Signed in';
    el('authPanel').hidden = true; el('privateApp').hidden = false; el('privateApp').inert = false;
    showStatus('Synced'); updGroc(); render();
    el('legacyImport').hidden = !hasLegacy();
    if(location.hash !== '#vault') history.replaceState(null,'',location.pathname + location.search + '#vault');
  } catch(e) { if(epoch === rvEpoch) lockVault('Could not open vault: '+(e.message || 'Please retry.')); }
}
async function startAuth() {
  lockVault('Checking sign-in…');
  if(!window.supabase?.createClient){loginStatus('Authentication failed to load. Refresh to retry.');return;}
  try {
    rvClient = window.supabase.createClient(RV_URL,RV_KEY,{auth:{storageKey:'recipe-vault-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    rvClient.auth.onAuthStateChange((event,session)=>{
      // Defer SDK calls until its event callback releases the auth lock.
      if(event==='SIGNED_OUT' || !session) {lockVault('Sign in to access your recipes.');return;}
      setTimeout(()=>enterVault(session),0);
    });
    el('loginForm').addEventListener('submit',async e=>{
      e.preventDefault(); el('loginButton').disabled=true;
      try{
        const redirect = location.origin+location.pathname;
        const {error}=await rvClient.auth.signInWithOtp({email:el('email').value.trim(),options:{emailRedirectTo:redirect,shouldCreateUser:false}});
        if(error) throw error;
        loginStatus('Check your inbox and open the sign-in link on this device.');
      }catch(e){loginStatus(e.message || 'Could not send sign-in link.');}
      finally{el('loginButton').disabled=false;}
    });
    el('logout').addEventListener('click',async()=>{
      if(rvBusy) return;
      lockVault('Signing out…');
      const {error}=await rvClient.auth.signOut({scope:'local'});
      if(error){loginStatus('Sign-out failed. Retry before leaving this device.');el('retryLogout').hidden=false;}
      else {el('retryLogout').hidden=true; history.replaceState(null,'',location.pathname+'#login');}
    });
    el('retryLogout').onclick=async()=>{
      const {error}=await rvClient.auth.signOut({scope:'local'});
      if(error) loginStatus('Sign-out still failed. Retry when connected.');
      else {el('retryLogout').hidden=true; loginStatus('Signed out.');}
    };
    window.addEventListener('focus',refreshVault);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshVault();});
    setInterval(()=>{if(!document.hidden) refreshVault();},20000);
  }catch(e){lockVault('Authentication unavailable. Refresh to retry.');}
}
// Returning from the file picker can start a read just before Import JSON.
let refreshGeneration=0;
async function refreshVault() {
  if(!rvReady || rvBusy || rvLoading || document.querySelector('.bg.open')) return;
  const epoch=rvEpoch, uid=rvUser.id, generation=++refreshGeneration;
  rvLoading=true;
  try{
    const row=await readVault(uid);
    if(epoch!==rvEpoch || generation!==refreshGeneration || rvBusy) return;
    if(row.revision!==rvRevision){applyVault(row);updGroc();render();}
    showStatus('Synced');
  }catch(e){if(epoch===rvEpoch && generation===refreshGeneration)showStatus('Sync unavailable — retry when connected');}
  finally{if(epoch===rvEpoch && generation===refreshGeneration)rvLoading=false;}
}
async function saveVault(next) {
  if(!rvReady || rvBusy){alert('Vault is busy. Please try again shortly.');return false;}
  const epoch=rvEpoch, uid=rvUser.id, revision=rvRevision;
  // Ignore any outstanding background read, including late errors. The
  // revision condition below still prevents overwriting another device.
  ++refreshGeneration;
  rvLoading=false;
  rvBusy=true; el('privateApp').inert=true; showStatus('Saving…');
  try {
    const payload={custom_recipes:next.cust??cust,grocery:next.groc??groc,titles:next.titles??rvTitles,revision:revision+1,updated_at:new Date().toISOString()};
    const {data,error}=await rvClient.from(RV_TABLE).update(payload).eq('user_id',uid).eq('revision',revision).select('custom_recipes,grocery,titles,revision').maybeSingle();
    if(epoch!==rvEpoch) return false;
    if(error) throw error;
    if(!data){
      const latest=await readVault(uid);
      if(epoch!==rvEpoch)return false;
      applyVault(latest);
      updGroc();render();
      showStatus('Updated from another device');
      alert('Another device saved changes first. The latest vault was loaded; please retry your edit.');
      return false;
    }
    applyVault(data);updGroc();render();showStatus('Saved to cloud');return true;
  }catch(e){
    if(epoch===rvEpoch){showStatus('Not saved — retry');alert('Changes were not confirmed by the cloud. Retry when connected.');}
    return false;
  }finally{if(epoch===rvEpoch){rvBusy=false;el('privateApp').inert=false;}}
}
function legacyData(){
  const read=key=>{try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value:[];}catch{return [];}};
  const titles=Object.create(null);
  for(const r of base){const key=titleKey(r);const value=localStorage.getItem(key);if(value)titles[key]=value;}
  return {cust:read(SK),groc:read(GK),titles};
}
function hasLegacy(){try{const d=legacyData();return !!(d.cust.length||d.groc.length||Object.keys(d.titles).length);}catch{return false;}}
async function importLegacy(){
  if(!rvReady || !confirm('Import this browser’s previous recipes, grocery items and title edits into the signed-in account? Only continue if this local data belongs to you. Existing cloud entries take priority.'))return;
  try{
    const previous=legacyData();
    const existing=new Set(cust.map(r=>String(r.id)));
    const additions=[];
    for(const r of previous.cust){if(!r || typeof r!=='object')continue;const id=String(r.id||'c-'+crypto.randomUUID());if(!existing.has(id)){existing.add(id);additions.push({...r,id,_c:true});}}
    const titles=Object.assign(Object.create(null),previous.titles,rvTitles);
    const grocery=[...new Set([...groc,...previous.groc.filter(x=>typeof x==='string')])];
    if(await saveVault({cust:[...cust,...additions],groc:grocery,titles})){
      el('legacyImport').hidden=true;
      alert('Previous browser data imported. The original local data remains as a backup.');
    }
  }catch(e){alert('Could not import browser data. No local data was deleted.');}
}
