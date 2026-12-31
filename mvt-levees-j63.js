/* J33: exact lookup; never mix camps from different witnesses. No DDS execution in JS. */
(function(root){
 'use strict';
 const seats='NESW', suits='SHDC', ranks='23456789TJQKA', camps=['NS','EO'];
 const sum=a=>a.reduce((x,y)=>x+y,0);
 function parsePBN(deal){
  const m=String(deal).trim().toUpperCase().match(/^([NESW]):\s*(.+)$/);if(!m)throw Error('PBN invalide');
  const parts=m[2].trim().split(/\s+/);if(parts.length!==4)throw Error('Quatre mains requises');const h=[];
  let used=[0,0,0,0];
  parts.forEach((v,i)=>{const a=v.split('.');if(a.length!==4)throw Error('Quatre couleurs requises');let count=0;
   h[(seats.indexOf(m[1])+i)%4]=a.map((s,k)=>{let mask=0;for(const c of s){const r=ranks.indexOf(c);if(r<0)throw Error('Rang invalide');const b=1<<r;if(used[k]&b)throw Error('Carte dupliquée');used[k]|=b;mask|=b;count++;}return mask;});if(count!==13)throw Error('Main incomplète');});
  if(used.some(v=>v!==8191))throw Error('Jeu incomplet');return h;
 }
 function key(deal,declarer,denom,target){const d=seats.indexOf(String(declarer).toUpperCase()),t=String(denom).toUpperCase();const strain=t==='NT'||t==='SA'?-1:suits.indexOf(t);if(d<0||String(declarer).length!==1||(!['NT','SA'].includes(t)&&(!suits.includes(t)||t.length!==1))||!Number.isInteger(target)||target<0||target>13)throw Error('Contrat ou cible invalide');return parsePBN(deal).flat().join(',')+'|'+d+'|'+strain+'|'+target;}
 function validate(row){if(row.schema!=='mvt-j33-position/1'||row.key!==key(row.deal,row.declarer,row.denom,row.target)||!Array.isArray(row.profiles)||!row.profiles.length||row.reference!==0)throw Error('Position incohérente');
 const t=suits.indexOf(row.denom),d=seats.indexOf(row.declarer),seen=new Set();
 for(const p of row.profiles){let all=[];for(const c of camps){const x=p.camps[c],v=x.tricks;for(const z of [v,x.withoutRuff,x.ruffOfSuit])if(!Array.isArray(z)||z.length!==4||z.some(n=>!Number.isInteger(n)||n<0||n>13))throw Error('Vecteur invalide');if(v.some((n,i)=>n!==x.withoutRuff[i]+(i===t?sum(x.ruffOfSuit):0))||sum(v)!==x.total||x.total!==(c===camps[d%2]?row.target:13-row.target)||x.kinds.some((a,i)=>sum(a)!==v[i]))throw Error('Total incohérent');all.push(...v);}const sig=all.join(',');if(seen.has(sig))throw Error('Profil dupliqué');seen.add(sig);if(p.witness.length!==52)throw Error('Témoin incomplet');}return row;
 }
 function index(payload){if(payload.schema!=='mvt-j33-corpus/1')throw Error('Schéma inconnu');const map=new Map();for(const row of payload.rows){validate(row);if(map.has(row.key))throw Error('Identité dupliquée');map.set(row.key,row);}return {size:map.size,lookup:(deal,d,t,n)=>map.get(key(deal,d,t,n))||null};}
 const api={parsePBN,key,validate,index};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MVTJ33=api;
})(typeof globalThis!=='undefined'?globalThis:this);
/* J34 read-only display adapter. A legal witness is not a single-dummy strategy. */
(function(root){'use strict';
 const api=typeof module!=='undefined'&&module.exports?require('./mvt-profiles.js'):root.MVTJ33;
 const seats='NESW',suits='SHDC',ranks='23456789TJQKA',camps=['NS','EO'];const sum=a=>a.reduce((x,y)=>x+y,0);
 const norm=deal=>String(deal).replace(/([.:\s])-(?=[.\s]|$)/g,'$1');
 const fail=s=>{throw Error(s);};
 function candidates(row,compat){
  const deal=norm(row?.Deal),dd=row?._difficultyDD||{};api.parsePBN(deal);
  const raw=compat.fromRow(row).par;
  if(typeof raw!=='string'||!raw.trim())return {positions:[],reason:'PAR indisponible'};
  if(/^(PASS(?:ED OUT)?|0)$/i.test(raw.trim()))return {positions:[],reason:'Passe général'};
  if(![...seats].every(d=>[...suits,'NT'].every(t=>Number.isInteger(dd[d+':'+t])&&dd[d+':'+t]>=0&&dd[d+':'+t]<=13)))return {positions:[],reason:'Table DDS incomplète'};
  let out=new Map();
  for(const label of raw.toUpperCase().split(';')){
   const m=label.match(/^\s*(NS|EW|[NESW])\s+([1-7])(NT|N|[SHDC])(XX|X)?(=|[+-]\d+)?\s*$/);
   if(!m)return {positions:[],reason:'PAR non interprétable'};
   const [,side,level,str,dbl='',diff='=']=m,t=str==='N'?'NT':str,n=6+Number(level)+(diff==='='?0:Number(diff));
   if(n<0||n>13)return {positions:[],reason:'Cible invalide'};
   const eligible=[...side].filter(d=>dd[d+':'+t]===n);
   if(!eligible.length)return {positions:[],reason:'Cible PAR non concordante avec DDS'};
   for(const d of eligible){const k=api.key(deal,d,t,n);const old=out.get(k);if(old){old.labels.push(level+t+dbl+diff);continue;}out.set(k,{key:k,deal,declarer:d,denom:t,target:n,labels:[level+t+dbl+diff]});}
  }return {positions:[...out.values()],reason:null};
 }
 function replay(row,witness){
  const h=api.parsePBN(norm(row.deal)),d=seats.indexOf(row.declarer),t=suits.indexOf(row.denom),out=Object.fromEntries(camps.map(c=>[c,{tricks:[0,0,0,0],withoutRuff:[0,0,0,0],ruffOfSuit:[0,0,0,0],total:0}]));
  if(!Array.isArray(witness)||witness.length!==52)fail('Témoin incomplet');let leader=(d+1)%4;
  for(let i=0;i<52;i+=4){let cards=[],led=-1,w=null,best=-1;for(let j=0;j<4;j++){
   const card=witness[i+j];if(typeof card!=='string'||!/^([SHDC])([2-9TJQKA])$/.test(card))fail('Carte invalide');const p=(leader+j)%4,s=suits.indexOf(card[0]),r=ranks.indexOf(card[1]),m=1<<r;
   if(!(h[p][s]&m)||(j&&s!==led&&h[p][led]))fail('Témoin illégal : carte ou obligation de fournir');if(!j)led=s;h[p][s]^=m;const v=(s===t?2:s===led?1:0)*13+r;if(v>best){best=v;w={p,s};}
  }leader=w.p;const a=out[camps[w.p%2]];a.tricks[w.s]++;a.total++;if(w.s===led)a.withoutRuff[w.s]++;else a.ruffOfSuit[led]++;
  }if(out[camps[d%2]].total!==row.target)fail('Témoin incompatible avec la cible');return out;
 }
 function validate(row){api.validate(row);if(![...seats].includes(row.declarer)||![...suits,'NT'].includes(row.denom))fail('Siège/dénomination non canonique');
  for(const p of row.profiles){const actual=replay(row,p.witness);for(const c of camps){const a=p.camps[c],b=actual[c];for(const k of ['tricks','withoutRuff','ruffOfSuit','total'])if(JSON.stringify(a[k])!==JSON.stringify(b[k]))fail('Répartition différente du témoin');if(!Array.isArray(a.kinds)||a.kinds.length!==4||a.kinds.some((z,i)=>!Array.isArray(z)||z.length!==5||z.some(n=>!Number.isInteger(n)||n<0)||sum(z)!==a.tricks[i]||z[4]!==((row.denom===suits[i])?sum(a.ruffOfSuit):0)))fail('Mécanismes incohérents');}}
  return row;
 }
 function index(payload){if(payload?.schema!=='mvt-j33-corpus/1'||!Array.isArray(payload.rows)||payload.rows.length>2000)fail('Corpus invalide');const map=new Map();for(const r of payload.rows){validate(r);if(map.has(r.key))fail('Position dupliquée');map.set(r.key,r);}return Object.freeze({size:map.size,get:k=>map.get(k)||null});}
 const result={candidates,replay,validate,index,norm};if(typeof module!=='undefined'&&module.exports)module.exports=result;else root.MVTJ34=result;
})(globalThis);
(function(host){'use strict';
const seats='NESW',denoms=['S','H','D','C','NT'];
function score(level,denom, dbl,tricks,vul){const diff=tricks-level-6,m=dbl==='XX'?4:dbl==='X'?2:1;if(diff<0){const n=-diff;if(m===1)return -n*(vul?100:50);const p=vul?200+(n-1)*300:n===1?100:n===2?300:500+(n-3)*300;return -p*(m===4?2:1);}
 const rate=['C','D'].includes(denom)?20:30,base=(level*rate+(denom==='NT'?10:0))*m;
 return base+(base>=100?(vul?500:300):50)+(level===6?(vul?750:500):level===7?(vul?1500:1000):0)+(m===1?diff*rate:diff*(vul?200:100)*(m/2)+(m===4?100:50));}
function fromRow(row){
 if(typeof row?.ParContract==='string'&&row.ParContract.trim())return {par:row.ParContract,source:'ParContract'};
 const dd=row?._difficultyDD,raw=row?.OptimumScore,v=({none:'None',love:'None',ns:'NS',ew:'EW',all:'All',both:'All'})[String(row?.Vulnerable).toLowerCase()];
 const none={par:null,source:null};if(!dd||!v||typeof raw!=='string'||!seats.split('').every(s=>denoms.every(d=>Number.isInteger(dd[s+':'+d])&&dd[s+':'+d]>=0&&dd[s+':'+d]<=13)))return none;
 const m=raw.trim().toUpperCase().match(/^([^;]+);\s*([+-]?\d+)$/);if(!m)return none;const signed=Number(m[2]);if(!Number.isSafeInteger(signed))return none;const parts=[];
 for(const c of m[1].split(',')){
 const p=c.trim().match(/^(NS|EW|[NESW])\s+([1-7])(NT|N|[CDHS])(XX|X)?$/);if(!p)return none;
 const [,decl,l,str,dbl='']=p,level=+l,denom=str==='N'?'NT':str,side='NS'.includes(decl[0])?'NS':'EW',vul=v==='All'||v===side;
 const matches=[...decl].filter(s=>score(level,denom,dbl,dd[s+':'+denom],vul)*(side==='NS'?1:-1)===signed);
 if(!matches.length)return none;const diff=dd[matches[0]+':'+denom]-6-level;if(matches.some(s=>dd[s+':'+denom]-6-level!==diff))return none;
 const r=diff===0?'=':diff>0?'+'+diff:String(diff);parts.push(decl+' '+level+denom+dbl+r);
 }
 return parts.length?{par:parts.join('; '),source:'OptimumScore+DDS'}:none;
}
const api=Object.freeze({fromRow,score});if(false){}else{if(Object.hasOwn(host,'MVTJ41ParCompat'))throw Error('MVTJ41ParCompat existe déjà');host.MVTJ41ParCompat=api;}
})(globalThis);

/* J41 — published private session only, exact PBN Git blob. No effect on D10/D90. */
(function(root){'use strict';
 const api=typeof module==='object'&&module.exports?require('../../engine/levees-worker/j37/mvt-j34.js'):root.MVTJ34;
 const camps=['NS','EO'],suits=['♠','♥','♦','♣'],denoms={S:'♠',H:'♥',D:'♦',C:'♣',NT:'SA'};
 function validate(body,sha,deals){
  if(!/^[a-f0-9]{40}$/.test(sha)||body?.schema!=='mvt-levees-j41/1'||body.pbnGitBlob!==sha||!/^[a-f0-9]{64}$/.test(body.pbnSHA256)||!/^[a-f0-9]{64}$/.test(body.calculationVersion)||body.boardCount!==deals.length||!Array.isArray(body.boards)||body.boards.length!==deals.length)throw Error('Rapport périmé ou incomplet');
  const index=api.index(body.corpus),keys=new Set(),numbers=new Set();
  for(let i=0;i<deals.length;i++){
   const d=deals[i],board=body.boards[i],number=String(d.Board);if(numbers.has(number)||String(board.board)!==number)throw Error('Donnes différentes');numbers.add(number);
   const cs=api.candidates(d,root.MVTJ41ParCompat);if(cs.reason&&cs.reason!=='Passe général')throw Error('PAR non vérifiable');
   const want=cs.positions.map(p=>p.key).sort(),got=Array.isArray(board.keys)?[...board.keys].sort():[];
   if(JSON.stringify(want)!==JSON.stringify(got))throw Error('Positions PAR différentes');
   for(const k of want){const r=index.get(k);if(!r||r.guarantees!==null)throw Error('Position absente ou garantie non autorisée');keys.add(k);}
  }
  if(keys.size!==index.size)throw Error('Positions étrangères au PBN');return index;
 }
 // J75 — a report is valid only for the current announced contracts and both immutable blobs.
 function referenceDeals(body,sha,deals,ctx){
  if(body?.schema!=='mvt-j75-reference/1'||body.pbnBlob!==sha||body.jsonBlob!==ctx.jsonSha||!Array.isArray(body.references)||body.references.length!==deals.length)throw Error('Rapport de référence périmé');
  const map=new Map(),fr={P:'S',C:'H',K:'D',T:'C',SA:'NT'};
  const synthetic=deals.map((d,i)=>{
   const m=body.references[i],board=String(d.Board),row=ctx.rows?.[Number(board)]||{};
   if(!m||m.board!==board||map.has(board)||m.ns!==String(row.ns||'')||m.eo!==String(row.eo||''))throw Error('Contrats de séance différents');
   const r=m.reference;map.set(board,m);
   if(r===null)return {...d,ParContract:'PASS'};
   const parsed=typeof r?.label==='string'&&r.label.match(/^([1-7])(SA|P|C|K|T)(XX|X)?(=|[+-]\d+)?$/i);
   if(!parsed||!['NS','EW'].includes(r.side)||!String(row[r.side==='NS'?'ns':'eo']||'').split(';').map(x=>x.trim()).includes(r.label))throw Error('Contrat non annoncé');
   const [,lv,str,dbl='']=parsed,denom=fr[str.toUpperCase()];
   const dd=d._difficultyDD||{},targets=[...r.side].map(s=>dd[s+':'+denom]);
   if(targets.some(n=>!Number.isInteger(n)||n<0||n>13))throw Error('Table DDS invalide');
   const target=Math.max(...targets),seats=[...r.side].filter(s=>dd[s+':'+denom]===target);
   const diff=target-6-Number(lv),par=r.side+' '+lv+denom+dbl.toUpperCase()+(diff===0?'=':diff>0?'+'+diff:diff);
   if(r.denom!==denom||r.level!==Number(lv)||r.target!==target||r.par!==par||JSON.stringify(r.seats)!==JSON.stringify(seats))throw Error('Référence DDS incohérente');
   return {...d,ParContract:par};
  });
  return {synthetic,map};
 }
 function validateReference(body,sha,deals,ctx){
  const {synthetic,map}=referenceDeals(body,sha,deals,ctx);
  const index=root.MVTJ62.validate(body.report,body.report?.pbnGitBlob,synthetic);
  return Object.freeze({get:k=>index.get(k),reference:board=>map.get(String(board))});
 }
 // J43: bounded authenticated raw Contents API, including files over 1 MiB.
 async function readRaw(ctx,{fetcher,context,token,stillCurrent,signal,maxBytes=8*1024*1024,timeoutMs=15000}){
  if(!/^[a-f0-9]{40}$/.test(ctx.sha)||(ctx.referenceReport!==false&&! /^[a-f0-9]{40}$/.test(ctx.jsonSha))||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error('Rapport invalide');
  const {owner,repo}=context();const credential=token();
  if(typeof owner!=='string'||typeof repo!=='string'||owner.toLowerCase()!=='capgui13'||repo!=='MVT-Private'||!/^[a-zA-Z0-9_.-]+$/.test(owner)||!/^[a-zA-Z0-9_.-]+$/.test(repo)||!credential||!stillCurrent()||signal?.aborted)throw Error('Accès annulé');
  const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,timeoutMs);
  signal?.addEventListener('abort',abort,{once:true});let reader;
  const valid=()=>!controller.signal.aborted&&stillCurrent()&&token()===credential&&context().owner===owner&&context().repo===repo;
  try{
   const path=ctx.referenceReport===false?'levees-j62/'+ctx.sha+'.json':'levees-j75/'+ctx.sha+'-'+ctx.jsonSha+'.json';
   const url=`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}?ref=main`;
   const res=await fetcher(url,{headers:{Authorization:`token ${credential}`,Accept:'application/vnd.github.raw+json'},signal:controller.signal,cache:'no-store',redirect:'error'});
   if(!valid()||!res.ok)throw Error('Rapport indisponible');
   const length=res.headers.get('content-length');if(length!==null&&Number(length)>maxBytes)throw Error('Rapport trop volumineux');
   if(!res.body?.getReader)throw Error('Lecture bornée indisponible');
   reader=res.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,parts=[];
   while(true){const {done,value}=await reader.read();if(!valid())throw Error('Lecture annulée');if(done)break;size+=value.byteLength;if(size>maxBytes)throw Error('Rapport trop volumineux');parts.push(decoder.decode(value,{stream:true}));}
   parts.push(decoder.decode());return JSON.parse(parts.join(''));
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();if(reader){try{await reader.cancel();}catch(_){}}}
 }
 function controller({snapshot,load,draw,verify=validate}){
   let current=null,request=null;
   // Private, in-memory only. Both immutable Git blobs and current contracts must match.
   const validated=new Map(),limit=3;
   const cacheKey=ctx=>JSON.stringify([ctx.scope,ctx.sha,ctx.jsonSha,ctx.referenceReport!==false,(ctx.deals||[]).map(d=>{const row=ctx.rows?.[Number(d.Board)]||{};return [String(d.Board),String(row.ns||''),String(row.eo||'')];})]);
   function cancel(){const job=request;request=null;job?.controller.abort();}
   function remember(key,index){validated.delete(key);validated.set(key,index);while(validated.size>limit)validated.delete(validated.keys().next().value);}
   function clear(){cancel();current=null;validated.clear();}
   function liveView(key){
    const live=snapshot();
    return live&&current?.key===key&&cacheKey(live)===key&&current.deals===live.deals&&current.rows===live.rows?live:null;
   }
   function backgroundValid(job){return !!job?.backgroundValid?.();}
   function start(ctx,key,valid=null){
    if(request?.key===key&&cacheKey(request.ctx)===key){
     if(valid)request.backgroundValid=valid;
     globalThis.MVTPerf?.cache('Levées','shared');
     return;
    }
    cancel();
    const perf=globalThis.MVTPerf?.begin('Rapport de levées réseau');globalThis.MVTPerf?.cache('Levées','miss');
    const job={key,ctx,controller:new AbortController(),backgroundValid:valid};
    request=job;
    const stillCurrent=()=>request===job&&!job.controller.signal.aborted&&cacheKey(ctx)===key&&(backgroundValid(job)||!!liveView(key));
    Promise.resolve().then(()=>load(ctx,job.controller.signal,stillCurrent)).then(data=>{
     if(!stillCurrent())return;
     const index=verify(data,ctx.sha,ctx.deals,ctx);
     if(!stillCurrent())return;
     remember(key,index);
     const live=liveView(key);
     if(live){current.index=index;current.state='ready';draw(live,index,'ready');}
     globalThis.MVTPerf?.finish(perf);
    }).catch(()=>{
     if(!stillCurrent())return;
     const live=liveView(key);
     if(live){current.state='unavailable';draw(live,null,'unavailable');}
     globalThis.MVTPerf?.fail(perf);
    }).finally(()=>{if(request===job)request=null;});
   }
   function prefetch(ctx,valid){
    if(!ctx||!valid())return;
    const key=cacheKey(ctx),stillValid=()=>valid()&&cacheKey(ctx)===key;
    if(request&&request.key!==key)cancel();
    if(validated.has(key)){remember(key,validated.get(key));return;}
    // No rendering, no retries and only one download at a time.
    start(ctx,key,stillValid);
   }
   function update(){
    const ctx=snapshot();
    if(!ctx){current=null;if(!backgroundValid(request))cancel();draw(null,null,'unavailable');return;}
    if(ctx.localOnly){cancel();current=null;draw(ctx,null,'local');return;}
    const key=cacheKey(ctx);
    if(current&&current.key===key&&current.deals===ctx.deals&&current.rows===ctx.rows){draw(ctx,current.index,current.state);return;}
    if(request&&request.key!==key)cancel();
    if(validated.has(key)){const perf=globalThis.MVTPerf?.begin('Rapport de levées en cache');globalThis.MVTPerf?.cache('Levées','hit');const index=validated.get(key);remember(key,index);current={key,deals:ctx.deals,rows:ctx.rows,index,state:'ready'};draw(ctx,index,'ready');globalThis.MVTPerf?.finish(perf);return;}
    current={key,deals:ctx.deals,rows:ctx.rows,index:null,state:'loading'};draw(ctx,null,'loading');
    start(ctx,key);
   }
   return {update,prefetch,refresh(){if(current){validated.delete(current.key);if(request?.key===current.key)cancel();}current=null;update();},clear};
  }
 // The local fallback never manufactures J62 profiles. For competition,
 // explicitly list announced contracts (not an inferred remote reference).
 function localPositions(ctx){
  if(!ctx.referenceReport)return api.candidates(ctx.deal,root.MVTJ41ParCompat);
  const row=ctx.rows?.[Number(ctx.deal.Board)]||{},dd=ctx.deal._difficultyDD||{},out=new Map(),fr={P:'S',C:'H',K:'D',T:'C',SA:'NT'};
  for(const [field,side] of [['ns','NS'],['eo','EW']])for(const label of String(row[field]||'').split(';').map(x=>x.trim())){
   const m=label.match(/^([1-7])(SA|P|C|K|T)(XX|X)?(=|[+-]\d+)?$/i);if(!m)continue;
   const denom=fr[m[2].toUpperCase()],targets=[...side].map(d=>dd[d+':'+denom]);if(targets.some(t=>!Number.isInteger(t)||t<0||t>13))continue;
   const target=Math.max(...targets),diff=target-6-Number(m[1]),par=side+' '+m[1]+denom+(m[3]||'').toUpperCase()+(diff===0?'=':diff>0?'+'+diff:diff);
   const cs=api.candidates({...ctx.deal,ParContract:par},root.MVTJ41ParCompat);
   for(const p of cs.positions){const existing=out.get(p.key);if(existing){if(!existing.labels.includes(label))existing.labels.push(label);}else out.set(p.key,{...p,labels:[label]});}
  }
  return {positions:[...out.values()],reason:'Aucun contrat annoncé calculable.'};
 }
 function checkedLocal(position,cards){
  const hand=root.MVTJ33.parsePBN(position.deal)[('NESW'.indexOf(position.declarer)+1)%4];
  const legal=[...'SHDC'].flatMap((s,i)=>[...'23456789TJQKA'].filter((_,r)=>hand[i]&(1<<r)).map(r=>s+r));
  if(!Array.isArray(cards)||cards.length!==13||new Set(cards.map(x=>x.card)).size!==13||cards.some(x=>!legal.includes(x.card)||!Number.isInteger(x.score)||x.score<0||x.score>13))throw Error('Entames locales invalides');
  const best=Math.max(...cards.map(x=>x.score));if(13-best!==position.target)throw Error('Entame et table DDS discordantes');
  return {...position,j62:{optimalOpeningCards:cards.filter(x=>x.score===best).map(x=>x.card)}};
 }
 function install(){
  if(!api||!root.MVTJ62||root.MVTLeveesJ63Installed)return;
  const old=root.visuRender;if(typeof old!=='function')return;
  const node=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
  const frenchSeat=s=>s==='W'?'O':s;
  function sessionContext(fname,deals,rows,competition){try{
    const scope=difficultyScope(),gh=getGhContext();
    if(gh.owner.toLowerCase()!=='capgui13'||gh.repo!=='MVT-Private'||!scope||!fname||fname!==root._donnesFichier||!isSessionFile(fname)||!Array.isArray(deals)||!deals.length)return null;
    const path=fname.replace(/\.json$/i,'.pbn'),key='gh:'+path,meta=pbnCacheMeta.get(key),known=currentSessionVersion(path);
    if(!meta||meta.token!==getToken()||_visuCache[key]!==deals||! /^[a-f0-9]{40}$/.test(meta.sha)||known&&known!==meta.sha)return null;
    const referenceReport=competition&&restrictedSessionFile(fname);
    const jsonSha=referenceReport?sessionExpectedSha(fname):null,jsonKnown=referenceReport?currentSessionVersion(fname):null;
    if(referenceReport&&(! /^[a-f0-9]{40}$/.test(jsonSha||'')||jsonKnown&&jsonKnown!==jsonSha))return null;
    return {scope,sha:meta.sha,jsonSha,rows,referenceReport,deals};
   }catch(_){return null;}}
   function snapshot(){try{
    if(!document.getElementById('s-visu')?.classList.contains('active'))return null;
    const rows=visuSessionRows,competition=rows===donnes?editorCompetition:rows?.competition===true;
    if(!root._donnesFichier&&typeof pbnFile==='string'&&pbnFile&&difficultyScope()&&Array.isArray(visuDeals)&&visuDeals.length)return {localOnly:true,scope:difficultyScope(),sha:'local',referenceReport:false,deals:visuDeals,rows,deal:visuDeals[visuIdx]};
    const ctx=sessionContext(root._donnesFichier,visuDeals,rows,competition);
    return ctx?{...ctx,deal:visuDeals[visuIdx]}:null;
   }catch(_){return null;}}
  async function load(ctx,signal,stillCurrent){
    const path=ctx.referenceReport===false?'levees-j62/'+ctx.sha+'.json':'levees-j75/'+ctx.sha+'-'+ctx.jsonSha+'.json';
    if(navigator.onLine===false&&typeof privateCacheRead==='function'){
      const disk=await privateCacheRead(path,ctx.sha);
      if(!disk||signal?.aborted||!stillCurrent())throw Error('Rapport indisponible hors connexion');
      return disk.value;
    }
    const value=await readRaw(ctx,{fetcher:root.fetch.bind(root),context:getGhContext,token:getToken,stillCurrent,signal});
    if(typeof privateCacheWrite==='function'&&stillCurrent()&&!signal?.aborted){
      // Persist only a validated report; the renderer will validate again.
      if(ctx.referenceReport===false)root.MVTJ62.validate(value,ctx.sha,ctx.deals);
      else validateReference(value,ctx.sha,ctx.deals,ctx);
      privateCacheWrite(path,ctx.sha,value);
    }
    return value;
  }
  let chosen=null,profile=null,lead=null,mode='reference',last=null,controlsOpen=false,retryTimer=null;
  function foldPanel(id,title,key){
   const el=node('details');el.id=id;el.className='visu-fold';el.open=true;
   el.style.cssText='box-sizing:border-box;min-width:0;max-width:100%;padding:8px 10px;margin:8px 0 0;border:1px solid var(--border,#777);border-radius:var(--r,10px);color:inherit;background:var(--bg2,transparent);';
   el.append(node('summary',title));if(typeof root.initVisuFold==='function')root.initVisuFold(el,key);return el;
  }
  const seatName=s=>({N:'Nord',S:'Sud',E:'Est',W:'Ouest'})[s]||s;
  function openingCard(c){
   const i='SHDC'.indexOf(c[0]),rank=({K:'R',Q:'D',J:'V',T:'10'})[c[1]]||c[1];
   const el=node('span',rank);el.className='mvt-opening-card';
   const symbol=node('span',suits[i]+'\uFE0E');symbol.className='mvt-note-suit mvt-note-suit-'+['p','c','k','t'][i];el.append(symbol);return el;
  }
  // One line per relevant opening leader, independent of the tricks-panel selector.
  function openingLines(positions,index){
   const seats=new Set(),rows=[];
   for(const p of positions){
    const r=index.get(p.key);if(!r)continue;
    const advice=root.MVTJ62.displayOpeningAdvice(r);
    seats.add(advice.seat);
    rows.push({position:p,advice});
   }
   const unique=new Map();
   for(const row of rows){
    if(row.advice.kind==='none')continue;
    const key=row.advice.seat+'|'+row.advice.text;
    if(!unique.has(key))unique.set(key,row);
   }
   const useful=[...unique.values()];
   // Only add a contract qualifier in the unusual case of several positions
   // from the same opening hand with different advice (including no advice).
   const variants=new Map();
   for(const row of rows){
    const seat=row.advice.seat;
    if(!variants.has(seat))variants.set(seat,new Set());
    variants.get(seat).add(row.advice.text);
   }
   useful.sort((a,b)=>'NSWE'.indexOf(a.advice.seat)-'NSWE'.indexOf(b.advice.seat));
   return useful.map(({position,advice})=>{
    const qualify=variants.get(advice.seat).size>1;
    const label=(seats.size>1||qualify?frenchSeat(advice.seat):'')+(qualify?' ('+position.labels.map(root.MVTJ62.formatOpeningContract).join(' / ')+')':'');
    return {advice,prefix:label?label+' : ':''};
   });
  }
  function appendOpening(panel,advice,prefix){
   if(advice.kind==='card'&&advice.good.length===1&&advice.bad.length===12){
    const warning=node('div');warning.className='mvt-opening-unique';
    const top=node('div');top.className='mvt-opening-unique-top';
    const label=node('span',prefix+'ENTAME IMPÉRATIVE');label.className='mvt-opening-unique-label';
    const value=openingCard(advice.good[0]);value.classList.add('mvt-opening-unique-card');
    warning.title='Seule entame optimale à double-mort — '+seatName(advice.seat)+'.';
    top.append(label,value);warning.append(top);panel.append(warning);
   }else{
    const warning=node('div');warning.className='mvt-opening-advice';
    if(prefix)warning.append(document.createTextNode(prefix));
    const message=prefix?advice.text.charAt(0).toLowerCase()+advice.text.slice(1):advice.text;
    for(const part of message.split(/([♠♥♦♣])[\uFE0E\uFE0F]?/g)){
     if(!part)continue;const i=suits.indexOf(part);
     if(i>=0){const symbol=node('span',part+'\uFE0E');symbol.className='mvt-note-suit mvt-note-suit-'+['p','c','k','t'][i];warning.append(symbol);}
     else warning.append(document.createTextNode(part));
    }
    warning.title='Analyse à double-mort — entame : '+seatName(advice.seat)+'.';
    panel.append(warning);
   }
  }
  function renderOpeningPositions(panel,positions,index){
   const lines=openingLines(positions,index);
   for(const line of lines)appendOpening(panel,line.advice,line.prefix);
   return lines.length>0;
  }
  function renderParOpening(panel,ctx,index){
   const cs=api.candidates(ctx.deal,root.MVTJ41ParCompat);
   if(!cs.positions.length)return false;
   return renderOpeningPositions(panel,cs.positions,index);
  }
  function renderTricks(panel,p,denom){
   // J68: represent each winning trick exactly once, by winning suit outside ruffs,
   // and by the suit led for winning ruffs. Both vectors come from the SAME witness.
   const table=node('table');table.setAttribute('aria-label','Levées hors coupe et coupes gagnantes par couleur');table.style.cssText='width:100%;table-layout:fixed;text-align:center;border-collapse:collapse;font-variant-numeric:tabular-nums;';
   const style=node('style');style.textContent='#mvt-levees-j63 .mvt-ruff{color:#2563b8;font-weight:700} @media(prefers-color-scheme:dark){#mvt-levees-j63 .mvt-ruff{color:#8ab4ff}} #mvt-levees-j63 .mvt-compact th,#mvt-levees-j63 .mvt-compact td{padding:5px 1px;white-space:nowrap}';panel.append(style);
   const trumpIndex=typeof denom==='string'&&/^[SHDC]$/.test(denom)?'SHDC'.indexOf(denom):-1;
   const head=node('tr');head.className='mvt-tricks-head';for(const [i,s] of ['Camp',...suits,'Total'].entries()){const th=node('th',s);th.scope='col';if(i>=1&&i<=4){th.className='mvt-tricks-suit mvt-note-suit-'+['p','c','k','t'][i-1];th.textContent=s+'\uFE0E';th.setAttribute('aria-label',['Pique','Cœur','Carreau','Trèfle'][i-1]+(i-1===trumpIndex?' — atout':''));if(i-1===trumpIndex){th.className+=' mvt-tricks-trump';const tag=node('span','ATOUT');tag.className='mvt-tricks-trump-label';tag.setAttribute('aria-hidden','true');th.append(tag);}}head.append(th);}table.className='mvt-compact mvt-tricks-main';table.append(head);
   for(const c of camps){const a=p.camps[c],tr=node('tr'),label=node('th',c);tr.dataset.camp=c;label.scope='row';label.className='mvt-tricks-camp';tr.append(label);
    for(let i=0;i<4;i++){const natural=a.withoutRuff[i],ruff=a.ruffOfSuit[i],td=node('td');if(i===trumpIndex)td.className='mvt-tricks-trump';td.append(node('span',String(natural)));if(ruff){const plus=node('span','+'+ruff);plus.className='mvt-ruff';td.append(plus);}td.setAttribute('aria-label',natural+' levée(s) hors coupe'+(ruff?' et '+ruff+' coupe(s) gagnante(s) à '+suits[i]:''));tr.append(td);}
    const total=node('td',String(a.total));total.className='mvt-tricks-total';tr.append(total);table.append(tr);
   }
   const legend=node('small');legend.append(node('span','+n'),document.createTextNode(' : coupes gagnantes dans la couleur demandée, déjà incluses dans le total.'));legend.firstChild.className='mvt-ruff';
   legend.style.cssText='display:block;font-size:11px;color:var(--text2,inherit);';panel.append(table,legend);   return table;
  }
  let localJob=null,localScope=null,localChoice=null,localBoard=null;
  const localCache=new Map(),detailCache=new Map();
  let detailJob=null,detailProfile=null,detailLead=null,detailMode='reference',detailKey=null;
  function stopDetail(){if(detailJob){clearTimeout(detailJob.timer);detailJob.worker?.terminate();detailJob=null;}}
  function resetDetailPick(){detailProfile=null;detailLead=null;detailMode='reference';detailKey=null;}
  function checkedDetail(pos,row){
   if(row?.schema!=='mvt-local-detail/1'||row.key!==pos.key||row.declarer!==pos.declarer||row.denom!==pos.denom||row.target!==pos.target||row.guarantees!==null)throw Error('Position locale différente');
   api.validate({...row,schema:'mvt-j33-position/1'});
   const opening=checkedLocal(pos,row.scores),e=row.j62;
   if(e?.origin!=='local'||e.schema!=='mvt-j62-evidence/1'||!Array.isArray(e.profiles)||e.profiles.length!==row.profiles.length||!Number.isInteger(e.originalCount)||e.originalCount<1||e.originalCount>row.profiles.length||e.modes?.reference!==0||!Number.isInteger(e.modes.selected)||!row.profiles[e.modes.selected])throw Error('Preuves locales incomplètes');
   const leads=new Set(opening.j62.optimalOpeningCards);if(e.optimalOpeningCards.length!==leads.size||new Set(e.optimalOpeningCards).size!==leads.size||e.optimalOpeningCards.some(c=>!leads.has(c)))throw Error('Entames différentes');
   const observed=new Set(),seen=new Set();for(let i=0;i<e.profiles.length;i++){
    const p=e.profiles[i];if(p.index!==i||!Array.isArray(p.witnesses)||!p.witnesses.length||p.witnesses.length>40)throw Error('Témoin local absent');let base=false;
    for(const w of p.witnesses){const k=w.cards.join(' ');if(seen.has(k)||!leads.has(w.cards[0]))throw Error('Entame ou témoin local invalide');seen.add(k);observed.add(w.cards[0]);const a=api.replay(row,w.cards);
     for(const c of camps)if(JSON.stringify(a[c].tricks)!==JSON.stringify(row.profiles[i].camps[c].tricks)||JSON.stringify(a[c].ruffOfSuit)!==JSON.stringify(w.ruffedSuits[c]))throw Error('Répartition locale incohérente');
     if(k===row.profiles[i].witness.join(' '))base=true;
    }if(!base)throw Error('Témoin représentatif absent');
   }
   if(observed.size!==leads.size)throw Error('Entames non couvertes');
   return row;
  }
  function displayDetail(panel,pos,row){
   panel.replaceChildren();
   panel.append(node('small',pos.labels.join(' / ')+' par '+seatName(pos.declarer)+' · '+pos.target+' levées à double-mort (calcul local)'));
   const controls=node('details');controls.style.cssText='margin-top:8px;';controls.open=controlsOpen;controls.append(node('summary','Plans alternatifs ('+row.profiles.length+')'));controls.addEventListener('toggle',()=>{if(controls.isConnected)controlsOpen=controls.open;});
   const pick=(label,items,value,change)=>{const el=node('select');el.setAttribute('aria-label',label);el.style.cssText='width:100%;margin:6px 0;';for(const [v,t] of items){const o=node('option',t);o.value=v;el.append(o);}el.value=value;el.onchange=()=>{controlsOpen=controls.open;change(el.value);displayDetail(panel,pos,row);};controls.append(el);};
   pick('Mode de sélection locale',[['reference','Référence (calcul local)'],['selected','Sélection J62 — expérimentale (calcul local)']],detailMode,v=>{detailMode=v;detailProfile=null;detailLead=null});
   pick('Répartition observée locale',[['','Plan du mode choisi'],...row.profiles.map((_,i)=>[String(i),'Répartition '+(i+1)])],detailProfile===null?'':String(detailProfile),v=>{detailProfile=v===''?null:+v;detailLead=null});
   pick('Entame optimale DDS locale',[['','Toutes les entames documentées'],...row.j62.optimalOpeningCards.map(c=>[c,({K:'R',Q:'D',J:'V',T:'10'}[c[1]]||c[1])+suits['SHDC'.indexOf(c[0])]])],detailLead||'',v=>detailLead=v||null);
   const result=root.MVTJ62.choose(row,{mode:detailMode,profile:detailProfile,lead:detailLead});
   if(result.status==='observed'){renderTricks(panel,result,pos.denom);controls.append(node('p','Couverture : '+result.openingCoverage+'/'+result.optimalOpenings+' entames optimales documentées.'));}
   else panel.append(node('p','Aucun témoin observé pour cette répartition et cette entame.'));
   controls.append(node('small','Une ligne optimale DDS observée, non une répartition obligatoire. Les levées hors coupe ne sont pas toutes garanties.'));
   const range=node('table');range.style.cssText='width:100%;table-layout:fixed;text-align:center;border-collapse:collapse;font-variant-numeric:tabular-nums;';range.setAttribute('aria-label','Fourchettes observées');const rh=node('tr');for(const s of ['Camp',...suits]){const th=node('th',s);th.scope='col';rh.append(th);}range.append(rh);
   for(const c of camps){const tr=node('tr');tr.append(node('td',c));for(let i=0;i<4;i++){const vals=row.profiles.map(q=>q.camps[c].tricks[i]),lo=Math.min(...vals),hi=Math.max(...vals);tr.append(node('td',lo===hi?String(lo):lo+'–'+hi));}range.append(tr);}
   controls.append(node('p','Fourchettes par couleur gagnante (coupes comptées à l’atout)'),range,node('small','Les bornes ne sont ni des garanties ni des quotas indépendants.'));panel.append(controls);
  }
  function fillDetail(panel,ctx,pos,sig,key,state){
   if(!panel){stopDetail();return}
   if(detailKey!==key){stopDetail();resetDetailPick();detailKey=key}
   const area=node('div');panel.append(area);
   if(detailCache.has(key)){displayDetail(area,pos,detailCache.get(key));return}
   const fail=()=>{area.replaceChildren(node('p','Analyse détaillée locale indisponible.'));const retry=node('button','Réessayer sur cet appareil');retry.type='button';retry.onclick=()=>c.update();area.append(retry)};
   if(state==='loading'&&detailJob?.key!==key){area.append(node('p','Chargement du rapport de levées par couleur…'));return;}
   const launch=async()=>{
    if(!panel.isConnected&&panel.open===false)return;
    const showProgress=(done,total)=>{area.replaceChildren(node('p','Calcul des levées par couleur sur cet appareil… '+done+'/'+total));};
    const show=row=>{if(row)displayDetail(area,pos,row);else fail()};
    if(detailJob?.key===key){detailJob.show=show;detailJob.progress=showProgress;return;}
    stopDetail();area.replaceChildren(node('p','Calcul des levées par couleur sur cet appareil…'));
    const job={key,worker:null,show,progress:showProgress,timer:null};detailJob=job;
    const fname=root._donnesFichier,diskKey='mvt-local-detail/1|'+pos.key,
      current=()=>{const live=snapshot();return detailJob===job&&!!live&&localSignature(live)===sig&&localChoice===pos.key;};
    const finish=(row,save=false)=>{if(!current()){if(detailJob===job)stopDetail();return;}stopDetail();
     if(row){detailCache.set(key,row);while(detailCache.size>12)detailCache.delete(detailCache.keys().next().value);
      if(save&&fname&&ctx.jsonSha&&root.MVTLocalDetailCache)void root.MVTLocalDetailCache.put(fname,ctx.sha,ctx.jsonSha,diskKey,row).catch(()=>{});
     }job.show(row);};
    try{
     if(fname&&ctx.jsonSha&&root.MVTLocalDetailCache){
      const disk=await root.MVTLocalDetailCache.get(fname,ctx.sha,ctx.jsonSha,diskKey).catch(()=>null);
      if(!current())return;
      if(disk){try{finish(checkedDetail(pos,disk));return;}catch(_){/* Invalid cached proof: recompute locally. */}}
     }
     if(!current())return;
     const worker=new Worker(new URL('./dds/mvt-detail-worker.js',document.baseURI));job.worker=worker;
     job.timer=setTimeout(()=>finish(null),90000);worker.onerror=()=>finish(null);worker.onmessage=({data})=>{if(detailJob!==job)return;if(data?.progress){const {done,total}=data.progress;if(Number.isInteger(done)&&Number.isInteger(total)&&done>=0&&done<=total&&total<=36)job.progress(done,total);return;}try{finish(checkedDetail(pos,data.result),true);}catch(_){finish(null)}};
     worker.postMessage({deal:pos.deal,declarer:pos.declarer,denom:pos.denom,target:pos.target});
    }catch(_){finish(null)}
   };
   if(panel.open)launch();else{area.append(node('p','Ouvrir pour calculer sur cet appareil.'));panel.addEventListener('toggle',()=>{if(panel.open&&panel.isConnected)launch()},{once:true})}
  }
  function stopLocal(){if(localJob){localJob.worker.terminate();clearTimeout(localJob.timer);localJob=null;}}
  function clearLocal(){stopLocal();stopDetail();resetDetailPick();detailCache.clear();localCache.clear();localScope=null;localChoice=null;localBoard=null;}
  function localSignature(ctx){return JSON.stringify([ctx.scope,ctx.sha,ctx.jsonSha,ctx.referenceReport,ctx.deal?.Board,ctx.deal?.Deal,ctx.deal?.ParContract,ctx.rows?.[Number(ctx.deal?.Board)]?.ns||'',ctx.rows?.[Number(ctx.deal?.Board)]?.eo||'']);}
  function fillLocal(opening,ctx,panel,state){
   const sig=localSignature(ctx),scope=JSON.stringify([ctx.scope,ctx.sha,ctx.jsonSha,ctx.referenceReport]);
   if(localScope!==scope){clearLocal();localScope=scope;}
   if(localBoard!==sig){stopLocal();stopDetail();resetDetailPick();localBoard=sig;localChoice=null;}
   let cs;try{cs=localPositions(ctx);}catch(_){cs={positions:[],reason:'Position DDS indisponible.'};}
   if(!cs.positions.length){opening.append(node('p',cs.reason||'Position DDS indisponible.'));if(panel)panel.append(node('p',cs.reason||'Position DDS indisponible.'));return;}
   const pos=cs.positions.find(x=>x.key===localChoice)||cs.positions[0];localChoice=pos.key;
   const formatter=ctx.referenceReport?x=>x:root.MVTJ62.formatOpeningContract;
   const pick=node('select');pick.setAttribute('aria-label','Contrat et déclarant pour le calcul local de l’entame');pick.style.cssText='width:100%;margin:6px 0;';
   for(const p of cs.positions){const o=node('option',p.labels.map(formatter).join(' / ')+' par '+seatName(p.declarer));o.value=p.key;pick.append(o);}
   pick.value=pos.key;pick.onchange=()=>{if(localChoice===pick.value)return;localChoice=pick.value;stopLocal();stopDetail();resetDetailPick();c.update();};opening.append(pick);
   opening.append(node('small',ctx.referenceReport?'Contrats annoncés — calcul local à double-mort, indépendamment du rapport de référence.':'PAR — calcul local à double-mort.'));
   const area=node('div');opening.append(area);
   const key=sig+'|'+pos.key;fillDetail(panel,ctx,pos,sig,key,state);
   const show=row=>{area.replaceChildren();if(!row){area.append(node('p','Calcul local de l’entame indisponible.'));const retry=node('button','Réessayer le calcul local');retry.type='button';retry.onclick=()=>{localCache.delete(key);c.update();};area.append(retry);return;}
    const advice=root.MVTJ62.displayOpeningAdvice(row);
    if(advice.kind==='none')area.append(node('p',advice.bad.length?'Pas d’avertissement d’entame utile selon les critères usuels.':'Toutes les entames sont optimales à double-mort.'));
    else appendOpening(area,advice,'');
   };
   if(localCache.has(key)){show(localCache.get(key));return;}
   area.append(node('p','Calcul de l’entame sur cet appareil…'));
   if(localJob?.key===key){localJob.show=show;return;}
   stopLocal();
   try{
    const worker=new Worker(new URL('./dds/mvt-opening-worker.js',document.baseURI));
    const job={key,worker,show,timer:null};localJob=job;
    const finish=row=>{if(localJob!==job)return;stopLocal();const live=snapshot();if(!live||localSignature(live)!==sig||localChoice!==pos.key)return;
     localCache.set(key,row);while(localCache.size>12)localCache.delete(localCache.keys().next().value);job.show(row);};
    job.timer=setTimeout(()=>finish(null),15000);
    worker.onerror=()=>finish(null);worker.onmessage=({data})=>{try{finish(checkedLocal(pos,data.cards));}catch(_){finish(null);}};
    worker.postMessage({deal:pos.deal,declarer:pos.declarer,denom:pos.denom});
   }catch(_){show(null);}
  }
  function draw(ctx,index,state){
   if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null;}
   const host=document.getElementById('visu-content');if(!host)return;
   host.querySelector('#mvt-levees-j63')?.remove();host.querySelector('#mvt-opening-analysis')?.remove();
   if(!ctx||!ctx.deal){stopLocal();stopDetail();return;}
   const panel=ctx.referenceReport?foldPanel('mvt-levees-j63','Levées par couleur','tricks'):null;
   const opening=foldPanel('mvt-opening-analysis','Analyse de l’entame','opening');
   let showOpening=true;
   const mount=()=>{if(showOpening)host.append(opening);if(panel)host.append(panel);};
   if(state!=='ready'){

    // Preserve remote discovery while the private viewer remains open.
    // The local result is cached and remains visible during a remote retry.
    if(state==='unavailable'&&!ctx.localOnly){
     const sig=localSignature(ctx);
     retryTimer=setTimeout(function retryPublishedOpening(){
      retryTimer=null;const live=snapshot();
      if(!document.hidden&&live&&!live.localOnly&&localSignature(live)===sig)c.refresh();
     },30000);
    }
    fillLocal(opening,ctx,panel,state);mount();return;
   }
   stopLocal();stopDetail();
   if(!ctx.referenceReport){showOpening=renderParOpening(opening,ctx,index);mount();return;}
   const meta=index.reference(ctx.deal.Board),sessionRow=visuSessionRow(ctx.deal),ref=meta?.reference;
   if(!meta||meta.ns!==String(sessionRow.ns||'')||meta.eo!==String(sessionRow.eo||'')){panel.append(node('p','Contrats modifiés : publie la séance pour actualiser les levées.'));opening.append(node('p','Publie la séance pour actualiser l’analyse de l’entame.'));mount();return;}
   if(!ref){const reason=meta.reason||'Aucun contrat de référence.';panel.append(node('p',reason));opening.append(node('p',reason));mount();return;}
   const cs=api.candidates({...ctx.deal,ParContract:ref.par},root.MVTJ41ParCompat);if(!cs.positions.length){panel.append(node('p','Position DDS indisponible.'));opening.append(node('p','Position DDS indisponible.'));mount();return;}
   const sig=ctx.sha+'|'+ctx.jsonSha+'|'+ref.label+'|'+cs.positions.map(p=>p.key).join(';');if(sig!==last){last=sig;chosen=cs.positions[0].key;profile=null;lead=null;controlsOpen=false;}
   const pick=node('select');pick.setAttribute('aria-label','Déclarant du contrat annoncé retenu');pick.style.cssText='width:100%;margin:6px 0;';for(const p of cs.positions){const o=node('option','Référence : '+ref.label+' par '+seatName(p.declarer)+' · '+p.target+' levées DDS');o.value=p.key;pick.append(o);}pick.value=chosen;pick.onchange=()=>{chosen=pick.value;profile=null;lead=null;draw(ctx,index,state);};
   const r=index.get(chosen);if(!r){panel.append(node('p','Répartition indisponible.'));opening.append(node('p','Analyse de l’entame indisponible.'));mount();return;}
   const controls=node('details');controls.style.cssText='margin-top:8px;';controls.open=controlsOpen;controls.append(node('summary','Plans alternatifs ('+r.profiles.length+')'));controls.addEventListener('toggle',()=>{if(controls.isConnected)controlsOpen=controls.open;});if(cs.positions.length>1)panel.append(pick);const position=cs.positions.find(p=>p.key===chosen);const contextLabel=node('small');contextLabel.className='mvt-tricks-context';const contractLabel=node('span');contractLabel.className='mvt-tricks-contract';if(typeof root.ffbListContractHTML==='function')contractLabel.innerHTML=root.ffbListContractHTML(ref.label);else contractLabel.textContent=ref.label;const seatLabel=({N:'Nord',S:'Sud',E:'Est',W:'Ouest',O:'Ouest'})[position.declarer]||frenchSeat(position.declarer);contextLabel.append(contractLabel,document.createTextNode(' par '+seatLabel+' · '+position.target+' levées à double-mort'));panel.append(contextLabel);
   const modePick=node('select');modePick.setAttribute('aria-label','Mode de sélection');modePick.style.cssText='width:100%;margin:6px 0;';
   for(const [id,label] of [['reference','Référence (défaut)'],['selected','Sélection J62 — expérimentale']]){const o=node('option',label);o.value=id;modePick.append(o);}modePick.value=mode;modePick.onchange=()=>{controlsOpen=controls.open;mode=modePick.value;profile=null;lead=null;draw(ctx,index,state);};controls.append(modePick);
   const sel=node('select');sel.setAttribute('aria-label','Répartition observée');sel.style.cssText='width:100%;margin:6px 0;';const defaultOption=node('option','Plan du mode choisi');defaultOption.value='';sel.append(defaultOption);for(let i=0;i<r.profiles.length;i++){const o=node('option','Répartition '+(i+1));o.value=String(i);sel.append(o);}sel.value=profile===null?'':String(profile);sel.onchange=()=>{controlsOpen=controls.open;profile=sel.value===''?null:+sel.value;lead=null;draw(ctx,index,state);};controls.append(sel);
   showOpening=renderOpeningPositions(opening,cs.positions,index);
   const lp=node('select');lp.setAttribute('aria-label','Entame optimale DDS');lp.style.cssText='width:100%;margin:6px 0;';const any=node('option','Toutes les entames documentées');any.value='';lp.append(any);for(const card of r.j62.optimalOpeningCards){const o=node('option',({K:'R',Q:'D',J:'V',T:'10'}[card[1]]||card[1])+suits['SHDC'.indexOf(card[0])]);o.value=card;lp.append(o);}lp.value=lead||'';lp.onchange=()=>{controlsOpen=controls.open;lead=lp.value||null;draw(ctx,index,state);};controls.append(lp);
   const result=root.MVTJ62.choose(r,{mode,lead,profile});if(result.status!=='observed'){panel.append(node('p','Aucun témoin observé pour cette répartition et cette entame.'));panel.append(controls);mount();return;}
   const table=renderTricks(panel,result,ref.denom);if(mode!=='reference'||profile!==null||lead!==null){const active=node('small','Plan '+(profile!==null?'observé '+(profile+1):mode==='selected'?'J62 — expérimental':'de référence')+(lead?' · entame '+lead:''));active.style.cssText='display:block;font-size:11px;';panel.append(active);}controls.append(node('p','Couverture : '+result.openingCoverage+'/'+result.optimalOpenings+' entames optimales documentées.'));panel.append(controls);
   let rangesBuilt=false;const populateRanges=()=>{if(rangesBuilt)return;rangesBuilt=true;
   const details=controls;details.append(node('small','Une ligne optimale DDS observée, non une répartition obligatoire. Les levées hors coupe ne sont pas toutes garanties.'));
   const rangeTable=node('table');rangeTable.style.cssText=table.style.cssText;rangeTable.setAttribute('aria-label','Fourchettes observées');const rh=node('tr');for(const s of ['Camp',...suits]){const th=node('th',s);th.scope='col';rh.append(th);}rangeTable.append(rh);
   for(const c of camps){const tr=node('tr');tr.append(node('td',c));for(let i=0;i<4;i++){const vals=r.profiles.map(q=>q.camps[c].tricks[i]),lo=Math.min(...vals),hi=Math.max(...vals);tr.append(node('td',lo===hi?String(lo):lo+'–'+hi));}rangeTable.append(tr);}
   details.append(node('p','Fourchettes par couleur gagnante (coupes comptées à l’atout)'),rangeTable,node('small','Les bornes ne sont ni des garanties ni des quotas indépendants : choisir une répartition complète dans la liste.'));
   };if(controls.open)populateRanges();else controls.addEventListener('toggle',()=>{if(controls.isConnected&&controls.open)populateRanges();});
   mount();
  }
  const verify=(body,sha,deals,ctx)=>ctx.referenceReport===false?root.MVTJ62.validate(body,sha,deals):validateReference(body,sha,deals,ctx);
  const c=controller({snapshot,load,draw,verify});const safeUpdate=()=>{try{c.update();}catch(_){const host=document.getElementById('visu-content');host?.querySelector('#mvt-levees-j63')?.remove();host?.querySelector('#mvt-opening-analysis')?.remove();}};root.visuRender=function(){const r=old.apply(this,arguments);safeUpdate();return r;};root.MVTLeveesJ63Installed=true;
   root.MVTLeveesJ63Prefetch=(fname,deals,rows)=>{
    try{
     if(document.hidden||navigator.connection?.saveData)return;
     const competition=rows===donnes?editorCompetition:rows?.competition===true;
     const ctx=sessionContext(fname,deals,rows,competition);if(!ctx)return;
     const valid=()=>{
      if(rows!==donnes&&rows!==donnesData)return false;
      const live=sessionContext(fname,deals,rows,rows===donnes?editorCompetition:rows?.competition===true);
      return !!live&&live.scope===ctx.scope&&live.sha===ctx.sha&&live.jsonSha===ctx.jsonSha&&live.referenceReport===ctx.referenceReport;
     };
     c.prefetch(ctx,valid);
    }catch(_){}
   };
   root.MVTLeveesJ63Refresh=()=>c.refresh();root.MVTLeveesJ63ClearCache=()=>{clearLocal();c.clear();if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null;}chosen=null;profile=null;lead=null;last=null;controlsOpen=false;};
  const screen=document.getElementById('s-visu');if(screen)new MutationObserver(()=>{if(!screen.classList.contains('active'))c.update();}).observe(screen,{attributes:true,attributeFilter:['class']});
  root.addEventListener('storage',e=>{if(e.key==='gh_token'||e.key==='gh_token_scope'||e.key===null){root.MVTLeveesJ63ClearCache();safeUpdate();}});
 }
 const exports={validate,controller,install,readRaw};if(typeof module==='object'&&module.exports)module.exports=exports;else{root.MVTLeveesJ41=exports;}
})(globalThis);
/* J62 recipe reader, separate from the existing MVT panel. No DDS claims. */
(function(root){'use strict';
 const node=typeof module==='object'&&module.exports,base=node?require('./adapter'):root.MVTLeveesJ41,bridge=node?require('../../engine/levees-worker/j37/mvt-j34.js'):root.MVTJ34,profiles=node?require('../../engine/levees-worker/j37/mvt-profiles.js'):root.MVTJ33;
 const modes=['reference','selected'],camps=['NS','EO'],card=x=>typeof x==='string'&&/^[SHDC][2-9TJQKA]$/.test(x),hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);const need=(x,msg)=>{if(!x)throw Error(msg);};
 function validate(body,sha,deals){
  const idx=base.validate(body,sha,deals),meta=body.j62;need(meta?.schema==='mvt-j62-evidence/1'&&meta.selectionVersion==='43a99e52a39ff54afd2a18a517ba33ca3da2f114a51178087b22f5c29616fff9'&&['archive','fresh'].includes(meta.origin),'J62 metadata');
  const stats={positions:idx.size,profiles:0,witnesses:0,tricks:0,changes:0};
  for(const row of body.corpus.rows){const e=row.j62;need(e?.schema===meta.schema&&e.origin===meta.origin&&Number.isInteger(e.originalCount)&&e.originalCount>=1&&e.originalCount<=row.profiles.length,'J62 row');
   const opt=e.optimalOpeningCards;need(Array.isArray(opt)&&opt.length&&opt.every(card)&&new Set(opt).size===opt.length,'Invalid openings');const h=profiles.parsePBN(row.deal),leadHand=h[('NESW'.indexOf(row.declarer)+1)%4];need(opt.every(c=>leadHand['SHDC'.indexOf(c[0])]&(1<<'23456789TJQKA'.indexOf(c[1]))),'Invalid lead ownership');
   need(Object.keys(e.modes).length===2&&modes.every(m=>Number.isInteger(e.modes[m])&&e.modes[m]>=0&&e.modes[m]<row.profiles.length),'Invalid mode');need(Array.isArray(e.profiles)&&e.profiles.length===row.profiles.length,'Incomplete profiles');
   const seen=new Set(),hashes=new Set(),covered=new Set();for(const [i,p] of e.profiles.entries()){need(p.index===i&&Array.isArray(p.witnesses)&&p.witnesses.length,'Invalid profile');stats.profiles++;
    for(const w of p.witnesses){const sig=w.cards?.join(' ');need(Array.isArray(w.cards)&&w.cards.length===52&&hex(w.sha256)&&!hashes.has(w.sha256)&&!seen.has(sig)&&opt.includes(w.cards[0]),'Invalid witness');seen.add(sig);hashes.add(w.sha256);covered.add(w.cards[0]);const a=bridge.replay(row,w.cards);for(const c of camps)need(eq(a[c].tricks,row.profiles[i].camps[c].tricks)&&eq(a[c].ruffOfSuit,w.ruffedSuits?.[c]),'Witness allocation mismatch');stats.witnesses++;}
   }
   if(e.modes.selected!==e.modes.reference){stats.changes++;need(new Set(e.profiles[e.modes.selected].witnesses.map(w=>w.cards[0])).size===opt.length,'Changed choice lacks coverage');}
   if(e.origin==='fresh'){need(covered.size===opt.length&&e.modes.reference===0&&e.steps?.candidate===e.modes.selected&&['j52','j55','candidate'].every(k=>Number.isInteger(e.steps[k])&&e.steps[k]>=0&&e.steps[k]<row.profiles.length),'Invalid fresh selection');}
   else need(hex(meta.archiveSHA256)&&e.archiveSHA256===meta.archiveSHA256&&['advisory','experiment'].every(k=>Number.isInteger(e.archivedModes?.[k])&&e.archivedModes[k]>=0&&e.archivedModes[k]<row.profiles.length),'Invalid archive metadata');
  }
  stats.tricks=13*stats.witnesses;for(const k of Object.keys(stats))need(stats[k]===meta.stats?.[k],'Statistics mismatch');return idx;
 }
 function choose(row,{mode='reference',lead=null,profile=null}={}){need(modes.includes(mode)&&(lead===null||card(lead)),'Invalid request');const e=row.j62;if(!e)return {status:'unavailable'};const i=profile??e.modes[mode];need(Number.isInteger(i)&&i>=0&&i<row.profiles.length,'Invalid profile');const ws=e.profiles[i].witnesses,w=ws.find(w=>lead===null||w.cards[0]===lead);if(!w)return {status:'unavailable',reason:'No observed witness for requested opening'};return {status:'observed',origin:e.origin,mode,index:i,camps:bridge.replay(row,w.cards),cards:w.cards,openingCoverage:new Set(ws.map(x=>x.cards[0])).size,optimalOpenings:e.optimalOpeningCards.length,scope:'Observed double-dummy line; experimental selection, no guaranteed quota'};}
 // J70: root DDS opening classification. Group a suit only if EVERY legal card of that suit is in the set.
 function openingAdvice(row){
  const h=profiles.parsePBN(row.deal),seat=('NESW'.indexOf(row.declarer)+1)%4,hand=h[seat],ss='SHDC',rr='23456789TJQKA',sy=['♠','♥','♦','♣'],fr={K:'R',Q:'D',J:'V',T:'10'};
  const legal=Array.from(ss).flatMap((s,i)=>Array.from(rr).reverse().filter(r=>hand[i]&(1<<rr.indexOf(r))).map(r=>s+r));
  const opt=row.j62.optimalOpeningCards;need(legal.length===13&&opt.length>0&&new Set(opt).size===opt.length&&opt.every(c=>legal.includes(c)),'Invalid opening classification');
  const good=legal.filter(c=>opt.includes(c)),bad=legal.filter(c=>!opt.includes(c));
  const format=c=> (fr[c[1]]||c[1])+sy[ss.indexOf(c[0])];
  const group=list=>Array.from(ss).flatMap((s,i)=>{const all=legal.filter(c=>c[0]===s),sub=list.filter(c=>c[0]===s);return !sub.length?[]:sub.length===all.length&&sub.length>1?[sy[i]]:sub.map(format);});
  let kind='all',text='';if(bad.length){const oneSuit=new Set(good.map(c=>c[0])).size===1;
   if(good.length===1){kind='card';text='Entame impérative : '+format(good[0]);}
   else if(oneSuit){kind='suit';text='Entame impérative : '+group(good).join(' ou ');}
   else {kind='mixed';const yes=group(good).join(' ou '),no=group(bad).join(', ');text=no.length<=yes.length?'Éviter l’entame : '+no:'Entames possibles : '+yes;}
  }
  return {kind,text,legal,good,bad,seat:'NESW'[seat]};
 }
 // Display-only bridge heuristics. The original DDS classification is never modified.
 function displayOpeningAdvice(row){
  const raw=openingAdvice(row),ss='SHDC',sy=['♠','♥','♦','♣'],honors='AKQJT',fr={K:'R',Q:'D',J:'V',T:'10'};
  const none={...raw,kind:'none',text:'',relevantBad:[]};
  if(!raw.bad.length)return none;
  const bad=new Set(raw.bad),sequenceTails=new Map();
  for(const s of ss){
   const held=raw.legal.filter(c=>c[0]===s);
   // A contiguous head of at least two honors (AK, KQ, QJ, JT, etc.).
   let n=1;
   while(n<held.length&&honors.includes(held[n][1])&&honors.indexOf(held[n][1])===honors.indexOf(held[n-1][1])+1)n++;
   const tail=held.slice(n);
   if(n>=2&&tail.length&&held.slice(0,n).every(c=>!bad.has(c))&&tail.every(c=>bad.has(c)))sequenceTails.set(s,tail);
  }
  const trivial=c=>{
   const [s,r]=c,held=raw.legal.filter(x=>x[0]===s).map(x=>x[1]);
   // Preserve the explicitly useful warning under a solid sequence, e.g. AKJ85.
   if(sequenceTails.get(s)?.includes(c))return false;
   // Under an ace in a side suit against a trump contract (not leading a small trump).
   if(ss.includes(row.denom)&&s!==row.denom&&r!=='A'&&held.includes('A'))return true;
   // Exposed honors in a simple tenace, e.g. KJ or QT, not honors of an intact sequence.
   const i=honors.indexOf(r);
   if(i<=0)return false; // Cashing an ace can itself be a meaningful mistake.
   const adjacent=[i-1,i+1].some(j=>j>=0&&j<honors.length&&held.includes(honors[j]));
   return !adjacent&&[i-2,i+2].some(j=>j>=0&&j<honors.length&&held.includes(honors[j])&&!held.includes(honors[(i+j)/2]));
  };
  const relevantBad=raw.bad.filter(c=>!trivial(c));
  if(!relevantBad.length)return none;
  const fmt=c=>(fr[c[1]]||c[1])+sy[ss.indexOf(c[0])];
  function group(list,negative){
   return Array.from(ss).flatMap((s,i)=>{
    const held=raw.legal.filter(c=>c[0]===s),sub=list.filter(c=>c[0]===s);
    if(!sub.length)return [];
    if(sub.length===held.length&&sub.length>1)return [sy[i]];
    const selected=new Set(sub),tail=negative?sequenceTails.get(s):null;
    const small=held.filter(c=>!honors.includes(c[1]));
    const grouped=tail?.every(c=>selected.has(c))?tail:small.length>=2&&small.every(c=>selected.has(c))?small:null;
    if(!grouped)return sub.map(fmt);
    const rest=sub.filter(c=>!grouped.includes(c));
    return [...rest.map(fmt),'petit '+sy[i]];
   });
  }
  if(raw.good.length===1)return {...raw,relevantBad,kind:'card',text:'Entame impérative : '+fmt(raw.good[0])};
  const no=group(relevantBad,true),yes=group(raw.good,false);
  // When obvious errors were removed, only describe the remaining actual mistakes.
  if(relevantBad.length!==raw.bad.length)return {...raw,relevantBad,kind:'avoid',text:'Éviter l’entame : '+no.join(', ')};
  if(new Set(raw.good.map(c=>c[0])).size===1)return {...raw,relevantBad,kind:'suit',text:'Entame impérative : '+yes.join(' ou ')};
  const avoid=no.join(', '),possible=yes.join(' ou ');
  return {...raw,relevantBad,kind:'mixed',text:avoid.length<=possible.length?'Éviter l’entame : '+avoid:'Entames possibles : '+possible};
 }
 function formatOpeningContract(label){
  return String(label).replace(/^([1-7])(NT|N|SA|[SHDC])/,(_,l,t)=>l+({NT:'SA',N:'SA',SA:'SA',S:'♠',H:'♥',D:'♦',C:'♣'}[t]));
 }
 const api={validate,choose,modes,openingAdvice,displayOpeningAdvice,formatOpeningContract};if(node)module.exports=api;else root.MVTJ62=api;
})(globalThis);
globalThis.MVTLeveesJ41.install();
