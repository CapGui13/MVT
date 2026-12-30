'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('mvt-levees-j63.js','utf8');
const start=js.indexOf(' function controller('),end=js.indexOf(' function install(){',start);
const controller=new Function('validate',js.slice(start,end)+'\nreturn controller;')(()=>{});
const tick=()=>new Promise(r=>setImmediate(r));
const make=(sha='a',scope='owner/repo/token',ns='4P')=>({scope,sha,jsonSha:'b',deals:[{Board:1},{Board:2}],rows:{1:{ns,eo:''}},deal:{Board:1}});
function fixture(){
 let view=null;const jobs=[],draws=[],verified=[];
 const c=controller({snapshot:()=>view,load:(ctx,signal,valid)=>new Promise((resolve,reject)=>{jobs.push({ctx,signal,valid,resolve,reject});}),verify:(data,sha,deals,ctx)=>{verified.push(data);return data;},draw:(ctx,index,status)=>draws.push({ctx,index,status})});
 return {c,jobs,draws,verified,setView:v=>{view=v;},last:()=>draws.at(-1)};
}
(async()=>{
 // The entire report is already available on first visualizer render.
 const a=fixture(),ctx=make();
 a.c.prefetch(ctx,()=>true);await tick();assert.equal(a.jobs.length,1);assert.equal(a.draws.length,0);
 a.jobs[0].resolve('warm');await tick();assert.deepEqual(a.verified,['warm']);assert.equal(a.draws.length,0);
 a.setView({...ctx,deal:ctx.deals[1]});a.c.update();assert.equal(a.last().status,'ready');assert.equal(a.last().index,'warm');assert.equal(a.last().ctx.deal.Board,2);assert.equal(a.jobs.length,1);

 // Opening before prefetch finishes shares its request and renders the latest board.
 const b=fixture(),ctxB=make();
 b.c.prefetch(ctxB,()=>true);await tick();b.setView(ctxB);b.c.update();assert.equal(b.last().status,'loading');
 b.setView({...ctxB,deal:ctxB.deals[1]});b.c.update();await tick();assert.equal(b.jobs.length,1);
 b.jobs[0].resolve('shared');await tick();assert.equal(b.last().status,'ready');assert.equal(b.last().ctx.deal.Board,2);assert.equal(b.verified.length,1);

 // Closing the visualizer does not draw a late report, but still warms the same session.
 const d=fixture(),ctxD=make();d.c.prefetch(ctxD,()=>true);await tick();d.setView(ctxD);d.c.update();
 d.setView(null);d.c.update();d.jobs[0].resolve('closed');await tick();assert.equal(d.last().status,'unavailable');
 d.setView(ctxD);d.c.update();assert.equal(d.last().index,'closed');assert.equal(d.jobs.length,1);

 // Switching sessions aborts the obsolete request, including a late ignored response.
 const e=fixture(),first=make(),second=make('c');let active=first;
 e.c.prefetch(first,()=>active===first);await tick();active=second;e.c.prefetch(second,()=>active===second);await tick();assert.equal(e.jobs[0].signal.aborted,true);
 e.jobs[0].resolve('stale');await tick();assert.equal(e.verified.length,0);
 e.setView(second);e.c.update();e.jobs[1].resolve('fresh');await tick();assert.equal(e.last().index,'fresh');

 // Changed contracts and credentials must never reuse obsolete analysis.
 const f=fixture(),ctxF=make();f.c.prefetch(ctxF,()=>true);await tick();
 ctxF.rows[1].ns='3SA';assert.equal(f.jobs[0].valid(),false);f.setView(ctxF);f.c.update();await tick();assert.equal(f.jobs[0].signal.aborted,true);
 f.jobs[0].resolve('old contract');f.jobs[1].resolve('new contract');await tick();assert.deepEqual(f.verified,['new contract']);
 f.c.clear();assert.equal(f.jobs[1].signal.aborted,false);f.setView(make('a','new token','3SA'));f.c.update();await tick();assert.equal(f.jobs.length,3);f.c.clear();assert.equal(f.jobs[2].signal.aborted,true);f.jobs[2].resolve('logged out');await tick();assert.deepEqual(f.verified,['new contract']);

 // Failed background requests remain retryable and never show an error in the session list.
 const g=fixture(),ctxG=make();g.c.prefetch(ctxG,()=>true);await tick();g.jobs[0].reject(Error('missing'));await tick();assert.equal(g.draws.length,0);
 g.setView(ctxG);g.c.update();await tick();assert.equal(g.jobs.length,2);
 g.jobs[1].reject(Error('offline'));await tick();assert.equal(g.last().status,'unavailable');
 g.c.refresh();await tick();g.jobs[2].resolve('retried');await tick();assert.equal(g.last().status,'ready');
 // Exercise the real browser bundle and installed hook, not just the extracted controller.
 const vm=require('node:vm');
 async function installedPrefetch({editor=false,competition=true,saveData=false,stale=false}={}){
  const filename='donnes-nom-test.json',deals=[{Board:1}],rows={1:{ns:'4P'},competition},path='gh:donnes-nom-test.pbn',hits=[];
  const sandbox=vm.createContext({
   AbortController,setTimeout,clearTimeout,TextDecoder,navigator:{connection:{saveData}},
   document:{hidden:false,getElementById:()=>null},addEventListener(){},visuRender(){},
   fetch:async(url)=>{hits.push(url);return {ok:false};},
   _donnesFichier:filename,donnes:editor?rows:{},donnesData:editor?{}:rows,editorCompetition:competition,
   difficultyScope:()=> 'scope',getGhContext:()=>({owner:'capgui13',repo:'MVT-Private'}),
   isSessionFile:()=>true,restrictedSessionFile:()=>true,getToken:()=> 'token',
   currentSessionVersion:name=>stale&&name.endsWith('.pbn')?'c'.repeat(40):null,
   sessionExpectedSha:()=> 'b'.repeat(40),pbnCacheMeta:new Map([[path,{token:'token',sha:'a'.repeat(40)}]]),_visuCache:{[path]:deals}
  });
  vm.runInContext(js,sandbox);
  assert.equal(sandbox.MVTLeveesJ63Installed,true);
  sandbox.MVTLeveesJ63Prefetch(filename,deals,rows);
  await tick();
  return hits;
 }
 const warmCompetition=await installedPrefetch();
 assert.equal(warmCompetition.length,1,'real public hook starts a download without opening the viewer');
 assert.ok(warmCompetition[0].includes('levees-j75/'+'a'.repeat(40)+'-'+'b'.repeat(40)+'.json'));
 const warmEditor=await installedPrefetch({editor:true,competition:false});
 assert.equal(warmEditor.length,1);
 assert.ok(warmEditor[0].includes('levees-j62/'+'a'.repeat(40)+'.json'));
 assert.deepEqual(await installedPrefetch({saveData:true}),[]);
 assert.deepEqual(await installedPrefetch({stale:true}),[]);
 assert.ok(html.includes('prepareActiveGamePbn(true)'));
 assert.ok(html.includes('window.MVTLeveesJ63Prefetch?.(fname,deals,entry.data)'));
 assert.ok(html.includes('window.MVTLeveesJ63Prefetch?.(g.fname,boardSource,donnes)'));
 assert.ok(js.includes('navigator.connection?.saveData'));
 console.log('Report prefetch: cold/warm opening, shared in-flight download, session/contract changes, logout, failures and retry passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
