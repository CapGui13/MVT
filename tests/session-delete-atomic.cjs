'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),section=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);};
const source=section('function isSessionFile(name)','function publicationBase(')+section('function sessionDeletePlan(','let sessionDeleteBusy=');
const old='donnes-nom-session-fixture',p=old+'.pbn',j=old+'.json',another='donnes-nom-autre.json',hex=c=>c.repeat(40);
const H=hex('a'),T=hex('b'),J=hex('c'),P=hex('d'),NJ=hex('e'),NT=hex('f'),NC=hex('1'),H2=hex('2'),TREE2=hex('3');
const item=(path,sha,type='blob',mode='100644')=>({path,sha,type,mode});
const pristine=[item(j,J),item(p,P),item(another,hex('4')),item('gmail-import',hex('5'),'tree','040000')];
const expected=[{path:j,mode:'100644',type:'blob',sha:null},{path:p,mode:'100644',type:'blob',sha:null}];
const defaultGroup={base:old,token:'synthetic',user:'capgui13',repo:'MVT-Private',files:[{name:j,sha:J},{name:p,sha:P}]};
function harness(opts={}){
 let refs=0,admin=opts.admin!==false,token='synthetic',scope=opts.scope||'MVT-Private',head=H,applied=false,nextEntries=null,marked=false;
 const base=opts.tree||pristine,log=[];
 const ctx=vm.createContext({getToken:()=>token,hasAdminGhToken:()=>admin&&scope==='MVT-Private',getGhContext:()=>({owner:'capgui13',repo:scope}),markGhTokenBad(){marked=true;admin=false;},
  readGitHubJSON:async(url,request,timeout)=>{const method=request.method,path=url.split('/repos/capgui13/MVT-Private/')[1],body=request.body&&JSON.parse(request.body);log.push({path,method,body,timeout});
   assert(path);assert.equal(request.headers.Authorization,'token synthetic');assert.equal(request.cache,'no-store');assert.equal(timeout,method==='GET'?15000:30000);
   const response=(data,status=200)=>({response:{ok:status>=200&&status<300,status},data});
   if(opts.failPath===path)return response(null,opts.failStatus||503);
   if(path==='git/ref/heads/main'){
     refs++;if(opts.switchScope&&refs===2)scope='MVT-S';if(opts.advanceBeforePatch&&refs===2)head=H2;
     return response({object:{sha:head}});
   }
   if(path==='git/commits/'+H)return response({tree:{sha:T}});
   if(path==='git/commits/'+H2)return response({tree:{sha:TREE2}});
   if(path==='git/trees/'+T)return response({truncated:!!opts.truncated,tree:base});
   if(path==='git/trees/'+TREE2)return response({truncated:false,tree:opts.advancedTree||base});
   if(path==='git/trees'&&method==='POST'){assert.equal(body.base_tree,T);assert(body.tree.every(x=>x.type==='blob'&&x.sha===null));nextEntries=base.filter(x=>!body.tree.some(d=>d.path===x.path));if(opts.badTree)nextEntries=nextEntries.filter(x=>x.path!==another);return response({sha:NT});}
   if(path==='git/trees/'+NT)return response({truncated:false,tree:nextEntries});
   if(path==='git/commits'&&method==='POST'){assert.equal(body.tree,NT);assert.deepEqual(body.parents,[H]);return response({sha:NC});}
   if(path==='git/refs/heads/main'&&method==='PATCH'){
    assert.deepEqual(body,{sha:NC,force:false});
    if(opts.conflict)return response(null,opts.conflict);
    if(opts.lostWithoutCommit)throw Error('Network failed before commit');
    if(opts.advanceDuringPatch){head=H2;throw Error('Network failed after commit and another action');}
    head=NC;applied=true;if(opts.lostWithCommit)throw Error('Network failed after commit');return response({object:{sha:NC}});
   }
   throw Error('Unexpected mocked call: '+path);
  }});
 vm.runInContext(source,ctx);
 const run=group=>ctx.commitSessionDelete(group||defaultGroup);
 return {ctx,run,log,get applied(){return applied},get head(){return head},get marked(){return marked}};
}
(async()=>{
 let n=0;
 function writes(h){return h.log.filter(x=>x.method!=='GET');}
 function patch(h){return h.log.filter(x=>x.method==='PATCH');}
 async function good(opts,group){const h=harness(opts),result=JSON.parse(JSON.stringify(await h.run(group)));assert.equal(patch(h).length,1);assert(h.log.every(x=>x.method!=='DELETE'));n++;return {h,result};}
 async function bad(opts,group,regex,maxWrites=0,patches=0){const h=harness(opts);await assert.rejects(h.run(group),regex);assert.equal(writes(h).length,maxWrites);assert.equal(patch(h).length,patches);assert.equal(h.applied,false);assert(h.log.every(x=>x.method!=='DELETE'));n++;return h;}
 {const {h,result}=await good({});assert.deepEqual(h.log.find(x=>x.path==='git/trees'&&x.method==='POST').body.tree,expected);assert.deepEqual(result.files,defaultGroup.files);assert.deepEqual(result.inventory,pristine.slice(2));assert.equal(writes(h).length,3);assert.equal(h.head,NC);}
 {const {h,result}=await good({tree:pristine.filter(f=>f.path!==p)},{...defaultGroup,files:[defaultGroup.files[0]]});assert.equal(h.log.find(x=>x.path==='git/trees'&&x.method==='POST').body.tree.length,1);assert.deepEqual(result.inventory,pristine.slice(2));}
 await bad({tree:pristine.map(x=>x.path===j?{...x,sha:NJ}:x)},null,/changé/);
 await bad({tree:pristine.filter(x=>x.path!==p)},null,/changé/);
 await bad({tree:pristine.filter(x=>x.path!==j&&x.path!==p)},null,/changé/);
 await bad({},{...defaultGroup,files:[defaultGroup.files[0]]},/changé/);
 await bad({},{...defaultGroup,files:[defaultGroup.files[0],defaultGroup.files[0]]},/changé/);
 await bad({},{...defaultGroup,base:'gmail-import',files:[{name:'gmail-import/state.json',sha:J}]},/changé/);
 await bad({tree:pristine.map(x=>x.path===j?{...x,mode:'120000'}:x)},null,/changé/);
 await bad({truncated:true},null,/incomplet/);
 await bad({badTree:true},null,/non confirmé/,1);
 await bad({advanceBeforePatch:true},null,/modifié entre-temps/,2);
 await bad({conflict:422},null,/concurrente/,3,1);
 await bad({conflict:409},null,/concurrente/,3,1);
 await good({lostWithCommit:true});
 await bad({lostWithoutCommit:true},null,/non confirmée/,3,1);
 await good({advanceDuringPatch:true,advancedTree:pristine.slice(2)});
 await bad({advanceDuringPatch:true,advancedTree:pristine},null,/non confirmée/,3,1);
 const restricted=await bad({scope:'MVT-S'},null,/Accès arbitre/);assert.equal(restricted.log.length,0);
 const unauthorized=await bad({admin:false},null,/Accès arbitre/);assert.equal(unauthorized.log.length,0);
 const scopeChanged=await bad({switchScope:true},null,/Accès arbitre modifié/,2);assert.equal(patch(scopeChanged).length,0);
 const badToken=await bad({failPath:'git/ref/heads/main',failStatus:401},null,/invalide/);assert(badToken.marked);
 await bad({failPath:'git/ref/heads/main',failStatus:403},null,/403/);
 await bad({failPath:'git/trees',failStatus:503},null,/503/,1);
 console.log('PASS '+n+' atomic deletion protocol cases: exact group/SHA, orphan explicit, complete verified tree, single nonforced ref PATCH, branch conflicts and uncertain replies, denied access, zero direct DELETE requests');
})().catch(err=>{console.error(err);process.exit(1);});
