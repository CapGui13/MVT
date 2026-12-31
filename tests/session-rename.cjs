'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
assert.ok(html.includes("[pbnFile,jsonFile].filter(Boolean).map(f=>`<div>${escapeHtml(f.name)}</div>`).join('')"),'PBN and JSON are displayed in separate blocks, in this order');
const calls=[];
let authorized=true,headConflict=false,tree=[],state=null,admin=true,repo="MVT-Private",online=true;
const ctx=vm.createContext({
 TextEncoder,navigator:{get onLine(){return online;}},getToken:()=>authorized?'token':'',hasValidGhToken:()=>authorized,hasAdminGhToken:()=>authorized&&admin&&online,
 getGhContext:()=>({owner:'owner',repo}),markGhTokenBad(){authorized=false;},
 ghReadJsonFile:async(path,ref)=>{assert.equal(path,'gmail-import/state.json');assert.equal(ref,'HEAD');if(!state)throw Error('GitHub : erreur 404');return JSON.parse(JSON.stringify(state));},
 fetch:async(url,options)=>{
   const path=url.split('/repos/owner/MVT-Private/')[1],body=options.body&&JSON.parse(options.body);
   calls.push({path,method:options.method,body});
   const respond=(data,status=200)=>({ok:status===200,status,json:async()=>data});
   if(path==='git/ref/heads/main')return respond({object:{sha:'HEAD'}});
   if(path==='git/commits/HEAD')return respond({tree:{sha:'TREE'}});
   if(path==='git/trees/TREE')return respond({tree,truncated:false});
   if(path==='git/blobs')return respond({sha:'STATE'});
   if(path==='git/trees')return respond({sha:'NEWTREE'});
   if(path==='git/commits')return respond({sha:'NEWHEAD'});
   if(path==='git/refs/heads/main')return respond({},headConflict?422:200);
   throw Error('Unexpected '+path);
 }
});
vm.runInContext(html.slice(html.indexOf('function validSessionDate('),html.indexOf('function publicationBase(')),ctx);
vm.runInContext(html.slice(html.indexOf('function renamedSessionBase('),html.indexOf('async function downloadPbn(')),ctx);
const plain=x=>JSON.parse(JSON.stringify(x));
const old='donnes2026-12-03#1',next=ctx.renamedSessionBase(old,'Open Expert');
assert.equal(next,'donnes2026-12-03~Open Expert');
assert.deepEqual(plain(ctx.storedSessionIdentity(next+'.json')),{base:next,date:'2026-12-03',label:'Open Expert'});
assert.equal(ctx.renamedSessionBase('donnes-nom-FCSMP2S1','Finale 2027-01-03'),'donnes-nom-Finale 2027-01-03');
assert.equal(ctx.storedSessionIdentity('donnes-nom-Finale 2027-01-03').date,'');
assert.throws(()=>ctx.renamedSessionBase(old,'../escape'));
assert.throws(()=>ctx.renamedSessionBase(old,'  '));
assert.throws(()=>ctx.renamedSessionBase(old,'é'.repeat(100)));
const file=(path,sha)=>({path,sha,type:'blob',mode:'100644'});
const group={base:old,token:'token',user:'owner',repo:'MVT-Private',files:[{name:old+'.json',sha:'J'},{name:old+'.pbn',sha:'P'}]};
tree=[file(old+'.json','J'),file(old+'.pbn','P')];
const plan=plain(ctx.sessionRenamePlan(tree,group.files,old,next));
assert.deepEqual(plan.changes,[{path:old+'.json',mode:'100644',type:'blob',sha:null},{path:next+'.json',mode:'100644',type:'blob',sha:'J'},{path:old+'.pbn',mode:'100644',type:'blob',sha:null},{path:next+'.pbn',mode:'100644',type:'blob',sha:'P'}]);
assert.throws(()=>ctx.sessionRenamePlan([...tree,file(next.toUpperCase()+'.PBN','X')],group.files,old,next),/déjà utilisé/);
assert.throws(()=>ctx.sessionRenamePlan([file(old+'.json','CHANGED'),tree[1]],group.files,old,next),/changé/);
assert.throws(()=>ctx.sessionRenamePlan(tree,group.files.slice(0,1),old,next),/changé/);
(async()=>{
 state={entries:{a:{status:'published',base:old,notification:{kind:'published',count:32}},b:{status:'published',base:'other'},c:{status:'duplicate',of:'a'}}};
 const result=await ctx.commitSessionRename(group,next);
 assert.deepEqual(plain(result),plan.names);
 const blob=JSON.parse(calls.find(x=>x.path==='git/blobs').body.content);
 assert.equal(blob.entries.a.base,next);assert.equal(blob.entries.a.notification.count,32);assert.equal(blob.entries.b.base,'other');assert.equal(blob.entries.c.of,'a');
 assert.equal(calls.find(x=>x.path==='git/trees'&&x.method==='POST').body.tree.at(-1).path,'gmail-import/state.json');
 assert.deepEqual(calls.at(-1).body,{sha:'NEWHEAD',force:false});
 calls.length=0;headConflict=true;
 await assert.rejects(ctx.commitSessionRename(group,next),/dépôt a changé/);
 assert.equal(calls.filter(x=>x.method==='PATCH').length,1);
 calls.length=0;authorized=false;
 await assert.rejects(ctx.commitSessionRename(group,next),/Accès arbitre/);
 assert.equal(calls.length,0);
 authorized=true;admin=false;repo='MVT-S';calls.length=0;
 await assert.rejects(ctx.commitSessionRename({...group,repo},next),/Accès arbitre/);assert.equal(calls.length,0);
 admin=true;await assert.rejects(ctx.commitSessionRename({...group,repo},next),/Dépôt modifié/);assert.equal(calls.length,0);
 repo='MVT-Private';online=false;await assert.rejects(ctx.commitSessionRename(group,next),/Accès arbitre/);assert.equal(calls.length,0);
 console.log('Atomic rename: exact blobs, date, validation, collision, stale version, ledger, no forced update, admin/S and offline guards passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
