/* MVT V38 — opt-in, local-only performance recorder. No URLs, filenames, tokens or hands retained. */
(function(root){
 'use strict';
 const LABELS=['Démarrage document','Ouverture séance','Ouverture visualiseur','Changement de donne','Changement de tour','Rapport de levées en cache','Rapport de levées réseau'];
 const CACHES=['JSON','PBN','Difficulté','Levées'];
 function createRecorder(clock,allowed){
  let active=false,epoch=0,stats={},caches={},network={},errors=0;
  function fresh(){epoch++;stats={};caches={};network={started:0,ok:0,http:0,missing:0,aborted:0,failed:0};errors=0;}
  fresh();
  const running=()=>active&&allowed();
  function sample(name,ms){if(!running()||!LABELS.includes(name)||!Number.isFinite(ms)||ms<0)return;const s=stats[name]||(stats[name]={n:0,sum:0,min:Infinity,max:0,last:0});s.n++;s.sum+=ms;s.min=Math.min(s.min,ms);s.max=Math.max(s.max,ms);s.last=ms;}
  function begin(name){return running()&&LABELS.includes(name)?{name,at:clock(),epoch}:null;}
  function valid(mark){return !!mark&&running()&&mark.epoch===epoch;}
  return {
   enable(){fresh();active=true;},stop(){active=false;epoch++;},clear(){active=false;fresh();},reset(){fresh();},
   running,begin,sample,
   finish(mark){if(valid(mark))sample(mark.name,clock()-mark.at);},
   fail(mark){if(valid(mark))errors++;},
   cache(name,outcome){if(!running()||!CACHES.includes(name)||!['hit','miss','shared'].includes(outcome))return;const c=caches[name]||(caches[name]={hit:0,miss:0,shared:0});c[outcome]++;},
   requestStart(){if(!running())return null;network.started++;return {epoch};},
   requestEnd(mark,outcome){if(valid(mark)&&['ok','http','missing','aborted','failed'].includes(outcome))network[outcome]++;},
   snapshot(){if(!allowed())return null;return {active,stats:JSON.parse(JSON.stringify(stats)),caches:JSON.parse(JSON.stringify(caches)),network:{...network},errors};}
  };
 }
 if(typeof module==='object'&&module.exports){module.exports={createRecorder};return;}
 const doc=root.document,clock=()=>root.performance?.now?.()??Date.now();
 const allowed=()=>{try{return typeof root.hasAdminGhToken==='function'&&root.hasAdminGhToken();}catch(_){return false;}};
 const recorder=createRecorder(clock,allowed),PREF='mvt_perf_enabled_v1';
 const el=id=>doc.getElementById(id);
 const pref=()=>{try{return root.localStorage.getItem(PREF)==='1';}catch(_){return false;}};
 function savePref(value){try{if(root.MVTPreviewS)return;if(value)root.localStorage.setItem(PREF,'1');else root.localStorage.removeItem(PREF);}catch(_){}}
 let originalFetch=null,wrappedFetch=null,navSampled=false,loadPending=false;
 function startup(){
  if(!recorder.running()||navSampled)return;
  const p=root.performance;let ms=0;
  try{const entry=p?.getEntriesByType?.('navigation')?.[0];if(entry?.loadEventEnd>0)ms=entry.loadEventEnd-entry.startTime;else if(p?.timing?.loadEventEnd>0)ms=p.timing.loadEventEnd-p.timing.navigationStart;}catch(_){}
  if(ms>0){navSampled=true;recorder.sample('Démarrage document',ms);return;}
  if(!loadPending&&doc.readyState!=='complete'){
   loadPending=true;root.addEventListener('load',()=>{loadPending=false;root.setTimeout(()=>{startup();render();},0);},{once:true});
  }
 }
 function watchFetch(){
  if(wrappedFetch||typeof root.fetch!=='function')return;
  originalFetch=root.fetch;
  wrappedFetch=function(input,options){
   let tracked=false;
   try{const url=typeof input==='string'?input:input?.url||String(input);tracked=new URL(url,root.location.href).hostname==='api.github.com';}catch(_){}
   const mark=tracked?recorder.requestStart():null;
   if(!mark)return originalFetch.apply(this,arguments);
   const request=originalFetch;
   try{return Promise.resolve(request.apply(this,arguments)).then(res=>{
    recorder.requestEnd(mark,res.ok||res.status===304?'ok':res.status===404?'missing':'http');return res;
   },err=>{recorder.requestEnd(mark,err?.name==='AbortError'?'aborted':'failed');throw err;});}
   catch(err){recorder.requestEnd(mark,err?.name==='AbortError'?'aborted':'failed');throw err;}
  };
  root.fetch=wrappedFetch;
 }
 function unwatchFetch(){if(wrappedFetch&&root.fetch===wrappedFetch)root.fetch=originalFetch;wrappedFetch=null;originalFetch=null;}
 function enable(){if(!allowed())return;recorder.enable();navSampled=false;savePref(true);watchFetch();startup();}
 function stop(){recorder.stop();savePref(false);unwatchFetch();}
 function clearAccess(){recorder.clear();savePref(false);navSampled=false;unwatchFetch();const field=el('mvt-perf-report');if(field)field.value='';render();}
 const fmt=n=>Math.round(n)+' ms';
 function report(){
  const s=recorder.snapshot();if(!s)return '';
  const version=doc.querySelector('meta[name="mvt-app-version"]')?.content||'inconnue';
  const theme=doc.documentElement.classList.contains('mvt-theme-ffb-dark')?'FFB Dark':doc.documentElement.classList.contains('mvt-theme-ffb')?'FFB':'Classic';
  const pwa=!!(root.navigator.standalone||root.matchMedia?.('(display-mode: standalone)').matches);
  const out=['MVT — Diagnostic des performances',version+' | '+theme+' | '+(pwa?'PWA':'Navigateur')+' | écran '+root.innerWidth+' × '+root.innerHeight+' CSS px',s.active?'Enregistrement actif':'Enregistrement arrêté','Démarrage = chargement complet du document (mesure navigateur).','Autres durées = traitement jusqu’au rendu DOM, pas le prochain affichage physique.','Requêtes et caches comptés depuis activation/réinitialisation.',''];
  for(const name of LABELS){const t=s.stats[name];out.push(name+': '+(t?fmt(t.last)+' dernier | '+fmt(t.sum/t.n)+' moy. | '+fmt(t.min)+' min | '+fmt(t.max)+' max | n='+t.n:'non mesuré'));}
  const n=s.network;out.push('','GitHub : '+n.started+' requêtes lancées, '+n.ok+' réponses OK/304, '+n.missing+' réponses 404, '+n.http+' autres erreurs HTTP, '+n.failed+' échecs réseau, '+n.aborted+' annulations.','Échecs d’ouverture/de rapport : '+s.errors,'');
  let hit=0,miss=0,shared=0;
  for(const name of CACHES){const c=s.caches[name]||{hit:0,miss:0,shared:0};hit+=c.hit;miss+=c.miss;shared+=c.shared;out.push('Cache '+name+' : '+c.hit+' réutilisations, '+c.miss+' lectures nécessaires, '+c.shared+' requêtes mutualisées.');}
  out.push('Taux de réutilisation : '+(hit+miss?Math.round(100*hit/(hit+miss))+' %':'non mesuré')+' (hors requêtes mutualisées : '+shared+').');
  return out.join('\n');
 }
 function render(){
  const panel=el('mvt-perf-panel');if(!panel)return;
  panel.hidden=!allowed();if(panel.hidden){panel.open=false;const f=el('mvt-perf-report');if(f)f.value='';return;}
  if(!panel.open)return;
  const active=recorder.running(),toggle=el('mvt-perf-toggle'),status=el('mvt-perf-status'),field=el('mvt-perf-report');
  toggle.textContent=active?'Arrêter':'Activer';toggle.setAttribute('aria-pressed',String(active));status.textContent=active?'Enregistrement actif sur cet appareil.':'Diagnostic arrêté — aucun relevé supplémentaire.';
  if(doc.activeElement!==field)field.value=report();
 }
 function sync(){if(allowed()){if(pref()&&!recorder.running())enable();}else if(recorder.running()||wrappedFetch){recorder.clear();unwatchFetch();}render();}
 const panel=el('mvt-perf-panel');
 if(panel){
  panel.addEventListener('toggle',()=>{startup();render();});
  el('mvt-perf-toggle').addEventListener('click',()=>{if(!allowed())return;if(recorder.running())stop();else enable();render();});
  el('mvt-perf-reset').addEventListener('click',()=>{if(!allowed())return;recorder.reset();navSampled=false;startup();render();});
  el('mvt-perf-copy').addEventListener('click',async()=>{
   if(!allowed())return;const value=report(),field=el('mvt-perf-report'),status=el('mvt-perf-status');field.value=value;
   let copied=false;try{if(root.navigator.clipboard?.writeText){await root.navigator.clipboard.writeText(value);copied=true;}}catch(_){}
   if(!allowed())return;
   if(!copied){field.focus();field.select();try{copied=doc.execCommand('copy');}catch(_){}}
   status.textContent=copied?'Rapport copié.':'Rapport sélectionné : copie-le manuellement.';
  });
 }
 root.addEventListener('storage',e=>{if(e.key===null||['gh_token','gh_token_scope','gh_token_verified_value','gh_token_bad'].includes(e.key))clearAccess();});
 root.MVTPerf={sync,render,clearAccess,begin:recorder.begin,finish:recorder.finish,fail:recorder.fail,cache:recorder.cache};
 sync();
})(globalThis);
