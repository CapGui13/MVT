'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const payload=JSON.stringify({1:{ns:'3SA'},2:{ns:'4C'}});
(async()=>{
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),match=u.pathname.match(/^\/MVT\/(.*)$/),f=match&&path.resolve(root,match[1]||'index.html');if(!f||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/MVT/';
 const b=await chromium.launch({executablePath:process.env.PW_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let errors=[],writes=[];
 try{
 for(const [width,theme,reduced] of [[320,'classic',false],[375,'ffb',false],[1280,'ffb-dark',false],[375,'classic',true]]){
  const c=await b.newContext({viewport:{width,height:width<600?667:800},reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'});
  await c.addInitScript(({theme})=>{
   if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-admin');localStorage.setItem('mvt_theme_mode',theme);}
   // Sample at the first possible frame, throughout authorization and
   // inventory latency. This records actual computed visibility, not
   // merely class names. Stop at stable reveal.
   if(new URLSearchParams(location.search).has('mvt_mode_switch')){
    window.__fadeFrames=[];
    const frame=()=>{const wrap=document.querySelector('.wrap'),cover=document.getElementById('mvt-mode-cover');
     if(wrap&&cover){const w=getComputedStyle(wrap),v=getComputedStyle(cover);window.__fadeFrames.push({at:performance.now(),enter:document.documentElement.classList.contains('mvt-mode-enter'),wrap:w.visibility,cover:Number(v.opacity),coverVisibility:v.visibility,screen:document.querySelector('.screen.active')?.id||'',wait:Number(getComputedStyle(cover.querySelector('.mvt-mode-wait')).opacity)});}
     if(window.__fadeFrames.length<600&&(window.MVTModeTransition===true||document.documentElement.classList.contains('mvt-mode-reveal')||!window.__fadeFrames.length))requestAnimationFrame(frame);
    };requestAnimationFrame(frame);
   }
  },{theme});
  let gatedRepo=null,release=null,requestSeen=false,denied=false;
  await c.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
   if(r.request().method()!=='GET'){writes.push(u.pathname);return r.abort();}
   if(u.hostname!=='api.github.com')return r.abort();
   const p=u.pathname.toLowerCase();if(p==='/user')return r.fulfill({json:{login:'capgui13'}});
   if(p.endsWith('/mvt-private'))return r.fulfill({json:{name:'MVT-Private'}});
   if(p.endsWith('/mvt-s'))return r.fulfill({status:denied?404:200,json:{name:'MVT-S'}});
   const repo=p.includes('/mvt-s/')?'s':'og',name='donnes-nom-'+repo+'.json',sha=(repo==='s'?'a':'b').repeat(40);
   if(p.endsWith('/contents/')){
    if(gatedRepo===repo){requestSeen=true;await new Promise(resolve=>release=resolve);gatedRepo=null;}
    return r.fulfill({json:[{name,sha,type:'file'}]});
   }
   if(p.endsWith('/contents/'+name))return r.fulfill({json:{sha,content:Buffer.from(payload).toString('base64')}});
   return r.fulfill({status:404,json:{}});
  });
  const p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.goto(url);
  await p.waitForFunction(()=>hasAdminGhToken()&&document.querySelectorAll('#tournoi-list [data-fname]').length===1&&!tournoiRun);
  const mode=()=>p.locator('.screen.active .mvt-preview-mode');
  for(const [repo,expected,query] of [['s','Mode OG',true],['og','Mode S',false]]){
   requestSeen=false;gatedRepo=repo;
   await Promise.all([p.waitForURL(u=>u.searchParams.get('mvt_mode_switch')==='1'),mode().click()]);
   await p.waitForFunction(()=>window.MVTModeTransition===true&&document.documentElement.classList.contains('mvt-mode-enter'));
   const deadline=Date.now()+10000;while(!requestSeen&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert(requestSeen);
   await p.waitForTimeout(380);
   const covered=await p.evaluate(()=>{let cover=document.getElementById('mvt-mode-cover');return{wrap:getComputedStyle(document.querySelector('.wrap')).visibility,cover:Number(getComputedStyle(cover).opacity),wait:Number(getComputedStyle(cover.querySelector('.mvt-mode-wait')).opacity),pointer:getComputedStyle(cover).pointerEvents,root:cover.getBoundingClientRect().width,viewport:innerWidth,aria:cover.getAttribute('aria-hidden')};});
   assert.equal(covered.wrap,'hidden');assert.equal(covered.cover,1);assert.equal(covered.wait,1);assert.equal(covered.pointer,'auto');assert.equal(covered.root,covered.viewport);assert.equal(covered.aria,'false');
   release();await p.waitForFunction(()=>!window.MVTModeTransition&&!document.documentElement.classList.contains('mvt-mode-reveal')&&!tournoiRun);
   assert.equal(await mode().textContent(),expected);assert.equal(new URL(p.url()).searchParams.has('mvt_preview_s'),query);assert.equal(new URL(p.url()).searchParams.has('mvt_mode_switch'),false);
   const frames=await p.evaluate(()=>window.__fadeFrames);assert(frames.length>4);assert(frames.some(x=>x.enter&&x.wait===1));
   assert(frames.filter(x=>x.enter).every(x=>x.wrap==='hidden'&&x.cover===1&&x.coverVisibility==='visible'));
   assert(frames.filter(x=>x.screen==='s-public').every(x=>x.wrap==='hidden'));
   assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.wrap')).visibility),'visible');
   assert.equal(await p.evaluate(()=>Number(getComputedStyle(document.getElementById('mvt-mode-cover')).opacity)),0);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if(reduced)assert(await p.evaluate(()=>getComputedStyle(document.getElementById('mvt-mode-cover')).transitionDuration==='0s'));
   console.log(width,theme,reduced?'reduced motion':'normal',repo,frames.length,'frames; no intermediate public screen shown');
  }
  // Denied S access must reveal its actual error/public view and leave a
  // usable OG button; the cover cannot become an indefinite spinner.
  denied=true;await Promise.all([p.waitForURL(u=>u.searchParams.get('mvt_mode_switch')==='1'),mode().click()]);await p.waitForFunction(()=>!window.MVTModeTransition&&document.querySelector('#s-public.active')&&!document.documentElement.classList.contains('mvt-mode-reveal'));assert.equal(await mode().textContent(),'Mode OG');assert.equal(await p.evaluate(()=>hasValidGhToken()),false);assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.wrap')).visibility),'visible');await c.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);console.log('PASS 8 transitions, 4 denied paths, no writes, no page errors');
 }finally{await b.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1)});
