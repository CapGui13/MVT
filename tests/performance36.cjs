'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('mvt-levees-j63.js','utf8');
const start=js.indexOf(' function controller('),end=js.indexOf(' function install(){',start);
const controller=new Function('validate',js.slice(start,end)+'\nreturn controller;')(()=>{});
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 let context=null,loads=0,verifies=0,state=null;
 const c=controller({snapshot:()=>context,load:async()=>++loads,verify:data=>{verifies++;return data;},draw:(ctx,index,status)=>{state={index,status};}});
 const make=(sha='a',scope='owner/repo/token',ns='4P')=>({scope,sha,jsonSha:'b',deals:[{Board:1}],rows:{1:{ns,eo:''}}});
 context=make();c.update();await tick();assert.equal(state.status,'ready');
 context=null;c.update();context=make();c.update();assert.equal(state.status,'ready');assert.equal(loads,1);assert.equal(verifies,1);
 context=make('a','owner/repo/token','3SA');c.update();await tick();assert.equal(loads,2,'edited contracts not reused');
 context=make('a','owner/repo/other');c.update();await tick();assert.equal(loads,3,'scope not reused');
 c.clear();context=make();c.update();await tick();assert.equal(loads,4,'logout clears reports');
 context=make('c');c.update();await tick();context=make('d');c.update();await tick();context=make('e');c.update();await tick();context=make();c.update();await tick();assert.equal(loads,8,'bounded cache eviction');
 const a=html.indexOf('async function readGitHubJSON('),b=html.indexOf('function cloneSessionData(',a);
 const reader=new Function('fetch',html.slice(a,b)+'\nreturn readGitHubJSON;');
 let aborted=false;
 const read=reader((url,opt)=>new Promise((resolve,reject)=>opt.signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));})));
 await assert.rejects(read('https://example.invalid',{},5),/délai de lecture/);assert.equal(aborted,true);
 const good=reader(async()=>({ok:true,json:async()=>({ok:1})}));assert.deepEqual((await good('x')).data,{ok:1});
 const cloneStart=html.indexOf('function cloneSessionData('),cloneEnd=html.indexOf('let sessionDirectory=',cloneStart);
 const makeClone=new Function('structuredClone',html.slice(cloneStart,cloneEnd)+'\nreturn {cloneSessionData,sessionCachePayload};');
 for(const native of [undefined,structuredClone]){
  const cache=makeClone(native),entry=cache.sessionCachePayload({1:{ns:'4P'}});
  if(!native)assert.equal(typeof entry.text,'string','older devices serialize once');
  const copy=cache.cloneSessionData(entry);copy[1].ns='3SA';
  assert.equal(cache.cloneSessionData(entry)[1].ns,'4P','cache isolated from caller edits');
 }
 assert.ok(html.includes('snapshot.missing.slice(0,12)'));
 assert.ok(html.includes("scope.pathname.startsWith(appScope.pathname)"));
 console.log('Performance V36: scoped bounded report cache, revisions, eviction and timeout passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
