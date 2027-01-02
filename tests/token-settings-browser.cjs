'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),match=u.pathname.match(/^\/MVT\/(.*)$/),f=match&&path.resolve(root,match[1]||'index.html');if(!f||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/MVT/';
 const engine=process.env.MVT_BROWSER==='webkit'?webkit:chromium,b=await engine.launch({executablePath:process.env.PW_EXECUTABLE||undefined,headless:true,...(engine===chromium?{args:['--no-sandbox','--disable-dev-shm-usage']}: {})});
 const errors=[],writes=[];
 try{
 for(const width of [320,390,1280]){
  const mobile=width<600,ctx=await b.newContext({viewport:{width,height:mobile?844:800},serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'}:{})});
  let delay=null;
  await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
    if(r.request().method()!=='GET'){writes.push(u.pathname);return r.abort();}
    if(u.hostname!=='api.github.com')return r.abort();
    const p=u.pathname.toLowerCase(),auth=r.request().headers().authorization||'',restricted=auth.includes('fixture-s'),invalid=auth.includes('fixture-bad');
    if(delay&&p.endsWith('/mvt-private'))await delay;
    if(invalid)return r.fulfill({status:401,json:{message:'fixture invalid'}});
    if(p==='/user')return r.fulfill({json:{login:'capgui13'}});
    if(p.endsWith('/mvt-private'))return r.fulfill({status:restricted?404:200,json:{name:'MVT-Private'}});
    if(p.endsWith('/mvt-s'))return r.fulfill({json:{name:'MVT-S'}});
    return r.fulfill({json:[]});
  });
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.goto(url);
  const panel=p.locator('#token-modal'),group=p.locator('#mvt-token-settings'),footer=p.locator('.screen.active .mvt-manual-refresh'),version=p.locator('.screen.active .mvt-loaded-version'),row=p.locator('.screen.active .mvt-app-version-row');
  const open=()=>p.locator('.screen.active button[id$="params"]').click();
  const close=()=>p.getByRole('button',{name:'Fermer',exact:true}).click();
  const save=async t=>{await p.locator('#modal-token-input').fill(t);await p.locator('#mvt-token-save').click();};
  const expectPublic=async()=>{
    assert(await p.locator('#s-public.active').isVisible());
    assert.equal(await footer.isVisible(),false);assert(await footer.isDisabled());assert.equal(await version.isVisible(),false);assert.equal(await row.isVisible(),false);
    await open();assert(await panel.isVisible());assert(await p.locator('#mvt-token-fields').isVisible());
    assert.equal(await group.isVisible(),false);assert(await group.evaluate(e=>e.hidden&&e.hasAttribute('inert')));
    for(const id of ['mvt-theme-label','mvt-orientation-label','mvt-install-panel','mvt-perf-panel'])assert.equal(await p.locator('#'+id).isVisible(),false,id);
    assert(await p.locator('#mvt-token-save').isVisible());
    // Simulated programmatic click cannot call the hidden command.
    const before=await p.evaluate(()=>[localStorage.getItem('mvt_theme_mode'),localStorage.getItem('mvt_visu_orientation')]);
    await p.evaluate(()=>{document.getElementById('mvt-theme-ffb').click();document.getElementById('mvt-orientation-auto').click();document.querySelector('#s-public .mvt-manual-refresh').click();});
    assert.deepEqual(await p.evaluate(()=>[localStorage.getItem('mvt_theme_mode'),localStorage.getItem('mvt_visu_orientation')]),before);
  };
  const expectAuthorized=async()=>{
    await p.waitForFunction(()=>hasValidGhToken()&&document.querySelector('#s-tournoi.active')&&!tournoiRun);
    assert(await footer.isVisible());assert.equal(await footer.isDisabled(),false);assert(await version.isVisible());assert(await row.isVisible());assert.equal(await version.innerText(),'Version 2027.01.02 · r13');
    await open();assert(await group.isVisible());assert(await group.evaluate(e=>!e.hidden&&!e.hasAttribute('inert')));
    assert(await p.locator('#mvt-theme-label').isVisible());assert(await p.locator('#mvt-orientation-label').isVisible());
    assert(await p.locator('#mvt-token-fields').isVisible());
  };
  await expectPublic();if(width===1280&&process.env.MVT_SHOT_DIR)await p.screenshot({path:path.join(process.env.MVT_SHOT_DIR,'public-desktop.png')});
  if(mobile&&width===390&&process.env.MVT_SHOT_DIR)await p.screenshot({path:path.join(process.env.MVT_SHOT_DIR,'public-mobile.png')});
  await save('fixture-bad');await panel.waitFor({state:'hidden'});assert(await p.evaluate(()=>isGhTokenBad()));await expectPublic();await close();
  // Previously saved but not yet verified: UI is locked while both probes run.
  let unblock;delay=new Promise(r=>unblock=r);await open();await save('fixture-admin');assert(await panel.isVisible());assert.equal(await group.isVisible(),false);assert.equal(await footer.isVisible(),false);assert.equal(await version.isVisible(),false);assert.equal(await row.isVisible(),false);unblock();delay=null;await panel.waitFor({state:'hidden'});await expectAuthorized();
  await p.locator('#mvt-theme-dark').click();await p.locator('#mvt-orientation-auto').click();
  assert.equal(await p.evaluate(()=>localStorage.getItem('mvt_theme_mode')),'ffb-dark');assert.equal(await p.evaluate(()=>visuOrientationValue()),'auto');await close();
  await p.reload();await expectAuthorized();assert.equal(await p.locator('#mvt-theme-dark').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#mvt-orientation-auto').getAttribute('aria-pressed'),'true');
  await p.locator('#mvt-token-clear').click();await panel.waitFor({state:'hidden'});await expectPublic();
  await save('fixture-s');await panel.waitFor({state:'hidden'});await expectAuthorized();assert(await p.evaluate(()=>isRestrictedGhToken()&&!hasAdminGhToken()));
  assert.equal(await p.locator('.screen.active .mvt-preview-mode').isVisible(),false);await p.locator('#mvt-token-clear').click();await panel.waitFor({state:'hidden'});await expectPublic();await close();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await ctx.close();
  console.log('PASS',width,'public / invalid / pending / admin / persisted preferences / clear / token S / clear');
 }
 assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);console.log('PASS no page errors, no writes, no external real calls');
 }finally{await b.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1)});
