'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const h=fs.readFileSync('index.html','utf8');
const section=(a,b)=>{const s=h.indexOf(a),e=h.indexOf(b,s);assert.ok(s>=0&&e>s);return h.slice(s,e);};
const tick=()=>new Promise(r=>setImmediate(r));
const sessionSource=section('const sessionJsonCache=','// Token GitHub :');
const file=(sha)=>({type:'file',name:'donnes-nom-test.json',sha});
function session(){
 let calls=[],allowed=true;
 const api=new Function('getToken','hasValidGhToken','ghReadJsonFile','isSessionFile',sessionSource+'\nreturn {read:readSessionJson,remember:rememberSessionDirectory,clear:clearSessionJsonCache};')(()=> 'test',()=>allowed,(name,ref,onVersion)=>new Promise((resolve,reject)=>calls.push({resolve:(sha,data)=>{onVersion(sha);resolve(data);},reject})),()=>true);
 return {api,calls,revoke:()=>{allowed=false;api.clear();}};
}
(async()=>{
 const n=file('a').name;
 let x=session();x.api.remember([file('a')]);let p=x.api.read(n);let rejected=assert.rejects(p,/invalide/);x.calls[0].resolve('a',null);await rejected;
 p=x.api.read(n);x.calls[1].resolve('a',{1:{ns:'4P'}});assert.equal((await p).data[1].ns,'4P');
 x=session();x.api.remember([file('a')]);p=x.api.read(n);rejected=assert.rejects(p,/remplacée/);x.api.remember([]);x.calls[0].resolve('a',{1:{}});await rejected;
 x=session();x.api.remember([file('a')]);p=x.api.read(n);rejected=assert.rejects(p,/modifiée/);x.api.remember([file('b')]);x.calls[0].resolve('a',{1:{}});await tick();x.api.remember([file('c')]);x.calls[1].resolve('b',{1:{}});await rejected;
 const parse=new Function(section('function visuParsePBN(text)','function visuParseDeal(str)')+'\nreturn visuParsePBN;')();
 const good='[Board "1"]\n[Deal "N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"]';
 assert.equal(parse(good).length,1);assert.throws(()=>parse(good.replace('N:AKQ','N:AKK')),/dupliquée/);assert.throws(()=>parse(good.replace('N:AKQ','N:AK')),/incomplète/);assert.throws(()=>parse(good+'\n\n'+good),/dupliqué/);
 let raw=JSON.stringify({ts:Date.now(),cfg:{R:6},tourActuel:2,mode:'mitchell'}),removed=0;
 const load=new Function('localStorage','isRestrictedGhToken',section('function loadState(){','function clearResume(){')+'\nreturn loadState;')({getItem:()=>raw,removeItem:()=>removed++},()=>false);
 assert.equal(load().tourActuel,2);raw='{"ts":12}';assert.equal(load(),null);assert.equal(removed,1);
 raw=JSON.stringify({ts:Date.now(),cfg:{R:6},tourActuel:6,mode:'mitchell'});assert.equal(load(),null);
 const readSource=section('async function readGitHubJSON(','function cloneSessionData(');
 const read=new Function('fetch',readSource+'\nreturn readGitHubJSON;');
 await assert.rejects(read(async()=>{throw Error('offline');})('x'),/offline/);
 await assert.rejects(read(async()=>({ok:true,json:async()=>{throw SyntaxError('bad json');}}))('x'),/bad json/);
 await assert.rejects(read(async()=>({ok:true,json:()=>new Promise(()=>{})}))('x',{},5),/délai/);
 for(const status of [401,403,404,429,503]){const result=await read(async()=>({ok:false,status,json:()=>{throw Error('must not parse');}}))('x');assert.equal(result.response.status,status);}
 const uploadSource=section('async function ghUpload(','async function ghVerifyFile(');
 function uploader(responses){
  let requests=0,token='test',admin=true;
  const fn=new Function('readGitHubJSON','getToken','hasAdminGhToken','hasValidGhToken','GH_OWNER','GH_REPO','GH_BRANCH','ghPath','isSessionFile','forgetSessionJson','markGhTokenBad',uploadSource+'\nreturn ghUpload;')(async()=>{const v=responses[requests++];if(v instanceof Error)throw v;return v;},()=>token,()=>admin,()=>admin,'owner','repo','main',x=>x,()=>true,()=>{},()=>{admin=false;});
  return {fn,requests:()=>requests};
 }
 const pre={response:{ok:true},data:{sha:'a'}};
 let u=uploader([pre]);let result=await u.fn(n,'{}',false,'b');assert.equal(result.conflict,true);assert.equal(u.requests(),1);
 u=uploader([{response:{ok:true},data:{}}]);result=await u.fn(n,'{}');assert.equal(result.ok,false);assert.equal(u.requests(),1);
 u=uploader([pre,new Error('offline')]);result=await u.fn(n,'{}',false,'a');assert.equal(result.uncertain,true);assert.equal(u.requests(),2);
 u=uploader([pre,{response:{ok:true},data:{}}]);result=await u.fn(n,'{}',false,'a');assert.equal(result.uncertain,true);
 u=uploader([pre,{response:{ok:false,status:409},data:null}]);result=await u.fn(n,'{}',false,'a');assert.equal(result.conflict,true);
 u=uploader([pre,{response:{ok:true},data:{content:{sha:'b'}}}]);result=await u.fn(n,'{}',false,'a');assert.equal(result.ok,true);assert.equal(result.sha,'b');
 console.log('Robustness: malformed payloads, removed sessions, concurrent revisions, PBN validation, saved state, offline, timeout, HTTP failures and uncertain writes passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
