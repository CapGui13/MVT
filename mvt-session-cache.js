/* Private session cache: ciphertext only; no new persisted credential.
 * Protects stored bytes from accidental disclosure, NOT from the same
 * browser profile or same-origin scripts (the existing token can decrypt).
 * The separate local grant is read-only and expires after 72h. */
(function(root){
 'use strict';
 const DB='MVT-private-session-cache-v1',EPOCH='mvt_offline_epoch_v1',TTL=72*3600000,FILE_TTL=30*24*3600000,MAX=96*1024*1024,LIMIT=2048;
 if(!root.indexedDB||!root.crypto?.subtle||typeof TextEncoder!=='function'||typeof TextDecoder!=='function')return;
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 let serial=Promise.resolve(),generation=0;
 const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('records'))r.result.createObjectStore('records',{keyPath:'id'});if(!r.result.objectStoreNames.contains('meta'))r.result.createObjectStore('meta',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Cache bloqué'));});}
 const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onerror=t.onabort=()=>reject(t.error||Error('Cache annulé'));});
 async function tx(mode,fn){const db=await open();try{const t=db.transaction(['records','meta'],mode),finished=done(t);const result=await fn(t.objectStore('records'),t.objectStore('meta'));await finished;return result;}finally{db.close();}}
 const randomEpoch=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 function epoch(){let e=localStorage.getItem(EPOCH);if(!e){e=randomEpoch();localStorage.setItem(EPOCH,e);}return e;}
 function access(){const token=(localStorage.getItem('gh_token')||'').trim();return token&&!localStorage.getItem('gh_token_bad')?token:null;}
 function valid(c){try{return c.gen===generation&&access()===c.token&&epoch()===c.epoch;}catch(_){return false;}}
 function context(owner,repo,token){try{if(!token||access()!==token||!/^capgui13$/i.test(owner)||!['MVT-Private','MVT-S'].includes(repo))return null;return {owner:owner.toLowerCase(),repo,token,epoch:epoch(),gen:generation};}catch(_){return null;}}
 function identity(c,path){return JSON.stringify([location.origin,new URL('./',location.href).pathname,c.owner,c.repo,c.epoch,path]);}
 async function hash(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));}
 async function key(c){return crypto.subtle.importKey('raw',await hash('MVT/v1/key\0'+c.token+'\0'+identity(c,'')),'AES-GCM',false,['encrypt','decrypt']);}
 async function id(c,path){return Array.from(await hash('MVT/v1/id\0'+c.token+'\0'+identity(c,path)),x=>x.toString(16).padStart(2,'0')).join('');}
 // Report dependencies are opaque, keyed to the exact source SHA(s).
 // J62 is reusable for any admissible session sharing its PBN; J75 and
 // locally derived details require the exact PBN + JSON pair. Difficulty
 // is additionally tied to the named PBN path.
 const hex='[a-f0-9]{40}',shaRE=new RegExp('^'+hex+'$');
 const canonicalPair=(p,j)=>'@pair/'+p+'-'+j,canonicalPbn=p=>'@pbn/'+p,canonicalNamed=(name,p,j)=>'@named/'+name+'\0'+p+'-'+j;
 function reportLink(path,revision){
   let m=path.match(new RegExp('^levees-j62/('+hex+')\\.json$'));
   if(m&&revision===m[1])return canonicalPbn(m[1]);
   m=path.match(new RegExp('^levees-j75/('+hex+')-('+hex+')\\.json$'));
   if(m&&revision===m[1])return canonicalPair(m[1],m[2]);
   m=path.match(new RegExp('^difficulty-v55/(donnes[^/]*\\.pbn)/('+hex+')-('+hex+')$','i'));
   if(m&&revision===m[2]+'-'+m[3])return canonicalNamed(m[1],m[2],m[3]);
   m=path.match(new RegExp('^local-detail/('+hex+')-('+hex+')/.+$','s'));
   if(m&&revision===m[1]+'-'+m[2])return canonicalPair(m[1],m[2]);
   return null;
 }
 async function catalogue(c,versions){
   const links=new Set();
   const map=new Map(versions);
   for(const [name,j] of map){
     if(!/^donnes.*\.json$/i.test(name)||!shaRE.test(j))continue;
     const pname=name.replace(/\.json$/i,'.pbn'),p=map.get(pname);
     if(!shaRE.test(p||''))continue;
     links.add(canonicalPbn(p));links.add(canonicalPair(p,j));links.add(canonicalNamed(pname,p,j));
   }
   return {id:await id(c,'@catalogue'),kind:'catalogue',size:0,tag:null,at:Date.now(),expiry:Date.now()+FILE_TTL,links:await Promise.all([...links].map(v=>id(c,v)))};
 }
 function queue(f){const p=serial.then(f);serial=p.catch(()=>{});return p.catch(()=>null);}
 async function put(c,path,value,expiry=Date.now()+FILE_TTL){if(!c||!valid(c))return false;
  const bytes=enc.encode(JSON.stringify({path,value,expiry}));if(bytes.length>10*1024*1024)return false;
  const kind=path==='@grant'?'grant':/^donnes.*\.(json|pbn)$/i.test(path)?'session':'report';
  const source=kind==='report'?reportLink(path,value.sha):null;
  if(kind==='report'&&!source)return false;
  const reportTag=source?await id(c,source):null,catalogueId=source?await id(c,'@catalogue'):null;
  const iv=crypto.getRandomValues(new Uint8Array(12)),record={id:await id(c,path),kind,iv,at:Date.now(),expiry,blob:await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(identity(c,path))},await key(c),bytes)};
  if(!valid(c))return false;
  const tag=kind==='session'?await id(c,path+'\0'+value.sha):null,metadata={id:record.id,kind,tag,reportTag,at:record.at,expiry,size:record.blob.byteLength};
  return tx('readwrite',async (store,meta)=>{if(!valid(c))return false;
    // A report produced from stale source metadata cannot be resurrected
    // by a late/cross-tab write after the authoritative inventory purge.
    if(reportTag){const cat=await request(meta.get(catalogueId));if(!valid(c)||!cat||cat.expiry<Date.now()||!cat.links.includes(reportTag))return false;}
    await request(store.put(record));await request(meta.put(metadata));
    const all=(await request(meta.getAll())).filter(r=>r.kind!=='catalogue');let size=all.reduce((a,r)=>a+r.size,0),n=all.length;
    const rank=r=>r.expiry<Date.now()?0:r.kind==='report'?1:r.kind==='session'?2:3;
    for(const r of all.sort((a,b)=>rank(a)-rank(b)||a.at-b.at)){
      if(r.id===record.id||r.kind==='grant'&&r.expiry>Date.now())continue;
      if(r.expiry<Date.now()||n>LIMIT||size>MAX){store.delete(r.id);meta.delete(r.id);n--;size-=r.size;}
    }
    if(!valid(c)||n>LIMIT||size>MAX){store.delete(record.id);meta.delete(record.id);return false;}return true;});

 }
 // ID computation must complete before opening the transaction.
 async function read(c,path){if(!c||!valid(c))return null;const k=await id(c,path);const rec=await tx('readonly',s=>request(s.get(k)));if(!rec||rec.expiry<Date.now()||!valid(c))return null;
  try{const p=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:rec.iv,additionalData:enc.encode(identity(c,path))},await key(c),rec.blob)));if(!valid(c)||p.path!==path||p.expiry!==rec.expiry||p.expiry<Date.now())return null;return p.value;}catch(_){return null;}}
 async function remove(c,path){if(!c||!valid(c))return;const k=await id(c,path);if(valid(c))await tx('readwrite',(s,m)=>{s.delete(k);return request(m.delete(k));});}
 const api={
  grant(owner,repo,token){const c=context(owner,repo,token);return queue(()=>put(c,'@grant',{owner:c?.owner,repo,verified:Date.now()},Date.now()+TTL));},
  unlock(owner,token){return queue(async()=>{const grants=[];for(const repo of ['MVT-Private','MVT-S']){const c=context(owner,repo,token),a=await read(c,'@grant');if(a?.owner===owner.toLowerCase()&&a.repo===repo&&Number.isFinite(a.verified)&&a.verified<=Date.now()&&Date.now()-a.verified<TTL)grants.push(a);}return grants.length===1?grants[0]:null;});},
  write(owner,repo,token,path,sha,value){const c=context(owner,repo,token);if(!sha||typeof path!=='string')return Promise.resolve(false);return queue(()=>put(c,path,{sha,value}));},
  read(owner,repo,token,path,sha=null){const c=context(owner,repo,token);return queue(async()=>{const v=await read(c,path);return v&&(!sha||v.sha===sha)?v:null;});},
  remove(owner,repo,token,path){const c=context(owner,repo,token);return queue(()=>remove(c,path));},
  reconcile(owner,repo,token,versions){const c=context(owner,repo,token);return queue(async()=>{if(!c||!valid(c))return [];
    const files=new Map();
    for(const [path,sha] of versions)files.set(await id(c,path),{path,tag:await id(c,path+'\0'+sha)});
    const cat=await catalogue(c,versions),eligible=new Set(cat.links);
    if(!valid(c))return [];
    return tx('readwrite',async (s,m)=>{
      const rows=await request(m.getAll()),keys=new Set(await request(s.getAllKeys())),ready=[];
      if(!valid(c))return [];
      for(const r of rows.filter(r=>r.kind==='report')){
        if(!r.reportTag||!eligible.has(r.reportTag)||r.expiry<Date.now()||!keys.has(r.id)){s.delete(r.id);m.delete(r.id);}
      }
      // Only opaque tags, no path names or underlying SHA in the catalogue.
      // Atomic with purging obsolete ciphertext; a later writer sees it.
      await request(m.put(cat));
      for(const r of rows.filter(r=>r.kind==='session')){
        const f=files.get(r.id);if(!f||r.tag!==f.tag||r.expiry<Date.now()||!keys.has(r.id)){s.delete(r.id);m.delete(r.id);}
        else ready.push(f.path);
      }
      return ready;
    });
  });},
  clear(){generation++;try{localStorage.setItem(EPOCH,randomEpoch());}catch(_){}return queue(()=>tx('readwrite',(s,m)=>{s.clear();return request(m.clear());}));},
  epochKey:EPOCH
 };
 root.MVTPrivateCache=Object.freeze(api);
})(globalThis);
