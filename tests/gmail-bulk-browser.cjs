'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),codec=require('../dds/mvt-import-codec.js');
const root=path.resolve(__dirname,'..');
const fixture=Buffer.from(Array.from({length:39},(_,i)=>String(i+1).padStart(2,'0')).join('')+' '.repeat(78));
const altered=Buffer.from(fixture);altered.write('40',0,'ascii');
const now=Date.now(),date=new Date(now-86400000).toISOString(),config={enabled:true,activatedAt:date,minBoards:1};
const msg=(id,name,data=fixture,received=now-1800000)=>({id,received,files:[{name,data:data.toString('base64')}]});
(async()=>{
 const srv=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':f.endsWith('.wasm')?'application/wasm':'application/octet-stream');fs.createReadStream(f).pipe(res);});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let generatedPbn;
 try{
 for(const mode of ['mixed','existing','history','empty','race','race-twice','check-failed','local-only','timeout','restricted','cancel','cancel-request','bulk-cancel']){
  let messages=[msg('aa1','VOY20270104.DUP'),msg('aa2','RDF20270104.DUP',fixture,now-900000)];
  if(mode==='mixed')messages.push(msg('bb1','20270104#1.DUP'),msg('cc1','VOY20270105.DUP'),msg('cc2','RDF20270105.DUP',altered),msg('dd1','broken.dup',Buffer.from('bad')));
  if(mode==='history')messages.push(msg('bb1','20270104#1.DUP'));
  if(mode==='empty')messages=[];
  const base='donnes2027-01-04';
  let state={entries:{}},blobs=new Map(),changes=[],patches=0,writes=[],tree=[{path:'gmail-import',type:'tree',sha:'folder'}],head='head',errors=[],checkWrites=0,refReads=0,raceCount=0;
  let monitor={checkedAt:now,startedAt:now-(mode==='timeout'?600000:1000),status:'ok',manualCheckReady:mode!=='local-only',recent:messages.slice(0,1).map(m=>({key:m.id+':0',name:m.files[0].name,received:m.received}))};
  if(mode==='existing')tree.push({path:base+'.json',type:'blob',sha:'existing-json'},{path:base+'.pbn',type:'blob',sha:'existing-pbn'});
  const c=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await c.addInitScript(scope=>{localStorage.setItem('gh_token','fixture-local');localStorage.setItem('gh_token_verified_value','fixture-local');localStorage.setItem('gh_token_scope',scope);},mode==='restricted'?'MVT-S':'MVT-Private');
  await c.route('**/*',async route=>{
   const req=route.request(),url=req.url();if(url.startsWith(origin))return route.continue();
   if(!url.startsWith('https://api.github.com/'))return route.abort();
   const u=new URL(url),p=u.pathname.replace(/^\/repos\/capgui13\/mvt-(private|s)\//i,'');const method=req.method();
   const ok=json=>route.fulfill({json}),file=v=>ok({content:Buffer.from(JSON.stringify(v)).toString('base64')});
   if(method!=='GET')writes.push({p,method});
   if(p==='/user')return ok({login:'capgui13'});
   if(/\/repos\/capgui13\/mvt-(private|s)$/i.test(p))return mode==='restricted'&&/private$/i.test(p)?route.fulfill({status:404,json:{message:'fixture'}}):ok({name:/private$/i.test(p)?'MVT-Private':'MVT-S'});
   if(p==='contents/')return ok(tree.filter(x=>x.type==='blob').map(x=>({...x,type:'file',name:x.path})));
   if(p==='contents/gmail-import/config.json')return file(config);
   if(p==='contents/gmail-import/monitor.json')return file(monitor);
   if(p==='contents/gmail-import/state.json')return file(state);
   if(p==='contents/gmail-import/check.json'){
    if(method==='GET')return route.fulfill({status:404,json:{message:'fixture'}});
    if(method==='PUT'){checkWrites++;if(mode==='cancel-request')await new Promise(r=>setTimeout(r,500));if(mode==='check-failed')return route.fulfill({status:403,json:{message:'fixture'}});
     const request=JSON.parse(Buffer.from(req.postDataJSON().content,'base64'));
     if(mode!=='cancel'&&mode!=='timeout')monitor={...monitor,startedAt:request.requestedAt+1,checkedAt:request.requestedAt+2};
     return ok({content:{sha:'check-sha',path:'gmail-import/check.json'}});
    }
   }
   if(p.startsWith('contents/gmail-import/inbox/')){const m=messages.find(x=>p.endsWith('/'+x.id+'.json'));if(m)return file(m);}
   if(p==='contents/'+base+'.pbn')return ok({content:Buffer.from(generatedPbn||'').toString('base64')});
   if(p.startsWith('contents/donnes')&&p.endsWith('.json')){const name=decodeURIComponent(p.slice('contents/'.length));const x=changes.find(x=>x.path===name);if(x)return ok({content:Buffer.from(blobs.get(x.sha).content).toString('base64'),sha:x.sha});if(name===base+'.json'&&mode==='existing')return file({date:'2027-01-04','1':{noteNs:'intact'}});}
   if(p==='commits')return ok(mode==='history'&&u.searchParams.get('path').startsWith(base+'.')?[{sha:'old-deleted'}]:[]);
   if(p==='git/ref/heads/main'){
    if(mode==='bulk-cancel')await new Promise(r=>setTimeout(r,500));
    refReads++;
    if((mode==='race'||mode==='race-twice')&&refReads%2===0&&raceCount<(mode==='race'?1:2)){head='race'+(++raceCount);}
    return ok({object:{sha:head}});
   }
   if(/^git\/commits\/(head|race\d+|newhead)$/.test(p))return ok({tree:{sha:'root'}});
   if(p==='git/trees/root')return ok({tree});
   if(p==='git/trees/folder')return ok({tree:[{path:'inbox',type:'tree',sha:'inbox'}]});
   if(p==='git/trees/inbox')return ok({tree:messages.map(m=>({path:m.id+'.json',type:'blob',sha:m.id}))});
   if(p==='git/blobs'&&method==='POST'){const v=req.postDataJSON(),sha='blob'+blobs.size;blobs.set(sha,v);return ok({sha});}
   if(p==='git/trees'&&method==='POST'){changes=req.postDataJSON().tree;return ok({sha:'newtree'});}
   if(p==='git/commits'&&method==='POST'){assert.match(req.postDataJSON().message,/\[skip ci\]/);return ok({sha:'newhead'});}
   if(p==='git/trees/newtree')return ok({tree:changes});
   if(p==='git/refs/heads/main'&&method==='PATCH'){assert.equal(req.postDataJSON().force,false);patches++;head='newhead';const entry=changes.find(x=>x.path==='gmail-import/state.json');state=JSON.parse(blobs.get(entry.sha).content);for(const x of changes.filter(x=>x.path!=='gmail-import/state.json'))tree.push(x);return ok({object:{sha:head}});}
   return route.fulfill({status:404,json:{message:'fixture'}});
  });
  const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
  await page.evaluate(()=>{for(const e of document.querySelectorAll('.screen.active'))e.classList.remove('active');document.getElementById('s-tournoi').classList.add('active');syncGmailMonitorScreen();});
  if(mode==='restricted'){await page.waitForTimeout(500);assert.equal(await page.locator('#gmail-import-check').isVisible(),false);assert.equal(writes.length,0);console.log(mode,'aucune écriture');await c.close();continue;}
  const check=page.locator('#gmail-import-check');await check.waitFor({state:'visible',timeout:15000});
  await page.waitForFunction(()=>!document.getElementById('gmail-import-check').disabled);
  assert.equal(writes.length,0,'monitor did not publish on its own');
  await check.click();
  if(mode==='timeout'){await page.waitForFunction(()=>!!gmailCheckPending);await page.evaluate(()=>{gmailCheckPending=Date.now()-121000;void refreshGmailImport();});}
  if(mode==='cancel'){await page.waitForFunction(()=>!!gmailCheckPending);await page.evaluate(()=>{document.getElementById('s-tournoi').classList.remove('active');syncGmailMonitorScreen();});await page.waitForTimeout(500);assert.equal(patches,0);assert.equal(checkWrites,1);assert.equal(writes.length,1);console.log(mode,'annulé avant traitement');await c.close();continue;}
  if(mode==='cancel-request'){await page.waitForFunction(()=>gmailCheckBusy);await page.evaluate(()=>{document.getElementById('s-tournoi').classList.remove('active');syncGmailMonitorScreen();document.getElementById('s-tournoi').classList.add('active');syncGmailMonitorScreen();});await page.waitForTimeout(1000);assert.equal(patches,0);assert(!await page.evaluate(()=>!!gmailCheckPending||window.gmailBulkBusy()));assert(writes.every(x=>x.p==='contents/gmail-import/check.json'));console.log(mode,'demande abandonnée avant réponse');await c.close();continue;}
  if(mode==='bulk-cancel'){await page.waitForFunction(()=>window.gmailBulkBusy());await page.evaluate(()=>{document.getElementById('s-tournoi').classList.remove('active');syncGmailMonitorScreen();document.getElementById('s-tournoi').classList.add('active');syncGmailMonitorScreen();});await page.waitForFunction(()=>!window.gmailBulkBusy());assert.equal(patches,0);assert.equal(checkWrites,1);assert.equal(writes.length,1);console.log(mode,'annulé malgré réouverture immédiate');await c.close();continue;}
  await page.waitForFunction(()=>!!window.gmailBulkReport()&&!window.gmailBulkBusy(),null,{timeout:120000});
  const result=await page.evaluate(()=>gmailBulkReport());
  assert.equal(checkWrites,mode==='local-only'?0:1,'one click requested Gmail when available');
  if(mode==='mixed'){
   assert.equal(patches,1);assert.equal(changes.length,5);assert.equal(state.entries['aa1:0'].status,'published');assert.equal(state.entries['aa2:0'].status,'duplicate');assert.equal(state.entries['bb1:0'].status,'published');assert.equal(state.entries['cc1:0'],undefined);assert.equal(state.entries['cc2:0'],undefined);assert.equal(state.entries['dd1:0'],undefined);
   generatedPbn=Buffer.from(blobs.get(changes.find(x=>x.path===base+'.pbn').sha).content,'base64').toString();assert.deepEqual(codec.readBoards('out.pbn',Buffer.from(generatedPbn)),codec.readBoards('test.dup',fixture));
   await page.locator('#tournoi-list [data-fname]').filter({hasText:'4 janvier'}).first().waitFor({state:'attached'});assert.match(result,/2 séance\(s\) publiée\(s\)/);assert.match(result,/2 groupe\(s\) à vérifier/);assert.match(result,/donnes différentes/);
  }else if(mode==='existing'){assert.equal(patches,1);assert.equal(changes.length,1);assert.equal(state.entries['aa1:0'].status,'published');assert.equal(state.entries['aa2:0'].status,'duplicate');}
  else if(mode==='history'){assert.equal(patches,1);assert.equal(state.entries['aa1:0'],undefined);assert.equal(state.entries['bb1:0'].status,'published');assert.match(result,/supprimée ou renommée/);}
  else if(mode==='empty'){assert.equal(patches,0);assert.equal(writes.length,1);assert.match(result,/0 séance\(s\)/);}
  else if(mode==='race-twice'){assert.equal(patches,0);assert.equal(raceCount,2);assert.match(result,/dépôt a changé/);}
  else {assert.equal(patches,1);assert.equal(state.entries['aa1:0'].status,'published');assert.equal(state.entries['aa2:0'].status,'duplicate');if(mode==='race')assert.equal(raceCount,1);if(mode==='check-failed')assert.match(result,/Vérification Gmail impossible/);if(mode==='local-only')assert.match(result,/Vérification Gmail indisponible/);if(mode==='timeout')assert.match(result,/Vérification Gmail non confirmée/);}
  await page.waitForFunction(()=>document.getElementById('gmail-import-status').disabled===false);await page.locator('#gmail-import-status').click();await page.locator('#gmail-diagnostic').waitFor({state:'visible'});assert.match(await page.locator('#gmail-diagnostic-content').textContent(),/Dernier traitement local/);
  assert.deepEqual(errors,[]);console.log(mode,result.replace(/\n/g,' | '));await c.close();
 }
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exit(1);});
