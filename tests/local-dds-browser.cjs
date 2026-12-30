'use strict';
// Local fixture, no real token or connection to GitHub.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),log=[];
const mime={'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'};
(async()=>{
 const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  log.push(u.pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  if(process.env.MVT_TEST_FAIL_WASM==='1'&&file.endsWith('.wasm')){res.writeHead(404);res.end();return;}
  res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
 });
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let external=[],errors=[];
 try{
  const c=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,isMobile:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1'});
  await c.addInitScript(()=>{localStorage.setItem('gh_token','fixture-local');localStorage.setItem('gh_token_verified_value','fixture-local');localStorage.setItem('gh_token_scope','MVT-Private');});
  await c.route('**/*',route=>{
   const url=route.request().url();
   if(url.startsWith(origin))return route.continue();
   external.push({url,method:route.request().method()});
   if(route.request().method()==='GET'&&url.startsWith('https://api.github.com/')){
    const u=new URL(url),p=u.pathname.toLowerCase();
    if(p==='/user')return route.fulfill({json:{login:'capgui13'}});
    if(p==='/repos/capgui13/mvt-private')return route.fulfill({json:{name:'MVT-Private'}});
    if(p==='/repos/capgui13/mvt-private/contents/')return route.fulfill({json:[]});
    return route.fulfill({status:404,json:{message:'fixture'}});
   }
   return route.abort();
  });
  const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  await page.locator('#gmail-home-header button[onclick="openGen2Fresh();"]').click();
  await page.locator('#s-gen2.active').waitFor();
  const dup=process.env.MVT_LOCAL_TEST_DUP?fs.readFileSync(process.env.MVT_LOCAL_TEST_DUP):Buffer.from(Array.from({length:39},(_,i)=>String(i+1).padStart(2,'0')).join('')+' '.repeat(78));
  const dlm=process.env.MVT_TEST_DLM==='1';
  const file=dlm?{name:'fixture.dlm',mimeType:'text/plain',buffer:Buffer.from('[Document]\nFrom board=1\nTo board=1\nCrypto key=0\nDuplicates 01=0\nBoard 01=kigmklemgefppblonmfdgiimeb015\n')}:{name:'fixture.dup',mimeType:'application/octet-stream',buffer:dup};
  const resultCount=dlm?1:dup.length/156,baseline=external.length,t0=Date.now();
  await page.evaluate(()=>{window.__importProgress=[];const el=document.getElementById('manual-import-progress');new MutationObserver(()=>{window.__importProgress.push(el.textContent);}).observe(el,{childList:true,subtree:true});});
  await page.locator('#pbn-input').setInputFiles(file);
  await page.waitForFunction(()=>pbnImportPromise!==null);
  const ok=await page.evaluate(()=>pbnImportPromise);
  if(process.env.MVT_TEST_FAIL_WASM==='1'){
   assert.equal(ok,false);assert.equal(await page.evaluate(()=>pbnFile),null);assert.match(await page.evaluate(()=>pbnImportError),/local|DDS/i);
   assert.equal(await page.evaluate(()=>pbnImportPending),false);
  }else{
   assert.equal(ok,true);
   const pbn=await page.evaluate(()=>pbnFile);
   if(process.env.MVT_EXPECTED_PBN)assert(pbn===fs.readFileSync(process.env.MVT_EXPECTED_PBN,'utf8'),'PBN not identical to native oracle');
   assert.equal(await page.evaluate(()=>Object.keys(donnes).length),resultCount);
   assert.equal(await page.locator('#tbody tr[id^="tr-"]').count(),resultCount);
   assert.equal(await page.locator('#manual-import-progress').isVisible(),false);
   assert(await page.evaluate(n=>window.__importProgress.some(v=>v.includes(n+'/'+n+' donnes')),resultCount),'Missing final progress');
   assert.equal(await page.evaluate(()=>pbnImportPending),false);
   assert(log.some(x=>x.endsWith('dds_web_contract_v1.wasm')));
   assert(log.some(x=>x.endsWith('mvt-import-worker.js')));
   const count=log.filter(x=>x.endsWith('mvt-import-worker.js')).length;
   await page.evaluate(()=>window.__oldImport=pbnImportPromise);
   await page.locator('#pbn-input').setInputFiles({name:'fixture.pbn',mimeType:'text/plain',buffer:Buffer.from(pbn)});
   await page.waitForFunction(()=>pbnImportPromise!==window.__oldImport);
   assert.equal(await page.evaluate(()=>pbnImportPromise),true);
   assert.equal(log.filter(x=>x.endsWith('mvt-import-worker.js')).length,count);
   await page.evaluate(()=>window.__oldImport=pbnImportPromise);
   await page.locator('#pbn-input').setInputFiles({name:'fixture.dup',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
   await page.waitForFunction(()=>pbnImportPromise!==window.__oldImport);
   assert.equal(await page.evaluate(()=>pbnImportPromise),false);
   assert.equal(await page.evaluate(()=>Object.keys(donnes).length),resultCount);
   assert.equal(await page.evaluate(()=>pbnFile),null);
  }
  assert.equal(external.slice(baseline).filter(x=>x.method!=='GET'||/manual-import\//.test(x.url)).length,0,'unexpected remote job');
  assert.deepEqual(errors,[]);
  console.log('Browser import MVT',process.env.MVT_TEST_FAIL_WASM==='1'?'WASM error safe':resultCount+' exact boards + unchanged analyzed PBN + invalid DUP safe',Date.now()-t0+'ms; no remote job or JS errors');
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
