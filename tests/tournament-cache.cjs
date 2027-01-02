'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const storage=new Map([['gh_token','test-token']]);
let authorized=true,reduced=false,reads=[],files=[],deferred=null;
const list={children:[],insertBefore(node,before){const i=this.children.indexOf(node);if(i>=0)this.children.splice(i,1);const j=before?this.children.indexOf(before):this.children.length;this.children.splice(j,0,node);}};
const sub={textContent:''};
const home={classList:{contains:()=>true}};
function node(){
 const name={textContent:''},count={textContent:''};
 return {dataset:{},style:{},animations:[],querySelector:s=>s==='.option-main'?name:count,
   remove(){list.children.splice(list.children.indexOf(this),1);},
   getBoundingClientRect(){return {top:list.children.indexOf(this)*72};},
   animate(frames,options){this.animations.push({frames,options});}};
}
const document={hidden:false,getElementById:id=>id==='s-tournoi'?home:id==='tournoi-list'?list:sub,createElement:node,addEventListener(){}};
// Les séances simulées du 1 au 3 janvier doivent rester toutes futures,
// même quand la recette tourne après ces dates. Conserver une horloge monotone.
const wallStart=Date.now(),fixtureStart=new Date(2026,11,31,12).getTime();
class FixtureDate extends Date{
 constructor(...args){super(...(args.length?args:[FixtureDate.now()]));}
 static now(){return fixtureStart+(Date.now()-wallStart);}
}
const context=vm.createContext({Date:FixtureDate,document,window:{matchMedia:()=>({matches:reduced})},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 deleteListGeneration:0,invalidateSessionPbn(){},invalidateSessionDifficulty(){},hasValidGhToken:()=>authorized,isRestrictedGhToken:()=>false,applyTournoiTokenUI(){},getGhContext:()=>({owner:'capgui13',repo:'MVT-Private'}),
 loadState:()=>null,checkForUpdate(){},markGhTokenBad(){authorized=false;storage.delete('bridge_tournoi_list');list.children.length=0;},
 fetch:async()=>deferred?await deferred:{ok:true,json:async()=>files},ghReadJsonFile:async (fname,ref,onVersion)=>{reads.push(fname);onVersion?.(files.find(f=>f.name===fname)?.sha||null);return {'1':{},'2':{},date:'x'};},getToken:()=>storage.get('gh_token')||'',setInterval(){},chargerTournoi(){}});
vm.runInContext(html.slice(html.indexOf('function validSessionDate('),html.indexOf('function publicationBase(')),context);
vm.runInContext(html.slice(html.indexOf('const sessionJsonCache='),html.indexOf('// Token GitHub :',html.indexOf('const sessionJsonCache='))),context);
vm.runInContext(html.slice(html.indexOf('// Sélection et actualisation des tournois.'),html.indexOf('async function chargerTournoi(')),context);
const file=(name,sha)=>({type:'file',name,sha});
const a=file('donnes2027-01-01.json','a'),b=file('donnes2027-01-02.json','b'),c=file('donnes2027-01-03.json','c');
(async()=>{
 files=[a,c];await context.initTournoi();
 assert.equal(list.children.length,2);assert.equal(reads.length,2);
 const first=list.children[0],last=list.children[1];
 assert.equal(first.animations.length,0);assert.equal(last.animations.length,0);
 reads=[];files=[a,b,c];await context.initTournoi();
 assert.deepEqual(reads,[b.name]);assert.equal(list.children[0],first);assert.equal(list.children[2],last);
 assert.equal(list.children[1].animations.length,1);assert.equal(last.animations.length,1);
 assert.equal(list.children[1].animations[0].options.duration,420);
 reads=[];await context.initTournoi();assert.equal(reads.length,0);
 assert.equal(list.children[1].animations.length,1,'unchanged row does not animate again');
 files=[a,{...b,sha:'b2'}];await context.initTournoi();assert.deepEqual(reads,[b.name]);assert.equal(list.children.length,2);
 const cached=JSON.parse(storage.get('bridge_tournoi_list'));assert.equal(cached.blobs[b.name],'b2');
 assert.equal(cached.counts[b.name],2);assert.equal(cached.blobs[c.name],undefined);
 list.children.length=0;let release;
 deferred=new Promise(r=>release=r);
 const pending=context.initTournoi();assert.equal(list.children.length,2,'cache drawn before network completes');
 release({ok:true,json:async()=>files});await pending;deferred=null;
 reduced=true;files=[a,b,c];await context.initTournoi();assert.equal(list.children[2].animations.length,0);
 // Deletion while a stale refresh is pending: immediate DOM/cache pruning,
 // a delayed pre-delete response is discarded and a stale new response filtered.
 deferred=new Promise(r=>release=r);
 const beforeDelete=context.initTournoi();
 context.noteDeletedSessionFiles([b]);
 assert.equal(context.deleteListGeneration,1);
 assert.equal(list.children.some(n=>n.dataset.fname===b.name),false);
 assert.equal(JSON.parse(storage.get('bridge_tournoi_list')).blobs[b.name],undefined);
 release({ok:true,json:async()=>files});await beforeDelete;deferred=null;
 assert.equal(list.children.some(n=>n.dataset.fname===b.name),false);
 await context.initTournoi();
 assert.equal(list.children.some(n=>n.dataset.fname===b.name),false,'stale response cannot restore deleted SHA');
 assert.equal(JSON.parse(storage.get('bridge_tournoi_list')).blobs[b.name],undefined);
 files=[a,{...b,sha:'b-reimport'},c];await context.initTournoi();
 assert.equal(list.children.some(n=>n.dataset.fname===b.name),true,'new SHA can be reimported immediately');
 // A partial delete of PBN alone must not remove the remaining JSON tournament.
 context.noteDeletedSessionFiles([file(a.name.replace('.json','.pbn'),'pbn-a')]);
 assert.equal(list.children.some(n=>n.dataset.fname===a.name),true);
 assert.equal(context.filterDeletedSessionFiles([file(a.name.replace('.json','.pbn'),'pbn-a'),a]).length,1);
 // A late response cannot restore data after access is removed.
 deferred=new Promise(r=>release=r);const old=context.initTournoi();
 authorized=false;context.clearSessionJsonCache();storage.delete('gh_token');storage.delete('bridge_tournoi_list');list.children.length=0;context.cancelTournoiRefresh();
 release({ok:true,json:async()=>files});await old;
 assert.equal(list.children.length,0);assert.equal(storage.has('bridge_tournoi_list'),false);
 console.log('Tournament cache: cached first paint, keyed slide, changed blobs only, reduced motion and access cancellation passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
