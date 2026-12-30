/* Explicit, browser-local processing of the already authorized private inbox.
   No Gmail credential or workflow invocation. No session edits are overwritten. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.MvtGmailLocal=api;})(globalThis,()=>{
'use strict';
const WINDOW=600000,terminal=new Set(['published','duplicate','filtered']);
const nameKey=n=>n.replace(/\.(dup|pbn|dlm)$/i,'').normalize('NFC').trim().toLowerCase();
const validKey=/^[a-zA-Z0-9]+:\d+$/;
const validName=/^[^/\\\x00-\x1f]{1,250}\.(pbn|dup|dlm)$/i;
function eligible(entry,config,state,identity){
 return config.enabled===true&&Number.isFinite(Date.parse(config.activatedAt))&&Number.isSafeInteger(entry.received)&&entry.received>=Date.parse(config.activatedAt)&&validKey.test(entry.key)&&validName.test(entry.name)&&!entry.filtered&&!terminal.has(state.entries?.[entry.key]?.status)&&!(config.compsOnly===true&&identity(entry.name).date);
}
function collect(messages){
 const all=[];for(const m of messages){
  if(!/^[a-zA-Z0-9]+$/.test(m.id)||!Number.isSafeInteger(m.received)||!Array.isArray(m.files))throw Error('Message de la file privée invalide.');
  m.files.forEach((f,i)=>{if(typeof f.name==='string'&&validName.test(f.name))all.push({...f,key:m.id+':'+i,received:m.received});});
 }return all;
}
function group(entries,selected){
 let groups=[],g=null;
 for(const e of entries.filter(e=>nameKey(e.name)===nameKey(selected.name)).sort((a,b)=>a.received-b.received||a.key.localeCompare(b.key))){
  if(!g||e.received-g[0].received>WINDOW){g=[];groups.push(g);}g.push(e);
 }
 return groups.find(g=>g.some(e=>e.key===selected.key))||[];
}
const signature=boards=>JSON.stringify(boards.map(b=>[b.number,b.deal,b.dealer,b.vul]));
function bytes(data){
 if(typeof data!=='string'||data.length>700000||!/^[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length%4)throw Error('Pièce jointe privée illisible.');
 return Uint8Array.from(atob(data),c=>c.charCodeAt(0));
}
function boardCount(config){const v=config.minBoards===undefined?16:config.minBoards;if(!Number.isInteger(v)||v<1||v>40)throw Error('Seuil Gmail invalide.');return v;}
function safeBase(base){if(!/^donnes[^/\\\x00-\x1f]+$/.test(base)||new TextEncoder().encode(base).length>230)throw Error('Nom de séance invalide.');return base;}
function candidates(tree,base){
 const l=base.normalize('NFC').toLowerCase();
 const found=new Set();
 for(const e of tree)if(e.type==='blob'&&/\.(pbn|json)$/i.test(e.path)){
  const b=e.path.replace(/\.(pbn|json)$/i,''),k=b.normalize('NFC').toLowerCase();
  if(k===l||k.startsWith(l+' (')&&/^ \(\d+\)$/.test(k.slice(l.length)))found.add(b);
 }return [...found];
}
function publicationData(identity,parsed){
 const data=identity.date?{date:identity.date}:{competition:true};
 for(const [k,row] of Object.entries(parsed.data)){
  const ns=row.noteNs||'',eo=row.noteEo||'';
  data[k]=identity.date?{...row,noteNs:ns,noteEo:eo}:{...row,noteN:ns,noteS:ns,noteE:eo,noteO:eo};
 }return data;
}
return {eligible,collect,group,signature,bytes,boardCount,safeBase,candidates,publicationData};
});
if(typeof document!=='undefined'){
(()=>{
const H=MvtGmailLocal, panel=()=>document.getElementById('gmail-local-panel');
let busy=false,owner=null,generation=0;
const admin=()=>hasAdminGhToken()&&getGhContext().repo==='MVT-Private';
const feedback=t=>{const el=document.getElementById('gmail-local-feedback');if(el)el.textContent=t;};
function reset(){generation++;owner=null;busy=false;const p=panel();if(p){p.hidden=true;p.querySelector('select').replaceChildren();p.querySelector('select').disabled=false;p.querySelector('button').disabled=false;feedback('');}}
window.resetGmailLocal=reset;
window.gmailLocalBusy=()=>busy;
document.getElementById('gmail-diagnostic')?.addEventListener('close',event=>{if(!event.currentTarget.open)reset();});
window.updateGmailLocal=function(config,rows){
 const p=panel();if(!p)return;
 if(!admin()||config?.enabled!==true){reset();return;}
 if(owner&&owner!==getToken())reset();
 owner=getToken();
 const choices=rows.filter(r=>['queued','failed'].includes(r.status)&&H.eligible(r,config,{entries:{}},sessionIdentity));
 const select=p.querySelector('select'),old=select.value;
 p.hidden=!choices.length&&!busy;
 if(!busy){
  select.disabled=false;select.replaceChildren();for(const r of choices){const option=document.createElement('option');option.value=r.key;option.textContent=r.name+' — '+new Date(r.received).toLocaleString('fr-FR');select.append(option);}
  if(choices.some(r=>r.key===old))select.value=old;
  p.querySelector('button').disabled=!choices.length;
 }
};
window.runGmailLocal=async function(){
 if(busy||window.gmailBulkBusy?.()||!admin()||getToken()!==owner)return;
 const p=panel(),select=p.querySelector('select'),button=p.querySelector('button'),key=select.value;
 if(!key)return;
 const chosen=select.selectedOptions[0]?.textContent;
 if(!await mvtDialog('Importer depuis Gmail', 'Traiter et publier localement ce fichier ?\n'+chosen+'\nAucune séance existante ne sera remplacée. Les pièces strictement identiques du même groupe seront marquées traitées sans être republiées.',{ok:'Traiter'}))return;
 if(busy||window.gmailBulkBusy?.()||!admin()||getToken()!==owner||select.value!==key)return;
 const generationNow=++generation,token=getToken();busy=true;button.disabled=true;select.disabled=true;
 const valid=()=>generation===generationNow&&admin()&&getToken()===token&&p.closest('dialog').open;
 const check=()=>{if(!valid())throw Error('Traitement annulé.');};
 const {owner:ghOwner,repo}=getGhContext();
 async function api(path,method='GET',body){
  check();
  const {response,data}=await readGitHubJSON('https://api.github.com/repos/'+ghOwner+'/'+repo+'/'+path,{method,cache:'no-store',headers:{Authorization:'token '+token,Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})},method==='GET'?15000:30000);
  check();if(response.status===401){markGhTokenBad();throw Error('Accès arbitre invalide.');}
  if(!response.ok){const e=Error('GitHub : erreur '+response.status);e.status=response.status;throw e;}return data;
 }
 try{
  feedback('Lecture de la file privée…');
  const head=(await api('git/ref/heads/main')).object.sha;
  const commit=await api('git/commits/'+head),tree=await api('git/trees/'+commit.tree.sha);
  if(tree.truncated||!Array.isArray(tree.tree))throw Error('Inventaire privé incomplet.');
  const config=await ghReadJsonFile('gmail-import/config.json',head);check();
  let state;try{state=await ghReadJsonFile('gmail-import/state.json',head);}catch(e){if(!/erreur 404\b/.test(e.message))throw e;state={entries:{}};}
  if(!state.entries||typeof state.entries!=='object'||Array.isArray(state.entries))throw Error('Registre privé invalide.');
  const folder=tree.tree.find(x=>x.path==='gmail-import'&&x.type==='tree');if(!folder)throw Error('File Gmail indisponible.');
  const sub=await api('git/trees/'+folder.sha),inbox=sub.tree?.find(x=>x.path==='inbox'&&x.type==='tree');if(!inbox||sub.truncated)throw Error('File Gmail indisponible.');
  const all=await api('git/trees/'+inbox.sha);if(all.truncated||!Array.isArray(all.tree))throw Error('File Gmail incomplète.');
  const files=all.tree.filter(x=>x.type==='blob'&&/^[a-zA-Z0-9]+\.json$/.test(x.path));
  // Existing terminal records need only metadata; read remaining messages from immutable head.
  const messages=[];
  // Resolve the selected identity first; discard unrelated attachment bytes as
  // soon as each message has been validated to bound mobile memory.
  const selectedFile=files.find(f=>f.path===key.split(':')[0]+'.json');
  if(!selectedFile)throw Error('Message sélectionné absent.');
  const selectedMessage=await ghReadJsonFile('gmail-import/inbox/'+selectedFile.path,head);
  if(selectedMessage.id!==selectedFile.path.slice(0,-5))throw Error('Identifiant de message incohérent.');
  const initial=H.collect([selectedMessage]).find(e=>e.key===key);
  if(!initial||!H.eligible(initial,config,state,sessionIdentity))throw Error('Fichier déjà traité ou filtré.');
  const family=initial.name.replace(/\.(dup|pbn|dlm)$/i,'').normalize('NFC').trim().toLowerCase();
  function retain(msg){
   if(!Array.isArray(msg.files))throw Error('Message de la file privée invalide.');
   return {...msg,files:msg.files.map(f=>typeof f.name==='string'&&f.name.replace(/\.(dup|pbn|dlm)$/i,'').normalize('NFC').trim().toLowerCase()===family?f:{name:''})};
  }
  // Read every message, not merely the 30 most recent monitor entries; preflight
  // is deliberately bounded so a huge inbox cannot freeze the main thread.
  if(files.length>300)throw Error('File trop volumineuse pour un contrôle local complet. Utilisez la relance automatique.');
  for(let i=0;i<files.length;i+=4){
   check();feedback('Contrôle des messages privés — '+Math.min(i+4,files.length)+'/'+files.length);
   const batch=await Promise.all(files.slice(i,i+4).map(async f=>{
    const msg=f.path===selectedFile.path?selectedMessage:await ghReadJsonFile('gmail-import/inbox/'+f.path,head);
    if(msg.id!==f.path.slice(0,-5))throw Error('Identifiant de message incohérent.');return retain(msg);
   }));messages.push(...batch);
  }
  check();const entries=H.collect(messages),selected=entries.find(x=>x.key===key);
  if(!selected||!H.eligible(selected,config,state,sessionIdentity))throw Error('Fichier déjà traité, filtré ou import désactivé. Actualisez.');
  const identity=sessionIdentity(selected.name),base=H.safeBase(identity.base),minimum=H.boardCount(config);
  const related=H.group(entries.filter(e=>e.received>=Date.parse(config.activatedAt)&&!e.filtered&&state.entries[e.key]?.status!=='filtered'&&!(config.compsOnly===true&&sessionIdentity(e.name).date)),selected);
  const live=p=>tree.tree.some(x=>x.path===p&&x.type==='blob');
  const previous=Object.values(state.entries).filter(r=>r.status==='published'&&(r.base===base||r.name&&sessionIdentity(r.name).base===base));
  if(previous.some(r=>!live(r.base+'.pbn')||!live(r.base+'.json')))throw Error('Une séance correspondante a été supprimée. Aucune recréation automatique.');
  const old=related.find(e=>state.entries[e.key]?.status==='published');
  if(old){const oldBase=H.safeBase(state.entries[old.key].base);if(!live(oldBase+'.pbn')||!live(oldBase+'.json'))throw Error('Séance précédemment supprimée. Aucun import.');}
  const boards=MvtImportCodec.readBoards(selected.name,H.bytes(selected.data)),sig=H.signature(boards);
  if(boards.length<minimum)throw Error('Moins de '+minimum+' donnes : fichier non admissible au filtre Gmail.');
  for(const e of related){
   if(e.key===key)continue;
   if(H.signature(MvtImportCodec.readBoards(e.name,H.bytes(e.data)))!==sig)throw Error('Pièces jointes de même nom mais distributions différentes. Vérification manuelle nécessaire.');
  }
  const matches=H.candidates(tree.tree,base);
  if(old&&!matches.includes(state.entries[old.key].base))matches.push(state.entries[old.key].base);
  for(const r of previous)if(!matches.includes(r.base))matches.push(r.base);
  let existing=null;
  for(const b of matches){
   if(!live(b+'.pbn')||!live(b+'.json'))throw Error('Séance incomplète : aucun remplacement.');
   const raw=await ghReadFileBytes(b+'.pbn',head);check();
   if(H.signature(MvtImportCodec.readBoards(b+'.pbn',raw))!==sig)throw Error('Une séance de ce nom contient d’autres donnes. Aucun remplacement.');
   if(existing&&existing!==b)throw Error('Plusieurs séances identiques : choix manuel requis.');
   existing=b;
  }
  let pbnData=null,jsonData=null;
  if(!existing){
   // A manually deleted/renamed session might never have been in the Gmail ledger.
   // Query immutable history for both canonical paths; unavailable history is a refusal.
   for(const ext of ['.pbn','.json']){
    const history=await api('commits?sha='+encodeURIComponent(head)+'&path='+encodeURIComponent(base+ext)+'&per_page=1');
    if(!Array.isArray(history))throw Error('Historique de séance non vérifiable. Aucun import.');
    if(history.length)throw Error('Séance précédemment supprimée ou renommée. Aucun import automatique.');
   }
   feedback('Calcul local DDS et PAR ('+boards.length+' donnes)…');
   pbnData=await calculateManualPbn(selected.name,H.bytes(selected.data),valid);check();
   if(H.signature(MvtImportCodec.readBoards('result.pbn',pbnData))!==sig)throw Error('Résultat DDS divergent.');
   const parsed=parsePBN(new TextDecoder().decode(pbnData));
   if(parsed.count!==boards.length)throw Error('Nombre de donnes divergent.');
   jsonData=H.publicationData(identity,parsed);
  }
  check();feedback('Publication atomique…');
  const now=Date.now(),publishedKey=old?.key||key;
  if(!old)state.entries[key]={status:'published',base:existing||base,name:selected.name,received:selected.received,publishedAt:now,...(!existing?{notification:{kind:'published',name:selected.name,count:boards.length,date:identity.date}}:{})};
  let duplicates=0;
  for(const e of related)if(e.key!==publishedKey&&!['published','filtered','duplicate'].includes(state.entries[e.key]?.status)){state.entries[e.key]={status:'duplicate',of:publishedKey,name:e.name,received:e.received};duplicates++;}
  const changes=[];async function blob(path,content,encoding='utf-8'){const obj=await api('git/blobs','POST',{content,encoding});if(!obj.sha)throw Error('Blob non confirmé.');changes.push({path,mode:'100644',type:'blob',sha:obj.sha});}
  if(!existing){await blob(base+'.pbn',bytesToBase64(pbnData),'base64');await blob(base+'.json',JSON.stringify(jsonData,null,2)+'\n');}
  await blob('gmail-import/state.json',JSON.stringify(state,null,2)+'\n');
  const newTree=await api('git/trees','POST',{base_tree:commit.tree.sha,tree:changes});
  const newCommit=await api('git/commits','POST',{message:'MVT : traitement local du fichier Gmail [skip ci]',tree:newTree.sha,parents:[head]});
  const verified=await api('git/trees/'+newTree.sha);
  if(verified.truncated||changes.some(e=>!verified.tree?.some(x=>x.path===e.path&&x.sha===e.sha)))throw Error('Publication non vérifiée.');
  if((await api('git/ref/heads/main')).object.sha!==head)throw Error('Le dépôt a changé pendant le calcul. Réessayez sans risque.');
  try{const ref=await api('git/refs/heads/main','PATCH',{sha:newCommit.sha,force:false});if(ref.object?.sha!==newCommit.sha)throw Error('Publication non confirmée.');}catch(e){if(!valid())throw e;const latest=await api('git/ref/heads/main');if(latest.object.sha!==newCommit.sha)throw Error('Publication non confirmée ; actualisez le diagnostic avant toute nouvelle tentative.');}
  const done=(existing?'✓ Fichier reconnu : séance déjà présente, annotations intactes.':'✓ '+boards.length+' donne(s) calculée(s) et publiée(s).')+(duplicates?' '+duplicates+' doublon(s) identique(s) marqué(s) traité(s).':'');feedback(done);toast(done,'success');
  // Re-read the registry after completing the transaction, not before.
  
 }catch(e){if(valid())feedback('✕ '+e.message);}
 finally{if(generation===generationNow){busy=false;button.disabled=false;select.disabled=false;setManualImportProgress('');if(valid())void refreshGmailImport();}}
};
})();
}
