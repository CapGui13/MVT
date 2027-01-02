'use strict';
// Run with: node tests/notes-regression.cjs
// These are synthetic suit distributions, not copies of private PBN files.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const start = html.indexOf('const HAND_FEAT_SUIT_FR =');
const end = html.indexOf('function parsePBN(', start);
assert.ok(start >= 0 && end > start, 'Cannot locate the PAR hint engine');
const detect = new Function(html.slice(start, end) + '\nreturn detectHandFeatures;')();

function holding(n, e, s, w, suit = 'H') {
  return Object.fromEntries(
    [['N', n], ['E', e], ['S', s], ['W', w]].map(([d, cards]) =>
      [d, { S: '', H: '', D: '', C: '', [suit]: cards }]
    )
  );
}
const eastWest = hands => detect(hands).noteEo;
const northSouth = hands => detect(hands).noteNs;

assert.equal(northSouth(holding('64','QJ87','AKT32','95')),
  'petit vers XC', 'QJ long before AKT, two feeder cards');
assert.equal(northSouth(holding('6','QJ87','AKT32','954')),
  'petit vers XC', 'One card suffices to try the ten finesse');
assert.equal(eastWest(holding('98653','4','QJ2','AKT7', 'C')),
  'petit vers XT', 'Board 28: singleton leads toward AKT');
assert.equal(northSouth(holding('64','95','AKT32','QJ87')),
  '', 'QJ behind AKT is not the same finesse');
assert.equal(northSouth(holding('K4','QJ87','AT632','95')),
  '', 'A/K split needs a separate analysis');
assert.equal(northSouth(holding('64','Q87','AKT32','J95')),
  '', 'Q and J split between defenders are different');
assert.equal(northSouth(holding('64','QJ','AKT632','987', 'C')),
  'DVt secs', 'QJ doubleton falls under AK, 8 combined cards');

assert.equal(eastWest(holding('QT9753','J2','K','A864')),
  '', 'Singleton king does not promote an extra winner behind long queen');
assert.equal(northSouth(holding('852','A9','KJT743','Q6')),
  'petit vers RC', 'Board 7: play toward king to lose only the ace');
assert.ok(!northSouth(holding('852','Q6','KJT743','A9')).includes('petit vers RC'),
  'Reverse A/Q locations do not call for the same maneuver');
assert.equal(eastWest(holding('2','K9863','Q75','AJT4')),
  'impasse à C (DC 3e en S)', 'Board 14: finesse queen third');

assert.equal(eastWest(holding('QT92','KJ4','A873','65')),
  'petit vers VC', 'KJ versus small doubleton against separated A/Q');

assert.equal(northSouth(holding('AJ9','53','KT87','Q642','S')),
  'DP 4e en O', 'Keep exact queen length instead of redundant long/general notes');
assert.equal(northSouth(holding('AJ9','543','KT87','Q62','S')),
  'DP 3e en O', 'Suppress duplicate general queen location');
assert.equal(northSouth(holding('AJ9','5432','KT87','Q6','S')),
  'DP 2nd en O', 'Keep precise second queen location');

// Règles généralisées A, C, D et E
assert.equal(northSouth(holding('97653','AT','KJ82','Q4','D')),
  'petit vers RK', 'A: R-V sans le 10');
assert.equal(northSouth(holding('852','A9','KJT743','Q6','H')),
  'petit vers RC', 'A: donne 7 préservée');
assert.equal(eastWest(holding('Q43','AKJT7','986','52','D')),
  'impasse répétée à K (DK 3e en N)', 'C: répétition');
assert.ok(!eastWest(holding('986','AKJT7','Q43','52','D')).includes('impasse répétée'),
  'C: mauvaise orientation');
assert.ok(!eastWest(holding('Q4','AKJT7','9862','53','D')).includes('impasse répétée'),
  'C: Dame seconde');
assert.ok(!eastWest(holding('Q43','AKJT76','985','2','D')).includes('impasse répétée'),
  'C: singleton de départ');
assert.equal(northSouth(holding('AKJ6','T975','43','Q82','S')),
  'petit vers VP', 'D: jouer vers le Valet');
assert.ok(!northSouth(holding('AKJ6','Q82','43','T975','S')).includes('petit vers VP'),
  'D: Valet dans le mauvais sens');
assert.ok(!northSouth(holding('AKJ6','T9875','43','Q2','S')).includes('petit vers VP'),
  'D: Dame seconde');
assert.equal(northSouth(holding('643','QJT8','AK972','5','S')),
  '', 'D: pas de conseil petit vers le 9 face à D-V-10 (aucune levée supplémentaire garantie)');
assert.ok(!northSouth(holding('643','5','AK972','QJT8','S')).includes('petit vers 9P'),
  'D: 9 dans le mauvais sens');
assert.ok(!northSouth(holding('63','QJ87','AK942','T5','S')).includes('petit vers 9P'),
  'D: 10 chez un autre défenseur');

// La règle AD10 du commit d287330b localise le Roi adverse placé.
assert.equal(northSouth(holding('64','K932','AQT7','J85','D')),'RK en E','Board 4: localisation du Roi placé');
assert.ok(!northSouth(holding('64','J85','AQT7','K932','D')).includes('petit vers DK'),'Reverse king orientation');
assert.ok(!northSouth(holding('64','K932','AQ87','JT5','D')).includes('petit vers DK'),'Without ten');
assert.ok(!eastWest(holding('K','QJT8','A765','9432','H')).includes('RC sec en N'),'Board 13');

const base = holding('64','QJ87','AKT32','95');
for (const [suit, label] of [['S','P'], ['H','C'], ['D','K'], ['C','T']]) {
  const testHands = Object.fromEntries(Object.entries(base).map(([dir, suits]) =>
    [dir, {S: '', H: '', D: '', C: '', [suit]: suits.H}]
  ));
  assert.equal(northSouth(testHands), 'petit vers X' + label,
    'Symmetry across suits: ' + suit);
}
const dirs = ['N','E','S','W'];
const frenchDirs = ['N','E','S','O'];
const rotate = (hands, step) =>
  Object.fromEntries(dirs.map((dir, i) => [dirs[(i + step) % 4], hands[dir]]));
const rotateText = (note, step) =>
  note.replace(/ en [NESO]/g, segment =>
    ' en ' + frenchDirs[(frenchDirs.indexOf(segment.slice(-1)) + step) % 4]
  );
for (let shift = 1; shift <= 3; shift++) {
  const expected = detect(base);
  const actual = detect(rotate(base, shift));
  const source = shift % 2 ?
    {noteNs: expected.noteEo, noteEo: expected.noteNs} : expected;
  assert.equal(actual.noteNs, rotateText(source.noteNs, shift),
    'Rotated north-south notes: ' + shift);
  assert.equal(actual.noteEo, rotateText(source.noteEo, shift),
    'Rotated east-west notes: ' + shift);
}
// Le filtre s'applique à la génération complète, pas aux annotations manuelles.
const noteApi = new Function(html.slice(start, end) + '\nreturn {detectHandFeatures,refineHandNotes,handFeatNaturalCashIsEnough};')();
const finalNote = (h, side='NS', contracts='3SA') => {
  const prior = noteApi.detectHandFeatures(h)[side==='NS'?'noteNs':'noteEo'];
  return noteApi.refineHandNotes(h,contracts,prior,side);
};
for(const [suit,color] of [['S','P'],['H','C'],['D','K'],['C','T']]){
  // 10 cartes : les deux honneurs suffisent, dans les deux sens.
  let h=holding('KT32','J','A98764','Q5',suit);
  assert.equal(finalNote(h), '');
  assert.equal(finalNote(rotate(h, 1),'EW'), '');
  assert.equal(noteApi.handFeatNaturalCashIsEnough(h,suit,['N','S']),true);
  // 9 cartes : 2/2 naturel, 3/1 avec D-V longs peut demander un choix.
  h=holding('KT32','J5','A9876','Q4',suit);
  assert.equal(finalNote(h), '');
  assert.equal(noteApi.handFeatNaturalCashIsEnough(h,suit,['N','S']),true);
  h=holding('KT32','J','A987','Q65',suit);
  assert.equal(noteApi.handFeatNaturalCashIsEnough(h,suit,['N','S']),false);
  assert.equal(finalNote(h),"Partir de l'A"+color);
  // 8 cartes avec D-V secs : cette chute est intéressante à signaler.
  h=holding('64','QJ','AKT632','987',suit);
  assert.ok(finalNote(h).includes('DV'+color.toLowerCase()+' secs'));
  // Même si les trois maîtresses suffisent, la chicane d'atout reste utile.
  h=holding('KQ32','','A98764','JT5',suit);
  assert.equal(finalNote(h,'NS','4'+color),color+' 3/0');
  // Un honneur singleton peut être écrasé par un mauvais départ.
  h=holding('K','J5','AT987643','Q2',suit);
  assert.equal(noteApi.handFeatNaturalCashIsEnough(h,suit,['N','S']),false);
}
console.log('MVT PAR notes: regression assertions passed.');

// Test the actual editor row rendering for standard and extended sessions.
const vm = require('node:vm');
const rows=[];
const tbody={set innerHTML(value){rows.length=0;},appendChild(row){rows.push(row);},querySelectorAll(){return [];}};
const context=vm.createContext({
  document:{getElementById(){return tbody;},createElement(){return {classList:{add(){}}};}},
  getDonne(){return {ns:'',eo:'',noteNs:'',noteEo:''};},
  escapeHtml(s){return s;},renderNoteCombined(){return '';},renderEditorNotes(){return '';},renderContract(){return '';}
});
const sessionStart=html.indexOf('let donnes = {};');
const sessionEnd=html.indexOf('let gameDate',sessionStart);
const tableStart=html.indexOf('function buildTable()');
const tableEnd=html.indexOf('// ─── Import fichier',tableStart);
assert.ok(sessionStart>=0 && sessionEnd>sessionStart && tableStart>=0 && tableEnd>tableStart, 'Cannot locate board editor');
vm.runInContext(html.slice(sessionStart,sessionEnd)+'\n'+html.slice(tableStart,tableEnd),context);
for (const [data,expected] of [[{},36],[{12:{}},12],[{24:{}},24],[{36:{}},36],[{37:{}},37],[{40:{},date:'2026-01-01'},40]]) {
  vm.runInContext('donnes='+JSON.stringify(data)+';setEditorBoardLayout(donnes);buildTable()',context);
  assert.equal(rows.length,expected*2);
  assert.equal(rows[rows.length-2].id,'tr-'+expected);
}
vm.runInContext('donnes={1:{ns:"1SA"},24:{},36:{}};setEditorBoardLayout(donnes,Array.from({length:24},(_,i)=>i+1));buildTable()',context);
assert.equal(rows.length,48,'PBN overrides trailing empty JSON rows');
assert.equal(rows[46].id,'tr-24','Empty last PBN board remains visible');
vm.runInContext('donnes={3:{},7:{},9:{ns:"2P"}};setEditorBoardLayout(donnes,[3,7]);buildTable()',context);
assert.deepEqual(rows.filter((_,i)=>i%2===0).map(r=>r.id),['tr-3','tr-7','tr-9'],'Exact board numbers and existing manual entries');
vm.runInContext('donnes={};sessionBoardNumbers=null;sessionBoardCount=40;buildTable()',context);
assert.equal(rows.length,80,'An extended session retains empty editor rows');
vm.runInContext('donnes={};sessionBoardCount=36;buildTable()',context);
assert.equal(rows.length,72,'New standard session returns to 36 rows');
console.log('MVT board editor: standard and extended row counts passed.');

 // Regression: mobile note rows must allow adding, editing and deleting notes without touching the PAR.
assert.match(rows[1].innerHTML, /<details class="mobile-note-editor" ontoggle="syncMobileNoteOpen\(1,this\)">/);
assert.match(rows[0].innerHTML, /class="mobile-note-add"[^>]*>\+<\/button>/);
assert.match(rows[0].innerHTML, /onclick="openVisu\(1\)">1<button type="button" class="mobile-note-add"/);
assert.ok(html.includes('position:relative;padding-right:30px;min-width:60px;'));
assert.ok(html.includes('position:absolute;right:2px;top:50%;transform:translateY(-50%)'));
assert.ok(html.includes('contain:inline-size;'));
assert.ok(!html.includes('#s-gen2.compact-notes table{table-layout:fixed;}'));
assert.ok(!rows[1].innerHTML.includes("Ajouter une note"));
assert.ok(!rows[1].className.includes("has-note"));
assert.match(rows[1].innerHTML, /id="mobile-note-ns-1"/);
assert.match(rows[1].innerHTML, /id="mobile-note-eo-1"/);
assert.match(html, /#s-gen2\.compact-notes tr\.note-display-row\.has-note,\s*#s-gen2\.compact-notes tr\.note-display-row\.note-open\{display:table-row;\}/);
assert.match(html, /tr\.has-note \.mobile-note-add\{display:none;\}/);
const dataStart=html.indexOf('function getDonne(n)');
const dataEnd=html.indexOf('// ─── Contract rendering',dataStart);
const noteStart=html.indexOf('function escapeHtml(s)');
const noteEnd=html.indexOf('// ─── Table',noteStart);
assert.ok(dataStart>=0 && dataEnd>dataStart && noteStart>=0 && noteEnd>noteStart);
const model={1:{ns:'3SA',eo:'',noteNs:'ancien',noteEo:''}};
const preview={innerHTML:''};
const rowClasses=new Set(['has-note']), mainClasses=new Set(['has-note']);
const classes=set=>({contains:k=>set.has(k),toggle(key,on){if(on)set.add(key);else set.delete(key);}});
const movingClasses=new Set();
let motion=null;
const panel={
  classList:{add:k=>movingClasses.add(k),remove:k=>movingClasses.delete(k)},
  getBoundingClientRect:()=>({height:180}),
  contains:()=>false,
  animate(keys,options){motion={keys,options,onfinish:null,cancel(){}};return motion;}
};
const details={...panel,open:false,isConnected:true,getBoundingClientRect:()=>({height:220}),querySelector(selector){return selector==='.mobile-note-motion'?panel:null;}}; let focused=false;
const nodes={
  'tr-1':{classList:classes(mainClasses)},
  'noterow-1':{classList:classes(rowClasses),querySelector(selector){return selector==='details'?details:preview;}},
  'note-ns-1':{id:'note-ns-1',value:'ancien'},
  'note-eo-1':{id:'note-eo-1',value:''},
  'mobile-note-ns-1':{id:'mobile-note-ns-1',value:'nouveau & <test>',focus(){focused=true;}},
  'mobile-note-eo-1':{id:'mobile-note-eo-1',value:'EO'}
};
const {edit,open, syncOpen, validate}=new Function('donnes','document','window',html.slice(sessionStart,sessionEnd).replace('let donnes = {};','')+'\n'+html.slice(dataStart,dataEnd)+'\n'+html.slice(noteStart,noteEnd)+'\nreturn {edit:editBoardNote,open:openMobileNote,syncOpen:syncMobileNoteOpen,validate:validateMobileNote};')(model,{getElementById:id=>nodes[id]}, {matchMedia:()=>({matches:false})});
edit(1,'noteNs',nodes['mobile-note-ns-1']);
assert.equal(model[1].noteNs,'nouveau & <test>');
assert.equal(nodes['note-ns-1'].value,model[1].noteNs);
assert.match(preview.innerHTML,/&amp; &lt;test&gt;/);
edit(1,'noteEo',nodes['mobile-note-eo-1']);
assert.equal(model[1].noteEo,'EO');
for(const side of ['ns','eo']){
  const input=nodes['mobile-note-'+side+'-1'];
  input.value='';
  edit(1,side==='ns'?'noteNs':'noteEo',input);
}
assert.equal(preview.innerHTML,'Fermer');
assert.ok(!rowClasses.has('has-note')&&!mainClasses.has('has-note'));
let stopped=false;open(1,{stopPropagation(){stopped=true;}});
assert.ok(stopped&&!focused&&details.open&&rowClasses.has('note-open')&&mainClasses.has('note-open'));
assert.equal(motion.options.duration,340);
assert.equal(motion.keys[0].height,'0px');
assert.equal(motion.keys[1].height,'220px','Une note vide anime aussi le résumé');
assert.ok(movingClasses.has('note-moving'));
motion.onfinish();
assert.ok(!movingClasses.has('note-moving'));
validate(1);
assert.ok(details.open,'Repli : la ligne reste affichée pendant la transition');
assert.equal(motion.keys[1].height,'0px');
motion.onfinish();
assert.ok(!details.open);
assert.ok(!rowClasses.has('note-open')&&!mainClasses.has('note-open'));
// Avec une note présente, le résumé reste en place : seuls les champs bougent.
nodes['mobile-note-ns-1'].value='note existante';
edit(1,'noteNs',nodes['mobile-note-ns-1']);
open(1,{stopPropagation(){}});
assert.equal(motion.keys[1].height,'180px');
motion.onfinish();
validate(1);
motion.onfinish();
assert.ok(rowClasses.has('has-note')&&!rowClasses.has('note-open'));
assert.equal(model[1].ns,'3SA');
nodes['note-ns-1'].value='PC';
edit(1,'noteNs',nodes['note-ns-1']);
assert.equal(nodes['mobile-note-ns-1'].value,'PC');
assert.equal(model[1].noteNs,'PC');
console.log('MVT mobile note editor: add, edit, delete and desktop sync passed.');

// Focus selects the whole note without automatic page scrolling.
{
  const doc={activeElement:null};
  const source=html.slice(html.indexOf('const mobileNoteFirstTouch='),html.indexOf('function openMobileNote('));
  const api=new Function('document','cancelMobileNoteScroll',source+'\nreturn {down:onMobileNotePointerDown,mouse:onMobileNoteMouseDown,focus:onMobileNoteFocus,click:onMobileNoteClick};')(doc,()=>{});
  let focusOptions=null,prevented=false;
  const input={value:'ancienne note',selectionStart:2,selectionEnd:2,
    focus(options){focusOptions=options;doc.activeElement=this;api.focus(this);},
    setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}};
  api.down(input);
  api.mouse(input,{button:0,preventDefault(){prevented=true;}});
  assert.ok(prevented,'No implicit scroll on the first click');
  api.click(input);
  assert.deepEqual(focusOptions,{preventScroll:true});
  assert.deepEqual([input.selectionStart,input.selectionEnd],[0,input.value.length]);
  api.down(input);
  prevented=false;
  api.mouse(input,{button:0,preventDefault(){prevented=true;}});
  assert.ok(!prevented,'A second tap can freely place the cursor');
  input.setSelectionRange(4,4);
  api.click(input);
  assert.deepEqual([input.selectionStart,input.selectionEnd],[4,4]);
  const second={...input,value:'EO',selectionStart:1,selectionEnd:1};
  doc.activeElement=second;
  api.focus(second);
  assert.deepEqual([second.selectionStart,second.selectionEnd],[0,2]);
  console.log('MVT mobile notes: non-scrolling first focus, selection and stable columns passed.');
}

// Shared press feedback: desktop and touch, nested controls, cancellation and keyboard.
const pressStart=html.indexOf('function installMvtPressFeedback(');
const pressEnd=html.indexOf('installMvtPressFeedback(document,window);',pressStart);
assert.ok(pressStart>=0&&pressEnd>pressStart);
const handlers={},winHandlers={};let scheduled=null;
const createControl=()=>{const set=new Set();return {set,classList:{add:k=>set.add(k),remove:k=>set.delete(k),contains:k=>set.has(k)},matches:()=>false};};
const parent=createControl(),child=createControl(),root=createControl();
const doc={documentElement:root,addEventListener:(name,fn)=>handlers[name]=fn};
const win={PointerEvent:function(){},addEventListener:(name,fn)=>winHandlers[name]=fn,setTimeout:fn=>{scheduled=fn;return 1;},clearTimeout:()=>{scheduled=null;}};
new Function(html.slice(pressStart,pressEnd)+'\nreturn installMvtPressFeedback;')()(doc,win);
const event=(el,extra={})=>({target:{closest:sel=>sel.startsWith('input,')?null:el},pointerId:1,isPrimary:true,button:0,clientX:0,clientY:0,...extra});
handlers.pointerdown(event(parent));assert.ok(parent.set.has('mvt-pressed'));
handlers.pointerup(event(parent));assert.ok(parent.set.has('mvt-pressed'));scheduled();assert.ok(!parent.set.has('mvt-pressed'));
handlers.pointerdown(event(child,{pointerType:'touch'}));assert.ok(child.set.has('mvt-pressed')&&!parent.set.has('mvt-pressed'));
handlers.pointermove(event(child,{clientY:20}));assert.ok(!child.set.has('mvt-pressed'));
handlers.pointerdown(event(child));handlers.pointercancel(event(child));assert.ok(!child.set.has('mvt-pressed'));
handlers.pointerdown(event(parent));handlers.scroll();assert.ok(!parent.set.has('mvt-pressed'));
handlers.click(event(child,{detail:0,isTrusted:true}));assert.ok(child.set.has('mvt-pressed'));winHandlers.blur();assert.ok(!child.set.has('mvt-pressed'));
// Classic V15 keeps only gentle touch feedback; FFB keeps the original response.
root.set.add('mvt-theme-classic-v15');
handlers.pointerdown(event(parent,{pointerType:'mouse'}));assert.ok(!parent.set.has('mvt-pressed'));
handlers.pointerdown(event(child,{pointerType:'touch'}));assert.ok(child.set.has('mvt-pressed'));
handlers.pointerup(event(child));assert.ok(!child.set.has('mvt-pressed'));
handlers.pointerdown(event(child,{pointerType:'touch'}));handlers.lostpointercapture(event(child));assert.ok(!child.set.has('mvt-pressed'));
handlers.click(event(child,{detail:0,isTrusted:true}));assert.ok(!child.set.has('mvt-pressed'));
root.set.delete('mvt-theme-classic-v15');
handlers.click(event(child,{detail:0,isTrusted:true}));assert.ok(child.set.has('mvt-pressed'));scheduled();
console.log('MVT press feedback: pointer, touch, scroll, cancellation and keyboard passed.');

// Professional loading UI: reuse unchanged rows and isolate pending PBN reads.
assert.match(html,/\.screen\.active\{display:block;animation:mvtScreenEnter 300ms ease-out;\}/);
assert.ok(!html.includes('startViewTransition'));
assert.ok(html.includes('id="mvt-publish-btn"'));
assert.ok(html.includes('role="status" aria-live="polite"'));
const helperStart=html.indexOf('function mvtBusy(');
const helperEnd=html.indexOf('function mvtDialog(',helperStart);
const busy=new Function(html.slice(helperStart,helperEnd)+'\nreturn mvtBusy;')();
const btnAttrs=new Map(),btnClasses=new Set();
const busyButton={textContent:'Publier',disabled:false,setAttribute:(k,v)=>btnAttrs.set(k,v),removeAttribute:k=>btnAttrs.delete(k),classList:{add:k=>btnClasses.add(k),remove:k=>btnClasses.delete(k)}};
const release=busy(busyButton,'Envoi…');
assert.ok(busyButton.disabled&&btnClasses.has('mvt-busy')&&btnAttrs.get('aria-busy')==='true');
assert.equal(busyButton.textContent,'Envoi…');
release();
assert.ok(!busyButton.disabled&&!btnClasses.has('mvt-busy')&&!btnAttrs.has('aria-busy'));
assert.equal(busyButton.textContent,'Publier');

const reconcileStart=html.indexOf('function reconcileDeleteRows(');
const reconcileEnd=html.indexOf('let deleteListGeneration=',reconcileStart);
let listRows=[],nextRows=[],rowAnimations=0;
function makeRow(id,signature){
  const row={id,dataset:{signature},remove(){listRows=listRows.filter(x=>x!==row);},replaceWith(other){listRows[listRows.indexOf(row)]=other;},animate(){rowAnimations++;}};
  return row;
}
const fileList={get children(){return listRows;},insertBefore(node,before){listRows=listRows.filter(x=>x!==node);const index=before?listRows.indexOf(before):listRows.length;listRows.splice(index,0,node);}};
const docMock={createElement:()=>({content:{children:nextRows}}),getElementById:()=>({classList:{contains:()=>true}})};
const reconcile=new Function('document','window',html.slice(reconcileStart,reconcileEnd)+'\nreturn reconcileDeleteRows;')(docMock,{matchMedia:()=>({matches:false})});
const rowA=makeRow('a','1'),rowB=makeRow('b','2');
listRows=[rowA,rowB];nextRows=[makeRow('b','2'),makeRow('a','1'),makeRow('c','3')];
reconcile(fileList,'');
assert.equal(listRows[0],rowB);assert.equal(listRows[1],rowA);assert.equal(rowAnimations,1);
nextRows=[makeRow('a','new'),makeRow('c','3')];reconcile(fileList,'');
assert.equal(listRows.length,2);assert.ok(listRows[0]!==rowA);assert.equal(listRows[0].dataset.signature,'new');

const cacheStart=html.indexOf('let _visuCache = {};');
const cacheEnd=html.indexOf('async function openVisu(',cacheStart);
const cacheSource=html.slice(cacheStart,html.indexOf('function prefetchSessionPbn(',cacheStart))+html.slice(html.indexOf('function prefetchSessionPbn(',cacheStart),html.indexOf('\n}',html.indexOf('function prefetchSessionPbn(',cacheStart))+2);
let validToken=true,token='one',readsCount=0,resolveRead;
const pbnCache=new Function('hasValidGhToken','getToken','ghReadTextFile','visuParsePBN','prefetchSessionDifficulty','currentSessionVersion','difficultyName',cacheSource+'\nreturn {read:readSessionPbn,prefetch:prefetchSessionPbn,invalidate:invalidateSessionPbn};')(()=>validToken,()=>token,()=>{readsCount++;return new Promise(r=>resolveRead=r);},text=>[text],()=>Promise.resolve(null),()=>null,f=>f.replace(/\.json$/i,'.pbn'));
(async()=>{
  const first=pbnCache.prefetch('session.json'),second=pbnCache.read('session.json');
  assert.equal(readsCount,1);resolveRead('PBN');assert.equal((await first)[0],'PBN');assert.equal((await second)[0],'PBN');
  assert.equal((await pbnCache.read('session.json'))[0],'PBN');assert.equal((await pbnCache.prefetch('session.json'))[0],'PBN');assert.equal(readsCount,1);
  pbnCache.invalidate('session.json');const stale=pbnCache.read('session.json').then(()=>false,()=>true);
  validToken=false;resolveRead('old');assert.ok(await stale);
  validToken=true;token='two';const fresh=pbnCache.read('session.json');resolveRead('new');assert.equal((await fresh)[0],'new');
  console.log('MVT loading UI: busy button, stable rows, PBN deduplication and revoked access passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});

// Inline edits must not mutate the confirmed session after a failed write or navigation.
const chipStart=html.indexOf('async function saveListeDonneChip(');
const chipEnd=html.indexOf('// Un chargement ne peut plus',chipStart);
let chipToken='t',chipValid=true,uploadResolve,renderCount=0,notices=[];
const chipWindow={_donnesFichier:'a.json'};
const chipApi=new Function('window','getToken','hasValidGhToken','ghUpload','localStorage','document','renderListeDonnes','toast','let donnesData={1:{ns:"1SA",noteNs:"ancien"}};let chipSaveBusy=null;function sessionExpectedSha(){return "fixture-sha";}function recordSessionRevision(){}function rememberActiveGameSession(){}'+html.slice(sessionStart,sessionEnd)+'\n'+html.slice(html.indexOf('function ffbListRestoreValue('),html.indexOf('function renderFfbListeDonnes('))+'\n'+html.slice(chipStart,chipEnd)+'\nreturn {save:saveListeDonneChip,data:()=>donnesData,setData:x=>donnesData=x};')(chipWindow,()=>chipToken,()=>chipValid,()=>new Promise(r=>uploadResolve=r),{removeItem(){}},{getElementById:()=>({classList:{contains:()=>true}})},()=>renderCount++,(...args)=>notices.push(args));
function chipEl(){const attrs=new Map();return {dataset:{orig:'ancien'},textContent:'nouveau',style:{},setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),hasAttribute:k=>attrs.has(k),attrs};}
(async()=>{
  let el=chipEl(),p=chipApi.save(1,'noteNs','nouveau',el);
  assert.equal(chipApi.data()[1].noteNs,'ancien');assert.equal(el.attrs.get('aria-busy'),'true');
  const second=chipEl();await chipApi.save(1,'noteNs','autre',second);assert.equal(second.textContent,'ancien');
  uploadResolve({ok:false,msg:'network'});await p;
  assert.equal(chipApi.data()[1].noteNs,'ancien');assert.equal(el.textContent,'ancien');assert.ok(!el.attrs.has('aria-busy'));assert.equal(renderCount,0);
  el=chipEl();p=chipApi.save(1,'noteNs','nouveau',el);uploadResolve({ok:true});await p;
  assert.equal(chipApi.data()[1].noteNs,'nouveau');assert.equal(renderCount,1);
  p=chipApi.save(1,'noteNs','stale',chipEl());chipWindow._donnesFichier='b.json';chipApi.setData({1:{ns:'3SA'}});
  uploadResolve({ok:true});await p;assert.equal(chipApi.data()[1].ns,'3SA');assert.equal(chipApi.data()[1].noteNs,undefined);assert.equal(renderCount,1);
  console.log('MVT inline save: pending state, duplicate prevention, rollback and stale response passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});

// Versioned JSON prefetch: one read per concurrent open, independent mutable copies,
// refresh on changed SHA, immediate cached open and cancellation on access removal.
const jsonStart=html.indexOf('const sessionJsonCache='),jsonEnd=html.indexOf('// Token GitHub :',jsonStart);
let jsonToken='token',jsonAccess=true,jsonReads=0,jsonResolve,jsonSha='a',clock=100000;
const jsonApi=new Function('getToken','hasValidGhToken','ghReadJsonFile','isSessionFile','Date',html.slice(jsonStart,jsonEnd)+'\nreturn {read:readSessionJson,warm:warmSessionJson,remember:rememberSessionDirectory,forget:forgetSessionJson,clear:clearSessionJsonCache,record:recordSessionRevision,expected:sessionExpectedSha};')(()=>jsonToken,()=>jsonAccess,(fname,ref,onVersion)=>{jsonReads++;return new Promise(resolve=>{jsonResolve=()=>{onVersion(jsonSha);resolve({1:{noteNs:jsonSha}});};});},()=>true,{now:()=>clock});
(async()=>{
 const file=(sha)=>[{type:'file',name:'session.json',sha}];
 jsonApi.remember(file('a'));jsonApi.warm('session.json');
 const p=jsonApi.read('session.json');assert.equal(jsonReads,1);
 jsonResolve();const first=await p;assert.equal(first.sha,'a');
 first.data[1].noteNs='local edit';assert.equal((await jsonApi.read('session.json')).data[1].noteNs,'a');assert.equal(jsonReads,1);
 jsonApi.record('session.json','a');assert.equal(jsonApi.expected('session.json'),'a');assert.equal(jsonApi.expected('other.json'),null);
 jsonApi.remember(file('b'));jsonSha='b';const changed=jsonApi.read('session.json');assert.equal(jsonReads,2);jsonResolve();assert.equal((await changed).sha,'b');
 jsonApi.forget('session.json');const stale=jsonApi.read('session.json').then(()=>false,()=>true);assert.equal(jsonReads,3);
 jsonAccess=false;jsonApi.clear();jsonResolve();assert.ok(await stale);
 jsonAccess=true;jsonToken='new';jsonApi.remember(file('c'));jsonSha='c';const fresh=jsonApi.read('session.json');jsonResolve();assert.equal((await fresh).sha,'c');assert.equal(jsonReads,4);
 clock+=31000;const expired=jsonApi.read('session.json');assert.equal(jsonReads,5);jsonResolve();await expired;
 console.log('MVT session JSON: prefetch, version invalidation, isolated copies, expiry and access revocation passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});

// Competition: distinct editable seats and explicit empty notes.
const compHelpers=new Function(html.slice(sessionStart,sessionEnd)+'\nreturn {competitionRow,boardNoteValue,noteFields};')();
const compRow=compHelpers.competitionRow({ns:'4P',eo:'',noteNs:'NS initial',noteEo:'EO initial'});
assert.equal(compRow.noteN,'NS initial');assert.equal(compRow.noteS,'NS initial');
assert.equal(compRow.noteE,'EO initial');assert.equal(compRow.noteO,'EO initial');
compRow.noteS='';assert.equal(compHelpers.boardNoteValue(compRow,'noteS'),'');
assert.equal(compHelpers.boardNoteValue(compRow,'noteN'),'NS initial');
vm.runInContext('editorCompetition=true;donnes={};sessionBoardCount=36;buildTable()',context);
for(const seat of ['n','s','e','o']){assert.ok(rows[0].innerHTML.includes('id="note-'+seat+'-1"'));assert.ok(rows[1].innerHTML.includes('id="mobile-note-'+seat+'-1"'));}
console.log('MVT competition notes: independent fields and explicit empty notes passed.');

// Player view shows exactly the selected seat, including an explicit blank.
const seatStart=html.indexOf('const SEAT_NAMES='),seatEnd=html.indexOf('function updateCompetitionSeatPicker',seatStart);
const seatNoteStart=html.indexOf('function formatSeatNote('),seatNoteEnd=html.indexOf('function formatChipNote(',seatNoteStart);
const seatApi=new Function(html.slice(sessionStart,sessionEnd)+'\n'+html.slice(seatStart,seatEnd)+'\n'+html.slice(seatNoteStart,seatNoteEnd)+'\n'+html.slice(html.indexOf('function formatBridgeNoteHTML('),html.indexOf('function bridgeNoteRawAttribute('))+'\n'+html.slice(noteStart,html.indexOf('function renderNoteCombined',noteStart))+'\nreturn {seatForRound,formatSeatNote,validHowellSeats};')();
const seatRow={noteNs:'legacy NS',noteEo:'legacy EO',noteN:'only North',noteS:'',noteE:'only East',noteO:'only West'};
assert.equal(seatApi.formatSeatNote(seatRow,'S'),'');
assert.match(seatApi.formatSeatNote(seatRow,'N'),/only North/);
assert.ok(!seatApi.formatSeatNote(seatRow,'N').includes('only East'));
assert.equal(seatApi.formatSeatNote(seatRow,''),'');
assert.equal(seatApi.seatForRound({competition:true,seat:'O'},'EO',0),'O');
assert.equal(seatApi.seatForRound({competition:true,seat:'O'},'NS',1),'');
for(const mode of ['classique','heredia']){
  const cfg={competition:true,mode,seats:{NS:'S',EO:'O'},roundSeats:{1:'N'}};
  assert.equal(seatApi.seatForRound(cfg,'NS',0),'S');
  assert.equal(seatApi.seatForRound(cfg,'EO',1),'O');
  assert.equal(seatApi.seatForRound(cfg,'NS',2),'S');
  assert.equal(seatApi.seatForRound(cfg,null,3),'');
  assert.equal(seatApi.seatForRound({competition:true,mode,seats:{NS:'N'}},'EO',0),'');
}
assert.equal(seatApi.validHowellSeats({NS:'N',EO:'O'}),true);
assert.equal(seatApi.validHowellSeats({NS:'N'}),false);
assert.equal(seatApi.validHowellSeats({NS:'O',EO:'N'}),false);
console.log('MVT competition player: single seat filtering passed.');

// A Howell needs only its pair number and two selected seats; no starting table.
{
  const startSource=html.slice(html.indexOf('function start(){'),html.indexOf('function render(){',html.indexOf('function start(){')));
  const startForTest=new Function('mode','donnesData','competitionHowellSeats','competitionSeat','sens','window','document','int','err','buildSim','saveState','goTo','render','validHowellSeats','seatsForSide','let cfg,sim,tourActuel,gameDataUnavailable=false;let relaisLigne="EO";const prepareActiveGamePbn=()=>{};'+startSource+'\nstart();return cfg;');
  for(const mode of ['classique','heredia']){
    const cfg=startForTest(mode,{competition:true},{NS:'S',EO:'O'},'', 'NS',{_nbPairesHowell:8},{getElementById(){return {};}},
      id=>{if(id==='f-table')throw Error('Howell must not read the starting table');return {'f-tables':4,'f-tours':7,'f-dpt':3,'f-paire-howell':2}[id];},
      ()=>{},()=>{throw Error('Howell must not simulate Mitchell');},()=>{},()=>{},()=>{},seatApi.validHowellSeats,side=>side==='NS'?['N','S']:['E','O']);
    assert.equal(cfg.paireHowell,2);
    assert.deepEqual(cfg.seats,{NS:'S',EO:'O'});
    assert.equal(cfg.competition,true);
    assert.equal(cfg.startTable,undefined);
  }
  assert.ok(html.includes("document.getElementById('field-table').style.display=isHowell&&!autoInterwoven?'none':'';"));
  console.log('MVT Howell competition: starting table not required.');
}

// J75: selected announced contract and independent exact double-dummy target.
{
 const source=fs.readFileSync('mvt-levees-j63.js','utf8');
 const start=source.indexOf(' function referenceDeals('),end=source.indexOf(' function validateReference(',start);
 assert.ok(start>=0&&end>start);
 const check=new Function(source.slice(start,end)+'\nreturn referenceDeals;')();
 const sha='a'.repeat(40),jsonSha='b'.repeat(40),deals=[{Board:'1',ParContract:'EW 5D-2',_difficultyDD:{'N:S':11,'S:S':10}}],rows={1:{ns:'4P ; 3SA',eo:'5Kx-2'}};
 const ref={side:'NS',label:'4P',level:4,denom:'S',target:11,seats:['N'],par:'NS 4S+1'};
 const body={schema:'mvt-j75-reference/1',pbnBlob:sha,jsonBlob:jsonSha,references:[{board:'1',ns:rows[1].ns,eo:rows[1].eo,reference:ref}]};
 const result=check(body,sha,deals,{rows,jsonSha});
 assert.equal(result.synthetic[0].ParContract,'NS 4S+1');
 assert.equal(result.map.get('1').reference.label,'4P');
 assert.equal(deals[0].ParContract,'EW 5D-2','Do not change original DDS/PBN');
 assert.throws(()=>check(body,sha,deals,{rows:{1:{ns:'3SA',eo:'5Kx-2'}},jsonSha}),/Contrats de séance différents/);
 assert.throws(()=>check(body,sha,deals,{rows,jsonSha:'c'.repeat(40)}),/périmé/);
 assert.throws(()=>check({...body,references:[{...body.references[0],reference:{...ref,label:'5P'}}]},sha,deals,{rows,jsonSha}),/non annoncé/);
 assert.throws(()=>check({...body,references:[{...body.references[0],reference:{...ref,target:10}}]},sha,deals,{rows,jsonSha}),/DDS incohérente/);
 assert.ok(html.includes('MVTPar63.mount(document.getElementById(\'visu-content\'),visuDeals[visuIdx],par63Cache,visuSessionRow(visuDeals[visuIdx])'),'D90 must use custom session PAR');
 console.log('J75: announced-only reference, DDS maximum, immutable input, revision and D90 separation passed.');
}

// Visualizer scroll: save list position before resetting, do not reset again
// when the asynchronous PBN or difficulty report arrives, restore on back.
{
 const navStart=html.indexOf('function goTo(to)'),navEnd=html.indexOf('// Groupe les entrées DB',navStart);
 const visuStart=html.indexOf('function resetVisuScroll()'),visuEnd=html.indexOf('function visuSessionRow(',visuStart);
 const build=new Function('document','window','requestAnimationFrame','readSessionPbn','difficultyStore',"\n const appScreens=['s-liste-donnes','s-visu','s-gen2','s-jeu'],refereeScreens=new Set(appScreens),screenScrollPos={};\n let navHistory=[],pendingSessionOpen=null,par63Generation=0,par63Entry=null,par63Cache=null,visuDeals=[],visuIdx=0,visuSessionRows={},donnes={},donnesData={},pbnFile=null,visuOpenedFromGame=false,visuOpenedContext=null,visuRoundContext=null;\n const _visuCache=window.warm?{'gh:session.pbn':[]}:{}; \n const isRestrictedGhToken=()=>false,hasValidGhToken=()=>true,getToken=()=> 'token',difficultyScope=()=> 'scope';\n const cancelSessionOpen=()=>{},stopDifficultyRefresh=()=>{},stopMobileSessionPrefetch=()=>{},scheduleDifficultyRefresh=()=>{},applyVisuDifficulty=()=>{},visuRender=()=>{};\n "+
 html.slice(navStart,navEnd)+html.slice(visuStart,visuEnd)+
 '\nreturn {openVisu,goBack,visuNav,screenScrollPos};');
 function setup(warm){
  const frames=[],calls=[],els=new Map();let resolvePbn,resolveDifficulty;
  const pbn=new Promise(r=>resolvePbn=r),difficulty=new Promise(r=>resolveDifficulty=r);
  for(const id of ['s-liste-donnes','s-visu','s-gen2','s-jeu','visu-content','visu-prev','visu-next','visu-ctr']){
   let active=id==='s-liste-donnes';els.set(id,{innerHTML:id==='visu-content'?'previous diagram':'',classList:{contains:()=>active,add:()=>{active=true;},remove:()=>{active=false;}}});
  }
  const doc={getElementById:id=>els.get(id)};
  const win={_donnesFichier:'session.json',scrollY:840,warm,scrollTo(x,y){calls.push(y);this.scrollY=y;}};
  const api=build(doc,win,f=>frames.push(f),()=>pbn,{peek:()=>null,read:()=>difficulty});
  return {api,win,calls,frames,els,resolvePbn,resolveDifficulty};
 }
 (async()=>{
  for(const warm of [false,true]){
   const x=setup(warm),pending=x.api.openVisu(2);
   assert.equal(x.api.screenScrollPos['s-liste-donnes'],840);
   assert.equal(x.win.scrollY,0);
   assert.ok(!x.els.get('visu-content').innerHTML.includes('previous diagram'));
   x.resolvePbn([{Board:1},{Board:2}]);await pending;
   assert.deepEqual(x.calls,[0],'PBN rendering must not add another scroll');
   x.win.scrollY=125; x.resolveDifficulty({});await Promise.resolve();await Promise.resolve();
   assert.equal(x.win.scrollY,125,'async difficulty must not override user scrolling');
   x.api.goBack();x.frames.shift()();
   assert.equal(x.win.scrollY,840);
  }
  const x=setup(false),pending=x.api.openVisu(2);
  x.api.goBack();x.frames.shift()();x.resolvePbn([{Board:2}]);await pending;
  assert.equal(x.win.scrollY,840,'late PBN response must not scroll the list');
  console.log('Visualizer scroll: warm/cold opening, async update, early back and list restoration passed.');
 })().catch(e=>{console.error(e);process.exitCode=1;});
 assert.ok(html.includes('html:has(#s-visu.active){overflow-anchor:none;}'));
}

// iOS installed web app: protect the top status bar without moving Safari tabs,
// Android PWA or desktop. The fixed game and sticky editor need the same inset.
{
 const source=html.match(/<script id="mvt-ios-safe-area-init">([\s\S]*?)<\/script>/);
 assert.ok(source,'Missing standalone initialization');
 const init=new Function('navigator','document','window',source[1]);
 for(const [nav,displayMode,expected] of [[{standalone:true},false,['mvt-ios-standalone']],[{userAgent:'iPhone'},true,['mvt-apple-mobile','mvt-ios-standalone']],[{userAgent:'iPhone',standalone:false},false,['mvt-apple-mobile']],[{userAgent:'iPad'},false,['mvt-apple-mobile']],[{userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:5},false,['mvt-apple-mobile']],[{userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:0},false,[]],[{userAgent:'Android'},true,[]],[{},false,[]]]){
  const classes=[];init(nav,{documentElement:{classList:{add:x=>classes.push(x)}}},{matchMedia:()=>({matches:displayMode})});
  assert.deepEqual(classes,expected);
 }
 assert.ok(html.includes('html.mvt-ios-standalone{--mvt-safe-top:25px;}'),'Requested iOS minimum inset');
 assert.ok(html.includes('--mvt-safe-top:max(25px,env(safe-area-inset-top,0px))'));
 assert.ok(html.includes('html.mvt-ios-standalone body{padding-top:var(--mvt-safe-top);}'));
 assert.ok(html.includes('html.mvt-ios-standalone #s-jeu.active{top:var(--mvt-safe-top);}'));
 assert.ok(html.includes('html.mvt-ios-standalone #s-gen2 .par-topbar{top:var(--mvt-safe-top);}'));
 assert.ok(html.includes('html.mvt-ios-standalone::before{'));
 console.log('iOS standalone safe area: legacy fallback, mode isolation, fixed/sticky headers passed.');
}

// No decorative spacing; keep the complete status-bar inset.
assert.ok(html.includes('html.mvt-ios-standalone body>.wrap{padding-top:0;}'));
assert.ok(html.includes('html.mvt-ios-standalone #s-jeu.active{padding-top:0;}'));
assert.ok(html.includes('.wrap{max-width:480px;margin:0 auto;padding:1.5rem 1rem}'));
console.log('iOS decorative top spacing removed; minimum inset 25px, larger insets retained.');


// Update detection is driven by the actually installed/published shell, not
// by an unverified repository commit. Full real-browser transition tests in
// update-ready-browser.cjs; here exercise deduplication and forced refresh.
{
 const start=html.indexOf('// La référence de disponibilité est le shell publié');
 const end=html.indexOf('// Mise à jour explicite',start);
 assert.ok(start>=0&&end>start);
 const source=html.slice(start,end);
 let registrations=0,updates=0,banners=[];
 const scriptURL='https://capgui13.github.io/MVT/mvt-static-sw.js';
 const reg={scope:'https://capgui13.github.io/MVT/',active:{scriptURL},waiting:null,installing:null,addEventListener(){},async update(){updates++;}};
 const navigator={onLine:true,serviceWorker:{controller:{scriptURL},register:async()=>{registrations++;return reg;},addEventListener(){},getRegistration:async()=>reg}};
 const location={href:'https://capgui13.github.io/MVT/?other=1',protocol:'https:'};
 const document={getElementById:()=>null};
 const create=new Function('navigator','location','document','showUpdateBanner',source+'\nreturn {checkForUpdate};');
 (async()=>{
  const a=create(navigator,location,document,source=>banners.push(source));
  await Promise.all([a.checkForUpdate(),a.checkForUpdate()]);
  assert.equal(registrations,1);assert.equal(updates,0);assert.deepEqual(banners,[]);
  await a.checkForUpdate();assert.equal(registrations,1);assert.equal(updates,0);
  reg.waiting={scriptURL};await a.checkForUpdate(true);assert.equal(updates,1);assert(banners.every(source=>source==='worker')&&banners.length>0);
  const b=create(navigator,location,document,()=>{});await b.checkForUpdate();assert.equal(registrations,2,'Each new document checks regardless of persisted storage');
  console.log('Update check: verified waiting generation, fresh startup, deduplication and forced check passed.');
 })().catch(e=>{console.error(e);process.exitCode=1;});
 assert.ok(!source.includes('bridge_commit'));
 assert.ok(!html.includes('const CACHE_TTL=60*60*1000'));
 assert.ok(html.includes('void checkForUpdate();'));
}

// The visible build label matches the embedded version; reload is independent of the update API.
{
 const version=html.match(/<meta name="mvt-app-version" content="([^"]+)"\/>/)[1];
 const placeholders=[...html.matchAll(/class="mvt-loaded-version"/g)];assert.equal(placeholders.length,2);
 const labels=placeholders.map(()=>({children:[],replaceChildren(){this.children=[];},append(...nodes){this.children.push(...nodes);}}));
 const vStart=html.indexOf('function showLoadedAppVersion(){'),vEnd=html.indexOf('\nshowLoadedAppVersion();',vStart);
 assert.ok(vStart>=0&&vEnd>vStart);
 const show=new Function('document',html.slice(vStart,vEnd)+'\nreturn showLoadedAppVersion;')({
  querySelector:()=>({content:version}),querySelectorAll:()=>labels,createElement:()=>({style:{}})
 });
 show();for(const label of labels){assert.equal(label.title,label.children[0].textContent);assert.equal(label.children[0].textContent,'Version '+version.slice(0,10)+' · '+version.match(/-(r\d+)-/)[1]);assert.equal(label.children.length,1);}
 assert.equal(html.split('class="mvt-manual-refresh" hidden disabled onclick="if(hasValidGhToken())forceAppReload();"').length-1,2);
 const start=html.indexOf('function forceAppReload(){'),end=html.indexOf('// Diagnostic discret',start);
 let destination='';
 const reload=new Function('window','navigator','mvtUpdateAtRest','toast','mvtUpdateCover','mvtOwnController','let mvtUpdateFlight=null;'+html.slice(start,end)+'\nreturn forceAppReload;')({location:{href:'https://capgui13.github.io/MVT/?other=1',replace:v=>{destination=v;}}},{onLine:true},()=>true,()=>{},()=>()=>{},()=>false);
 (async()=>{await reload();assert.ok(new URL(destination).searchParams.has('mvt_refresh'));assert.equal(new URL(destination).searchParams.get('other'),'1');console.log('Visible version and reload engine verified; permanent controls require a valid token.');})().catch(e=>{console.error(e);process.exitCode=1;});
}

assert.ok(html.includes("if(to!=='s-visu'&&document.documentElement&&document.documentElement.classList.contains('mvt-ios-standalone'))window.scrollTo(0,0);"));
assert.ok(!html.includes("mvt-safe-area-info"));
console.log('iOS opening scroll reset preserved; obsolete display diagnostic removed.');


// Competition-only Interwoven import. Synthetic fixtures exercise validation;
// they are NOT a real tournament movement and must never be published as one.
{
 const start=html.indexOf('function interwovenAvailable('),end=html.indexOf('function readInterwovenFile(',start);
 const api=new Function(html.slice(start,end)+'\nreturn {interwovenAvailable,parseInterwovenPlan,interwoven22Available,interwoven22FromStart};')();
 const data={competition:true,1:{},2:{},3:{},4:{}};
 assert.equal(api.interwovenAvailable(24,data),true);
 assert.equal(api.interwovenAvailable(24,{competition:false}),false);
 assert.equal(api.interwovenAvailable(22,data),false);
 const withExtras={competition:true,...Object.fromEntries(Array.from({length:32},(_,i)=>[i+1,{}]))};
 assert.equal(api.interwoven22Available(withExtras),true);
 const missing={...withExtras};delete missing[22];
 assert.equal(api.interwoven22Available(missing),false);
 assert.equal(api.interwoven22Available({...withExtras,competition:false}),false);
 for(let t=1;t<=12;t++)for(const side of ['NS','EO']){
   const {itinerary}=api.interwoven22FromStart(t,side,withExtras);
   assert.equal(itinerary.length,11);
   assert.equal(itinerary[0].table,String(t));
   assert.equal(itinerary[0].side,side);
   assert.deepEqual([...new Set(itinerary.flatMap(p=>p.boards))].sort((a,b)=>a-b),Array.from({length:22},(_,i)=>i+1));
 }
 const p=api.parseInterwovenPlan('Tour;Table;Sens;Donnes\n1;A1;NS;1-2\n2;A2;EO;3-4',101,data);
 assert.deepEqual(p,[{round:1,table:'A1',side:'NS',opponent:null,boards:[1,2]},{round:2,table:'A2',side:'EO',opponent:null,boards:[3,4]}]);
 assert.throws(()=>api.parseInterwovenPlan('1;A1;NS;1-2\n2;A2;EO;2-3',101,data),/répétée/);
 assert.throws(()=>api.parseInterwovenPlan('1;A1;NS;1-2\n3;A2;EO;3-4',101,data),/incomplets/);
 assert.throws(()=>api.parseInterwovenPlan('1;A1;NS;1-2\n2;A2;EO;3-4',101,{...data,competition:false}),/compétition/);
 const grid=[];
 for(let r=1;r<=2;r++)for(let i=0;i<12;i++)grid.push([r,i+1,101+i,301+(i+r-1)%12,r===1?'1-2':'3-4'].join(';'));
 const full=api.parseInterwovenPlan(grid.join('\n'),301,data);
 assert.equal(full[0].table,'1');assert.equal(full[1].table,'12');
 assert.equal(full[1].opponent,112);assert.equal(full[1].side,'EO');
 assert.throws(()=>api.parseInterwovenPlan(grid.slice(0,-1).join('\n'),301,data),/exactement/);
 assert.throws(()=>api.parseInterwovenPlan(grid.join('\n'),999,data),/figurer/);
 assert.ok(html.slice(html.indexOf('function updateOptions(){'),html.indexOf('function renderPublicOption')).includes('interwovenAvailable(p,donnesData)'));
 assert.ok(!html.slice(html.indexOf('function updatePublicOptions(){'),html.indexOf('function selectMouvement')).includes('interwoven'));
 console.log('Interwoven: competition-only gating, exact section/personal plan, pair IDs, rounds and board validation passed.');
}

// MVT-S large text: preference is local and never applies to standard MVT.
{
 const start=html.indexOf('function readMvtSLargeText('),end=html.indexOf('function updateListeDonnesBtn(',start);
 let restricted=false,active=false;
 const storage=new Map(),control={hidden:true,attributes:{},setAttribute(k,v){this.attributes[k]=v;}};
 const doc={documentElement:{classList:{toggle(name,v){assert.equal(name,'mvt-s-large-text');active=v;}}},getElementById(){return control;}};
 const api=new Function('localStorage','document','isRestrictedGhToken',html.slice(start,end)+'\nreturn {syncMvtSLargeText,toggleMvtSLargeText};')({getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},doc,()=>restricted);
 api.syncMvtSLargeText();assert.equal(active,false);assert.equal(control.hidden,true);
 api.toggleMvtSLargeText();assert.equal(storage.size,0);
 restricted=true;api.syncMvtSLargeText();assert.equal(control.hidden,false);assert.equal(active,false);
 api.toggleMvtSLargeText();assert.equal(active,true);assert.equal(control.attributes['aria-pressed'],'true');
 restricted=false;api.syncMvtSLargeText();assert.equal(active,false);assert.equal(control.hidden,true);
 restricted=true;api.syncMvtSLargeText();assert.equal(active,true);
 api.toggleMvtSLargeText();assert.equal(active,false);
 assert.ok(!html.includes('id="mvt-s-note-dialog"'));
 console.log('MVT-S large-text toggle: scope, persistence and removal of magnifier passed.');
}

// French suit letters in free-text comments, without modifying the stored notes.
{
 const s=html.indexOf('function formatBridgeNoteHTML('),e=html.indexOf('function bridgeNoteRawAttribute(',s);
 const esc=(v)=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const format=new Function('escapeHtml',html.slice(s,e)+'\nreturn formatBridgeNoteHTML;')(esc);
 const visible=v=>format(v).replace(/<\/?span[^>]*>/g,'').replace(/\uFE0E/g,'');
 for(const [raw,expected] of [["duquer 1x à K, puis rejouer T","duquer 1x à ♦, puis rejouer ♣"],["Entamer K","Entamer ♦"],["Entamer P contre 3SA","Entamer ♠ contre 3SA"],["Annoncer SA, entame C file, impasser XT d'Ouest","Annoncer SA, entame ♥ file, impasser X♣ d'Ouest"],["Dire 1P, couper 1x à T","Dire 1♠, couper 1x à ♣"],["Répondre 1K et réveiller à 2T","Répondre 1♦ et réveiller à 2♣"],["P C K T / (T), K.","♠ ♥ ♦ ♣ / (♣), ♦."],["ART RAP DAT VAT ARC, contre, communication, couleur, Nord, 3SA, p","ART RAP DAT VAT ARC, contre, communication, couleur, Nord, 3SA, p"],["AP RDT 10K ♣♥","A♠ RD♣ 10♦ ♣♥"],["<b>T</b> & K","&lt;b&gt;♣&lt;/b&gt; &amp; ♦"]])assert.equal(visible(raw),expected,raw);
 assert.match(format('T K C P'),/mvt-note-suit-t.*mvt-note-suit-k.*mvt-note-suit-c.*mvt-note-suit-p/);
 assert.equal(format('♣').match(/mvt-note-suit-t/g).length,1);
 console.log('Free-text suit formatting: isolated letters, opening bids, XT, escaping and preserved words passed.');
}


// Import manual : la validation rapide et le parseur doivent partager la
// même interprétation. Donne fictive fixe, table calculée par endplay 0.5.12.
{
 const start=html.indexOf('function hasCompletePbnAnalysis('), end=html.indexOf('// Analyse manuelle locale',start);
 const ps=html.indexOf('function normalizeContract('), pe=html.indexOf('// ─── GitHub ─',ps);
 const check=new Function('const MAX_SESSION_BOARDS=40;'+html.slice(start,end)+html.slice(ps,pe)+'\nreturn {hasCompletePbnAnalysis,parsePBN};')();
 const hands=['J86.KJT.762.QJ54','T52.A65.JT983.AT','AQ943.8742.K.982','K7.Q93.AQ54.K763'];
 const rows=['N NT 3','N S 7','N H 5','N D 2','N C 4','E NT 9','E S 6','E H 7','E D 10','E C 8','S NT 3','S S 7','S H 5','S D 2','S C 3','W NT 9','W S 6','W H 7','W D 10','W C 9'].join('\n');
 const make=(deal,r=rows,boardTag='Board',tableTag='OptimumResultTable',par='EW 3N=')=>'['+boardTag+' "1"]\n[Deal "'+deal+'"]\n[ParContract "'+par+'"]\n['+tableTag+' "Declarer;Denomination;Result"]\n'+r;
 const canonical=make('N:'+hands.join(' '));
 assert.equal(check.hasCompletePbnAnalysis(canonical),true);
 const expected=check.parsePBN(canonical);
 assert.equal(expected.count,1);
 assert.equal(expected.data[1].eo,'3SA');
 assert.equal(expected.data[1].ns,'');
 const variants=[
    make('N:'+hands.join('\t')), make('N:'+hands.join('  ')),
    make('N:'+hands.join(' '),rows.toLowerCase()),make('N:'+hands.join(' '),rows+'\nN NT 3'),
    make('N:'+hands.join(' '),rows,'board'),make('N:'+hands.join(' '),rows,'Board','optimumresulttable'),
    make('E:'+hands.slice(1).concat(hands.slice(0,1)).join(' ')),make('N:'+hands.join(' '),rows.replaceAll(' NT ',' N ')),
    make('N:'+hands.join(' '),rows.replace('N NT 3','N NT 3\n\n{Commentaire : [Board "99"]}\n')),
    make('N:'+hands.join(' '),rows,'Board','OptimumResultTable','ew   3n='),
 ];
 for(const p of variants){assert.equal(check.hasCompletePbnAnalysis(p),true,p);assert.deepEqual(check.parsePBN(p),expected);}
 const malformed=[
    make('N:'+hands.join(' '),rows+'\nN NT 13'),make('N:'+hands.join(' '),rows,'Board','OptimumResultTable','not-a-contract'),
    make('N:'+hands.join(' '),rows,'Board','OptimumResultTable','NS 7S='),canonical.replace('W C 9',''),
    canonical+'\n'+canonical,canonical.replace('J86.KJT','J86.KKT'),canonical.replace('N NT 3','N NT 14'),
 ];
 for(const p of malformed){assert.equal(check.hasCompletePbnAnalysis(p),false);assert.throws(()=>check.parsePBN(p));}
 console.log('PBN analysed: 10 equivalent formats, 7 malformed/contradictory inputs passed.');
}
