'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync('automation/gmail-apps-script.gs','utf8');
const html=fs.readFileSync('index.html','utf8');
const files=new Map(),props=new Map(),downloads=[],queries=[];
const now=Date.parse('2026-12-03T11:00:00Z');
class Clock extends Date{static now(){return now;}}
const b64=x=>Buffer.from(x).toString('base64');
const ctx=vm.createContext({Date:Clock,console:{log(){},warn(){}},Utilities:{
  base64Decode:s=>Buffer.from(s,'base64'),base64Encode:b64,
  newBlob:v=>({getBytes:()=>Buffer.from(v),getDataAsString:()=>Buffer.from(v).toString('utf8')})
},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
Gmail:{Users:{getProfile:()=>({emailAddress:'ffbwatch13@gmail.com'}),Messages:{list:(user,args)=>{queries.push(args.q);return {messages:[{id:'m1'}]};}}}}});
vm.runInContext(script,ctx);
const put=(path,data,ref='main')=>files.set(ref+'/'+path,{sha:'1',content:b64(JSON.stringify(data))});
const read=(path,ref='main')=>JSON.parse(Buffer.from(files.get(ref+'/'+path).content,'base64'));
ctx.github=(p,m,b,ref='main')=>{
  if(m==='put'){
    const key=b.branch+'/'+p,old=files.get(key);
    assert.equal(b.sha,old?.sha);
    const item={sha:String(Number(old?.sha||0)+1),content:b.content};
    files.set(key,item);return {content:{sha:item.sha}};
  }
  return files.get(ref+'/'+p)||null;
};
ctx.gmailJson=path=>{
  if(path.includes('format=full'))return {internalDate:String(now-1000),payload:{parts:[
    {filename:'RDF20261209#1.dup',body:{size:3,attachmentId:'dated'}},
    {filename:'FCSMP2S1.dup',body:{size:3,attachmentId:'comp'}},
    {filename:'OTHER.DLM',body:{size:3,attachmentId:'dlm'}},
    {filename:'ignored.txt',body:{size:3,attachmentId:'txt'}}
  ]}};
  downloads.push(path);
  return {data:'YWJj'};
};
const config={enabled:true,email:'ffbwatch13@gmail.com',activatedAt:'2026-12-03T10:00:00Z',compsOnly:true};
put('gmail-import/config.json',config);
for(const [name,expected] of [['RDF20261209#1.dup',true],['RDF20260602A.DUP',true],['2024-02-29.pbn',true],['20260230.dup',false],['FCSMP2S1.dup',false],['1202612093.pbn',false]])assert.equal(ctx.hasSessionDate(name),expected,name);
ctx.pollMvt();
const message=read('gmail-import/inbox/m1.json');
assert.deepEqual(message.files,[{name:'RDF20261209#1.dup',filtered:true},{name:'FCSMP2S1.dup',data:'YWJj'},{name:'OTHER.DLM',data:'YWJj'}]);
assert.ok(queries[0].includes('filename:dlm'));assert.ok(!queries[0].includes('subject:'));
assert.deepEqual(downloads,['messages/m1/attachments/comp','messages/m1/attachments/dlm']);
let report=read('gmail-import/monitor.json','gmail-monitor');
assert.equal(report.status,'ok');assert.equal(report.queued,2);assert.equal(report.filtered,1);
assert.equal(report.recent.length,3);
assert.equal(files.has('main/gmail-import/monitor.json'),false);
ctx.pollMvt();
report=read('gmail-import/monitor.json','gmail-monitor');
assert.equal(report.queued,0);assert.equal(report.recent.length,3);
const start=html.indexOf('function gmailMonitorRows('),end=html.indexOf('function gmailMonitorTime(',start);
vm.runInContext(html.slice(start,end),ctx);
const rows=ctx.gmailMonitorRows({entries:{'m1:1':{status:'published',name:'FCSMP2S1.dup',notification:{kind:'published',count:30}}}},report,{MVTREFm1A1OK:{status:'sent'}});
assert.equal(rows.find(r=>r.key==='m1:0').status,'filtered');
assert.equal(rows.find(r=>r.key==='m1:1').confirmation,'sent');
assert.equal(rows.find(r=>r.key==='m1:1').count,30);
assert.ok(html.includes('🗂 Importer</button>'));
console.log('Gmail monitor and comps-only tests passed.');

const timerStart=html.indexOf('function gmailMonitorTime(');
const timerEnd=html.indexOf('async function gmailOptional(',timerStart);
let tick=1000000;
const times={textContent:''};
const timerContext=vm.createContext({
  Date:{now:()=>tick},
  document:{getElementById:()=>times},
  gmailMonitorActive:()=>true,
  gmailNextCheck:null,gmailCountdownEnabled:false
});
vm.runInContext(html.slice(timerStart,timerEnd),timerContext);
timerContext.setGmailCountdown(true,{startedAt:tick,checkedAt:tick+2000});
assert.equal(times.textContent,'05:00');
tick+=1001;
timerContext.renderGmailCountdown();
assert.equal(times.textContent,'04:59');
tick+=300000;
timerContext.renderGmailCountdown();
assert.equal(times.textContent,'00:00');
timerContext.setGmailCountdown(true,{startedAt:1000000,checkedAt:1002000});
assert.equal(times.textContent,'00:00','No false reset on unchanged report');
timerContext.setGmailCountdown(true,{startedAt:tick-2500});
assert.equal(times.textContent,'04:58','Recalibrate on actual new check');
timerContext.setGmailCountdown(true,{startedAt:tick,nextCheckAt:tick+10000});
assert.equal(times.textContent,'00:10','Manual check retains the automatic cycle');
timerContext.setGmailCountdown(true,{startedAt:tick,nextCheckAt:null});
assert.equal(times.textContent,'—','Do not invent an automatic schedule');
timerContext.setGmailCountdown(false,null);
assert.equal(times.textContent,'');
console.log('Countdown tests passed: actual start, local tick, zero hold, real reset and disabled state.');

const statusNow=Date.parse('2026-12-03T11:10:00Z');
const statusConfig={enabled:true,activatedAt:'2026-12-03T10:00:00Z'};
const healthy={status:'ok',checkedAt:statusNow};
const queued={key:'x:0',status:'queued',received:statusNow-30000};
const failed={...queued,status:'failed'};
const published={...queued,status:'published'};
const error={failedAt:statusNow-1000,keys:['x:0']};
const statusFor=(rows,err=null,mon=healthy,cfg=statusConfig)=>Array.from(ctx.gmailImportStatus(cfg,mon,rows,err,statusNow));
assert.deepEqual(statusFor([]),['En attente','#4ade80']);
assert.deepEqual(statusFor([queued]),['En traitement','#fbbf24']);
assert.deepEqual(statusFor([failed]),['Erreur d’import','#f87171']);
assert.deepEqual(statusFor([queued],error),['Erreur GitHub','#f87171']);
assert.deepEqual(statusFor([published],error),['En attente','#4ade80']);
assert.deepEqual(statusFor([{...failed,received:Date.parse('2026-12-03T09:00:00Z')}],error),['En attente','#4ade80']);
assert.deepEqual(statusFor([queued],{...error,keys:['other:0']}),['En traitement','#fbbf24']);
assert.deepEqual(statusFor([{...queued,received:statusNow-26*60000}]),['Traitement en retard','#f87171']);
assert.deepEqual(statusFor([] ,null,{...healthy,notificationError:true}),['Erreur de confirmation','#f87171']);
assert.deepEqual(statusFor([],null,{...healthy,status:'error'}),['Erreur Gmail','#f87171']);
assert.deepEqual(statusFor([],null,{...healthy,triggerWarning:true}),['Déclencheur indisponible','#f87171']);
assert.deepEqual(statusFor([],null,{...healthy,checkedAt:statusNow-13*60000}),['Vérification en retard','#f87171']);
assert.deepEqual(statusFor([failed],error,healthy,{...statusConfig,enabled:false}),['Désactivé','var(--text2)']);
console.log('Import error status tests passed.');

const homeStart=html.indexOf('id="tournoi-token-section"');
const homeStatus=html.indexOf('id="gmail-import-status"',homeStart);
const homeTimes=html.indexOf('id="gmail-import-times"',homeStart);
const importButton=html.indexOf('onclick="openGen2Fresh();"',homeStart);
assert.ok(homeStart<homeStatus&&homeStatus<homeTimes&&homeTimes<importButton);
const settingsStart=html.indexOf('id="gmail-import-panel"');
const settingsEnd=html.indexOf('id="delete-list"',settingsStart);
assert.ok(!html.includes('gmail-import-comps'));
assert.ok(html.slice(settingsStart,settingsEnd).includes('id="gmail-import-rule"'));
assert.ok(html.slice(settingsStart,settingsEnd).includes('16 donnes minimum'));
assert.ok(!html.slice(settingsStart,settingsEnd).includes('id="gmail-import-status"'));
let screen='s-public',authorized=false,refreshes=0,renders=0,observerCallback,visibilityCallback;
let nextTimer=0;
const timers=new Map();
const observed=[];
const countdownNode={textContent:'initial'};
const doc={
 hidden:false,
 getElementById:id=>id==='gmail-import-times'?countdownNode:{id,classList:{contains:c=>c==='active'&&screen===id}},
 addEventListener:(event,fn)=>{if(event==='visibilitychange')visibilityCallback=fn;}
};
const lifecycle=vm.createContext({
 window:{},document:doc,hasValidGhToken:()=>authorized,hasAdminGhToken:()=>authorized,
 gmailMonitorTimer:null,gmailCountdownTimer:null,gmailMonitorEpoch:0,gmailNextCheck:null,gmailCountdownEnabled:false,
 setInterval:(fn,delay)=>{timers.set(++nextTimer,{fn,delay});return nextTimer;},clearInterval:id=>timers.delete(id),
 refreshGmailImport:()=>{refreshes++;},renderGmailCountdown:()=>{renders++;},renderGmailDiagnostic(){},closeGmailDiagnostic(){},setGmailDiagnostic(){},
 MutationObserver:class{constructor(fn){observerCallback=fn;}observe(node,opts){observed.push(node.id);}}
});
vm.runInContext(html.slice(html.indexOf('function gmailMonitorOnScreen('),html.indexOf('function gmailMonitorRows(')),lifecycle);
vm.runInContext(html.slice(html.indexOf('function pauseGmailMonitor('),html.indexOf('async function refreshGmailImport(')),lifecycle);
assert.deepEqual(observed,['s-tournoi','s-delete']);
assert.equal(timers.size,0,'public has no polling');
authorized=true;screen='s-tournoi';observerCallback();
assert.equal(refreshes,1);assert.deepEqual([...timers.values()].map(t=>t.delay).sort((a,b)=>a-b),[1000,60000]);
screen='s-delete';observerCallback();assert.equal(timers.size,2,'shared timers for home and settings');
screen='s-tournoi';observerCallback();assert.equal(timers.size,2);
doc.hidden=true;visibilityCallback();assert.equal(timers.size,0,'no background timers');assert.equal(refreshes,1);
doc.hidden=false;visibilityCallback();assert.equal(refreshes,2);assert.equal(timers.size,2,'exactly one pair of timers resumes');
screen='s-jeu';observerCallback();assert.equal(timers.size,0,'no polling while arbitrating');assert.equal(countdownNode.textContent,'');
screen='s-tournoi';observerCallback();assert.equal(refreshes,3);assert.equal(timers.size,2);
authorized=false;observerCallback();assert.equal(timers.size,0);
console.log('Home header and monitor lifecycle tests passed.');

const diagFor=(rows,err=null,mon=healthy,cfg=statusConfig)=>ctx.gmailDiagnosticData(cfg,mon,rows,err,statusNow);
let diagnostic=diagFor([{...failed,name:'TEST.DLM',errorDetail:'Checksum de donne DLM invalide'}]);
assert.equal(diagnostic.retryable,true);
assert.ok(diagnostic.message.includes('TEST.DLM — Checksum de donne DLM invalide'));
assert.equal(diagFor([published],error).retryable,false);
diagnostic=diagFor([{...queued,name:'TEST.PBN'}],{...error,stage:'publication',runId:'123'});
assert.equal(diagnostic.retryable,true);assert.ok(diagnostic.message.includes('Publication sur GitHub'));
assert.ok(diagnostic.message.includes('123'));
assert.equal(diagFor([] ,null,{...healthy,status:'error'}).retryable,false);
assert.equal(diagFor([failed],null,healthy,{...statusConfig,enabled:false}).retryable,false);
assert.ok(html.includes('onclick="openGmailDiagnostic()"'));
assert.ok(html.includes('onclick="retryGmailImports()"'));
assert.ok(html.includes("ghUpload('gmail-import/retry.json'"));
console.log('Diagnostic tests passed: failed file details, workflow stage, resolution and restricted retry.');

let created=0,deleted=0,order=[];
const previousTrigger={getHandlerFunction:()=> 'pollMvt'};
const unrelated={getHandlerFunction:()=> 'unrelated'};
let installed=[previousTrigger,unrelated];
ctx.ScriptApp={
  getProjectTriggers:()=>installed.slice(),
  newTrigger:name=>{assert.equal(name,'pollMvt');return {timeBased:()=>({everyMinutes:n=>{assert.equal(n,5);return {create:()=>{created++;order.push('create');installed.push({getHandlerFunction:()=> 'pollMvt'});}};}})};},
  deleteTrigger:t=>{assert.notEqual(t,unrelated);deleted++;order.push('delete');installed=installed.filter(x=>x!==t);}
};
props.set('MVT_LAST_CHECK_START',String(now-2000));
props.set('MVT_NEXT_AUTO_CHECK',String(now+123000));
assert.equal(ctx.pollMvt(now-1000),'checked');
assert.deepEqual(order,[],'Manual check leaves the automatic trigger untouched');
assert.equal(read('gmail-import/monitor.json','gmail-monitor').nextCheckAt,now+123000);
assert.equal(ctx.pollMvt(now-1000),'already-checked','Repeated request does not restart trigger');
assert.equal(created,0);assert.equal(deleted,0);
assert.equal(read('gmail-import/monitor.json','gmail-monitor').manualCheckReady,true);
installed=[unrelated];
props.set('MVT_LAST_CHECK_START',String(now-2000));
assert.equal(ctx.pollMvt(now-1000),'checked','Repair missing trigger while checking');
assert.equal(created,1);assert.equal(deleted,0);
assert.equal(read('gmail-import/monitor.json','gmail-monitor').nextCheckAt,now+300000);
ctx.resetMvtTrigger();
assert.deepEqual(order,['create','create','delete'],'Explicit installation creates before replacing');
assert.equal(installed.length,2);
ctx.ScriptApp.newTrigger=()=>{throw new Error('Scheduling failed');};
assert.throws(()=>ctx.resetMvtTrigger(),/Scheduling failed/);
assert.equal(deleted,1,'Failed creation preserves old trigger');
installed=[unrelated];
props.set('MVT_LAST_CHECK_START',String(now-2000));
assert.equal(ctx.pollMvt(now-1000),'checked','Broken scheduling does not block Gmail');
assert.equal(read('gmail-import/monitor.json','gmail-monitor').triggerWarning,true);
const checkStart=html.indexOf('function gmailCheckState('),checkEnd=html.indexOf('function renderGmailCheck(',checkStart);
vm.runInContext(html.slice(checkStart,checkEnd),ctx);
const checkState=(enabled,monitor,pending,t)=>JSON.parse(JSON.stringify(ctx.gmailCheckState(enabled,monitor,pending,t)));
assert.equal(checkState(true,{manualCheckReady:true,startedAt:100},200,300).pending,true);
assert.equal(checkState(true,{manualCheckReady:true,startedAt:200},200,300).completed,true);
assert.equal(checkState(true,{manualCheckReady:true,startedAt:100},200,120201).expired,true);
assert.equal(checkState(false,{manualCheckReady:true},null,300).ready,false);
assert.equal(checkState(true,{},null,300).ready,false);
assert.ok(homeTimes<html.indexOf('id="gmail-import-check"',homeTimes)&&html.indexOf('id="gmail-import-check"',homeTimes)<importButton);
assert.ok(html.includes("ghUpload('gmail-import/check.json'"));
console.log('Manual check tests passed: stable scheduling, missing trigger repair, replay prevention, trigger safety, confirmed timer and restricted UI.');

const feedbackStart=html.indexOf('function gmailCheckRefreshTick('),feedbackEnd=html.indexOf('function gmailCheckState(',feedbackStart);
let requests=0,active=true;
const feedbackNode={textContent:'En attente',style:{}};
const feedbackContext=vm.createContext({Date:{now:()=>10000},gmailCheckPending:1000,gmailCheckPollAt:0,gmailMonitorActive:()=>active,gmailMonitorBusy:false,gmailSettingsBusy:false,refreshGmailImport:()=>requests++,document:{getElementById:()=>feedbackNode}});
vm.runInContext(html.slice(feedbackStart,feedbackEnd),feedbackContext);
feedbackContext.showGmailCheckPending();
assert.equal(feedbackNode.textContent,'Vérification…');
assert.equal(feedbackNode.style.whiteSpace,'nowrap');
feedbackContext.gmailCheckRefreshTick(10000);assert.equal(requests,1);
feedbackContext.gmailCheckRefreshTick(12000);assert.equal(requests,1);
feedbackContext.gmailCheckRefreshTick(13000);assert.equal(requests,2);
active=false;feedbackContext.gmailCheckRefreshTick(16000);assert.equal(requests,2);
active=true;feedbackContext.gmailCheckPending=null;feedbackContext.gmailCheckRefreshTick(19000);assert.equal(requests,2);
assert.ok(html.includes('@media(max-width:420px)'));
assert.ok(html.includes("['En attente','En traitement','Vérification…'].includes(status.textContent)?'nowrap':'normal'"));
console.log('Manual feedback tests passed: immediate feedback, 3-second polling only while pending and visible, single-line normal statuses.');
