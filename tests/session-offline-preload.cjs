'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const h=fs.readFileSync('index.html','utf8');
function section(a,b){const i=h.indexOf(a),j=h.indexOf(b,i);assert(i>=0&&j>i);return h.slice(i,j);}
const tick=()=>new Promise(r=>setImmediate(r));
const MAX_SESSION_BOARDS=Number(h.match(/const MAX_SESSION_BOARDS\s*=\s*(\d+)/)[1]);
const F='donnes-nom-fictive.json',P=F.replace('.json','.pbn');
const json=(ns='3SA')=>({1:{ns},2:{ns:'4P'}});
const file=(name,sha)=>({type:'file',name,sha});
const inv=(j,p)=>[file(F,j),file(P,p)];
function cacheHarness(){
 let now=1000,token='synthetic-a',scope='MVT-Private',allowed=true,online=true,reads=0,sha='pbn-a',deferred=null;
 const source=section('const sessionJsonCache=','// Token GitHub :')+section('let _visuCache = {}','let par63Cache');
 const make=new Function('getToken','hasValidGhToken','isRestrictedGhToken','getGhContext','isSessionFile','restrictedSessionFile','ghReadTextFile','ghReadJsonFile','visuParsePBN','Date','difficultyName','prefetchSessionDifficulty',source+'\nreturn {readSessionPbn,prefetchSessionPbn,rememberActiveGameSession,activeGameSession,rememberSessionDirectory,forgetSessionJson,clearSessionJsonCache,invalidateSessionPbn};');
 const api=make(()=>token,()=>allowed,()=>scope==='MVT-S',()=>({owner:'synthetic',repo:scope}),()=>true,()=>true,
  async (path,ref,onVersion)=>{reads++;if(deferred)await deferred;if(!online)throw Error('offline');onVersion(sha);return sha;},
  async ()=>json(),text=>[{Board:'1',tag:text},{Board:'2',tag:text}],{now:()=>now},f=>f.replace('.json','.pbn'),()=>Promise.resolve(null));
 return {api,get reads(){return reads},advance:ms=>now+=ms,setOnline:v=>online=v,setAllowed:v=>allowed=v,setToken:v=>token=v,setScope:v=>scope=v,setSha:v=>sha=v,setDeferred:v=>deferred=v};
}
function resumeHarness(){
 let active='s-tournoi',allowed=true,online=true,token='synthetic-a',scope='MVT-Private',retained=null;
 const reads=[],nav=[],renders=[],toasts=[];
 const saved={cfg:{T:1,N:5,R:5,D:3,sens:'NS',mode:'mitchell',relaisLigne:'EO',impair:false},
  sim:Array.from({length:5},(_,i)=>({blocIdx:i,tableAffichee:'1'})),mode:'mitchell',tourActuel:2,sens:'NS',donnesFichier:F,scope:'synthetic/MVT-Private',ts:Date.now()};
 const storage=new Map([['bridge_state',JSON.stringify(saved)]]),win={_donnesFichier:null,addEventListener(){}};
 const doc={hidden:false,addEventListener(){},getElementById(id){return {classList:{contains:x=>x==='active'&&id===active,remove(){},add(){}},style:{},textContent:'',hidden:true};}};
 const src=section('let _rafPending=false','function modeLabel(');
 const make=new Function('window','document','localStorage','navigator','getToken','hasValidGhToken','isRestrictedGhToken','restrictedSessionFile','isSessionFile','getGhContext','activeGameSession','rememberActiveGameSession','forgetActiveGameSession','recordSessionRevision','prefetchSessionPbn','readSessionJson','cancelTournoiRefresh','goTo','initTournoi','toast','requestAnimationFrame','render','appScreens','MAX_SESSION_BOARDS',
  "let cfg={},sim=[],tourActuel=0,mode='mitchell',sens='NS',relaisLigne='EO',navHistory=[],donnesData={};"+src+
  '\nreturn {resumeTournoi,retryResumeSession,go,reset,clearResume,loadState,inspect:()=>({tourActuel,unavailable:gameDataUnavailable,donnesData,fname:window._donnesFichier,loading:!!resumeRead})};');
 const api=make(win,doc,{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  {get onLine(){return online}},()=>token,()=>allowed,()=>false,()=>true,()=>true,()=>({owner:'synthetic',repo:scope}),
  f=>retained?.fname===f?retained:null,(fname,data,sha)=>{retained={fname,data,sha,pbn:{deals:[1]}};return retained;},()=>{retained=null;},
  ()=>{},()=>Promise.resolve(null),fname=>new Promise((resolve,reject)=>reads.push({fname,resolve,reject})),()=>{},
  x=>{nav.push(x);active=x;},()=>{},x=>toasts.push(x),cb=>cb(),()=>renders.push('render'),['s-tournoi','s-jeu'],MAX_SESSION_BOARDS);
 return {api,reads,nav,renders,toasts,storage,win,saved,setActive:v=>active=v,setOnline:v=>online=v,setAllowed:v=>allowed=v,setScope:v=>scope=v,setRetained:v=>retained=v};
}
(async()=>{

 // Vérifier le garde contre le catalogue et les fonctions de génération réels,
 // et non une liste de valeurs reconstituées. Toute combinaison affichable et
 // chaque position doivent rester reprenables après l'ajout du garde.
 function verifyMovements(){
  const source=section('const DB=','const MOUV_LABEL')+section('const HOWELL_MOVES','function readInterwovenFile')+
   section('function tToSlot','function start()')+section('function validResumeMovement','function attachResumedGameData');
  const get=new Function('MAX_SESSION_BOARDS',source+'\nreturn {DB,DB_HOWELL,buildSim,buildPhantomSchedule,interwoven22FromStart,parseInterwovenPlan,validResumeMovement};');
  const actual=get(MAX_SESSION_BOARDS);let configs=0,positions=0;
  function verify(c,sim,fname=null){
   configs++;for(let t=0;t<c.R;t++){
    positions++;assert(actual.validResumeMovement({cfg:c,mode:c.mode,sim,donnesFichier:fname,tourActuel:t}),
      'Mouvement généré mais rejeté : '+JSON.stringify(c)+' tour '+t);
   }
  }
  for(const [p,N,m,R,D] of actual.DB){
   const mode=m==='simple'?'mitchell':m;
   for(let T=1;T<=N;T++)for(const sens of ['NS','EO'])for(const relaisLigne of (p%2?['NS','EO']:['EO'])){
    const impair=p%2!==0,phantomSim=impair&&sens==='NS'&&relaisLigne==='NS'?actual.buildPhantomSchedule(N,R,mode):null;
    const cfg={T,N,R,D,sens,mode,relaisLigne,impair,phantomSim};
    verify(cfg,actual.buildSim(T,N,R,mode,sens));
   }
  }
  for(const [p,N,mode,R,D] of actual.DB_HOWELL)for(let paireHowell=1;paireHowell<=p;paireHowell++)
   verify({N,R,D,mode,paireHowell,nbPaires:p,seats:{NS:'N',EO:'E'}},[]);
  const data={competition:true};for(let x=1;x<=MAX_SESSION_BOARDS;x++)data[x]={};
  for(let T=1;T<=12;T++)for(const sens of ['NS','EO'])
   verify({T,N:12,R:11,D:2,mode:'interwoven',sens,nbPaires:24,competition:true,itinerary:actual.interwoven22FromStart(T,sens,data).itinerary},[],F);
  // 39 donnes dans un tour et une dans l'autre sont acceptées par
  // parseInterwovenPlan; le garde doit conserver ces deux sens extrêmes.
  for(const raw of ['1;A1;NS;1-36 37-39\n2;B2;EO;40','1;A1;NS;1\n2;B2;EO;2-37 38-40','1;A1;NS;1-20\n2;B2;EO;21-40']){
   const itinerary=actual.parseInterwovenPlan(raw,101,data);
   verify({N:12,R:itinerary.length,D:itinerary[0].boards.length,mode:'interwoven',paireHowell:101,nbPaires:24,competition:true,itinerary},[],F);
  }
  // Normal sessions are capped at 40 boards. The parser can also consume an
  // externally supplied JSON containing another board, so explicitly verify
  // a 40-board first round and distinguish it from an invalid 41-board count.
  const extended={...data,[MAX_SESSION_BOARDS+1]:{}};
  const maximumItinerary=actual.parseInterwovenPlan('1;A1;NS;1-36 37-40\n2;B2;EO;41',101,extended);
  const maximum={N:12,R:2,D:MAX_SESSION_BOARDS,mode:'interwoven',competition:true,itinerary:maximumItinerary};
  verify(maximum,[],F);
  assert(!actual.validResumeMovement({cfg:{...maximum,D:MAX_SESSION_BOARDS+1},mode:'interwoven',donnesFichier:F}));
  // A legacy numeric table is readable; invalid table or block isn't.
  const cfg={T:1,N:5,R:5,D:3,sens:'NS',mode:'mitchell',impair:false};
  const sim=actual.buildSim(1,5,5,'mitchell','NS').map(p=>({...p,tableAffichee:Number(p.tableAffichee)}));
  verify(cfg,sim);assert(!actual.validResumeMovement({cfg,mode:'mitchell',sim:sim.map((p,i)=>i===0?{...p,blocIdx:5}:p)}));
  assert(!actual.validResumeMovement({cfg,mode:'mitchell',sim:sim.map((p,i)=>i===0?{...p,tableAffichee:0}:p)}));
  console.log('PASS resume guard: '+configs+' movement configurations, '+positions+' positions, max '+MAX_SESSION_BOARDS+' boards and legacy table numbers');
 }
 verifyMovements();

 // An active, authenticated game has already downloaded the whole PBN.
 const c=cacheHarness(),a=c.api;
 a.rememberSessionDirectory(inv('json-a','pbn-a'));a.rememberActiveGameSession(F,json(),'json-a');
 const first=await a.prefetchSessionPbn(F,true);assert.equal(c.reads,1);
 c.advance(8*60000);c.setOnline(false);
 assert.strictEqual(await a.readSessionPbn(F,true),first,'next round after 8 min must use the authenticated PBN');
 assert.equal(c.reads,1,'no network read after 4G cut');
 assert.equal(first[1].Board,'2');
 // A verified, newer revision must not silently reuse the earlier PBN.
 c.setOnline(true);c.setSha('pbn-b');a.rememberSessionDirectory(inv('json-a','pbn-b'));
 assert.equal((await a.readSessionPbn(F,true))[0].tag,'pbn-b');assert.equal(c.reads,2);
 // Confirmed edit/deletion clears the retained session, not only the list cache.
 a.forgetSessionJson(F);assert.equal(a.activeGameSession(F),null);
 await assert.rejects(a.readSessionPbn(F,true),/Séance modifiée/);
 a.rememberActiveGameSession(F,json(),'json-a');a.rememberSessionDirectory([]);assert.equal(a.activeGameSession(F),null);
 // Different permissions or token never get the previous active snapshot.
 a.rememberSessionDirectory(inv('json-a','pbn-b'));a.rememberActiveGameSession(F,json(),'json-a');c.setScope('MVT-S');
 assert.equal(a.activeGameSession(F),null);c.setScope('MVT-Private');assert.equal(a.activeGameSession(F),null);
 a.rememberActiveGameSession(F,json(),'json-a');c.setToken('synthetic-b');assert.equal(a.activeGameSession(F),null);
 c.setToken('synthetic-a');a.rememberActiveGameSession(F,json(),'json-a');c.setAllowed(false);
 await assert.rejects(a.readSessionPbn(F,true),/Accès arbitre/);assert.equal(a.activeGameSession(F),null);
 c.setAllowed(true);assert.equal(a.activeGameSession(F),null);
 // On explicit invalidation, a read already in flight cannot resurrect cards.
 const d=cacheHarness();d.api.rememberSessionDirectory(inv('json-a','pbn-a'));d.api.rememberActiveGameSession(F,json(),'json-a');
 let resolve;d.setDeferred(new Promise(r=>resolve=r));const pending=d.api.readSessionPbn(F,true);const rejected=assert.rejects(pending,/Lecture remplacée/);
 d.api.clearSessionJsonCache();d.api.invalidateSessionPbn(F);resolve();await rejected;
 // Last navigation is saved synchronously; offline resume in the same authenticated tab uses memory.
 const m=resumeHarness();m.setOnline(false);m.setRetained({fname:F,data:json(),sha:'json-a',pbn:{deals:[1]}});
 await m.api.resumeTournoi();assert.equal(m.api.inspect().tourActuel,2);assert.equal(m.api.inspect().unavailable,false);assert.equal(m.reads.length,0);
 m.api.go(1);assert.equal(JSON.parse(m.storage.get('bridge_state')).tourActuel,3);assert(!m.storage.get('bridge_state').includes('3SA'));assert(!m.storage.get('bridge_state').includes('synthetic-a'));
 // Without the JSON in memory, the movement is immediate; no failed network request blocks it.
 m.setRetained(null);m.setActive('s-tournoi');await m.api.resumeTournoi();assert.equal(m.api.inspect().tourActuel,3);assert.equal(m.api.inspect().unavailable,true);assert.equal(m.reads.length,0);assert.deepEqual(m.nav.slice(-1),['s-jeu']);
 m.api.go(1);assert.equal(JSON.parse(m.storage.get('bridge_state')).tourActuel,4);
 m.setOnline(true);const recovery=m.api.retryResumeSession();assert.equal(m.reads.length,1);m.reads[0].reject(Error('offline'));await recovery;
 assert.equal(m.api.inspect().tourActuel,4);assert.equal(m.api.inspect().unavailable,true);assert(!m.nav.includes('s-tournoi'),'failed read must not leave the movement');
 const recovered=m.api.retryResumeSession();m.api.go(-1);m.reads[1].resolve({data:json('4SA'),sha:'json-b'});await recovered;
 assert.equal(m.api.inspect().unavailable,false);assert.equal(m.api.inspect().tourActuel,3);assert.equal(m.api.inspect().donnesData[1].ns,'4SA');assert.equal(JSON.parse(m.storage.get('bridge_state')).tourActuel,3);
 // Return while reading: response cannot replace the state on another screen.
 m.setRetained(null);m.setActive('s-tournoi');await m.api.resumeTournoi();assert.equal(m.reads.length,3);
 m.setActive('s-tournoi');m.win._donnesFichier=null;m.reads[2].resolve({data:json('7SA'),sha:'json-c'});await tick();assert.deepEqual(m.api.inspect().donnesData,{});
 // Scope-bound resume and invalid/corrupt movement do not expose an old session.
 m.setScope('MVT-S');assert.equal(m.api.loadState(),null);assert(!m.storage.has('bridge_state'));
 console.log('PASS MVT active PBN pin, 8-minute offline next round, revision/edit/delete/scope/revocation, late response, immediate saved last round, degraded resume, retry and return');
})().catch(e=>{console.error(e);process.exitCode=1;});
