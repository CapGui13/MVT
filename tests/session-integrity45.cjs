'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const h=fs.readFileSync('index.html','utf8');
const section=(a,b)=>{const start=h.indexOf(a),end=h.indexOf(b,start);assert.ok(start>=0&&end>start);return h.slice(start,end);};
const tick=()=>new Promise(r=>setImmediate(r));
const jsonFname='donnes-nom-test.json',pbnFname='donnes-nom-test.pbn';
const fixtureEntries=[{path:jsonFname,type:'blob',sha:'old-json'},{path:pbnFname,type:'blob',sha:'old-pbn'}];
function atomic({entries=fixtureEntries,fail='',race=false,uncertain=false,stale=false}={}){
 let branch='head',newTree=null,blobCount=0,patched=0,active=true;
 const log=[], response=(status,data)=>({response:{ok:status<300,status},data});
 const api=async(url,opt)=>{
  const path=url.split('/repo/')[1],method=opt.method,body=opt.body?JSON.parse(opt.body):null;log.push({path,method,body});
  if(path==='git/ref/heads/main')return response(200,{object:{sha:branch}});
  if(path==='git/commits/head')return response(200,{tree:{sha:'tree'}});
  if(path==='git/trees/tree')return response(200,{tree:entries});
  if(path==='git/blobs'){
   if(fail==='blob'&&++blobCount===2)return response(503,null);
   if(fail!=='blob')blobCount++;
   return response(201,{sha:'blob-'+blobCount});
  }
  if(path==='git/trees'){
   assert.deepEqual(body.base_tree,'tree');
   newTree=[...entries.filter(x=>!body.tree.some(y=>y.path===x.path)),...body.tree];
   return response(201,{sha:'next-tree'});
  }
  if(path==='git/commits'){
   assert.deepEqual(body.parents,['head']);assert.equal(body.tree,'next-tree');return response(201,{sha:'next-commit'});
  }
  if(path==='git/trees/next-tree')return response(200,{tree:stale?[]:newTree});
  if(path==='git/refs/heads/main'){
   assert.equal(body.force,false);patched++;
   if(race)return response(422,null);
   if(fail==='patch')throw Error('offline');
   branch='next-commit';if(uncertain)throw Error('offline');
   return response(200,{object:{sha:branch}});
  }
  throw Error('Unexpected '+path);
 };
 const make=new Function('getToken','hasAdminGhToken','isSessionFile','readGitHubJSON','GH_OWNER','GH_REPO','GH_BRANCH','bytesToBase64','markGhTokenBad',section('async function ghPublishSessionAtomic(','function editorPublicationData(){')+'\nreturn ghPublishSessionAtomic;');
 const run=make(()=> 'token',()=>active,()=>true,api,'owner','repo','main',x=>Buffer.from(x).toString('base64'),()=>{active=false;});
 const args={jsonFname,jsonStr:'{"1":{}}',pbnFname,pbnData:Uint8Array.of(1,2),expectedJsonSha:'old-json',expectedPbnSha:'old-pbn'};
 return {run:extra=>run({...args,...extra}),log,patches:()=>patched,branch:()=>branch};
}
(async()=>{
 // Both exact blobs are in one verified commit, with a non-forced branch update.
 let f=atomic();assert.deepEqual(await f.run(),{jsonSha:'blob-1',pbnSha:'blob-2'});assert.equal(f.patches(),1);
 assert.equal(f.log.find(x=>x.path==='git/trees'&&x.method==='POST').body.tree.length,2);
 f=atomic({entries:[]});await f.run({expectedJsonSha:null,expectedPbnSha:null});assert.equal(f.patches(),1);
 f=atomic();await assert.rejects(f.run({expectedJsonSha:null,expectedPbnSha:null}),/existe déjà/);assert.equal(f.patches(),0);assert.equal(f.log.filter(x=>x.method==='POST').length,0);
 f=atomic();await assert.rejects(f.run({expectedPbnSha:'stale'}),/changé/);assert.equal(f.patches(),0);
 f=atomic();assert.deepEqual(await f.run({pbnData:null}),{jsonSha:'blob-1',pbnSha:'old-pbn'});assert.equal(f.log.find(x=>x.path==='git/trees'&&x.method==='POST').body.tree.length,1);
 for(const opts of [{fail:'blob'},{stale:true},{race:true},{fail:'patch'}]){
  f=atomic(opts);await assert.rejects(f.run());assert.equal(f.branch(),'head');
 }
 f=atomic({uncertain:true});assert.deepEqual(await f.run(),{jsonSha:'blob-1',pbnSha:'blob-2'});assert.equal(f.patches(),1);
 f=atomic();await assert.rejects(f.run({stillCurrent:()=>false}),/Brouillon/);assert.equal(f.patches(),0);
 // Exercise publish() itself, including the atomic call and the confirmed cache update.
 const vm=require('node:vm');const applied=[],toasts=[];
 const env=vm.createContext({
  console,Date,JSON,Uint8Array,window:{},document:{getElementById:()=>({})},localStorage:{removeItem(){}},
  pendingSessionOpen:null,publishRunning:false,pbnImportPromise:null,pbnImportPending:false,pbnSelectedName:'test.pbn',
  pbnFile:'local PBN',pbnBytes:Uint8Array.of(1,2),pbnImportError:'',donnes:{1:{ns:'4P'}},gameDate:'',sessionBase:'donnes-nom-test',sessionSourceDate:'',
  loadedSessionRevision:{fname:jsonFname,sha:'old-json'},editorPbnExpectedSha:'old-pbn',deleteListGeneration:0,_visuCache:{},pbnCacheMeta:new Map(),
  hasAdminGhToken:()=>true,hasValidGhToken:()=>true,getToken:()=> 't',syncEditorDraftGuard(){},mvtBusy:()=>()=>{},
  editorPublicationData:()=>({1:{ns:'4P'}}),sessionExpectedSha:()=> 'old-json',publicationBase:base=>base,
  ghReadJsonFile:async(n,r,onVersion)=>{onVersion('old-json');return {1:{ns:'4P'}};},
  ghPublishSessionAtomic:async opts=>{assert.equal(opts.jsonFname,jsonFname);assert.equal(opts.expectedPbnSha,'old-pbn');assert.equal(opts.stillCurrent(),true);assert.ok(opts.pbnData);applied.push('atomic');return {jsonSha:'new-json',pbnSha:'new-pbn'};},
  toast:m=>toasts.push(m),cancelTournoiRefresh(){},forgetSessionJson(){},observeSessionVersion:(name,sha)=>applied.push(name+':'+sha),
  invalidateSessionPbn(){},invalidateSessionDifficulty(){},staleSessionDifficulty(){},
  visuParsePBN:()=>[{Board:'1'}],recordSessionRevision:(name,sha)=>applied.push('record:'+sha),
  storedSessionIdentity:()=>({base:'donnes-nom-test',date:''}),showSessionName(){},markEditorDraftClean:()=>applied.push('clean')
 });
 vm.runInContext(section('async function publish(){','buildTable();\n\n// ── Gestion des fichiers'),env);
 await env.publish();
 assert.deepEqual(applied,['atomic',jsonFname+':new-json',pbnFname+':new-pbn','record:new-json','clean']);
 assert.equal(env.window._donnesFichier,jsonFname);assert.equal(env.pbnImportPromise,null);assert.equal(env.pbnBytes,null);
 assert.ok(toasts.some(t=>t.includes('publiés ensemble')));
 // Async conflict choices are dry-run first; cancellation at any stage
 // must leave every source intact and never accept a provisional choice.
 const merge=new Function('noteFields','boardNoteValue','hasAdminGhToken',section('function mergeSessionDraft(','// Token GitHub :')+'\nreturn mergeSessionDraftInteractive;')(
  ()=>['noteNs','noteEo'],(row,field)=>row[field]||'',()=>true);
 const original={5:{ns:'3SA',eo:'2C',noteNs:'base NS',noteEo:'base EO'},6:{ns:'3SA',eo:'',noteNs:'base 6',noteEo:''}};
 const local=JSON.parse(JSON.stringify(original)),remote=JSON.parse(JSON.stringify(original));
 local[5].noteEo='local EO';local[6].noteNs='local 6';remote[5].noteEo='';remote[5].noteNs='distant NS';remote[6].noteNs='distant 6';
 const mergeBefore=JSON.stringify([original,local,remote]),seen=[];
 const merged=await merge(original,local,remote,()=>true,async(c,i,total)=>{
  assert.equal(total,2);seen.push([c.board,c.field,i]);return i===1?'local':'remote';
 });
 assert.deepEqual(seen,[['5','noteEo',1],['6','noteNs',2]]);
 assert.equal(merged.data[5].noteEo,'local EO');assert.equal(merged.data[5].noteNs,'distant NS');assert.equal(merged.data[6].noteNs,'distant 6');
 assert.equal(JSON.stringify([original,local,remote]),mergeBefore);
 await assert.rejects(merge(original,local,remote,()=>true,async(c,i)=>i===1?'local':null),/Fusion annulée/);
 let mergeCurrent=true;
 await assert.rejects(merge(original,local,remote,()=>mergeCurrent,async()=>{mergeCurrent=false;return 'local';}),/Brouillon ou accès modifié/);
 assert.equal(JSON.stringify([original,local,remote]),mergeBefore);
 const independent=await merge(original,local,{...original,5:{...original[5],noteNs:'distant NS'}},()=>true,async()=>{assert.fail('Pas de conflit');});
 assert.equal(independent.data[5].noteEo,'local EO');assert.equal(independent.data[5].noteNs,'distant NS');
 // A newer directly read version survives an older inventory and remains cacheable.
 const calls=[];let token='t';
 const session=new Function('getToken','hasValidGhToken','ghReadJsonFile','isSessionFile',section('const sessionJsonCache=','// Token GitHub :')+'\nreturn {read:readSessionJson,remember:rememberSessionDirectory,version:currentSessionVersion,record:recordSessionRevision,sequence:()=>sessionVersionSequence,clear:clearSessionJsonCache};')(()=>token,()=>true,async(n,r,version)=>{calls.push(n);version('new');return {1:{ns:'3SA'}};},()=>true);
 session.remember([{type:'file',name:jsonFname,sha:'old'}]);const before=session.sequence();
 await session.read(jsonFname);assert.equal(session.version(jsonFname),'new');
 session.remember([{type:'file',name:jsonFname,sha:'old'}],before);assert.equal(session.version(jsonFname),'new');
 await session.read(jsonFname);assert.equal(calls.length,1);
 session.record(jsonFname,'published',{1:{ns:'4P'}});assert.equal((await session.read(jsonFname)).data[1].ns,'4P');assert.equal(calls.length,1);
 session.clear();assert.equal(session.version(jsonFname),null);
 // PBN parser: blanks, comments and consecutive tags don't drop boards.
 const parse=new Function(section('function visuParsePBN(text)','function visuParseDeal(str)')+'\nreturn visuParsePBN;')();
 const deal='N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432';
 const board=n=>'[Board "'+n+'"]\n\n[Deal "'+deal+'"]';
 assert.deepEqual(parse(board(1)+'\n{ignored\n[Board "99"]\n}\n'+board(7)).map(x=>x.Board),['1','7']);
 assert.deepEqual(parse(board(7)+'\n[OptimumResultTable ""]\nN NT 10\n\nN S 11')[0]._difficultyDD['N:S'],11);
 assert.throws(()=>parse(board(1)+'\n[Board "2"]'),/sans distribution/);
 assert.throws(()=>parse('[Deal "'+deal+'"]'),/absent/);
 assert.throws(()=>parse(board(1)+'\n{open'),/commentaire non fermé/);
 // Real viewer opening: absent number yields a clear error without rendering another board.
 const elements=new Map(),rendered=[];
 const elem=id=>{if(!elements.has(id))elements.set(id,{classList:{contains:()=>id==='s-visu'},appendChild(){}});return elements.get(id);};
 const view=vm.createContext({document:{getElementById:elem,createElement:()=>({})},window:{_donnesFichier:jsonFname},visuOpenedFromGame:false,visuOpenedContext:null,visuRoundContext:null,visuSessionRows:{},donnes:{},donnesData:{},par63Generation:0,par63Cache:null,par63Entry:null,visuDeals:[],visuIdx:0,_visuCache:{},pbnFile:null,
  difficultyScope:()=> 'scope',difficultyStore:{peek:()=>null,read:async()=>null},getToken:()=> 't',hasValidGhToken:()=>true,
  stopDifficultyRefresh(){},scheduleDifficultyRefresh(){},resetVisuScroll(){},goTo(){},readSessionPbn:async()=>[{Board:'1'},{Board:'7'}],
  visuRender:i=>rendered.push(i),vEsc:x=>x});
 vm.runInContext(section('async function openVisu(boardNum)','function visuNav(dir)'),view);
 await view.openVisu(2);assert.equal(rendered.length,0);assert.match(elem('visu-content').innerHTML,/Donne 2 absente/);
 await view.openVisu(7);assert.deepEqual(rendered,[1]);

 // Real draft guard: no warning for clean editor, browser refresh and navigation protected while dirty.
 const handlers=new Map(),status={};let data={1:{ns:'4P'}},answer=false;
 const draft=new Function('window','document','mvtDialog','toast','editorPublicationData','resetLocalPbn',
  "let gameDate='',sessionBase='test',editorCompetition=false,pbnSelectedName='',pbnFile=null,pbnImportGeneration=0,pbnImportPending=false,publishRunning=false;"+
  section('let editorDraftBaseline=','const DAYS =')+
  '\nreturn {clean:markEditorDraftClean,dirty:editorDraftDirty,sync:syncEditorDraftGuard,confirm:confirmEditorDiscard,abandon:abandonEditorDraft};')(
  {addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:name=>handlers.delete(name)}, {getElementById:()=>status},async()=>answer,()=>{},()=>data,()=>{});
 draft.clean();assert.equal(draft.dirty(),false);assert.equal(handlers.size,0);
 data={1:{ns:'3SA'}};draft.sync();assert.equal(draft.dirty(),true);assert.equal(status.hidden,false);
 let prevented=false;handlers.get('beforeunload')({preventDefault:()=>{prevented=true;}});assert.equal(prevented,true);
 assert.equal(await draft.confirm(),false);assert.equal(draft.dirty(),true);answer=true;assert.equal(await draft.confirm(),true);draft.abandon();assert.equal(handlers.size,0);
 // The manual DDS path is entirely local. Worker errors, malformed replies
 // and cancellation settle and terminate the one Worker without a remote retry.
 const workers=[],progress=[];let current=true,mode='ok';
 class WorkerFixture{
  constructor(url){assert.equal(url,'./dds/mvt-import-worker.js?v=1');workers.push(this);}
  postMessage(message,transfer){
   assert.equal(message.type,'analyze');assert.equal(message.name,'test.pbn');assert.equal(transfer[0],message.bytes);
   assert.deepEqual([...new Uint8Array(message.bytes)],[1]);
   queueMicrotask(()=>{
    if(mode==='error')return this.onmessage?.({data:{type:'error',error:'DDS local indisponible'}});
    if(mode==='cancel'){current=false;return this.onmessage?.({data:{type:'progress',done:0,total:1}});}
    if(mode==='malformed')return this.onmessage?.({data:{type:'result',count:1,pbn:'PBN'}});
    this.onmessage?.({data:{type:'progress',done:0,total:1}});
    this.onmessage?.({data:{type:'progress',done:1,total:1}});
    this.onmessage?.({data:{type:'result',count:1,pbn:'PBN'}});
   });
  }
  terminate(){this.terminated=true;}
 }
 const calc=new Function('hasValidGhToken','getToken','setManualImportProgress','readAnalyzedPbn','MAX_SESSION_BOARDS','Worker','WebAssembly','document',
  section('async function calculateManualPbn(','async function importPBN(')+'\nreturn calculateManualPbn;')(
  ()=>true,()=>token,m=>progress.push(m),()=>[{}],40,WorkerFixture,{}, {hidden:false,addEventListener(){},removeEventListener(){}});
 const bytes=Uint8Array.of(1);
 assert.equal(new TextDecoder().decode(await calc('test.pbn',bytes,()=>current)),'PBN');
 assert.equal(bytes.length,1);assert.ok(progress.includes('Calcul double mort et PAR — 1/1 donnes'));
 for(const [m,regex] of [['error',/indisponible/],['malformed',/incomplet/],['cancel',/annulé/]]){
  mode=m;current=true;await assert.rejects(calc('test.pbn',bytes,()=>current),regex);
 }
 assert.equal(workers.length,4);assert(workers.every(w=>w.terminated));
 console.log('V45: atomic publication, collision/concurrency, uncertain writes, current cache, PBN parsing, draft protection, local DDS Worker passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
