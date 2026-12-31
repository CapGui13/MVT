/* Local four-hand analysis, on the same DDS positions and J62 fresh
 * witness/ranking rules as the existing private report generator.
 * No session data in this module and no network calls. */
(function(host){'use strict';
const S='SHDC',R='23456789TJQKA',P='NESW',C=['NS','EO'];
const need=(b,msg='Position incohérente')=>{if(!b)throw Error(msg)};
const sum=a=>a.reduce((x,y)=>x+y,0),pop=n=>{let k=0;for(;n;n&=n-1)k++;return k},highest=n=>31-Math.clz32(n);
const array=n=>Array(n).fill(0),sort=(a,b)=>a-b,clone=h=>h.map(a=>[...a]);
function cmp(a,b){if(Array.isArray(a)&&Array.isArray(b)){for(let i=0;i<Math.min(a.length,b.length);i++){const k=cmp(a[i],b[i]);if(k)return k}return a.length-b.length}return a<b?-1:a>b?1:0}
const minBy=(items,f)=>items.reduce((a,b)=>cmp(f(b),f(a))<0?b:a);
const card=(s,r)=>S[s]+R[r],decode=c=>[S.indexOf(c[0]),R.indexOf(c[1])];
function parse(deal){const m=String(deal).trim().toUpperCase().match(/^([NESW]):\s*(.+)$/);need(m);const a=m[2].trim().split(/\s+/),h=[];need(a.length===4);const used=array(4);a.forEach((v,i)=>{const s=v.split('.');need(s.length===4);let count=0;h[(P.indexOf(m[1])+i)%4]=s.map((v,k)=>{let n=0;for(const c of v){const r=R.indexOf(c);need(r>=0&&!(used[k]&(1<<r)));used[k]|=1<<r;n|=1<<r;count++}return n});need(count===13)});need(used.every(x=>x===8191));return h;}
const canonical=h=>'N:'+h.map(a=>a.map(m=>[...R].reverse().filter(c=>m&(1<<R.indexOf(c))).join('')).join('.')).join(' ');
const key=(h,d,t,n)=>h.flat().join(',')+'|'+d+'|'+t+'|'+n;
const winner=(tr,t)=>tr.reduce((a,b)=>((b[1]===t?2:b[1]===tr[0][1]?1:0)*13+b[2])>((a[1]===t?2:a[1]===tr[0][1]?1:0)*13+a[2])?b:a);
const turn=q=>(q.l+q.tr.length)%4;
function legal(q){let p=turn(q),suits=q.tr.length&&q.h[p][q.tr[0][1]]?[q.tr[0][1]]:[0,1,2,3];return suits.flatMap(s=>Array.from({length:13},(_,r)=>r).filter(r=>q.h[p][s]&(1<<r)).map(r=>[s,r]));}
function state(h,d,t,target){return {h:clone(h),l:(d+1)%4,d,t,tr:[],target};}
function step(q,c){const p=turn(q),[s,r]=c;need(legal(q).some(x=>x[0]===s&&x[1]===r),'Carte illégale');const h=clone(q.h);h[p][s]^=1<<r;const tr=[...q.tr,[p,s,r]];if(tr.length<4)return {...q,h,tr};const w=winner(tr,q.t);return {...q,h,l:w[0],tr:[],target:q.target-Number(w[0]%2===q.d%2)};}
function createSolver(m){
 const masks=m._malloc(64),trick=m._malloc(24),out=m._malloc(160),memo=new Map();need(masks&&trick&&out,'Mémoire DDS insuffisante');let calls=0,hits=0;
 function solve(q){const k=[q.h.flat().join(','),q.l,q.t,q.d,q.tr.flat().join(',')].join('|');if(memo.has(k)){hits++;return memo.get(k)}const p=turn(q),own=p%2===q.d%2,n=(sum(q.h.flat().map(pop))+q.tr.length)/4,ls=legal(q);need(Number.isInteger(n)&&n>=1&&n<=13&&ls.length>0);
 q.h.flat().forEach((v,i)=>m.setValue(masks+i*4,v,'i32'));for(let i=0;i<3;i++){m.setValue(trick+i*8,q.tr[i]?.[1]??0,'i32');m.setValue(trick+i*8+4,q.tr[i]?.[2]??0,'i32')}
 need(m._mvt_dds_solve_position(masks,q.t<0?4:q.t,q.l,trick,q.tr.length,out)===1,'Calcul DDS impossible');
 const count=m.getValue(out,'i32'),vs=[];need(count===ls.length,'Cartes DDS incomplètes');
 for(let i=0;i<count;i++){const s=m.getValue(out+4*(1+3*i),'i32'),r=m.getValue(out+4*(2+3*i),'i32')-2,v=m.getValue(out+4*(3+3*i),'i32');need(ls.some(c=>c[0]===s&&c[1]===r)&&Number.isInteger(v)&&v>=0&&v<=n&&!vs.some(c=>c[0]===s&&c[1]===r),'Valeur DDS incohérente');vs.push([s,r,own?v:n-v]);}
 const val=(own?Math.max:Math.min)(...vs.map(c=>c[2])),result={val,vs,opts:vs.filter(c=>c[2]===val).map(c=>c.slice(0,2))};calls++;if(memo.size<3000)memo.set(k,result);return result;
 }return {solve,stats:()=>({calls,hits}),free(){m._free(masks);m._free(trick);m._free(out);memo.clear()}};
}
function master(q,s){return highest(q.h.reduce((m,h)=>m|h[s],q.tr.reduce((m,x)=>x[1]===s?m|(1<<x[2]):m,0)))}
function flags(q,c,opts){const p=turn(q),[s,r]=c,f=array(4);if(!q.tr.length)return f;const led=q.tr[0][1],w=winner(q.tr,q.t),disc=x=>x[0]!==led&&x[0]!==q.t&&x[1]===master(q,x[0]);f[0]=Number(disc(c)&&opts.some(x=>!disc(x)));
 if(q.tr.length===3){const z=opts.map(x=>winner([...q.tr,[p,...x]],q.t)),now=winner([...q.tr,[p,...c]],q.t);if(w[0]%2===p%2&&now[0]===p&&z.some(a=>a[0]===w[0]))f[s===q.t&&s!==led?1:2]=1;if(now[0]===p&&opts.some((x,i)=>x[0]===s&&x[1]<r&&z[i][0]===p))f[3]=1;}return f;}
function tie(q,c,opts,style){const p=turn(q),[s,r]=c,f=flags(q,c,opts),m=r===master(q,s);if(q.tr.length){const w=winner(q.tr,q.t),now=winner([...q.tr,[p,...c]],q.t);if(s!==q.tr[0][1]&&s!==q.t)return [...f,2,+m,r,s];if(w[0]%2===p%2)return [...f,+(now[0]===p),r,s];if(q.tr.length===1&&style==='economy')return [...f,0,r,s];return [...f,+(now[0]!==p),q.tr.length===3?r:-r,s];}
 const own=q.t>=0?sum(q.h.filter((_,i)=>i%2===p%2).map(h=>pop(h[q.t]))):0,opp=q.t>=0?sum(q.h.filter((_,i)=>i%2!==p%2).map(h=>pop(h[q.t]))):0,draw=s===q.t&&opp>0&&own>=opp&&p%2===q.d%2;
 return [...f,style==='active'?(draw?0:m?1:2):(m?0:draw?1:2),-Number(r>0&&!!(q.h[p][s]&(1<<(r-1)))),-pop(q.h[p][s]),-r,s];
}
function trace(solver,h,d,t,target,policy,lead=null){let q=state(h,d,t,target),prev=-1,w=[];for(let i=0;i<52;i++){let {val,opts}=solver.solve(q);need(val===q.target,'Témoin non optimal');let c;
 if(i===0&&lead){c=decode(lead);need(opts.some(x=>cmp(x,c)===0),'Entame non optimale')}
 else c=minBy(opts,x=>{const [s,r]=x;if(policy==='low')return [r,s];if(policy==='high')return [-r,s];if(policy==='continue')return [+(s!==prev),-r,s];if(policy==='trump')return [+(s!==t),-r,s];if(policy.startsWith('prefer-'))return [+(s!==S.indexOf(policy.at(-1))),-r,s];return tie(q,x,opts,policy)});
 if(!q.tr.length)prev=c[0];w.push(card(...c));q=step(q,c);
 }need(q.target===0&&q.h.flat().every(m=>m===0),'Fin de témoin incohérente');return w;}
function inspect(h,d,t,target,w){
 let q=state(h,d,t,target),history=new Map();const camps=C.map(()=>({tricks:array(4),withoutRuff:array(4),ruffOfSuit:array(4),total:0,kinds:Array.from({length:4},()=>array(5)),flags:Array.from({length:4},()=>array(7)),fullQuotaStatus:'unknown'})),metric=array(4),events=C.map(()=>array(4)),trump=C.map(()=>({sideTopWins:array(4),masterLongRuffBeforeDraw:0}));
 let longInitial=0;need(w.length===52);
 for(let i=0;i<13;i++){const pre=clone(q.h),tr=[];
  for(let j=0;j<4;j++){const c=decode(w[4*i+j]),p=turn(q),[s,r]=c,ls=legal(q);need(ls.some(x=>cmp(x,c)===0));const f=flags(q,c,ls);f.forEach((v,k)=>metric[k]+=v);
   if(j&&s!==tr[0][1]&&s!==t&&r===master(q,s)&&ls.some(x=>x[0]!==tr[0][1]&&x[0]!==t&&x[1]!==master(q,x[0])))events[p%2][0]++;
   if(j===3){const prev=winner(tr,t),now=winner([...tr,[p,s,r]],t);if(now[0]===p&&prev[0]%2===p%2&&ls.some(x=>winner([...tr,[p,...x]],t)[0]===prev[0]))events[p%2][1]++;if(now[0]===p&&ls.some(x=>x[0]===s&&x[1]<r&&winner([...tr,[p,...x]],t)[0]===p))events[p%2][2]++;}
   tr.push([p,s,r]);q=step(q,c);
  }
  const [p,s,r]=winner(tr,t),led=tr[0][1],c=p%2,x=camps[c],foes=[(p+1)%4,(p+3)%4],partner=(p+2)%4,higher=8191^((1<<(r+1))-1),opInitial=foes.flatMap(k=>Array.from({length:12-r},(_,z)=>z+r+1).filter(z=>h[k][s]&(1<<z)).map(z=>[k,s,z])),live=opInitial.filter(([k,ss,z])=>pre[k][ss]&(1<<z));let kind;const f=[];
  if(s!==led){need(s===t);kind=4;x.ruffOfSuit[led]++;const a=pop(pre[p][t]),b=pop(pre[partner][t]);f.push(a<b?3:a>b?4:5);if(tr.slice(0,tr.findIndex(k=>k[0]===p)).some(k=>k[0]%2!==c&&k[1]===t))f.push(2);
   if(pop(h[p][t])>pop(h[partner][t]))longInitial++;
   if(pop(q.h[p][t])>pop(q.h[partner][t]))events[c][3]++;
   const enemy=pre[foes[0]][t]|pre[foes[1]][t];if(pop(h[p][t])>pop(h[partner][t])&&a>b&&pre[partner][t]&&enemy&&r>highest(enemy)&&!tr.some(k=>k[0]%2!==c&&k[1]===t))trump[c].masterLongRuffBeforeDraw++;
  }else{kind=!opInitial.length?0:live.length?3:opInitial.some(k=>{const z=history.get(k.join(','));need(z);return z[1]%2!==c&&z[2]===s})?1:2;x.withoutRuff[s]++;
   if(foes.every(k=>!pre[k][s]))f.push(0);if(!pre.some(k=>k[s]&higher))f.push(6);
   if(p===tr[2][0]&&tr[0][0]%2===c&&(pre[tr[1][0]][s]&higher&7680)&&!(pre[tr[3][0]][s]&higher))f.push(1);
   if(t>=0&&s!==t&&r>highest(h[foes[0]][s]|h[foes[1]][s]))trump[c].sideTopWins[s]++;
  }
  x.total++;x.tricks[s]++;x.kinds[s][kind]++;for(const j of f)x.flags[s][j]++;for(const k of tr)history.set(k.join(','),[i+1,p,led]);
 }
 need(camps[d%2].total===target&&camps[1-d%2].total===13-target&&q.h.flat().every(x=>!x));
 return {camps:Object.fromEntries(C.map((c,i)=>[c,camps[i]])),witness:w,metric:[...metric,longInitial,w],events,trump};
}
const vector=p=>C.flatMap(c=>p.camps[c].tricks),dominates=(a,b)=>a.every((x,i)=>x<=b[i])&&a.some((x,i)=>x<b[i]);
function suitResource(h,c,s,memo){
 const seq=[];for(let r=0;r<13;r++)for(let p=0;p<4;p++)if(h[p][s]&(1<<r))seq.push((p-c+4)%4);const start=seq.join('');
 function recurse(xs){if(!xs.includes(0)&&!xs.includes(2))return [0];const k=xs.join('');if(memo.has(k))return memo.get(k);const opts=[0,1,2,3].map(p=>Array.from({length:xs.length},(_,i)=>i).filter(i=>xs[i]===p&&(i===0||xs[i-1]!==p)));
  const combine=(a,b,max)=>a===null?b:a.map((x,i)=>(max?Math.max:Math.min)(x,b[i]));
  function play(l,played){if(played.length===4){const won=+(xs[Math.max(...played)]%2===0);return recurse(xs.filter((_,i)=>!played.includes(i))).map(x=>x+won)}const p=(l+played.length)%4;let a=null;for(const x of opts[p].length?opts[p]:[-1])a=combine(a,play(l,[...played,x]),p%2===0);return a}
  let a=null;for(const p of [0,2])if(opts[p].length)a=combine(a,play(p,[]),true);const out=[0,...a];if(memo.size<300000)memo.set(k,out);return out;
 }
 const g=recurse(seq),mx=Math.max(...g),zero=Math.max(...g.flatMap((v,i)=>v===i?[i]:[])),loss=Array.from({length:mx+1},(_,k)=>Math.min(...g.flatMap((x,i)=>x>=k?[i-k]:[])));
 const a=h[c][s],b=h[c+2][s],x=h[(c+1)%4][s],y=h[(c+3)%4][s],len=Math.max(pop(a),pop(b)),top=12-highest(x|y);
 return {mx,zero,loss,top:Math.max(pop(x),pop(y))<=top?len:Math.min(top,len),cap:Math.min(len,pop((a|b)>>(highest(x|y)+1)))};
}
function selectedBase(profiles,h,d,t,resources){const costs=profiles.map(p=>C.flatMap((c,i)=>{const v=p.camps[c].tricks,r=resources[i],base=[1,0,...p.events[i].slice(0,3)];if(t<0)return [...base,sum(v.map((k,s)=>Math.max(0,k-r[s].mx))),sum(v.map((k,s)=>Math.max(0,k-r[s].top))),sum(v.map((k,s)=>Math.max(0,k-r[s].zero))),sum(v.map((k,s)=>r[s].loss[Math.min(k,r[s].mx)]))];return [...base,sum(r.map((z,s)=>s===t?0:Math.max(0,z.cap-p.trump[i].sideTopWins[s]))),p.trump[i].masterLongRuffBeforeDraw]}));const front=costs.map((_,i)=>i).filter(i=>!costs.some(b=>dominates(b,costs[i]))),eligible=front.filter(i=>dominates(costs[i],costs[0]));return eligible.length?minBy(eligible,i=>[costs[i],i]):0;}
function rankFinal(profiles,records,leads,h,d,t,resources){const costs=profiles.map(p=>C.map((c,i)=>{let cost=array(4),window=0;for(let s=0;s<4;s++){if(s===t)continue;const n=p.camps[c].tricks[s],r=resources[i][s],z=[Math.max(0,r.top-n),Math.max(0,n-r.mx),Math.max(0,r.zero-n),r.loss[Math.min(n,r.mx)]];cost=cost.map((x,j)=>x+z[j]);window+=Math.max(0,Math.min(r.top,...[1-i,3-i].filter(k=>t>=0&&h[k][t]).map(k=>pop(h[k][s])))-n)}return {cost,window}}));
 const cover=i=>new Set(records[i].map(w=>w.cards[0])).size===leads.length,normal=costs.map(x=>x.flatMap(r=>r.cost)),cash=costs.map(x=>x.flatMap((r,c)=>t>=0&&c!==d%2?[r.window,...r.cost.slice(1)]:r.cost));
 // Python preference compares the camp tuples lexicographically, then
 // requires bilateral improvement (not a sum or scalar score).
 function choose(mode,base){const vals=mode.map(a=>[a.slice(0,4),a.slice(4)]),better=(a,b)=>cmp(a,b)!==0&&a.every((x,i)=>cmp(x,b[i])<=0);const eligible=vals.map((_,i)=>i).filter(i=>i!==base&&cover(i)&&better(vals[i],vals[base])),top=eligible.filter(i=>eligible.every(j=>i===j||better(vals[i],vals[j])));return top.length===1?top[0]:base}
 const j52=choose(normal,0),eligible=[j52,...profiles.map((_,i)=>i).filter(i=>i!==j52&&cover(i))],dc=i=>d%2?[normal[i].slice(4),normal[i].slice(0,4)]:[normal[i].slice(0,4),normal[i].slice(4)],best=minBy(eligible,dc),j55=eligible.filter(i=>cmp(dc(i),dc(best))===0).length===1&&cmp(dc(best),dc(j52))<0?best:j52,candidate=choose(cash,j55);return {j52,j55,candidate};}
function calculate(m,position,progress=()=>{}){
 const h=parse(position.deal),d=P.indexOf(position.declarer),t=position.denom==='NT'?-1:S.indexOf(position.denom),n=position.target;need(d>=0&&['S','H','D','C','NT'].includes(position.denom)&&Number.isInteger(n)&&n>=0&&n<=13);
 const solver=createSolver(m);try{const root=solver.solve(state(h,d,t,n));need(root.val===n,'Table DDS discordante');const leads=root.opts.slice().sort(cmp).map(c=>card(...c)),scores=root.vs.map(([s,r,v])=>({card:card(s,r),score:13-v}));need(scores.length===13);
 const policies=['low','high','continue','trump','prefer-S','prefer-H','prefer-D','prefer-C','economy','active'],unique=new Map();let total=policies.length+leads.length*2,done=0;
 for(const policy of policies){const w=trace(solver,h,d,t,n,policy),p=inspect(h,d,t,n,w),k=vector(p).join(',');p.source=policy;if(!unique.has(k)||cmp(p.metric,unique.get(k).metric)<0)unique.set(k,p);progress(++done,total);}
 let profiles=[...unique.values()].sort((a,b)=>cmp(a.metric,b.metric));const memo=new Map(),resources=C.map((_,c)=>[0,1,2,3].map(s=>s===t?null:suitResource(h,c,s,memo))),selected=selectedBase(profiles,h,d,t,resources);profiles=[profiles[selected],...profiles.filter((_,i)=>i!==selected)];
 const originalCount=profiles.length,idx=new Map(profiles.map((p,i)=>[vector(p).join(','),i])),records=profiles.map(()=>[]),seen=new Set();
 const add=(w,policy)=>{const k=w.join(' ');if(seen.has(k))return;seen.add(k);const p=inspect(h,d,t,n,w),v=vector(p).join(',');if(!idx.has(v)){idx.set(v,profiles.length);p.source='J58 '+policy;profiles.push(p);records.push([])}records[idx.get(v)].push({cards:w,policy,ruffedSuits:Object.fromEntries(C.map(c=>[c,p.camps[c].ruffOfSuit]))})};
 for(const p of profiles.slice())add(p.witness,'J43');for(const lead of leads)for(const policy of ['economy','active']){add(trace(solver,h,d,t,n,policy,lead),policy);progress(++done,total)}
 const steps=rankFinal(profiles,records,leads,h,d,t,resources);need(new Set(records.flatMap(a=>a.map(w=>w.cards[0]))).size===leads.length);
 return {schema:'mvt-local-detail/1',key:key(h,d,t,n),deal:canonical(h),declarer:position.declarer,denom:position.denom,target:n,reference:0,profiles:profiles.map(p=>({camps:p.camps,witness:p.witness,source:p.source})),guarantees:null,j62:{schema:'mvt-j62-evidence/1',origin:'local',originalCount,optimalOpeningCards:leads,profiles:records.map((w,index)=>({index,witnesses:w})),modes:{reference:0,selected:steps.candidate},steps},scores,stats:solver.stats()};
 }finally{solver.free()}
}
const api={parse,state,step,legal,createSolver,calculate,inspect,trace,suitResource};if(typeof module!=='undefined'&&module.exports)module.exports=api;else host.MVTLocalDetail=api;
})(globalThis);
