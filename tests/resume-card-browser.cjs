'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
// By default verify the source under test; override the root for exact A/B runs.
const candidate=process.env.MVT_EXPECT_STALE_RESUME!=='1',release=candidate?'candidate':'baseline';
const source=path.resolve(process.env.MVT_RESUME_ROOT||path.resolve(__dirname,'..'));
const fname='donnes-nom-fixture.json',jsha='a'.repeat(40),payload=Object.fromEntries(Array.from({length:36},(_,i)=>[i+1,{ns:'3SA ; 6P',eo:'4C',noteNs:'Note synthetic'}]));
(async()=>{let b;const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const m=u.pathname.match(/^\/MVT\/(.*)$/);if(!m){res.writeHead(404);res.end();return;}const f=path.resolve(source,m[1]||'index.html');if(!f.startsWith(source+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const engine=process.env.MVT_BROWSER==='webkit'?webkit:chromium;
let checks=0;
try{b=await engine.launch({executablePath:process.env.PW_EXECUTABLE||undefined,headless:true,...(engine===chromium?{args:['--no-sandbox','--disable-dev-shm-usage']}: {})});
for(const width of [320,375,1280]){
 const mobile=width<600,ctx=await b.newContext({viewport:{width,height:mobile?667:800},serviceWorkers:'block',reducedMotion:'no-preference',isMobile:mobile,hasTouch:mobile,...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1'}:{})});
 if(mobile)await ctx.addInitScript(()=>Object.defineProperty(navigator,'standalone',{get:()=>true}));
 await ctx.addInitScript(()=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-local-secret');}});
 let network=[],errors=[];await ctx.route('**/*',r=>{const url=r.request().url();if(url.startsWith(origin))return r.continue();network.push({method:r.request().method(),url});if(r.request().method()!=='GET'||!url.startsWith('https://api.github.com/'))return r.abort();const p=new URL(url).pathname.toLowerCase();if(p==='/user')return r.fulfill({json:{login:'capgui13'}});if(p.endsWith('/mvt-private'))return r.fulfill({json:{name:'MVT-Private'}});if(p.endsWith('/contents/'))return r.fulfill({json:[{name:fname,sha:jsha,type:'file'}]});if(p.endsWith('/contents/'+fname))return r.fulfill({json:{sha:jsha,content:Buffer.from(JSON.stringify(payload)).toString('base64')}});return r.fulfill({status:404,json:{message:'fixture'}});});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto(origin+'/MVT/');await page.waitForFunction(()=>hasValidGhToken()&&document.querySelector('#s-tournoi.active')&&!tournoiRun);
 const button=page.locator('#s-tournoi-resume button[onclick="resumeTournoi()"]'),card=page.locator('#resume-card'),resume=page.locator('#s-tournoi-resume');
 const change=async theme=>{await page.locator('#btn-params').click();await page.locator('#mvt-theme-'+(theme==='ffb-dark'?'dark':theme)).click();await page.locator('#token-modal button[onclick="'+(theme==='ffb'?'saveModalToken(this)':'closeTokenModal()')+'"]').click();await page.locator('#token-modal').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>localStorage.getItem('mvt_theme_mode')),theme);};
 const start=async()=>{
   await page.locator('#tournoi-list [data-fname="'+fname+'"]').click();await page.locator('#s-paires.active').waitFor();await page.locator('#f-paires').fill('12');
   const opts=page.locator('#options-list .option-btn');await opts.first().waitFor();await opts.first().click();
   if(await page.locator('#s-tours.active').count())await page.locator('#tours-list button').first().click();
   await page.locator('#s-config.active').waitFor();await page.locator('#f-table').fill('1');await page.locator('#s-config button[onclick="start()"]').click();await page.locator('#s-jeu.active').waitFor();await page.locator('#btn-next').click();await page.waitForFunction(()=>tourActuel===1&&document.getElementById('d-tour').textContent==='2');
 };
 // Generate, save, reopen, change display mode; click actual resume button.
 for(const theme of ['classic','ffb','ffb-dark']){
   await start();await page.reload();await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!!document.querySelector('#s-tournoi.active'));await resume.waitFor();await change(theme);await (mobile?button.tap():button.click());await page.locator('#s-jeu.active').waitFor();await page.waitForFunction(()=>!gameDataUnavailable);assert.equal(await page.locator('#d-tour').textContent(),'2');assert(await page.evaluate(()=>donnesData[1].ns==='3SA ; 6P'));assert.equal(await page.evaluate(()=>localStorage.getItem('mvt_theme_mode')),theme);
   // Quitter intentionally removes the movement. The previous home card must not remain alive.
   await page.locator('#s-jeu button[onclick="reset()"]').click();await page.locator('#s-tournoi.active').waitFor();await page.waitForFunction(()=>!tournoiRun);assert.equal(await page.evaluate(()=>localStorage.getItem('bridge_state')),null);assert.equal(await resume.isVisible(),!candidate,'stale previous card after Quitter');
   if(!candidate){await change(theme==='classic'?'ffb':'classic');await (mobile?button.tap():button.click());assert(await resume.isVisible());assert(await page.locator('#s-tournoi.active').count());assert.equal(await page.locator('#par-toast').textContent(),'');}
   checks++;console.log(release,width,theme,'valid resume succeeds, post-quit state '+(candidate?'hidden':'dead clickable card reproduced'));
 }
 // Time expiry while app open: click stale card with no network / no theme cause.
 await start();await page.reload();await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!!document.querySelector('#s-tournoi.active'));await resume.waitFor();await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('bridge_state'));s.ts-=25*3600000;localStorage.setItem('bridge_state',JSON.stringify(s));});await (mobile?button.tap():button.click());assert(await page.locator('#s-tournoi.active').count());assert.equal(await resume.isVisible(),!candidate);if(candidate){assert((await page.locator('#par-toast').textContent()).includes('sauvegarde'));}checks++;
 // Corrupt local saved state after card is shown. Clicking should show feedback, not remain dead.
 await start();await page.reload();await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!!document.querySelector('#s-tournoi.active'));await resume.waitFor();await page.evaluate(()=>localStorage.setItem('bridge_state','{bad-json'));await (mobile?card.tap():card.click());assert(await page.locator('#s-tournoi.active').count());assert.equal(await resume.isVisible(),!candidate);checks++;
 // Another tab removes state; a state-change event must update the home immediately.
 await start();await page.reload();await page.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!!document.querySelector('#s-tournoi.active'));await resume.waitFor();const other=await ctx.newPage();await other.goto(origin+'/MVT/');await other.waitForFunction(()=>hasValidGhToken()&&!tournoiRun);await other.evaluate(()=>localStorage.removeItem('bridge_state'));if(candidate)await resume.waitFor({state:'hidden',timeout:1500});else{await page.waitForTimeout(100);assert(await resume.isVisible());}await other.close();checks++;
 assert.deepEqual(errors,[]);assert(network.every(x=>x.method==='GET'));await ctx.close();
}
console.log('PASS '+checks+' UI cases ('+release+'), zero JS errors and no writes.');
}finally{await b?.close();server.close();}})().catch(e=>{console.error(e);process.exit(1)});
