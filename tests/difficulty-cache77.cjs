'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const h=fs.readFileSync('index.html','utf8');
const a=h.indexOf('function createDifficultyStore('),b=h.indexOf('function difficultyScope()',a);
const create=new Function(h.slice(a,b)+'\nreturn createDifficultyStore;')();
let now=1000,scope='a',calls=0,mode='ok',deferred=null;
const notes={name:'notes'},more={name:'more'};
const store=create(async(name,s,old,signal)=>{calls++;if(deferred)return deferred;return mode==='ok'?{status:'ok',cache:notes,sha:'a',etag:'etag'}:mode==='new'?{status:'ok',cache:more,sha:'b'}:{status:mode};},s=>s===scope,()=>now);
(async()=>{
 const p=store.read('x','a'),q=store.read('x','a');assert.strictEqual(p,q);assert.equal((await p).cache,notes);assert.equal(calls,1);
 for(let i=0;i<20;i++)assert.equal((await store.read('x','a')).cache,notes);
 assert.equal(calls,1,'no request on warm board reopen');
 now+=120001;mode='unchanged';assert.equal((await store.read('x','a')).cache,notes);assert.equal(calls,2);
 now+=120001;mode='error';assert.equal((await store.read('x','a')).cache,notes,'network errors keep previous notes');
 store.stale('x');mode='new';assert.equal((await store.read('x','a')).cache,more);
 let release;deferred=new Promise(r=>release=r);store.stale('x');const old=store.read('x','a');await Promise.resolve();store.clear();scope='b';release({status:'ok',cache:notes});assert.equal(await old,null);assert.equal(store.peek('x','b'),null);
 deferred=null;mode='ok';for(let i=0;i<10;i++)await store.read('s'+i,'b');assert.equal(store.peek('s0','b'),null);assert.ok(store.peek('s9','b'));
 store.forget('s9');assert.equal(store.peek('s9','b'),null);
 // Visualizer: no re-creation of score rows on refresh, details stay open.
 class El{constructor(){this.children=[];this.dataset={};this.attrs={};this.style={};this.hidden=true;this.textContent='';}append(...els){this.children.push(...els)}replaceChildren(){this.children=[]}setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]}}
 const doc={createElement:()=>new El()};
 const s=h.indexOf('/* V56 —'),e=h.indexOf('async function openVisu',s);
 const api=new Function('document',h.slice(s,e)+'\nreturn MVTPar63;')(doc);
 const tile=new El(),panel=new El(),root={querySelector:s=>s==='#par63-tile'?tile:panel};
 const d={Deal:'test',_difficultyDD:{'N:C':12,'S:C':12,'N:NT':10,'S:NT':10,'E:S':9,'W:S':9}};
 const row={ns:'6T ; 4SA',eo:'6Px-3'};
 const c1={lookup:(deal,p,t,target)=>t===3?null:{note:2,status:'partielle'}};
 const c2={lookup:(deal,p,t,target)=>({note:t===3?10:2,status:'partielle'})};
 api.mount(root,d,c1,row,'ok');assert.equal(tile.children.length,3);assert.deepEqual(tile.children.map(x=>x.dataset.side),['NS','NS','EO']);assert.equal(tile.children[0].children[2].textContent,'—');
 tile.onclick();assert.equal(panel.hidden,false);const nodes=[...tile.children],note=nodes[0].children[2];
 api.mount(root,d,c2,row,'ok');assert.equal(tile.children[0],nodes[0]);assert.equal(tile.children[0].children[2],note);assert.equal(note.textContent,'10/10');assert.equal(panel.hidden,false);
 api.mount(root,d,c2,row,'ok');assert.equal(tile.children[1],nodes[1]);
 api.mount(root,d,null,{ns:'4P chute / 3SA',eo:''},'ok');assert.equal(tile.children[0].children[2].textContent,'N/D');
 api.mount(root,d,null,row,'error');assert.equal(tile.children[0].children[2].textContent,'N/D');
 assert.equal(api.groups(d,c2,row).some(g=>g.pending),false);assert.equal(api.groups(d,c1,row).some(g=>g.pending),true);
 console.log('V77: cache, coalescing, TTL, network fallback, stale refresh, access cancellation, LRU, stable rows/details, pending/error passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
