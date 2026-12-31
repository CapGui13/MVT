'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(process.env.MVT_DELETE_BROWSER_ROOT||path.resolve(__dirname,'..')),hex=c=>c.repeat(40);
const target='donnes-nom-session-fixture',other='donnes-nom-seance-conservee',j=target+'.json',p=target+'.pbn',oj=other+'.json',op=other+'.pbn';
const J=hex('a'),P=hex('b'),OJ=hex('c'),OP=hex('d'),HEAD=hex('e'),TREE=hex('f'),NEXT=hex('1'),COMMIT=hex('2'),MOVED=hex('3');
const pbn=Array.from({length:24},(_,i)=>'[Board "'+(i+1)+'"]\n[Dealer "N"]\n[Vulnerable "None"]\n[Deal "N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"]\n[ParContract "N 7S="]\n').join('\n');
const json=JSON.stringify(Object.fromEntries(Array.from({length:24},(_,i)=>[i+1,{ns:'3SA',noteNs:'fixture-'+(i+1)}])));
const item=(path,sha,type='blob',mode='100644')=>({path,sha,type,mode});
const untouched=item('gmail-import',hex('4'),'tree','040000');
const raw=[item(j,J),item(p,P),item(oj,OJ),item(op,OP),untouched];
(async()=>{let b;const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const m=u.pathname.match(/^\/MVT\/(.*)$/);if(!m){res.writeHead(404);res.end();return;}const f=path.resolve(root,m[1]||'index.html');if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/MVT/';
try{b=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
for(const scenario of (process.env.MVT_DELETE_SCENARIO?[process.env.MVT_DELETE_SCENARIO]:['success','conflict','failure','changed','gone','revoked','uncertain','orphan','orphan-pbn','busy'])){
 const mobile=scenario!=='conflict',context=await b.newContext({viewport:{width:mobile?375:1280,height:mobile?667:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 const errors=[],writes=[],reads=[];let head=HEAD,tree=scenario==='orphan'?raw.filter(f=>f.path!==p):raw.map(x=>({...x})),newEntries=null,auth=true,releasePatch,patchWait=scenario==='busy'?new Promise(r=>releasePatch=r):null,patchStarted=false;
 await context.addInitScript(()=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-local-secret');}});
 await context.route('https://api.github.com/**',async route=>{const req=route.request(),u=new URL(req.url()),method=req.method(),pa=u.pathname,api=pa.split('/repos/capgui13/MVT-Private/')[1],body=req.postDataJSON();
  if(method==='GET')reads.push(pa);else writes.push({path:api,method,body});assert.notEqual(method,'DELETE');
  const send=(json,status=200)=>route.fulfill({status,json});
  if(pa==='/user')return send({login:'capgui13'});
  if(pa.endsWith('/MVT-Private'))return send(auth?{name:'MVT-Private'}:{message:'revoked'},auth?200:401);
  if(api==='contents/')return send(tree.filter(x=>x.type==='blob').map(x=>({name:x.path,sha:x.sha,type:'file'})));
  if(api?.startsWith('contents/')){const name=decodeURIComponent(api.slice('contents/'.length));const x=tree.find(x=>x.path===name);if(x)return send({sha:x.sha,content:Buffer.from(name.endsWith('.json')?json:pbn).toString('base64')});return send({message:'fixture unavailable'},404);}
  if(api==='git/ref/heads/main'){
   if(scenario==='revoked'){auth=false;return send({message:'revoked'},401);}return send({object:{sha:head}});
  }
  if(api==='git/commits/'+HEAD)return send({tree:{sha:TREE}});
  if(api==='git/commits/'+COMMIT)return send({tree:{sha:NEXT}});
  if(api==='git/trees/'+TREE)return send({truncated:false,tree});
  if(api==='git/trees/'+NEXT)return send({truncated:false,tree:newEntries});
  if(api==='git/trees'&&method==='POST'){
   assert.equal(body.base_tree,TREE);const expected=scenario==='orphan'?[j]:scenario==='orphan-pbn'?[p]:[j,p];assert.deepEqual(body.tree.map(f=>f.path).sort(),expected.sort());assert(body.tree.every(f=>f.sha===null&&f.type==='blob'));newEntries=tree.filter(f=>!body.tree.some(d=>d.path===f.path));return send({sha:NEXT});
  }
  if(api==='git/commits'&&method==='POST'){assert.deepEqual(body.parents,[HEAD]);assert.equal(body.tree,NEXT);if(scenario==='failure')return send({message:'fail before commit'},503);return send({sha:COMMIT});}
  if(api==='git/refs/heads/main'&&method==='PATCH'){
   assert.deepEqual(body,{sha:COMMIT,force:false});patchStarted=true;if(patchWait)await patchWait;
   if(scenario==='conflict'){head=MOVED;return send({message:'non fast-forward'},422);}
   head=COMMIT;tree=newEntries;if(scenario==='uncertain')return route.abort('failed');return send({object:{sha:head}});
  }
  return send({message:'fixture'},404);
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto(url);await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!!document.querySelector('#s-tournoi.active'));
 await page.waitForFunction(()=>offlineSyncResult&&!offlineSyncJob);await page.evaluate(()=>navigator.serviceWorker.ready);
 if(!await page.evaluate(()=>!!navigator.serviceWorker.controller)){await page.reload();await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!offlineSyncJob&&!!navigator.serviceWorker.controller);}
 // Establish actual saved movement for target; the other cached files and a derived report must survive.
 await page.locator('#tournoi-list [data-fname="'+j+'"]').click();await page.locator('#s-paires.active').waitFor();await page.locator('#f-paires').fill('12');await page.locator('#options-list .option-btn').filter({hasText:/Guéridon/}).first().click();if(await page.locator('#s-tours.active').count())await page.locator('#tours-list button').first().click();await page.locator('#s-config.active').waitFor();await page.locator('#f-table').fill('1');await page.locator('#s-config button[onclick="start()"]').click();await page.locator('#s-jeu.active').waitFor();await page.locator('#btn-next').click();await page.waitForFunction(()=>tourActuel===1&&document.getElementById('d-tour').textContent==='2');
 await page.reload();await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!offlineSyncJob&&!!document.querySelector('#s-tournoi.active'));await page.locator('#s-tournoi-resume').waitFor();
 const deps=await page.evaluate(async ({j,p,oj,op,J,P,OJ,OP})=>{const {owner,repo}=getGhContext(),t=getToken(),c=window.MVTPrivateCache;const targetKey='local-detail/'+P+'-'+J+'/fixture';const otherKey='local-detail/'+OP+'-'+OJ+'/fixture';return {target:await window.MVTLocalDetailCache.put(j,P,J,'fixture',{tricks:7}),other:await window.MVTLocalDetailCache.put(oj,OP,OJ,'fixture',{tricks:8}),targetStored:!!await c.read(owner,repo,t,targetKey),otherStored:!!await c.read(owner,repo,t,otherKey)};},{j,p,oj,op,J,P,OJ,OP});
 assert.equal(deps.otherStored,true);assert.equal(deps.targetStored,scenario!=='orphan');
 if(scenario==='orphan-pbn')tree=tree.filter(f=>f.path!==j);
 await page.locator('#btn-gerer-fichiers').click();await page.locator('#s-delete.active').waitFor();const deleteButton=page.locator('#delete-list [data-fname="'+(scenario==='orphan-pbn'?'':j)+'"] button[onclick*="delGroup"]');await deleteButton.waitFor();
 // Cancellation never accesses write endpoints.
 await deleteButton.click();await page.locator('#mvt-dialog[open] button[value="cancel"]').click();assert.equal(writes.length,0);
 if(scenario==='changed')tree=tree.map(f=>f.path===j?{...f,sha:hex('5')}:f);
 if(scenario==='gone')tree=tree.filter(f=>f.path!==p&&f.path!==j);
 await deleteButton.click();await page.locator('#mvt-dialog[open] #mvt-dialog-ok').click();
 if(scenario==='busy'){
  await page.waitForFunction(()=>sessionDeleteBusy);await page.locator('#s-delete .back-btn').click();await page.locator('#s-tournoi.active').waitFor();await page.locator('#s-tournoi button').filter({hasText:'Actualiser MVT'}).click();assert((await page.locator('#par-toast').textContent()).includes('opération en cours'));assert(!await page.locator('#mvt-update-cover').count());assert.equal(await page.evaluate(()=>mvtUpdateAtRest()),false);releasePatch();
 }
 await page.locator('#mvt-dialog[open]').waitFor({state:'hidden'});
 await page.waitForFunction(()=>!sessionDeleteBusy&&(/Suppression|Séance supprimée|La liste a changé/.test(document.getElementById('par-toast').textContent)||!hasValidGhToken()),null,{timeout:15000});
 if(['success','uncertain','orphan','orphan-pbn','busy'].includes(scenario)){
  assert(tree.every(f=>![j,p].includes(f.path)));assert.deepEqual(tree,[...raw.filter(f=>f.path===oj||f.path===op||f.path==='gmail-import')]);
  assert.equal(writes.filter(w=>w.method==='PATCH').length,1);assert.equal(writes.length,3);assert.equal(await page.evaluate(()=>localStorage.getItem('bridge_state')),null);
  if(scenario!=='busy')assert.equal(await page.locator('#delete-list [data-fname="'+j+'"]').count(),0);
  assert.equal(await page.locator('#tournoi-list [data-fname="'+j+'"]').count(),0);assert(!(await page.locator('#s-tournoi-resume').isVisible()));
  const cache=await page.evaluate(async ({j,p,oj,op,J,P,OJ,OP})=>{const {owner,repo}=getGhContext(),token=getToken(),c=window.MVTPrivateCache,dir=readTournoiCache();return {j:!!await privateCacheRead(j),p:!!await privateCacheRead(p),oj:!!await privateCacheRead(oj),op:!!await privateCacheRead(op),tb:!!await c.read(owner,repo,token,'local-detail/'+P+'-'+J+'/fixture'),ob:!!await c.read(owner,repo,token,'local-detail/'+OP+'-'+OJ+'/fixture'),listed:dir.tous.map(f=>f.fname),pbnPaths:Object.keys(dir.pbnBlobs||{})};},{j,p,oj,op,J,P,OJ,OP});
  assert.deepEqual(cache,{j:false,p:false,oj:true,op:true,tb:false,ob:true,listed:[oj],pbnPaths:[op]});
  if(scenario==='success'){
   await page.close();await context.setOffline(true);const off=await context.newPage();off.on('pageerror',e=>errors.push(String(e)));await off.goto(url);await off.waitForFunction(()=>hasValidGhToken()&&document.getElementById('tournoi-sub').textContent.includes('1 séance(s) en cache'));assert.equal(await off.locator('#tournoi-list [data-fname="'+j+'"]').count(),0);assert.equal(await off.locator('#tournoi-list [data-fname="'+oj+'"]').count(),1);await off.locator('#tournoi-list [data-fname="'+oj+'"]').click();await off.locator('#s-paires.active').waitFor();assert.equal(await off.evaluate(()=>donnesData[1].ns),'3SA');
  }
 }else if(scenario==='revoked'){
  assert.equal(writes.length,0);assert(await page.locator('#s-public.active').count());assert(!await page.evaluate(()=>hasValidGhToken()));assert.equal(await page.locator('#tournoi-list [data-fname]').count(),0);
 }else{
  assert((await page.locator('#par-toast').textContent()).includes('Suppression'));
  if(scenario==='conflict')assert.equal(writes.filter(w=>w.method==='PATCH').length,1);else assert.equal(writes.filter(w=>w.method==='PATCH').length,0);
  if(scenario==='changed'||scenario==='gone')assert.equal(writes.length,0);
  if(['conflict','failure'].includes(scenario)){assert.deepEqual(tree,raw);assert.equal(await page.locator('#delete-list [data-fname="'+j+'"]').count(),1);assert(await page.evaluate(()=>!!localStorage.getItem('bridge_state')));assert(await page.evaluate(async j=>!!await privateCacheRead(j),j));}
 }
 assert.deepEqual(errors,[]);console.log('PASS browser',scenario,'writes',writes.map(w=>w.method).join(',')||'none','session/cache state exact');await context.close();
}
}finally{await b?.close();server.close();}})().catch(e=>{console.error(e);process.exit(1)});
