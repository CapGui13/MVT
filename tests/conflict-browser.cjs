'use strict';
// Synthetic fixture only: all GitHub requests intercepted, including writes.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),fname='donnes-nom-conflict-test.json';
const mime={'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'};
(async()=>{
 const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
 });
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let passed=0;
 try{
  for(const [name,width,mode] of [['desktop',1366,'both'],['mobile',390,'both'],['mobile narrow',320,'cancel'],['desktop',1366,'race'],['desktop',1366,'refusal'],['mobile',390,'escape'],['desktop',1366,'independent'],['mobile narrow',320,'long'],['desktop',1366,'revoked']]){
   const mobile=width<600,ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:844},hasTouch:mobile,isMobile:mobile});
   const errors=[],native=[],writes=[],unexpected=[];
   let base={5:{ns:'3SA',eo:'4C',noteNs:'ancien NS',noteEo:'ancien EO'},6:{ns:'4P',eo:'3SA',noteNs:'ancien 6',noteEo:'ancien 6 EO'}};
   let remote=structuredClone(base),sha='old-json',head='head',pendingData,tree;
   await ctx.addInitScript(()=>{localStorage.setItem('gh_token','fixture-local');localStorage.setItem('gh_token_verified_value','fixture-local');localStorage.setItem('gh_token_scope','MVT-Private');});
   await ctx.route('**/*',async r=>{
    const url=r.request().url(),method=r.request().method();
    if(url.startsWith(origin))return r.continue();
    if(!url.startsWith('https://api.github.com/'))return r.abort();
    const p=new URL(url).pathname.toLowerCase(),reply=(json,status=200)=>r.fulfill({status,json}),body=r.request().postDataJSON();
    if(method==='GET'){
     if(p==='/user')return reply({login:'capgui13'});
     if(p==='/repos/capgui13/mvt-private')return reply({name:'MVT-Private'});
     if(p==='/repos/capgui13/mvt-private/contents/')return reply([{type:'file',name:fname,sha}]);
     if(p.endsWith('/contents/'+fname))return reply({sha,content:Buffer.from(JSON.stringify(remote)).toString('base64')});
     if(p.endsWith('/git/ref/heads/main'))return reply({object:{sha:head}});
     if(p.endsWith('/git/commits/head'))return reply({tree:{sha:'old-tree'}});
     if(p.endsWith('/git/trees/old-tree'))return reply({tree:[{type:'blob',path:fname,sha}]});
     if(p.endsWith('/git/trees/new-tree'))return reply({tree});
     return reply({message:'fixture'},404);
    }
    writes.push({p,method,body});
    if(p.endsWith('/git/blobs')&&method==='POST'){
     if(mode==='refusal')return reply({message:'forbidden'},403);
     pendingData=JSON.parse(body.content);return reply({sha:'saved-json'},201);
    }
    if(p.endsWith('/git/trees')&&method==='POST'){tree=body.tree;assert.equal(body.base_tree,'old-tree');return reply({sha:'new-tree'},201);}
    if(p.endsWith('/git/commits')&&method==='POST'){assert.deepEqual(body.parents,['head']);return reply({sha:'new-commit'},201);}
    if(p.endsWith('/git/refs/heads/main')&&method==='PATCH'){
     assert.equal(body.force,false);
     if(mode==='race')return reply({message:'conflict'},409);
     remote=pendingData;sha='saved-json';head='new-commit';return reply({object:{sha:head}});
    }
    unexpected.push({p,method});return reply({message:'unexpected'},500);
   });
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{native.push(d.type());void d.dismiss()});
   await page.goto(origin);
   await page.locator('#btn-gerer-fichiers').click();
   await page.locator('#delete-list [data-fname="'+fname+'"]').click();
   await page.locator('#s-gen2.active').waitFor();
   async function edit(n,side,value){
    if(mobile){
     const details=page.locator('#noterow-'+n+' details');
     if(!await details.getAttribute('open'))await details.locator('summary').click();
     await page.locator('#mobile-note-'+side+'-'+n).fill(value);
    }else await page.locator('#note-'+side+'-'+n).fill(value);
   }
   const localNote=mode==='long'?'Annotation longue : '+('ABCDEF'.repeat(250)):'local EO';
   await edit(5,'eo',localNote);await edit(6,'ns','local 6');
   const local=await page.evaluate(()=>JSON.parse(JSON.stringify(editorPublicationData())));
   sha='remote-json';remote[5].noteNs='distant NS'; // independent field
   if(mode!=='independent'){remote[5].noteEo='';remote[6].noteNs='distant 6';}
   const pub=page.locator('#mvt-publish-btn');await pub.click();
   const dialog=page.locator('#mvt-session-conflict');
   if(mode!=='independent'){
    await dialog.waitFor({state:'visible'});
    assert.match(await dialog.locator('#mvt-conflict-context').innerText(),/Donne 5 · Annotation EO · Conflit 1\/2/);
    assert.deepEqual(await dialog.locator('[data-conflict-value]').allTextContents(),['ancien EO',localNote,'(vide)']);
    const rect=await dialog.boundingBox();assert(rect.x>=0&&rect.x+rect.width<=width&&rect.y>=0&&rect.y+rect.height<=844);
    assert.equal(await page.evaluate(()=>document.activeElement?.value),'cancel');assert.equal(writes.length,0);
    if(mode==='long'){
     const long=dialog.locator('[data-conflict-value="local"]');
     assert.equal(await long.innerText(),localNote);
     assert(await long.evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth<=el.clientWidth+1));
     await long.focus();await page.keyboard.press('End');
     await dialog.getByRole('button',{name:'Garder ma modification'}).scrollIntoViewIfNeeded();
    }
    if(mode==='revoked')await page.evaluate(()=>markGhTokenBad());
    else if(mode==='escape')await page.keyboard.press('Escape');
    else{
     // Keyboard navigation and explicit choice; cancel is focused, not local or remote.
     if(!mobile){await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.activeElement?.value),'remote');await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.activeElement?.value),'local');await page.keyboard.press('Enter');}
     else await dialog.getByRole('button',{name:'Garder ma modification'}).click();
     await page.waitForFunction(()=>document.querySelector('#mvt-conflict-context')?.textContent.includes('2/2'));
     assert.match(await dialog.locator('#mvt-conflict-context').innerText(),/Donne 6 · Annotation NS/);
     assert.equal(writes.length,0);
     if(mode==='cancel')await dialog.getByRole('button',{name:'Annuler la publication'}).click();
     else await dialog.getByRole('button',{name:'Garder la version GitHub'}).click();
    }
   }
   await page.waitForFunction(()=>!publishRunning);
   assert.equal(await dialog.isVisible(),false);assert.deepEqual(await dialog.locator('[data-conflict-value]').allTextContents(),['','','']);
   if(mode==='revoked'){assert.equal(writes.length,0);assert.equal(await page.evaluate(()=>hasValidGhToken()),false);}
   else if(['cancel','race','refusal','escape'].includes(mode)){
    assert.deepEqual(await page.evaluate(()=>editorPublicationData()),local);
    assert.equal(await page.evaluate(()=>editorDraftDirty()),true);assert.equal(head,'head');
    if(mode==='cancel'||mode==='escape')assert.equal(writes.length,0);
    else assert.match(await page.locator('#par-toast').innerText(),mode==='race'?/concurrente/:/403/);
   }else{
    assert.equal(head,'new-commit');assert.equal(remote[5].noteEo,localNote);assert.equal(remote[5].noteNs,'distant NS');
    assert.equal(remote[6].noteNs,mode==='independent'?'local 6':'distant 6');
    assert.equal(writes.filter(w=>w.method==='PATCH').length,1);assert.equal(await page.evaluate(()=>editorDraftDirty()),false);
   }
   if(mode!=='independent'&&mode!=='revoked')assert.equal(await page.evaluate(()=>document.activeElement?.id),'mvt-publish-btn');
   assert.deepEqual(errors,[]);assert.deepEqual(native,[]);assert.deepEqual(unexpected,[]);
   console.log(name,mode,'PASS',writes.length,'mock writes');passed++;await ctx.close();
  }
  assert.equal(passed,9);
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
