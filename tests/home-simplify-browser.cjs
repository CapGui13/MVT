'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const names=['donnes-nom-fixture.json','donnes-nom-second.json'],shas=['a'.repeat(40),'b'.repeat(40)],payload=Object.fromEntries(Array.from({length:24},(_,i)=>[i+1,{ns:'3SA',eo:'4C'}]));
(async()=>{
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),match=u.pathname.match(/^\/MVT\/(.*)$/),f=match&&path.resolve(root,match[1]||'index.html');if(!f||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return;}res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const engine=process.env.MVT_BROWSER==='webkit'?webkit:chromium,b=await engine.launch({executablePath:process.env.PW_EXECUTABLE||undefined,headless:true,...(engine===chromium?{args:['--no-sandbox','--disable-dev-shm-usage']}: {})});
 try{
 for(const width of [320,375,1280]){
  const mobile=width<600,ctx=await b.newContext({viewport:{width,height:mobile?667:800},serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,...(mobile?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1'}:{})});
  if(mobile)await ctx.addInitScript(()=>Object.defineProperty(navigator,'standalone',{get:()=>true}));
  await ctx.addInitScript(()=>{if(!localStorage.getItem('test_seeded')){localStorage.setItem('test_seeded','1');localStorage.setItem('gh_token','fixture-local-secret');}});
  let number=1,failed=false,inventoryReads=0,writes=0,errors=[];
  await ctx.route('**/*',r=>{const url=r.request().url();if(url.startsWith(origin))return r.continue();if(r.request().method()!=='GET'){writes++;return r.abort()}if(!url.startsWith('https://api.github.com/'))return r.abort();const p=new URL(url).pathname.toLowerCase();if(p==='/user')return r.fulfill({json:{login:'capgui13'}});if(p.endsWith('/mvt-private'))return r.fulfill({json:{name:'MVT-Private'}});if(p.endsWith('/contents/')){inventoryReads++;if(failed)return r.fulfill({status:503,json:{message:'fixture unavailable'}});return r.fulfill({json:names.slice(0,number).map((name,i)=>({name,sha:shas[i],type:'file'}))});}const idx=names.findIndex(n=>p.endsWith('/contents/'+n));if(idx>=0)return r.fulfill({json:{sha:shas[idx],content:Buffer.from(JSON.stringify(payload)).toString('base64')}});return r.fulfill({status:404,json:{message:'fixture'}});});
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.goto(origin+'/MVT/');
  const settle=()=>p.waitForFunction(()=>hasValidGhToken()&&!tournoiRun&&!!document.querySelector('#s-tournoi.active'));
  await settle();
  const sub=p.locator('#tournoi-sub'),list=p.locator('#tournoi-list [data-fname]'),cont=p.locator('#tournoi-token-section button').filter({hasText:'Continuer sans donnes'}),update=p.locator('#s-tournoi button').filter({hasText:'Actualiser MVT'});
  const check=async (count,text)=>{await settle();assert.equal(await list.count(),count);assert.equal((await sub.innerText()).trim(),text);assert.equal(await p.getByRole('button',{name:'Rafraîchir la liste',exact:false}).count(),0);assert(await update.isVisible());assert(await cont.isVisible());};
  await check(1,'');
  for(const theme of ['classic','ffb','ffb-dark']){
   await p.locator('#btn-params').click();await p.locator('#mvt-theme-'+(theme==='ffb-dark'?'dark':theme)).click();await p.locator('#token-modal button[onclick="'+(theme==='ffb'?'saveModalToken(this)':'closeTokenModal()')+'"]').click();await p.locator('#token-modal').waitFor({state:'hidden'});await settle();
   const style=await cont.evaluate(e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return {width:r.width,height:r.height,opacity:c.opacity,border:parseFloat(c.borderTopWidth),color:c.color,background:c.backgroundColor,font:c.fontWeight}});
   assert(style.height>=44&&style.width>=280&&style.opacity==='1'&&style.border>=1&&style.background!=='rgba(0, 0, 0, 0)',JSON.stringify(style));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  // An actual visibilitychange refreshes a newly added session without any click.
  number=2;const before=inventoryReads;
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await p.waitForFunction(()=>document.querySelectorAll('#tournoi-list [data-fname]').length===2&&!tournoiRun);
  assert(inventoryReads>before);await check(2,'');
  // Normal reload synchronizes a removed session; no healthy count is shown.
  number=1;await p.reload();await check(1,'');
  // Healthy empty state and automatic recovery remain distinct.
  number=0;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await p.waitForFunction(()=>!tournoiRun&&document.getElementById('tournoi-sub').textContent.includes('Aucun fichier'));
  await check(0,'Aucun fichier de donnes trouvé.');
  failed=true;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await p.getByRole('button',{name:'Réessayer',exact:true}).waitFor();assert((await sub.innerText()).includes('indisponible'));
  failed=false;number=1;await p.getByRole('button',{name:'Réessayer',exact:true}).click();await p.waitForFunction(()=>!tournoiRun&&document.querySelectorAll('#tournoi-list [data-fname]').length===1);await check(1,'');
  // On one viewport use the real 30-second periodic refresh instead of a forced call.
  if(width===375){number=2;await p.waitForFunction(()=>!tournoiRun&&document.querySelectorAll('#tournoi-list [data-fname]').length===2,null,{timeout:35000});await check(2,'');}
  await (mobile?cont.tap():cont.click());await p.locator('#s-paires.active').waitFor();
  assert.equal(await p.evaluate(()=>!donnesData||Object.keys(donnesData).length===0),true);
  assert.equal(writes,0);assert.deepEqual(errors,[]);await ctx.close();
  console.log('PASS',width,'three themes, refreshed inventory, empty/error/retry, visible no-deals control');
 }
 }finally{await b.close();server.close()}
})().catch(err=>{console.error(err);process.exit(1)});
