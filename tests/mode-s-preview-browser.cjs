'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..'),names={og:'donnes-nom-og.json',s:'donnes-nom-s.json',shared:'donnes-nom-shared.json',dated:'donnes-20270101.json'};
const sha=(n,repo)=>String(repo==='mvt-s'?names.s===n?'a':names.shared===n?'b':'c':names.og===n?'d':'e').repeat(40);
const boardData=(repo)=>Object.fromEntries(Array.from({length:24},(_,i)=>[i+1,{ns:repo==='mvt-s'?'4C':'3SA',eo:'4P'}]));
const pbn='[Board "1"]\n[Dealer "N"]\n[Vulnerable "None"]\n[Deal "N:AKQJ.T98.765.432 T98.AKQJ.432.765 765.432.AKQJ.T98 432.765.T98.AKQJ"]\n';
(async()=>{
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),match=u.pathname.match(/^\/MVT\/(.*)$/),f=match&&path.resolve(root,match[1]||'index.html');if(!f||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/MVT/';
 const engine=process.env.MVT_BROWSER==='webkit'?webkit:chromium,b=await engine.launch({executablePath:process.env.PW_EXECUTABLE||undefined,headless:true,...(engine===chromium?{args:['--no-sandbox','--disable-dev-shm-usage']}: {})});
 const errors=[],calls=[],writes=[],pwa=process.env.MVT_PREVIEW_PWA==='1';
 async function setup(width,role='admin',denied=false,inventoryDenied=false){
  const mobile=width<600,ctx=await b.newContext({viewport:{width,height:mobile?667:800},serviceWorkers:pwa?'allow':'block',isMobile:mobile,hasTouch:mobile});
  await ctx.addInitScript(({role})=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-'+role);localStorage.setItem('mvt_theme_mode','ffb-dark');}},{role});
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
   if(r.request().method()!=='GET'){writes.push(u.pathname);return r.abort();}
   if(u.hostname!=='api.github.com')return r.abort();
   const p=u.pathname.toLowerCase();calls.push(p);
   if(p==='/user')return r.fulfill({json:{login:'capgui13'}});
   if(p.endsWith('/mvt-private'))return r.fulfill({status:role==='s'?404:200,json:{name:'MVT-Private'}});
   if(p.endsWith('/mvt-s'))return r.fulfill({status:denied?404:200,json:{name:'MVT-S'}});
   const repo=p.includes('/mvt-s/')?'mvt-s':'mvt-private';
   if(repo==='mvt-private'&&role==='s')return r.fulfill({status:404,json:{}});
   const files=repo==='mvt-s'?[names.s,names.shared,names.dated]:[names.og,names.shared];
   const pairs=files.flatMap(n=>[n,n.replace(/\.json$/,'.pbn')].map(name=>({name,sha:sha(n,repo),type:'file'})));
   if(p.endsWith('/contents/')){if(repo==='mvt-s'&&inventoryDenied)return r.fulfill({status:404,json:{}});return r.fulfill({json:pairs});}
   const file=pairs.find(f=>p.endsWith('/contents/'+f.name));
   if(file){const content=file.name.endsWith('.json')?JSON.stringify(boardData(repo)):pbn;return r.fulfill({json:{sha:file.sha,content:Buffer.from(content).toString('base64')}});}
   return r.fulfill({status:404,json:{}});
  });
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));return {ctx,p};
 }
 const list=async p=>await p.locator('#tournoi-list [data-fname]').evaluateAll(nodes=>nodes.map(n=>n.dataset.fname).sort());
 const actualStorage=async p=>p.evaluate(()=>Object.fromEntries(['gh_token','gh_token_scope','gh_token_verified_value','gh_token_bad','bridge_state','bridge_tournoi_list','mvt_theme_mode','mvt_s_large_text','mvt_offline_epoch_v1','mvt_perf_enabled_v1'].map(k=>[k,localStorage.getItem(k)])));
 const modeButton=p=>p.locator('.screen.active .mvt-preview-mode');
 async function checkFooter(p,mode){const f=p.locator('.screen.active .mvt-app-version-row');assert.equal(await f.locator('.mvt-loaded-version').textContent(),await p.evaluate(()=>{const v=document.querySelector('meta[name=mvt-app-version]').content;return 'Version '+v.slice(0,10)+' · '+v.match(/-(r\d+)-/)[1]}));assert.equal(await f.locator('.mvt-safe-area-info').count(),0);assert.equal(await f.getByText('Actualiser MVT',{exact:true}).isVisible(),await p.evaluate(()=>hasValidGhToken()));assert.equal(await f.locator('.mvt-loaded-version').isVisible(),await p.evaluate(()=>hasValidGhToken()));if(mode){assert(await modeButton(p).isVisible());assert.equal(await modeButton(p).textContent(),mode);}else assert.equal(await modeButton(p).isVisible(),false);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 try{
 for(const width of pwa?[375]:[320,375,1280]){
  const {ctx,p}=await setup(width);await p.goto(url);await p.waitForFunction(()=>hasAdminGhToken()&&offlineSyncResult?.available===4&&!offlineSyncJob,null,{timeout:25000});assert.deepEqual(await list(p),[names.og,names.shared].sort());await checkFooter(p,'Mode S');if(pwa){await p.evaluate(()=>navigator.serviceWorker.ready);if(!await p.evaluate(()=>!!navigator.serviceWorker.controller)){await p.reload();await p.waitForFunction(()=>hasAdminGhToken()&&offlineSyncResult?.available===4&&!offlineSyncJob);}assert(await p.evaluate(()=>!!navigator.serviceWorker.controller));}
  // A pre-existing OG movement must survive the preview. It is not
  // inspected or expired by the preview.
  const saved={cfg:{R:8},tourActuel:2,mode:'mitchell',donnesFichier:names.og,scope:'capgui13/MVT-Private',ts:Date.now()};
  await p.evaluate(s=>localStorage.setItem('bridge_state',JSON.stringify(s)),saved);
  const before=await actualStorage(p);
  assert(await p.evaluate(async n=>!!await privateCacheRead(n),names.og));
  const callStart=calls.length;await Promise.all([p.waitForURL(/mvt_preview_s=1/),modeButton(p).click()]);
  await p.waitForFunction(()=>hasValidGhToken()&&isRestrictedGhToken()&&document.querySelectorAll('#tournoi-list [data-fname]').length===2,null,{timeout:15000});
  assert.equal(await p.evaluate(()=>hasAdminGhToken()),false);assert.deepEqual(await list(p),[names.s,names.shared].sort());if(pwa)assert(await p.evaluate(()=>!!navigator.serviceWorker.controller));
  assert.equal((await actualStorage(p)).bridge_state,before.bridge_state);assert.equal((await actualStorage(p)).bridge_tournoi_list,before.bridge_tournoi_list);
  assert.equal(await p.locator('#s-tournoi-resume').isVisible(),false);assert.equal(await p.locator('#btn-gerer-fichiers').isVisible(),false);assert.equal(await p.locator('#gmail-home-header button[onclick="openGen2Fresh();"]').isVisible(),false);
  assert(await p.locator('#mvt-s-large-toggle').isVisible());await checkFooter(p,'Mode OG');
  const adminDataRequests=calls.slice(callStart).filter(x=>x.includes('/mvt-private/contents/'));assert.deepEqual(adminDataRequests,[]);
  // Settings must never expose or change the administrator token.
  await p.locator('#btn-params').click();assert.equal(await p.locator('#mvt-token-fields').isVisible(),false);assert.equal(await p.locator('#mvt-token-save').isVisible(),false);assert.equal(await p.locator('#mvt-token-clear').isVisible(),false);
  assert.equal(await p.locator('#modal-token-input').getAttribute('data-full'),null);
  await p.getByRole('button',{name:'Mode FFB',exact:true}).click();
  await p.getByRole('button',{name:'Fermer',exact:true}).click();await p.locator('#mvt-s-large-toggle').click();
  // Same filename in both repositories must load the version from S.
  await p.locator('[data-fname="'+names.shared+'"]').click();await p.locator('#s-paires.active').waitFor();
  assert.equal(await p.evaluate(()=>donnesData[1].ns),'4C');
  // No admin write even if an exposed JavaScript handler is called.
  assert.equal((await p.evaluate(()=>ghUpload('donnes-test.json','{}'))).ok,false);assert.equal(await p.evaluate(async()=>{try{await commitSessionRename({token:getToken(),repo:'MVT-S',user:getGhContext().owner,files:[]},'donnes-nom-faux');return false;}catch(e){return /Accès arbitre/.test(e.message);}}),true);
  await p.evaluate(async()=>{try{await readGitHubJSON('https://api.github.com/repos/capgui13/MVT-Private/contents/nope',{method:'PUT'});throw Error('unexpected write');}catch(e){if(!String(e.message).includes('Mode S'))throw e;}});
  await p.evaluate(()=>{cfg={R:8};tourActuel=4;mode='mitchell';saveState();});assert.equal(await p.evaluate(()=>JSON.parse(MVTPreviewStorage.getItem('bridge_state')).tourActuel),4);
  assert.equal((await actualStorage(p)).bridge_state,before.bridge_state);
  // Return home, then OG. The return action is not a permission escalation.
  await p.evaluate(()=>goTo('s-tournoi'));await modeButton(p).waitFor();
  await Promise.all([p.waitForURL(x=>!x.searchParams.has('mvt_preview_s')),modeButton(p).click()]);
  await p.waitForFunction(()=>hasAdminGhToken()&&offlineSyncResult?.available===4&&!offlineSyncJob,null,{timeout:25000});await checkFooter(p,'Mode S');
  assert.deepEqual(await list(p),[names.og,names.shared].sort());const after=await actualStorage(p);
  for(const k of ['gh_token','gh_token_scope','gh_token_verified_value','gh_token_bad','bridge_state','mvt_theme_mode','mvt_s_large_text','mvt_offline_epoch_v1'])assert.equal(after[k],before[k],k);
  assert(await p.evaluate(async n=>!!await privateCacheRead(n),names.og));await ctx.close();
  console.log('Mode S / OG exact scope, same-name isolation, preserved token/caches/preferences/movement:',width);
 }
 // Actual S has no preview toggle (even with a manually typed parameter).
 {const {ctx,p}=await setup(375,'s');await p.goto(url);await p.waitForFunction(()=>isRestrictedGhToken()&&hasValidGhToken()&&document.querySelectorAll('#tournoi-list [data-fname]').length===2);await checkFooter(p,null);assert.deepEqual(await list(p),[names.s,names.shared].sort());await p.goto(url+'?mvt_preview_s=1');await p.waitForFunction(()=>isRestrictedGhToken()&&hasValidGhToken());await checkFooter(p,null);assert.equal(await p.evaluate(()=>!!MVTPreviewS),false);await ctx.close();console.log('Real S token: no Mode OG, restricted list even with query flag');}
 // Network loss in preview: do not unlock the OG cache, even if an
 // authenticated admin grant is cached. Restore S after live re-verification.
 {const {ctx,p}=await setup(375);await p.goto(url);await p.waitForFunction(()=>hasAdminGhToken()&&offlineSyncResult?.available===4&&!offlineSyncJob,null,{timeout:25000});const before=await actualStorage(p);await Promise.all([p.waitForURL(/mvt_preview_s=1/),modeButton(p).click()]);await p.waitForFunction(()=>hasValidGhToken()&&MVTPreviewS);await ctx.setOffline(true);await p.waitForFunction(()=>!hasValidGhToken()&&document.querySelector('#s-public.active'));assert.deepEqual(await list(p),[]);await checkFooter(p,'Mode OG');assert.equal((await actualStorage(p)).mvt_offline_epoch_v1,before.mvt_offline_epoch_v1);await ctx.setOffline(false);await p.waitForFunction(()=>hasValidGhToken()&&MVTPreviewS&&document.querySelectorAll('#tournoi-list [data-fname]').length===2);assert.deepEqual(await list(p),[names.s,names.shared].sort());await ctx.close();console.log('Preview offline: no OG grant/data, return online shows S only');}
 // Cached document opened with the preview query while offline:
 // Mode OG remains available immediately, no OG grant or private list.
 {const {ctx,p}=await setup(375);await p.goto(url);await p.waitForFunction(()=>hasAdminGhToken()&&offlineSyncResult?.available===4&&!offlineSyncJob,null,{timeout:25000});const before=await actualStorage(p);await ctx.addInitScript(()=>{if(new URLSearchParams(location.search).has('mvt_preview_s'))Object.defineProperty(navigator,'onLine',{get:()=>false});});const callStart=calls.length;await p.goto(url+'?mvt_preview_s=1');await p.waitForFunction(()=>MVTPreviewS&&!hasValidGhToken()&&document.querySelector('#s-public.active'));await checkFooter(p,'Mode OG');assert.deepEqual(await list(p),[]);assert.equal((await actualStorage(p)).mvt_offline_epoch_v1,before.mvt_offline_epoch_v1);assert.deepEqual(calls.slice(callStart).filter(x=>x.includes('/contents/')),[]);await ctx.close();console.log('Cached preview document without network: immediate OG return, no private reads');}
 // No S authorization and a revoked/denied directory: fail closed.
 for(const inventoryDenied of [false,true]){const {ctx,p}=await setup(375,'admin',!inventoryDenied,inventoryDenied);await p.goto(url);await p.waitForFunction(()=>hasAdminGhToken()&&document.querySelectorAll('#tournoi-list [data-fname]').length===2);await p.evaluate(()=>localStorage.setItem('mvt_perf_enabled_v1','1'));const before=await actualStorage(p);await Promise.all([p.waitForURL(/mvt_preview_s=1/),modeButton(p).click()]);await p.waitForFunction(()=>MVTPreviewS===true&&!hasValidGhToken()&&document.querySelector('#s-public.active')&&document.querySelector('#par-toast.show'),null,{timeout:20000}).catch(async()=>{await p.waitForFunction(()=>MVTPreviewS===true&&!hasValidGhToken()&&document.querySelector('#s-public.active'));});assert.equal(await p.evaluate(()=>hasAdminGhToken()),false);assert.deepEqual(await list(p),[]);await checkFooter(p,'Mode OG');assert.equal((await actualStorage(p)).gh_token_scope,before.gh_token_scope);assert.equal((await actualStorage(p)).mvt_perf_enabled_v1,'1');await ctx.close();console.log('Denied S',inventoryDenied?'directory':'repo','fails closed, OG token retained');}
 assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);console.log('PASS: no mutation requests, no page errors');
 }finally{await b.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1)});
