'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),codec=require('../dds/mvt-import-codec.js');
const root=path.resolve(__dirname,'..');
const fixture=Buffer.from(Array.from({length:39},(_,i)=>String(i+1).padStart(2,'0')).join('')+' '.repeat(78));
const now=Date.now(),date=new Date(now-86400000).toISOString(),name='fixture.dup',message={id:'abc123',received:now-1800000,files:[{name,data:fixture.toString('base64')}]};
const config={enabled:true,activatedAt:date,minBoards:1};
const monitor={checkedAt:now,status:'ok',recent:[{key:'abc123:0',name,received:message.received}]};
(async()=>{
 const srv=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.wasm')?'application/wasm':'application/octet-stream');fs.createReadStream(f).pipe(res);});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let generatedPbn;
 try{
 for(const mode of ['new','existing','deleted','conflict','sibling','history','history-unavailable','race','restricted']){
  let state={entries:{}},blobs=new Map(),changes=[],patches=0,writes=[],tree=[{path:'gmail-import',type:'tree',sha:'folder'}],head='head',errors=[];
  if(mode==='existing'||mode==='conflict')tree.push({path:'donnes-nom-fixture.json',type:'blob',sha:'j'},{path:'donnes-nom-fixture.pbn',type:'blob',sha:'p'});
  const other={...message,id:'abc456',received:message.received+1000,files:[{...message.files[0],name:'fixture.dup'}]};
  if(mode==='sibling'){const altered=Buffer.from(fixture);altered.write('40',0,'ascii');other.files[0].data=altered.toString('base64');}
  if(mode==='deleted')state.entries['earlier:0']={name,base:'donnes-nom-fixture',received:message.received-20000,status:'published'};
  const c=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await c.addInitScript(scope=>{localStorage.setItem('gh_token','fixture-local');localStorage.setItem('gh_token_verified_value','fixture-local');localStorage.setItem('gh_token_scope',scope);},mode==='restricted'?'MVT-S':'MVT-Private');
  await c.route('**/*',async route=>{
   const req=route.request(),url=req.url();if(url.startsWith(origin))return route.continue();
   if(!url.startsWith('https://api.github.com/'))return route.abort();
   const p=new URL(url).pathname.replace(/^\/repos\/capgui13\/mvt-(private|s)\//i,'');const method=req.method();
   const ok=json=>route.fulfill({json}),file=v=>ok({content:Buffer.from(JSON.stringify(v)).toString('base64')});
   if(method!=='GET')writes.push({p,method});
   if(p==='/user')return ok({login:'capgui13'});
   if(/\/repos\/capgui13\/mvt-(private|s)$/i.test(p))return ok({name:'MVT-Private'});
   if(p==='contents/')return ok(tree.filter(x=>x.type==='blob').map(x=>({...x,name:x.path})));
   if(p==='contents/gmail-import/config.json')return file(config);
   if(p==='contents/gmail-import/monitor.json')return file(monitor);
   if(p==='contents/gmail-import/state.json')return file(state);
   if(p==='contents/gmail-import/inbox/abc123.json')return file(message);
   if(p==='contents/gmail-import/inbox/abc456.json')return file(other);
   if(p==='contents/donnes-nom-fixture.pbn')return ok({content:Buffer.from(mode==='conflict'?generatedPbn.replace('[Dealer "N"]','[Dealer "S"]'):generatedPbn).toString('base64')});
   if(p==='commits')return mode==='history-unavailable'?route.fulfill({status:403,json:{message:'fixture'}}):ok(mode==='history'?[{sha:'old-manual-deleted'}]:[]);
   if(p==='git/ref/heads/main')return ok({object:{sha:mode==='race'&&changes.length?'concurrent':head}});
   if(p==='git/commits/head')return ok({tree:{sha:'root'}});
   if(p==='git/trees/root')return ok({tree});
   if(p==='git/trees/folder')return ok({tree:[{path:'inbox',type:'tree',sha:'inbox'}]});
   if(p==='git/trees/inbox')return ok({tree:[{path:'abc123.json',type:'blob',sha:'a'},...(['new','sibling'].includes(mode)?[{path:'abc456.json',type:'blob',sha:'b'}]:[])]});
   if(p==='git/blobs'&&method==='POST'){const v=req.postDataJSON(),sha='blob'+blobs.size;blobs.set(sha,v);return ok({sha});}
   if(p==='git/trees'&&method==='POST'){changes=req.postDataJSON().tree;return ok({sha:'newtree'});}
   if(p==='git/commits'&&method==='POST'){assert.match(req.postDataJSON().message,/\[skip ci\]/);return ok({sha:'newhead'});}
   if(p==='git/trees/newtree')return ok({tree:changes});
   if(p==='git/refs/heads/main'&&method==='PATCH'){assert.equal(req.postDataJSON().force,false);patches++;head='newhead';const entry=changes.find(x=>x.path==='gmail-import/state.json');state=JSON.parse(blobs.get(entry.sha).content);return ok({object:{sha:head}});}
   return route.fulfill({status:404,json:{message:'fixture'}});
  });
  const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
  // Real diagnostic entry and button, mock only external repository.
  await page.evaluate(({config,monitor})=>{setGmailDiagnostic(gmailDiagnosticData(config,monitor,gmailMonitorRows({entries:{}},monitor,null),null));updateGmailLocal(config,gmailMonitorRows({entries:{}},monitor,null));},{config,monitor});
  if(mode==='restricted'){assert.equal(await page.locator('#gmail-local-panel').isVisible(),false);assert.equal(writes.length,0);await c.close();continue;}
  await page.evaluate(()=>openGmailDiagnostic());
  if(mode==='new'){
   await page.evaluate(({config,monitor})=>{document.querySelector('#gmail-local-panel select').disabled=true;closeGmailDiagnostic();openGmailDiagnostic();updateGmailLocal(config,gmailMonitorRows({entries:{}},monitor,null));},{config,monitor});
   assert.equal(await page.locator('#gmail-local-panel select').isEnabled(),true);
  }
  await page.locator('#gmail-local-panel button').click();
  const confirm=page.locator('.mvt-dialog[open] button').filter({hasText:'Traiter'});await confirm.click();
  await page.waitForFunction(()=>/^[✓✕]/.test(document.getElementById('gmail-local-feedback').textContent),{},{timeout:120000});
  const result=await page.locator('#gmail-local-feedback').textContent();
  if(mode==='new'||mode==='existing'){
   assert.match(result,/^✓/);assert.equal(patches,1);assert.equal(state.entries['abc123:0'].status,'published');
   if(mode==='new'){assert.equal(state.entries['abc456:0'].status,'duplicate');assert.equal(changes.length,3);generatedPbn=Buffer.from(blobs.get(changes.find(x=>x.path.endsWith('.pbn')).sha).content,'base64').toString();assert.deepEqual(codec.readBoards('out.pbn',Buffer.from(generatedPbn)),codec.readBoards(name,fixture));const data=JSON.parse(blobs.get(changes.find(x=>x.path==='donnes-nom-fixture.json').sha).content);assert.equal(data.competition,true);assert.ok(data['1']);}
   else assert.equal(changes.length,1);
  }else{assert.match(result,/^✕/);if(mode==='race'){assert.equal(patches,0);assert.equal(state.entries['abc123:0'],undefined);}else assert.equal(writes.length,0);}
  assert.deepEqual(errors,[]);console.log(mode,result);await c.close();
 }
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exit(1);});
