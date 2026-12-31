'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),fname='donnes-nom-fixture.json',pname=fname.replace('.json','.pbn'),psha='a'.repeat(40),jsha='b'.repeat(40);
const pbn=Array.from({length:6},(_,i)=>'[Board "'+(i+1)+'"]\n[Dealer "N"]\n[Vulnerable "None"]\n[Deal "N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"]\n[ParContract "N 7S="]\n').join('\n');
const payload=Object.fromEntries(Array.from({length:6},(_,i)=>[String(i+1),{ns:'3SA',noteNs:'fixture-confidentiel'}]));
(async()=>{
 const loads=[],server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');loads.push(u.pathname);if(u.pathname==='/OTHER/'){res.end('OTHER APP');return;}const rel=u.pathname.startsWith('/MVT/')?u.pathname.slice(5):'';const f=path.resolve(root,rel||'index.html');if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/MVT/';
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let external=[],errors=[],revoked=false,changed=false;
 try{
 const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await c.addInitScript(()=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-local-secret');}});
 await c.route('https://api.github.com/**',route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname.toLowerCase();external.push([req.method(),p]);if(req.method()!=='GET')return route.abort();if(revoked)return route.fulfill({status:401,json:{message:'revoked'}});if(p==='/user')return route.fulfill({json:{login:'capgui13'}});if(p.endsWith('/mvt-private'))return route.fulfill({json:{name:'MVT-Private'}});if(p.endsWith('/contents/'))return route.fulfill({json:[{name:fname,type:'file',sha:changed?'c'.repeat(40):jsha},{name:pname,type:'file',sha:psha}]});if(p.endsWith('/contents/'+fname))return route.fulfill({json:{sha:changed?'c'.repeat(40):jsha,content:Buffer.from(JSON.stringify(changed?{...payload,1:{ns:'6SA'}}:payload)).toString('base64')}});if(p.endsWith('/contents/'+pname))return route.fulfill({json:{sha:psha,content:Buffer.from(pbn).toString('base64')}});return route.fulfill({status:404,json:{message:'fixture'}});});
 const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForFunction(()=>hasValidGhToken(),null,{timeout:15000});
 await page.locator('#tournoi-list [data-fname]').first().click();await page.locator('#s-paires.active').waitFor();
 await page.waitForFunction(async ({fname,pname})=>{const a=await privateCacheRead(fname),b=await privateCacheRead(pname);return !!a&&!!b&&!!(await navigator.serviceWorker.getRegistration())?.active;},{fname,pname},{timeout:20000});
 // All cached raw records are ciphertext without the token or cards; SW caches public shell only.
 const disk=await page.evaluate(async()=>{const db=await new Promise((ok,fail)=>{const r=indexedDB.open('MVT-private-session-cache-v1');r.onsuccess=()=>ok(r.result);r.onerror=fail});const rows=await new Promise(ok=>{const r=db.transaction('records').objectStore('records').getAll();r.onsuccess=()=>ok(r.result)});db.close();const keys=await caches.keys(),entries=[];for(const k of keys){const cache=await caches.open(k);entries.push(...(await cache.keys()).map(x=>x.url));}return {rows:rows.map(r=>({...r,blob:Array.from(new Uint8Array(r.blob))})),entries};});
 assert(!JSON.stringify(disk.rows).includes('fixture-local-secret'));assert(!JSON.stringify(disk.rows).includes('fixture-confidentiel'));assert(disk.rows.length>=3);assert(disk.entries.every(x=>x.startsWith(url)));assert(disk.entries.every(x=>!x.includes('api.github.com')));
 // Start actual movement using existing public movement builder, save tour 2.
 await page.evaluate(({fname})=>{cfg={T:1,N:3,R:3,D:2,sens:'NS',mode:'mitchell',relaisLigne:'EO',impair:false};mode='mitchell';sens='NS';sim=buildSim(1,3,3,'mitchell','NS');tourActuel=1;window._donnesFichier=fname;goTo('s-jeu');saveState();},{fname});
 await page.close();await c.setOffline(true);
 const offline=await c.newPage();offline.on('pageerror',e=>errors.push(e.message));await offline.goto(url,{waitUntil:'domcontentloaded'});await offline.waitForFunction(()=>hasValidGhToken()&&offlineAccess(),null,{timeout:10000});
 await offline.waitForFunction(()=>document.getElementById('tournoi-sub').textContent.includes('1 séance(s) en cache'));assert.equal(await offline.locator('#btn-gerer-fichiers').isVisible(),false);assert.equal(await offline.locator('#gmail-import-home').isVisible(),false);
 await offline.locator('#resume-card').click();await offline.waitForFunction(()=>!gameDataUnavailable&&!!document.querySelector('#s-jeu.active'),null,{timeout:10000});
 assert.equal(await offline.evaluate(()=>tourActuel),1);assert.equal(await offline.evaluate(()=>donnesData[1].noteNs),'fixture-confidentiel');
 await offline.locator('#btn-next').click();assert.equal(await offline.evaluate(()=>tourActuel),2);
 await offline.evaluate(()=>openVisu(1));await offline.waitForFunction(()=>document.querySelector('#s-visu.active')&&visuDeals.length===6,{},{timeout:10000});
 assert.equal(await offline.evaluate(()=>visuDeals[0].Board),'1');
 assert.equal(await offline.evaluate(()=>hasAdminGhToken()),false);
 const derived=await offline.evaluate(async ({fname,psha,jsha})=>{
   const cache=window.MVTLocalDetailCache,key='position-fixture';
   const put=await cache.put(fname,psha,jsha,key,{tricks:7});
   return {put,hit:await cache.get(fname,psha,jsha,key),wrong:await cache.get(fname,psha,'f'.repeat(40),key),different:await cache.get(fname,psha,jsha,'other')};
 },{fname,psha,jsha});
 assert.deepEqual(derived,{put:true,hit:{tricks:7},wrong:null,different:null});
 console.log('PASS actual session click, AES-GCM stored data, public shell only, closure/reopening offline, cached session list, resume tour and board, no admin');
 // Reconnect, revoked -> no private data accessible; erase storage, reload offline.
 if(process.env.MVT_CASE==='logout'){
   await offline.evaluate(()=>clearGhTokenAccess());
   await offline.waitForFunction(()=>!hasValidGhToken());
   await offline.close();const locked=await c.newPage();await locked.goto(url);await locked.waitForTimeout(500);
   assert.equal(await locked.evaluate(()=>hasValidGhToken()),false);assert(await locked.locator('#s-public').isVisible());
   assert(external.every(x=>x[0]==='GET'));assert.deepEqual(errors,[]);console.log('PASS explicit logout offline purges and locks reopen');await c.close();return;
 }
 if(process.env.MVT_CASE==='revision'){
   changed=true;await c.setOffline(false);
   await offline.waitForFunction(()=>hasValidGhToken()&&navigator.onLine&&readTournoiCache()?.blobs?.['donnes-nom-fixture.json']==='c'.repeat(40),null,{timeout:15000});
   await offline.waitForFunction(async fname=>(await privateCacheRead(fname))?.sha==='c'.repeat(40),fname,{timeout:10000});
   await offline.waitForFunction(()=>!offlineSyncJob);
   await offline.close();await c.setOffline(true);
   const locked=await c.newPage();await locked.goto(url);
   await locked.waitForFunction(()=>hasValidGhToken()&&document.getElementById('tournoi-sub').textContent.includes('1 séance(s) en cache'));
   assert.equal(await locked.locator('#tournoi-list [data-fname]').count(),1);
   await locked.locator('#resume-card').click();await locked.waitForFunction(()=>!!document.querySelector('#s-jeu.active'));
   await locked.waitForFunction(()=>!gameDataUnavailable);assert.equal(await locked.evaluate(()=>donnesData[1].ns),'6SA');
   console.log('PASS changed revision refreshed, fresh offline session uses new revision');await c.close();return;
 }
 revoked=true;await c.setOffline(false);await offline.waitForFunction(()=>isGhTokenBad()&&!hasValidGhToken());await offline.waitForFunction(()=>document.querySelector('#s-public.active'));
 await offline.waitForFunction(async fname=>!(await privateCacheRead(fname)),fname);
 assert.equal(await offline.evaluate(()=>document.getElementById('visu-content').textContent),'');
 await offline.close();await c.setOffline(true);const locked=await c.newPage();await locked.goto(url);await locked.waitForTimeout(500);assert.equal(await locked.evaluate(()=>hasValidGhToken()),false);assert(await locked.locator('#s-public').isVisible());assert.equal(await locked.locator('#tournoi-token-section').isVisible(),false);
 assert(external.every(x=>x[0]==='GET'));assert.deepEqual(errors,[]);console.log('PASS reconnect revoked, private UI wiped, offline reopen locked, zero network writes and page errors');
 await c.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
