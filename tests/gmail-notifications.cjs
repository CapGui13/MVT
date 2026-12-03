'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync('automation/gmail-apps-script.gs','utf8');
const files=new Map(),sent=new Map();let sends=0,now=2000000;
const config={email:'ffbwatch13@gmail.com'};
const b64=x=>Buffer.from(x).toString('base64');
const ctx=vm.createContext({console:{log(){}},Date:{now:()=>now},Utilities:{
  base64Decode:s=>Buffer.from(s,'base64'),base64Encode:b64,
  newBlob:v=>({getBytes:()=>Buffer.from(v),getDataAsString:()=>Buffer.from(v).toString('utf8')})
},Gmail:{Users:{Messages:{list:(_,q)=>({messages:sent.has(q.q.match(/MVTREF\w+/)[0])?[{id:sent.get(q.q.match(/MVTREF\w+/)[0])}]:[]})}}}});
vm.runInContext(script,ctx);
ctx.github=(p,m,b)=>{
  if(m==='put'){
    const old=files.get(p);
    assert.equal(b.sha,old?.sha);
    const item={sha:String(Number(old?.sha||0)+1),content:b.content};
    files.set(p,item);return {content:{sha:item.sha}};
  }
  return files.get(p)||null;
};
ctx.sendNotice=(email,msg)=>{
  assert.equal(email,config.email);
  assert.ok(!msg.subject.includes('MVTREF')&&!msg.subject.startsWith('MVT - '));
  assert.ok(!msg.body.includes('https://capgui13.github.io/MVT/'));
  const marker=msg.body.match(/MVTREF\w+/)[0];
  assert.equal(msg.subject, marker.endsWith('OK')?'Import réussi - A.dup':'Import en échec - B.pbn');
  const id='id'+(++sends);
  sent.set(marker,id);return id;
};
const put=(p,data)=>files.set(p,{sha:'1',content:b64(typeof data==='string'?data:JSON.stringify(data))});
const state={entries:{
  'a1:0':{status:'published',base:'donnes2026-01-01',notification:{kind:'published',name:'A.dup',count:1,date:'2026-01-01'}},
  'a2:0':{status:'duplicate',of:'a1:0'},
  'b1:0':{status:'failed',notification:{kind:'failed',name:'B.pbn',notBefore:3000000}},
  'c1:0':{status:'published',base:'donnes-old'}
}};
put('gmail-import/state.json',state);
put('donnes2026-01-01.json',{'1':{},date:'2026-01-01'});
ctx.notifyMvt(config);assert.equal(sends,0,'No success without PBN, no alert before window');
put('donnes2026-01-01.pbn','[Board "1"]\n[ParContract "NS 1N="]\n');
ctx.notifyMvt(config);assert.equal(sends,1);
ctx.notifyMvt(config);assert.equal(sends,1,'No repeated notice');
files.delete('gmail-import/notifications.json');
ctx.notifyMvt(config);assert.equal(sends,1,'Recover previous send from Sent mailbox');
now=3000000;
ctx.notifyMvt(config);assert.equal(sends,2,'One failure alert');
ctx.notifyMvt(config);assert.equal(sends,2);
assert.equal(Object.keys(JSON.parse(Buffer.from(files.get('gmail-import/notifications.json').content,'base64'))).length,2);
console.log('Notification tests passed: verified pair, delay, deduplication, historical records ignored, recovery.');

const crypto=require('node:crypto');
const secret='test-secret-not-a-real-credential-123456789';
now=1796302000000;
let locked=false,releaseCount=0,notifyCount=0;
ctx.Utilities.computeHmacSha256Signature=(value,key)=>Array.from(crypto.createHmac('sha256',key).update(value).digest());
ctx.Utilities.Charset={UTF_8:'UTF-8'};
ctx.PropertiesService={getScriptProperties:()=>({getProperty:key=>key==='MVT_WEBHOOK_SECRET'?secret:null})};
ctx.ContentService={MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})};
ctx.LockService={getScriptLock:()=>({tryLock:()=>!locked,releaseLock:()=>{releaseCount++;}})};
ctx.Gmail.Users.getProfile=()=>({emailAddress:config.email});
put('gmail-import/config.json',{...config,enabled:true});
const oldNotify=ctx.notifyMvt;
ctx.notifyMvt=c=>{notifyCount++;oldNotify(c);};
const request={action:'notify',timestamp:String(now),runId:'123'};
request.signature=crypto.createHmac('sha256',secret).update('mvt-notify-v1\n'+request.timestamp+'\n'+request.runId).digest('hex');
const post=r=>ctx.doPost({postData:{contents:JSON.stringify(r)}});
assert.equal(post({...request,signature:'0'.repeat(64)}).status,'unauthorized');
assert.equal(post({...request,runId:'124'}).status,'unauthorized');
assert.equal(post({...request,timestamp:String(now-360001)}).status,'unauthorized');
assert.equal(notifyCount,0);
locked=true;assert.equal(post(request).status,'busy');locked=false;
assert.equal(post(request).ok,true);assert.equal(notifyCount,1);assert.equal(sends,2);
assert.equal(post(request).ok,true);assert.equal(sends,2,'Replay cannot duplicate notifications');
put('gmail-import/config.json',{...config,enabled:false});
assert.equal(post(request).status,'disabled');assert.equal(notifyCount,2);
assert.equal(releaseCount,3);
console.log('Signed webhook tests passed: HMAC, expiry, locking, replay, disabled import.');

let manualCalls=[];
ctx.pollMvt=t=>{manualCalls.push(t);return 'checked';};
const check={action:'check',timestamp:String(now),runId:'124',requestedAt:String(now-1000)};
check.signature=crypto.createHmac('sha256',secret).update('mvt-check-v1\n'+check.timestamp+'\n'+check.runId+'\n'+check.requestedAt).digest('hex');
assert.equal(post({...request,action:'check',requestedAt:check.requestedAt}).status,'unauthorized');
assert.equal(post({...check,requestedAt:String(now-2000)}).status,'unauthorized');
assert.equal(post(check).ok,true);assert.deepEqual(manualCalls,[now-1000]);
console.log('Manual webhook tests passed: signed action separation and timestamp binding.');
