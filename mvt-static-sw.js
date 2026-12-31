/* Public shell only. Each publication gets a NEW version + hash manifest.
 * No activated worker ever serves bytes from another shell generation.
 * Never intercept private GitHub, requests with auth, or other apps. */
'use strict';
const SCOPE=new URL(self.registration.scope);
const VERSION='20261231-r44-update-ready-atomic-delete';
const ASSET_HASHES={"index.html":"27ec7bf22d2455067db5c1ffb287b801bad0472f7a4beccfdcd973bf19826746","manifest.webmanifest":"1ed8b29b199b2014d502bc309cb500f52426c6b32127abea17c2c0e1779a7726","mvt-icon-192.png":"04d827baa2ac520a9dfcd38d7d513b1ca6f421296228d9320cc8b2f0b3781a4c","mvt-icon-512.png":"8cb62908fa61b13f89c05141a0bba8b26c18cb372601cb8dd192e8a69998ee2e","mvt-levees-j63.js":"c3d17a3397268f276adb6febcc8ebe0d35fad3492311edaf62bf8463eea6dc0a","mvt-perf.js":"73d631bec8601d7daacb8e1731d345cd2729d79bb94e57d9ff9c8c2188d57082","mvt-gmail-local.js":"a54303db26454343532bc619c2420cf1d65178991ac40b5174bdf62be3c09da1","mvt-gmail-bulk.js":"9a5bfac33a82450bb2b5dc09572c6ac7555d9c8d3615bcd5d178536ff5f14da5","mvt-session-cache.js":"cb1359aeb159e53381b0251620af2ffbc8c0db995a5ffbbb3e703eeab5f15c90","dds/mvt-import-codec.js":"0017a8aff399db915e97d66ff9c400e72dd53e59d3437f6d0a3a67dc0905707a","dds/mvt-import-worker.js":"536ea5640b3178a0a49bd737ca548a8362dc64cd7840e714ff0e813544cddeac","dds/mvt-opening-worker.js":"86438df5e33b8f7f415e67617428ce7447de43c49a9bddd7d75f84748137184d","dds/dealer-par.js":"603237f282f8b1c7e2f47d2e5fddd4f0501af2a45eb06716c0c353762aa20f1f","dds/dds_web_contract_v1.js":"84923c077f546720eaebc804f07d6655954dfc0ac62f53d5e22b78daa321ee18","dds/dds_web_contract_v1.wasm":"3527d4a63c1b69d9f14750a9b07b51681cc936f52415cb91eaf07a4e4bda010b","dds/dds_detail_v1.js":"6859408322d5727e838fe4ef3b7f25d815f62ba79e287e9710bc8478a42cc6f4","dds/dds_detail_v1.wasm":"c3da804f1661772954f2cbae7577f3728c3a6ff4d513657dea213699b8bd2fcc","dds/mvt-detail-core.js":"59e3a08fc7fede1668b1ce5ccb7ce6c9b41c43744af723c6dfa72047c44f08ce","dds/mvt-detail-worker.js":"cb43d005b3f9b3f03553f0c447c6c0914767295d4ea4d76c3ac37148db1a468a"};
const files=Object.keys(ASSET_HASHES),NAME='mvt-public-shell-v'+VERSION+':'+SCOPE.pathname;
const url=p=>new URL(p,SCOPE).href;
async function verified(path){
 const r=await fetch(new Request(url(path),{cache:'reload',credentials:'omit',redirect:'error'}));
 if(!r.ok||r.type!=='basic'||r.redirected)throw Error('Ressource MVT indisponible : '+path);
 const bytes=await r.clone().arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==ASSET_HASHES[path])throw Error('Version MVT incohérente : '+path);
 return r;
}
// Autorisation explicite du client unique, lorsque son écran d’accueil est au repos.
// La transition est persistée dans le cache public : même après redémarrage du
// worker, un document de l’ancienne génération ne reçoit pas les nouveaux actifs.
const TRANSITION=url('.__mvt_shell_transition__');
const cacheName=v=>'mvt-public-shell-v'+v+':'+SCOPE.pathname;
function scopedClient(c){try{const u=new URL(c.url);return u.origin===SCOPE.origin&&u.pathname.startsWith(SCOPE.pathname);}catch(_){return false;}}
async function scopedClients(){return (await self.clients.matchAll({type:'all',includeUncontrolled:true})).filter(scopedClient);}
let transitionRecordPromise=null;
function readTransition(){if(!transitionRecordPromise)transitionRecordPromise=(async()=>{const c=await caches.open(NAME),r=await c.match(TRANSITION);return r?await r.json():null;})();return transitionRecordPromise;}
async function writeTransition(record){const c=await caches.open(NAME);await c.put(TRANSITION,new Response(JSON.stringify(record),{headers:{'Content-Type':'application/json'}}));transitionRecordPromise=Promise.resolve(record);}
let transitionRequest=false;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 // Une génération attend tant que ses 19 ressources n'ont pas été vérifiées.
 const c=await caches.open(NAME);
 for(const path of files)await c.put(url(path),await verified(path));
})()));
self.addEventListener('message',e=>{
 if(e.data?.type!=='MVT_ACTIVATE_SINGLE_CLIENT'||!e.ports?.[0])return;
 const port=e.ports[0],reply=x=>{try{port.postMessage(x);}catch(_){}};
 e.waitUntil((async()=>{
  const old=e.data.oldGeneration,source=e.source;
  if(transitionRequest||!source||source.type!=='window'||!scopedClient(source)||typeof old!=='string'||!/^[0-9A-Za-z.-]+$/.test(old)||old===VERSION){reply({ok:false,reason:'invalid'});return;}
  transitionRequest=true;
  try{
   const clients=await scopedClients();
   if(clients.length!==1||clients[0].id!==source.id){reply({ok:false,reason:'multiple'});return;}
   const oldName=cacheName(old);
   if(!(await caches.keys()).includes(oldName)){reply({ok:false,reason:'missing'});return;}
   const previous=await caches.open(oldName),index=await previous.match(url('index.html'));
   if(!index||!(await index.text()).includes('name="mvt-shell-generation" content="'+old+'"')){reply({ok:false,reason:'missing'});return;}
   // Re-vérifier après les accès asynchrones. Le verrou côté page empêche
   // toute nouvelle action dans la fenêtre qui a explicitement demandé la MAJ.
   const still=await scopedClients();if(still.length!==1||still[0].id!==source.id){reply({ok:false,reason:'multiple'});return;}
   await writeTransition({oldName,ids:[source.id]});
   reply({ok:true});await self.skipWaiting();
  }catch(error){reply({ok:false,reason:'unavailable',detail:String(error)});}finally{transitionRequest=false;}
 })());
});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const record=await readTransition();
 if(record){
  // Un onglet qui s’ouvre pendant la course d’activation reste sur ses
  // octets antérieurs jusqu’à sa navigation : ne pas servir de mélange.
  const oldClients=await scopedClients();record.ids=[...new Set([...record.ids,...oldClients.map(c=>c.id)])];await writeTransition(record);
 }
 // Préserver au plus la génération utilisée par le document en transition.
 // Elle sera retirée à la prochaine activation normale (ou nouvelle MAJ).
 const suffix=':'+SCOPE.pathname;
 for(const k of await caches.keys()){
  if(k===NAME||k===record?.oldName||!k.endsWith(suffix))continue;
  const prefix=k.slice(0,-suffix.length);
  if(/^mvt-public-shell-v[0-9A-Za-z.-]+$/.test(prefix))await caches.delete(k);
 }
 // Aucun claim : le nouveau document est pris en charge à sa navigation.
})()));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==SCOPE.origin||r.headers.has('authorization'))return;
 const rel=u.pathname.startsWith(SCOPE.pathname)?u.pathname.slice(SCOPE.pathname.length):null;
 if(rel===null)return;
 const path=rel===''?'index.html':rel;if(!Object.prototype.hasOwnProperty.call(ASSET_HASHES,path))return;
 if(r.mode==='navigate'&&path!=='index.html')return;
 // Les requêtes ?v= ou mvt_refresh désignent les octets de CETTE génération,
 // jamais une ressource réseau récente. Si un cache a été évincé, ne le
 // réparer que lorsque le hash attendu correspond encore exactement.
 e.respondWith((async()=>{
  if(r.mode!=='navigate'&&e.clientId){
   const transition=await readTransition();
   if(transition?.ids.includes(e.clientId)){
    const old=await caches.open(transition.oldName),previous=await old.match(url(path));
    // Ne jamais réparer un actif antérieur avec une réponse de la nouvelle génération.
    return previous||new Response('Ancien actif MVT indisponible : actualiser MVT.',{status:503});
   }
  }
  const c=await caches.open(NAME),cached=await c.match(url(path));
  if(cached)return cached;
  const response=await verified(path);await c.put(url(path),response.clone());return response;
 })());
});
