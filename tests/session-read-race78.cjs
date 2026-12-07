'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const a=html.indexOf('const sessionJsonCache='),b=html.indexOf('// Token GitHub :',a);
const make=new Function('getToken','hasValidGhToken','ghReadJsonFile','isSessionFile','Date',html.slice(a,b)+'\nreturn {read:readSessionJson,warm:warmSessionJson,remember:rememberSessionDirectory,forget:forgetSessionJson,clear:clearSessionJsonCache};');
function setup(){
 let token='a',allowed=true,clock=100000;
 const reads=[];
 const api=make(()=>token,()=>allowed,(name,ref,onVersion)=>new Promise(resolve=>reads.push({name,resolve(sha){onVersion(sha);resolve({1:{ns:sha}});}})),()=>true,{now:()=>clock});
 const remember=sha=>api.remember([{type:'file',name:'donnes-nom-12FOP2S2.json',sha}]);
 const name='donnes-nom-12FOP2S2.json';
 return {api,reads,name,remember,setToken:t=>token=t,setAllowed:v=>allowed=v,advance:n=>clock+=n};
}
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 // Reproduce opening a cached home card before the first network inventory arrives.
 let s=setup();const first=s.api.read(s.name);s.remember('sha1');s.api.warm(s.name);const second=s.api.read(s.name);
 assert.equal(s.reads.length,1);s.reads[0].resolve('sha1');
 assert.equal((await first).sha,'sha1');assert.equal((await second).sha,'sha1');assert.equal(s.reads.length,1);
 // A new revision appearing during a shared read must not reject the opening.
 s=setup();s.remember('old');s.api.warm(s.name);const p=s.api.read(s.name);s.remember('new');const q=s.api.read(s.name);
 assert.equal(s.reads.length,1);s.reads[0].resolve('old');await tick();assert.equal(s.reads.length,2);
 s.reads[1].resolve('new');assert.equal((await p).sha,'new');assert.equal((await q).sha,'new');
 assert.equal((await s.api.read(s.name)).sha,'new');assert.equal(s.reads.length,2);
 // Access removal, even followed by re-login with the same token, cancels old responses.
 s=setup();const revoked=s.api.read(s.name);const rejection=assert.rejects(revoked,/Lecture remplacée/);
 s.api.clear();s.remember('fresh');const fresh=s.api.read(s.name);s.reads[0].resolve('old');await rejection;
 s.reads[1].resolve('fresh');assert.equal((await fresh).sha,'fresh');
 // An explicit delete/rename invalidation still cancels old reads.
 s=setup();const deleted=s.api.read(s.name);const rejected=assert.rejects(deleted,/Lecture remplacée/);
 s.api.forget(s.name);s.reads[0].resolve('old');await rejected;
 // The PBN reader uses the same shared-retry rule.
 const start=html.indexOf('let _visuCache = {};'),end=html.indexOf('let par63Cache=',start);
 const pbnRead=[],pbnName='session.pbn';let version='old',pbnAccess=true;
 const pbn=new Function('getToken','hasValidGhToken','ghReadTextFile','visuParsePBN','currentSessionVersion','prefetchSessionDifficulty','difficultyName',html.slice(start,end)+'\nreturn {read:readSessionPbn,prefetch:prefetchSessionPbn,invalidate:invalidateSessionPbn};')(()=> 't',()=>pbnAccess,(name,ref,onVersion)=>new Promise(resolve=>pbnRead.push(sha=>{onVersion(sha);resolve(sha);})),x=>[x],()=>version,()=>Promise.resolve(null),x=>x.replace(/\.json$/i,'.pbn'));
 const pbnA=pbn.prefetch(pbnName);version='new';const pbnB=pbn.read(pbnName);
 assert.equal(pbnRead.length,1);pbnRead[0]('old');await tick();assert.equal(pbnRead.length,2);
 pbnRead[1]('new');assert.deepEqual(await pbnA,['new']);assert.deepEqual(await pbnB,['new']);assert.deepEqual(await pbn.read(pbnName),['new']);assert.equal(pbnRead.length,2);
 console.log('Session race: first inventory, concurrent revision, shared retry, access revocation and explicit invalidation passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
