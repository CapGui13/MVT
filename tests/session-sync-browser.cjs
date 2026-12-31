'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),names=['a','b','c','d'].map(x=>'donnes-nom-'+x),variant=x=>x.repeat(40);
const pbn='[Board "1"]\n[Dealer "N"]\n[Vulnerable "None"]\n[Deal "N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"]\n[ParContract "N 7S="]\n';
(async()=>{
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const rel=u.pathname.startsWith('/MVT/')?u.pathname.slice(5):'';const f=path.resolve(root,rel||'index.html');if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/MVT/';
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let reads=[],errors=[],state=0,limitStatus=0;
 const inventory=()=>{const bases=state===0?[0,1,2]:[0,1,3];return bases.flatMap(i=>['json','pbn'].map((ext,j)=>({name:names[i]+'.'+ext,type:'file',sha:variant(state>0&&i===1?'e':'abcd'[i])+String(j)})))};
 try{
 const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await c.addInitScript(()=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-local-secret');}});
 await c.route('https://api.github.com/**',r=>{const p=new URL(r.request().url()).pathname.toLowerCase();assert.equal(r.request().method(),'GET');if(p==='/user')return r.fulfill({json:{login:'capgui13'}});if(p.endsWith('/mvt-private'))return r.fulfill({json:{name:'MVT-Private'}});if(p.endsWith('/contents/'))return r.fulfill({json:inventory()});const f=inventory().find(x=>p.endsWith('/contents/'+x.name));if(f){reads.push(f.name);if(limitStatus&&f.name.startsWith(names[3]))return r.fulfill({status:limitStatus,json:{message:'fixture limit'}});let value=f.name.endsWith('.json')?JSON.stringify({1:{ns:state>0&&f.name.startsWith(names[1])?'6SA':'3SA'}}):pbn;return r.fulfill({json:{sha:f.sha,content:Buffer.from(value).toString('base64')}});}return r.fulfill({status:404,json:{message:'fixture'}});});
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(url);
 await p.waitForFunction(()=>offlineSyncResult?.available===6&&!offlineSyncJob,null,{timeout:15000});
 const first=await p.evaluate(()=>offlineSyncResult);assert.equal(first.failed,0);assert(first.bytes>0);assert.equal(new Set(reads).size,6);
 console.log('Initial automatic synchronization, no session tap',first,'network reads',reads);
 reads=[];await p.reload();await p.waitForFunction(()=>offlineSyncResult?.available===6&&!offlineSyncJob,null,{timeout:15000});
 assert.deepEqual(reads,[]);console.log('Warm startup exact unchanged SHA, zero file requests');
 await p.waitForFunction(()=>!tournoiRun);reads=[];state=1;await p.evaluate(()=>initTournoi());await p.waitForFunction(()=>offlineSyncResult?.available===6&&!offlineSyncJob&&readTournoiCache()?.tous?.some(x=>x.fname==='donnes-nom-d.json'),null,{timeout:15000});
 assert.deepEqual([...new Set(reads)].sort(),[names[1]+'.json',names[1]+'.pbn',names[3]+'.json',names[3]+'.pbn'].sort());
 assert.equal(await p.evaluate(async f=>await privateCacheRead(f),names[2]+'.json'),null);
 assert.equal(await p.evaluate(async f=>JSON.parse((await privateCacheRead(f)).value)[1].ns,names[1]+'.json'),'6SA');
 console.log('Revision + new + deletion: only the 4 updated/new file reads',reads);
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.close();await c.setOffline(true);const off=await c.newPage();off.on('pageerror',e=>errors.push(e.message));await off.goto(url);await off.waitForFunction(()=>hasValidGhToken()&&document.getElementById('tournoi-sub').textContent.includes('3 séance(s) en cache'),null,{timeout:15000});
 assert.equal(await off.locator('#tournoi-list [data-fname]').count(),3);assert.equal(await off.locator('[data-fname="'+names[2]+'.json"]').count(),0);
 await off.locator('[data-fname="'+names[3]+'.json"]').click();await off.locator('#s-paires.active').waitFor();
 assert.equal(await off.evaluate(()=>donnesData[1].ns),'3SA');assert.deepEqual(errors,[]);console.log('All 3 synchronized sessions available after closing and reopening offline');
 await c.close();
 // Rate limit, fresh profile. 403 denied must not grant an offline reopened session.
 for(const status of [429,403]){
   state=1;limitStatus=status;reads=[];
   const c2=await browser.newContext();await c2.addInitScript(()=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-local-secret');}});
   await c2.route('https://api.github.com/**',r=>{const p=new URL(r.request().url()).pathname.toLowerCase();assert.equal(r.request().method(),'GET');if(p==='/user')return r.fulfill({json:{login:'capgui13'}});if(p.endsWith('/mvt-private'))return r.fulfill({json:{name:'MVT-Private'}});if(p.endsWith('/contents/'))return r.fulfill({json:inventory()});const f=inventory().find(x=>p.endsWith('/contents/'+x.name));if(f){reads.push(f.name);if(f.name.startsWith(names[3]))return r.fulfill({status,json:{message:'fixture limit'}});return r.fulfill({json:{sha:f.sha,content:Buffer.from(f.name.endsWith('.json')?JSON.stringify({1:{ns:'3SA'}}):pbn).toString('base64')}});}return r.fulfill({status:404,json:{message:'fixture'}});});
   const q=await c2.newPage();await q.goto(url);await q.waitForFunction(status=>status===403?!hasValidGhToken()&&document.querySelector('#s-public.active')&&localStorage.getItem('mvt_offline_epoch_v1'):offlineSyncResult?.paused&&!offlineSyncJob,status,{timeout:15000});
   const count=reads.length;await q.evaluate(()=>initTournoi());await q.waitForTimeout(500);
   if(status===429)assert(reads.length<=count+1); // existing list count may independently check one missing record; sync does not restart.
   else assert.equal(reads.length,count);
   console.log('PASS rate status',status,status===403?'blocked':'backoff',count);
   await c2.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
