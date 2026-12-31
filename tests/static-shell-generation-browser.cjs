'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{chromium}=require('playwright');
const source=fs.readFileSync(path.resolve(__dirname,'../mvt-static-sw.js'),'utf8'),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const build=(v,bad=false)=>{
 const html='<script src="./fixture.js?v='+v+'"></script><script>navigator.serviceWorker.register("./mvt-static-sw.js")</script><div id="version"></div>';
 const js='window.fixtureVersion='+JSON.stringify(v)+';';
 const hashes={'index.html':hash(html),'fixture.js':hash(js)};
 const sw=source.replace(/const VERSION='[^']+';/,"const VERSION='"+v+"';").replace(/^const ASSET_HASHES=.*;$/m,'const ASSET_HASHES='+JSON.stringify(hashes)+';');
 return {html,js:bad?js+'/* corrupted */':js,sw};
};
(async()=>{
 let generation=build('test1'),requests=[];
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');requests.push(u.pathname);if(u.pathname==='/OTHER/'){res.setHeader('content-type','text/html');res.end('OTHER');return;}res.setHeader('cache-control','no-store');if(u.pathname==='/MVT/'||u.pathname==='/MVT/index.html'){res.setHeader('content-type','text/html');res.end(generation.html);}else if(u.pathname==='/MVT/fixture.js'){res.setHeader('content-type','application/javascript');res.end(generation.js);}else if(u.pathname==='/MVT/mvt-static-sw.js'){res.setHeader('content-type','application/javascript');res.end(generation.sw);}else{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/MVT/';
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const c=await browser.newContext(),p=await c.newPage();await p.goto(url);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller&&window.fixtureVersion==='test1');
 await p.evaluate(async()=>{for(const key of ['mvt-public-shell-vold:/MVT/','mvt-public-shell-vother:/OTHER/','unrelated-cache'])await caches.open(key);});
 // Bad update fails hash verification; active version remains unchanged.
 generation=build('test2bad',true);
 await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update().catch(()=>{});});
 await p.waitForTimeout(1000);
 assert.equal(await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return !!r.waiting;}),false);
 assert.equal(await p.evaluate(async()=>await (await fetch('./fixture.js?v=test2bad')).text()),'window.fixtureVersion="test1";');
 // Complete generation installs, WAITING; no old client can receive a new asset.
 generation=build('test3');
 await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
 await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting,null,{timeout:10000});
 assert.equal(await p.evaluate(async()=>await (await fetch('./fixture.js?v=test3')).text()),'window.fixtureVersion="test1";');
 assert.equal(await p.evaluate(async()=>await (await fetch('./?mvt_refresh=1')).text().then(x=>x.includes('fixture.js?v=test1'))),true);
 assert((await p.evaluate(()=>caches.keys())).includes('mvt-public-shell-vtest1:/MVT/'));
 await p.close();const q=await c.newPage();await q.goto(url);await q.waitForFunction(()=>window.fixtureVersion==='test3'&&navigator.serviceWorker.controller,null,{timeout:15000});
 const keys=await q.evaluate(()=>caches.keys());
 assert(keys.includes('mvt-public-shell-vtest3:/MVT/'));assert(!keys.some(k=>k==='mvt-public-shell-vtest1:/MVT/'||k==='mvt-public-shell-vold:/MVT/'||k==='mvt-public-shell-vtest2bad:/MVT/'));assert(keys.includes('mvt-public-shell-vother:/OTHER/'));assert(keys.includes('unrelated-cache'));
 await q.close();await c.setOffline(true);const off=await c.newPage();await off.goto(url);assert.equal(await off.evaluate(()=>window.fixtureVersion),'test3');
 console.log('PASS invalid hash blocks install, old client sees old generation even with new query, waiting activation on close, scoped cleanup only, new shell works offline');
 await c.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
