/* One explicit Check action, one local batch transaction. Never replace a
   session or choose between divergent contents of a canonical session. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.MvtGmailBulk=api;})(globalThis,()=>{
'use strict';
const baseKey=s=>String(s).normalize('NFC').toLowerCase();
function planGroups(entries,config,state,identity,H){
 const groups=new Map();
 for(const e of entries){
  if(!H.eligible(e,config,{entries:{}},identity)||state.entries[e.key]?.status==='filtered')continue;
  const id=identity(e.name);let base;
  try{base=H.safeBase(id.base);}catch(error){if(H.eligible(e,config,state,identity))groups.set('invalid:'+e.key,{base:id.base,identity:id,entries:[e],pending:[e],error:error.message});continue;}
  const k=baseKey(base);
  if(!groups.has(k))groups.set(k,{base,identity:id,entries:[],pending:[]});
  const g=groups.get(k);g.entries.push(e);if(H.eligible(e,config,state,identity))g.pending.push(e);
 }
 return [...groups.values()].filter(g=>g.pending.length).map(g=>{
  g.pending.sort((a,b)=>a.received-b.received||a.key.localeCompare(b.key));
  if(!g.error){
   const bad=g.entries.find(e=>e.error||!e.signature);if(bad)g.error=bad.name+' : '+(bad.error||'pièce illisible');
   else if(g.entries.some(e=>e.signature!==g.pending[0].signature))g.error='Plusieurs fichiers de cette séance contiennent des donnes différentes. Choix manuel requis.';
   else if(g.pending[0].count<H.boardCount(config))g.error='Nombre de donnes inférieur au seuil Gmail.';
  }
  return g;
 });
}
return {planGroups,baseKey};
});
if(typeof document!=='undefined')(()=>{'use strict';
 const H=MvtGmailLocal,B=MvtGmailBulk;
 let busy=false,owner=null,progress='',lastReport=null,cancelGeneration=0;
 window.cancelGmailBulk=()=>{cancelGeneration++;if(!admin()||lastReport?.token!==getToken())lastReport=null;};
 const admin=()=>hasAdminGhToken()&&getGhContext().repo==='MVT-Private';
 const active=()=>admin()&&gmailMonitorOnScreen();
 window.gmailBulkBusy=()=>busy;
 window.gmailBulkReport=()=>admin()&&lastReport?.token===getToken()?lastReport.text:'';
 window.renderGmailBulkProgress=()=>{
  if(!busy||!admin()||getToken()!==owner)return;
  const status=document.getElementById('gmail-import-status'),button=document.getElementById('gmail-import-check');
  status.textContent=progress||'Traitement local…';status.style.color='#fbbf24';status.style.whiteSpace='normal';status.disabled=true;status.style.cursor='default';status.style.textDecoration='none';
  button.disabled=true;button.textContent='Check…';button.style.opacity='0.5';
 };
 const say=text=>{progress=text;window.renderGmailBulkProgress();};
 window.runGmailBulk=async function({token=getToken(),verification='' }={}){
  if(!active()||getToken()!==token||busy||window.gmailLocalBusy?.())return;
  const generation=cancelGeneration;busy=true;owner=token;lastReport=null;say('Préparation des imports…');
  const valid=()=>generation===cancelGeneration&&busy&&owner===token&&active()&&getToken()===token;
  const check=()=>{if(!valid())throw Error('Traitement annulé.');};
  const {owner:ghOwner,repo}=getGhContext();
  async function api(path,method='GET',body){
   check();const {response,data}=await readGitHubJSON('https://api.github.com/repos/'+ghOwner+'/'+repo+'/'+path,{method,cache:'no-store',headers:{Authorization:'token '+token,Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})},method==='GET'?15000:30000);
   check();if(response.status===401){markGhTokenBad();throw Error('Accès arbitre invalide.');}
   if(!response.ok){const e=Error('GitHub : erreur '+response.status);e.status=response.status;throw e;}return data;
  }
  const race=()=>Object.assign(Error('Le dépôt a changé pendant le calcul.'),{race:true});
  async function batch(){
   check();const head=(await api('git/ref/heads/main')).object.sha;
   const commit=await api('git/commits/'+head),tree=await api('git/trees/'+commit.tree.sha);
   if(tree.truncated||!Array.isArray(tree.tree))throw Error('Inventaire privé incomplet.');
   const config=await ghReadJsonFile('gmail-import/config.json',head);check();
   if(config.enabled!==true)throw Error('Import désactivé.');
   H.boardCount(config);if(!Number.isFinite(Date.parse(config.activatedAt)))throw Error('Date d’activation Gmail invalide.');
   let state;try{state=await ghReadJsonFile('gmail-import/state.json',head);}catch(e){if(!/erreur 404\b/.test(e.message))throw e;state={entries:{}};}
   if(!state.entries||typeof state.entries!=='object'||Array.isArray(state.entries))throw Error('Registre privé invalide.');
   const folder=tree.tree.find(x=>x.path==='gmail-import'&&x.type==='tree');if(!folder)throw Error('File Gmail indisponible.');
   const sub=await api('git/trees/'+folder.sha),inbox=sub.tree?.find(x=>x.path==='inbox'&&x.type==='tree');
   if(sub.truncated||!Array.isArray(sub.tree))throw Error('File Gmail incomplète.');
   if(!inbox)return {created:0,recognized:0,blocked:[],duplicates:0};
   const all=await api('git/trees/'+inbox.sha);if(all.truncated||!Array.isArray(all.tree))throw Error('File Gmail incomplète.');
   const files=all.tree.filter(x=>x.type==='blob'&&/^[a-zA-Z0-9]+\.json$/.test(x.path));
   if(files.length>300)throw Error('File trop volumineuse pour un contrôle local complet. Utilisez le diagnostic individuel.');
   // Read the complete immutable inbox once. Retain only signatures and
   // metadata, not attachment bytes. The selected attachment is reread later.
   const entries=[];
   for(let i=0;i<files.length;i+=4){
    check();say('Contrôle des fichiers '+Math.min(i+4,files.length)+'/'+files.length);
    const list=await Promise.all(files.slice(i,i+4).map(async f=>{
     const msg=await ghReadJsonFile('gmail-import/inbox/'+f.path,head);check();
     if(msg.id!==f.path.slice(0,-5))throw Error('Identifiant de message incohérent.');
     return H.collect([msg]).filter(e=>H.eligible(e,config,{entries:{}},sessionIdentity)&&state.entries[e.key]?.status!=='filtered').map(e=>{
      const {data,...meta}=e;
      try{const boards=MvtImportCodec.readBoards(e.name,H.bytes(data));return {...meta,signature:H.signature(boards),count:boards.length};}
      catch(error){return {...meta,error:error.message};}
     });
    }));
    entries.push(...list.flat());if(entries.length>1200)throw Error('File trop volumineuse pour un contrôle complet.');
   }
   const groups=B.planGroups(entries,config,state,sessionIdentity,H),blocked=[],plans=[];
   const live=p=>tree.tree.some(x=>x.path===p&&x.type==='blob');
   let created=0,recognized=0,duplicates=0;
   for(let i=0;i<groups.length;i++){
    check();const g=groups[i],selected=g.pending[0];say('Traitement local '+(i+1)+'/'+groups.length);
    if(g.error){blocked.push({name:selected.name,reason:g.error});continue;}
    try{
     const base=H.safeBase(g.base),k=B.baseKey(base),sig=selected.signature;
     const previous=Object.entries(state.entries).filter(([,r])=>r.status==='published'&&(B.baseKey(r.base)===k||r.name&&B.baseKey(sessionIdentity(r.name).base)===k));
     if(previous.some(([,r])=>!live(r.base+'.pbn')||!live(r.base+'.json')))throw Error('Une séance correspondante a été supprimée. Aucune recréation.');
     const matches=H.candidates(tree.tree,base);for(const [,r] of previous)if(!matches.includes(r.base))matches.push(r.base);
     let existing=null;
     for(const b of matches){
      H.safeBase(b);if(!live(b+'.pbn')||!live(b+'.json'))throw Error('Séance incomplète : aucun remplacement.');
      const raw=await ghReadFileBytes(b+'.pbn',head);check();
      if(H.signature(MvtImportCodec.readBoards(b+'.pbn',raw))!==sig)throw Error('Une séance de ce nom contient d’autres donnes. Aucun remplacement.');
      if(existing&&existing!==b)throw Error('Plusieurs séances identiques : choix manuel requis.');
      existing=b;
     }
     let pbnData=null,jsonData=null;
     if(!existing){
      for(const ext of ['.pbn','.json']){
       const history=await api('commits?sha='+encodeURIComponent(head)+'&path='+encodeURIComponent(base+ext)+'&per_page=1');
       if(!Array.isArray(history))throw Error('Historique de séance non vérifiable.');
       if(history.length)throw Error('Séance précédemment supprimée ou renommée. Aucun import.');
      }
      const msg=await ghReadJsonFile('gmail-import/inbox/'+selected.key.split(':')[0]+'.json',head);check();
      if(msg.id!==selected.key.split(':')[0])throw Error('Identifiant de message incohérent.');
      const raw=H.collect([msg]).find(e=>e.key===selected.key);
      if(!raw||!H.eligible(raw,config,state,sessionIdentity))throw Error('Pièce indisponible.');
      const bytes=H.bytes(raw.data);
      if(H.signature(MvtImportCodec.readBoards(raw.name,bytes))!==sig)throw Error('Pièce divergente.');
      pbnData=await calculateManualPbn(selected.name,bytes,valid,(done,total)=>say('Séance '+(i+1)+'/'+groups.length+' — '+done+'/'+total+' donnes'));check();
      if(H.signature(MvtImportCodec.readBoards('result.pbn',pbnData))!==sig)throw Error('Résultat DDS divergent.');
      const parsed=parsePBN(new TextDecoder().decode(pbnData));
      if(parsed.count!==selected.count)throw Error('Nombre de donnes divergent.');
      jsonData=H.publicationData(g.identity,parsed);
     }
     const now=Date.now(),publishedKey=previous.find(([,r])=>r.base===existing)?.[0]||selected.key;
     if(publishedKey===selected.key)state.entries[selected.key]={status:'published',base:existing||base,name:selected.name,received:selected.received,publishedAt:now,...(!existing?{notification:{kind:'published',name:selected.name,count:selected.count,date:g.identity.date}}:{})};
     for(const e of g.pending)if(e.key!==publishedKey){state.entries[e.key]={status:'duplicate',of:publishedKey,name:e.name,received:e.received};duplicates++;}
     if(existing)recognized++;else{created++;plans.push({base,pbnData,jsonData});}
    }catch(e){check();if(e.status===401||e.status===429)throw e;blocked.push({name:selected.name,reason:e.message});}
   }
   if(!created&&!recognized)return {created,recognized,duplicates,blocked};
   check();if((await api('git/ref/heads/main')).object.sha!==head)throw race();
   say('Publication atomique…');const changes=[];
   async function blob(path,content,encoding='utf-8'){const obj=await api('git/blobs','POST',{content,encoding});if(!obj.sha)throw Error('Blob non confirmé.');changes.push({path,mode:'100644',type:'blob',sha:obj.sha});}
   for(const p of plans){await blob(p.base+'.pbn',bytesToBase64(p.pbnData),'base64');await blob(p.base+'.json',JSON.stringify(p.jsonData,null,2)+'\n');}
   await blob('gmail-import/state.json',JSON.stringify(state,null,2)+'\n');
   const newTree=await api('git/trees','POST',{base_tree:commit.tree.sha,tree:changes});
   const newCommit=await api('git/commits','POST',{message:'MVT : traitement local groupé Gmail [skip ci]',tree:newTree.sha,parents:[head]});
   const verified=await api('git/trees/'+newTree.sha);
   if(verified.truncated||changes.some(e=>!verified.tree?.some(x=>x.path===e.path&&x.sha===e.sha)))throw Error('Publication non vérifiée.');
   if((await api('git/ref/heads/main')).object.sha!==head)throw race();
   try{const ref=await api('git/refs/heads/main','PATCH',{sha:newCommit.sha,force:false});if(ref.object?.sha!==newCommit.sha)throw Error('Publication non confirmée.');}
   catch(e){check();const latest=await api('git/ref/heads/main');if(latest.object.sha!==newCommit.sha){if(latest.object.sha!==head)throw race();throw Error('Publication non confirmée. Actualisez le diagnostic avant toute nouvelle tentative.');}}
   return {created,recognized,duplicates,blocked};
  }
  try{
   let result;try{result=await batch();}catch(e){check();if(!e.race)throw e;say('Dépôt modifié, nouvelle vérification…');result=await batch();}
   check();const {created,recognized,duplicates,blocked}=result;
   let text=(verification?verification+'\n':'')+created+' séance(s) publiée(s), '+recognized+' déjà présente(s), '+duplicates+' doublon(s), '+blocked.length+' groupe(s) à vérifier.';
   if(blocked.length)text+='\n'+blocked.slice(0,20).map(e=>e.name+' — '+e.reason).join('\n')+(blocked.length>20?'\n… et '+(blocked.length-20)+' autre(s).':'');
   lastReport={token,text};toast(text.split('\n').slice(0,verification?2:1).join(' '),blocked.length?'error':'success');
   if(created){
    cancelTournoiRefresh();
    if(document.getElementById('s-tournoi').classList.contains('active'))void initTournoi();
    else if(document.getElementById('s-delete').classList.contains('active'))void loadDeleteList();
   }
  }catch(e){if(valid()){lastReport={token,text:'Traitement local : '+e.message};toast('✕ '+e.message,'error');}}
  finally{if(owner===token){busy=false;progress='';owner=null;setManualImportProgress('');if(active())void refreshGmailImport();}}
 };
})();
