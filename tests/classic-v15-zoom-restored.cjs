'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..'),base=path.resolve(root,'../base'),fname='donnes-nom-fixture.json',jsha='a'.repeat(40);
const rows={1:{ns:'3SA ; 6P',eo:'4C',noteNs:'Note de test',noteEo:'Autre note'},2:{ns:'7SA',eo:'2P'}};
(async()=>{let b;const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),match=u.pathname.match(/^\/(base|candidate)\/(.*)$/);if(!match){res.writeHead(404);res.end();return;}const dir=match[1]==='base'?base:root,file=path.resolve(dir,match[2]||'index.html');if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm'}[path.extname(file)]||'application/octet-stream'));fs.createReadStream(file).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
try{const engine=process.env.MVT_BROWSER==='webkit'?webkit:chromium;b=await engine.launch({executablePath:process.env.PW_EXECUTABLE||undefined,headless:true,...(engine===chromium?{args:['--no-sandbox','--disable-dev-shm-usage']}: {})});let count=0;const phones=[
 ['SE',375,667,'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1','iPhone',1,false],
 ['small',320,568,'Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1','iPhone',1,true],
 ['iPad',768,1024,'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15','MacIntel',5,false],
 ['PC',1280,800,'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36','Win32',0,false],
 ['Android',390,844,'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36','Linux armv8l',1,false]
];
for(const [name,width,height,userAgent,platform,touch,standalone] of phones){const ios=['SE','small','iPad'].includes(name);
 for(const theme of ['classic','ffb','ffb-dark']){let results=[];for(const dir of ['base','candidate']){
 const c=await b.newContext({viewport:{width,height},userAgent,serviceWorkers:'block',reducedMotion:'reduce',isMobile:touch>0,hasTouch:touch>0});const errors=[];
 await c.addInitScript(({platform,touch,standalone,theme})=>{Object.defineProperty(navigator,'platform',{get:()=>platform});Object.defineProperty(navigator,'maxTouchPoints',{get:()=>touch});Object.defineProperty(navigator,'standalone',{get:()=>standalone});localStorage.setItem('mvt_theme_mode',theme);localStorage.setItem('gh_token','fixture-local');localStorage.setItem('gh_token_verified_value','fixture-local');localStorage.setItem('gh_token_scope','MVT-Private');},{platform,touch,standalone,theme});
 await c.route('**/*',r=>{const url=r.request().url();if(url.startsWith(origin))return r.continue();if(r.request().method()!=='GET'||!url.startsWith('https://api.github.com/'))return r.abort();const p=new URL(url).pathname.toLowerCase();if(p==='/user')return r.fulfill({json:{login:'capgui13'}});if(p.endsWith('/mvt-private'))return r.fulfill({json:{name:'MVT-Private'}});if(p.endsWith('/contents/'))return r.fulfill({json:[{name:fname,sha:jsha,type:'file'}]});if(p.endsWith('/contents/'+fname))return r.fulfill({json:{sha:jsha,content:Buffer.from(JSON.stringify(rows)).toString('base64')}});return r.fulfill({status:404,json:{message:'fixture'}});});
 const p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.goto(origin+'/'+dir+'/');await p.waitForFunction(()=>hasValidGhToken(),null,{timeout:15000});
 await p.locator('#btn-gerer-fichiers').click();await p.locator('#delete-list [data-fname="'+fname+'"]').click();await p.locator('#s-gen2.active').waitFor();
 const cell=p.locator('#tr-1 .ce.col-ns'),other=p.locator('#tr-1 .ce.col-eo'),font=e=>parseFloat(getComputedStyle(e).fontSize);
 const before=await cell.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)),span=await cell.locator('span').evaluateAll(es=>es.map(e=>parseFloat(getComputedStyle(e).fontSize)));
 const bounds=await p.evaluate(()=>{const row=document.querySelector('#tr-1');return [...row.children].filter(e=>e.getClientRects().length).map(e=>[e.getBoundingClientRect().x,e.getBoundingClientRect().width]);});
 if(ios){assert(before>=16);assert(span.every(x=>x>=16));}
 const cls=await p.evaluate(()=>document.documentElement.classList.contains('mvt-apple-mobile'));assert.equal(cls,ios);
 const focus=async e=>{if(touch)await e.tap();else await e.click();assert(await e.evaluate(e=>document.activeElement===e));return e.evaluate(e=>parseFloat(getComputedStyle(e).fontSize));};
 const focused=await focus(cell);await cell.fill('5K+1');await p.keyboard.press('Enter');assert.equal(await p.evaluate(()=>getDonne(1).ns),'5K+1');assert.equal(await cell.innerText(),'5K+1');
 const otherFocused=await focus(other);await other.fill('4P');await p.keyboard.press('Enter');assert.equal(await p.evaluate(()=>getDonne(1).eo),'4P');
 const noteId=await p.locator('#note-ns-1').isVisible()?'#note-ns-1':'#mobile-note-ns-1';if(noteId.startsWith('#mobile')){const details=p.locator('#noterow-1 details');if(!await details.getAttribute('open'))await details.locator('summary').click();}
 const note=p.locator(noteId);await note.fill('Test modifié');const noteSize=await note.evaluate(e=>parseFloat(getComputedStyle(e).fontSize));await note.press('Tab');assert.equal(await p.evaluate(()=>getDonne(1).noteNs),'Test modifié');
 if(dir==='candidate'){assert.equal(await p.locator('meta[name=mvt-app-version]').getAttribute('content'),'2026.12.31-r6-ffb48');assert((await p.locator('.mvt-loaded-version').first().textContent()).includes('· r6'));assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('mvt-theme-classic-v15')),theme==='classic');}
 const viewport=await p.locator('meta[name=viewport]').getAttribute('content');assert.equal(viewport,'width=device-width, initial-scale=1.0');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 if(ios){assert(focused>=16&&otherFocused>=16&&noteSize>=16);assert.equal(await p.evaluate(()=>visualViewport.scale),1);if(name==='SE'&&theme==='classic')await p.screenshot({path:path.resolve(root,'../ios-editor.png')});}
 results.push({before,span,focused,otherFocused,noteSize,bounds});await c.close();}
 if(ios){assert.equal(results[0].before,16);assert.equal(results[1].before,16);assert.equal(results[0].bounds.length,results[1].bounds.length);const extent=b=>b.at(-1)[0]+b.at(-1)[1]-b[0][0];assert(Math.abs(extent(results[0].bounds)-extent(results[1].bounds))<1);}
 else {assert.equal(results[0].before,results[1].before);assert.equal(results[0].focused,results[1].focused);assert.equal(results[0].noteSize,results[1].noteSize);if(theme!=='classic')assert.deepEqual(results[0],results[1]);}count++;console.log(name,theme,results.map(x=>[x.before,x.focused,x.noteSize]));
 }}console.log(count+' comparaisons de saisie réelles ; iOS seuil 16 px, bureau/Android identiques, contenu préservé ; zoom manuel autorisé.');
}finally{await b?.close();server.close()}})().catch(e=>{console.error(e);process.exit(1)});
