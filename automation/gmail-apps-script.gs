// Installer dans Google Apps Script depuis le compte Gmail dédié.
// Activer le service avancé Gmail API ; enregistrer MVT_GITHUB_TOKEN dans les propriétés du script.
const REPO='CapGui13/MVT-Private';
const API='https://api.github.com/repos/'+REPO+'/contents/';
const WINDOW_MS=15*60*1000;
const CHECK_INTERVAL_MS=5*60*1000;
function github(path, method, body, ref){
  const token=PropertiesService.getScriptProperties().getProperty('MVT_GITHUB_TOKEN');
  if(!token) throw new Error('Propriété MVT_GITHUB_TOKEN manquante');
  const response=UrlFetchApp.fetch(API+path.split('/').map(encodeURIComponent).join('/')+(ref?'?ref='+encodeURIComponent(ref):''), {
    method:method||'get', headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},
    contentType:'application/json', payload:body?JSON.stringify(body):undefined, muteHttpExceptions:true
  });
  const status=response.getResponseCode();
  if(status===404 && (!method || method==='get'))return null;
  if(status<200||status>=300)throw new Error('GitHub HTTP '+status+' ('+path.split('/')[0]+')');
  return JSON.parse(response.getContentText());
}
function privateJson(path){
  const value=github(path);
  return value?JSON.parse(Utilities.newBlob(Utilities.base64Decode(value.content.replace(/\s/g,''))).getDataAsString('UTF-8')):null;
}
// Utiliser le JSON REST directement pour les champs binaires (format Base64URL).
function gmailJson(path){
  const response=UrlFetchApp.fetch('https://gmail.googleapis.com/gmail/v1/users/me/'+path,{
    method:'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken(),Accept:'application/json'},muteHttpExceptions:true
  });
  const status=response.getResponseCode();
  if(status!==200)throw new Error('Gmail HTTP '+status+' (lecture)');
  return JSON.parse(response.getContentText());
}
function listParts(part, out){
  if(!part)return;
  if(part.filename && /\.(dup|pbn|dlm)$/i.test(part.filename))out.push(part);
  (part.parts||[]).forEach(p=>listParts(p,out));
}
// Une notification n'est produite qu'après le commit du registre de publication.
// Les accusés sont privés et indépendants de la file d'import.
function noticeMarker(key,kind){
  if(!/^[a-zA-Z0-9]+:\d+$/.test(key)||!['published','failed'].includes(kind))throw new Error('Identifiant de notification invalide');
  return 'MVTREF'+key.replace(':','A')+(kind==='published'?'OK':'KO');
}
function noticeMessage(record,marker){
  const n=record.notification;
  const name=String(n.name).replace(/[\r\n]/g,' ');
  if(n.kind==='published'){
    if(typeof record.base!=='string'||!record.base.startsWith('donnes')||/[\/\\\x00]/.test(record.base))throw new Error('Nom de publication invalide');
    const data=privateJson(record.base+'.json');
    const pbn=github(record.base+'.pbn');
    if(!data||!pbn||!pbn.content)return null;
    const source=Utilities.newBlob(Utilities.base64Decode(pbn.content.replace(/\s/g,''))).getDataAsString('UTF-8');
    const count=Object.keys(data).filter(k=>/^\d+$/.test(k)).length;
    const boards=(source.match(/^\[Board "\d+"\]/gm)||[]).length;
    const pars=(source.match(/^\[ParContract "/gm)||[]).length;
    if(count!==n.count||boards!==count||pars!==count)return null;
    return {subject:'Import réussi - '+name,body:[
      'Le fichier a été importé avec succès.',
      'Fichier reçu : '+name,
      'Séance : '+(n.date||name.replace(/\.(dup|pbn|dlm)$/i,'')),
      'Donnes importées : '+count,
      'PAR calculés : '+pars,
      'Publication PBN et JSON : réussie',
      '', 'Référence : '+marker
    ].join('\n')};
  }
  return {subject:'Import en échec - '+name,body:[
    'Le fichier n’a pas pu être publié à ce stade.',
    'Fichier reçu : '+name,
    'Le traitement automatique pourra être retenté. Une confirmation sera envoyée si la publication réussit.',
    '', 'Référence : '+marker
  ].join('\n')};
}
function sendNotice(email,message){
  // Utiliser Gmail API pour que le message figure dans les éléments envoyés.
  const subjectText=message.subject;
  // RFC 2047 : mots encodés courts, sans couper les caractères Unicode.
  const chunks=[];let chunk='';
  for(const ch of subjectText){
    if(Utilities.newBlob(chunk+ch).getBytes().length>36){chunks.push(chunk);chunk='';}
    chunk+=ch;
  }
  if(chunk)chunks.push(chunk);
  const encodedSubject=chunks.map(s=>'=?UTF-8?B?'+Utilities.base64Encode(Utilities.newBlob(s).getBytes())+'?=').join('\r\n ');
  const body=Utilities.base64Encode(Utilities.newBlob(message.body).getBytes());
  const mime=['To: '+email,'Subject: '+encodedSubject,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',body.match(/.{1,76}/g).join('\r\n')].join('\r\n');
  const raw=Utilities.base64EncodeWebSafe(Utilities.newBlob(mime).getBytes()).replace(/=+$/,'');
  const response=UrlFetchApp.fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
    method:'post',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},contentType:'application/json',
    payload:JSON.stringify({raw}),muteHttpExceptions:true
  });
  const status=response.getResponseCode();
  if(status!==200)throw new Error('Gmail HTTP '+status+' (envoi)');
  return JSON.parse(response.getContentText()).id;
}
function notifyMvt(config){
  const state=privateJson('gmail-import/state.json');
  if(!state)return;
  const path='gmail-import/notifications.json';
  let remote=github(path);
  const receipts=remote?JSON.parse(Utilities.newBlob(Utilities.base64Decode(remote.content.replace(/\s/g,''))).getDataAsString('UTF-8')):{};
  for(const [key,record] of Object.entries(state.entries||{})){
    const n=record.notification;
    if(!n||record.status!==n.kind||Date.now()<(n.notBefore||0))continue;
    const marker=noticeMarker(key,n.kind);
    if(receipts[marker]?.status==='sent')continue;
    const message=noticeMessage(record,marker);
    if(!message)continue;
    // Si l'envoi précédent a réussi mais que l'accusé GitHub a échoué,
    // retrouver le message envoyé. Attendre 15 min avant un nouvel essai ambigu.
    const sent=Gmail.Users.Messages.list('me',{q:'in:sent "'+marker+'"',maxResults:1});
    let id=sent.messages?.[0]?.id;
    const pending=receipts[marker];
    if(!id&&pending?.status==='pending'&&Date.now()-pending.at<15*60*1000)continue;
    function saveReceipt(value){
      receipts[marker]=value;
      const payload={message:'MVT : suivi des notifications',branch:'main',content:Utilities.base64Encode(Utilities.newBlob(JSON.stringify(receipts)).getBytes())};
      if(remote)payload.sha=remote.sha;
      const written=github(path,'put',payload);
      remote=written.content;
    }
    if(!id){
      saveReceipt({status:'pending',at:Date.now()});
      id=sendNotice(config.email,message);
      if(!id)throw new Error('Confirmation Gmail absente');
    }
    saveReceipt({status:'sent',id,at:Date.now()});
    console.log('Notification MVT envoyée : '+n.kind);
  }
}
// Même reconnaissance de date que sessionIdentity dans MVT.
function hasSessionDate(name){
  const stem=String(name).replace(/\.(pbn|dup|dlm|json)$/i,'');
  for(const m of stem.matchAll(/(?<!\d)(\d{4})[-_]?(\d{2})[-_]?(\d{2})(?!\d)/g)){
    const dt=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
    if(+m[1]>=1900&&+m[1]<=2199&&dt.getUTCFullYear()===+m[1]&&dt.getUTCMonth()===+m[2]-1&&dt.getUTCDate()===+m[3])return true;
  }
  return false;
}
// Un seul petit commit par vérification, sur une branche dédiée : pas de workflow
// ni de conflit avec les publications sur main.
function writeMonitor(report){
  const path='gmail-import/monitor.json',branch='gmail-monitor';
  const remote=github(path,'get',undefined,branch);
  const old=remote?JSON.parse(Utilities.newBlob(Utilities.base64Decode(remote.content.replace(/\s/g,''))).getDataAsString('UTF-8')):{};
  const items=new Map((old.recent||[]).map(e=>[e.key,e]));
  for(const e of report.recent)items.set(e.key,e);
  const value={...report,recent:[...items.values()].sort((a,b)=>b.received-a.received).slice(0,30)};
  if(report.status==='ok')value.lastSuccessAt=report.checkedAt;
  else if(old.lastSuccessAt)value.lastSuccessAt=old.lastSuccessAt;
  const payload={message:'MVT : état de la vérification Gmail',branch,content:Utilities.base64Encode(Utilities.newBlob(JSON.stringify(value)).getBytes())};
  if(remote)payload.sha=remote.sha;
  github(path,'put',payload);
}
function pollMvt(event){
  // Installable triggers pass an event object; only the authenticated webhook passes a manual request.
  const manual=typeof event==='number'?event:null;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(manual===null?1000:20000))return 'busy';
  let report=null;
  try{
    const config=privateJson('gmail-import/config.json');
    if(!config || config.enabled!==true)return 'disabled';
    const props=PropertiesService.getScriptProperties();
    if(manual!==null&&Number(props.getProperty('MVT_LAST_CHECK_START')||0)>=manual)return 'already-checked';
    report={startedAt:Date.now(),status:'ok',recent:[],queued:0,filtered:0,detected:0,manualCheckReady:true};
    const profile=Gmail.Users.getProfile('me');
    if(profile.emailAddress.toLowerCase()!==config.email.toLowerCase())throw new Error('Compte Gmail incorrect');
    // Un contrôle manuel n'est pas un nouveau cycle de planification.
    // Ne jamais supprimer le déclencheur périodique sain par un clic sur Check.
    if(manual!==null){
      try{ensureMvtTrigger();}catch(e){
        // Une panne de la planification ne doit pas empêcher la lecture Gmail.
        report.triggerWarning=true;
        console.warn('Planification MVT indisponible : '+e.message);
      }
    }else{
      props.setProperty('MVT_NEXT_AUTO_CHECK',String(report.startedAt+CHECK_INTERVAL_MS));
    }
    const nextAuto=Number(props.getProperty('MVT_NEXT_AUTO_CHECK')||0);
    report.nextCheckAt=Number.isFinite(nextAuto)&&nextAuto>0?nextAuto:null;
    props.setProperty('MVT_LAST_CHECK_START',String(report.startedAt));
    // La notification ne doit jamais bloquer la réception des nouveaux fichiers.
    try{notifyMvt(config);}catch(e){report.notificationError=true;console.warn('Notification MVT : '+e.message);}
    const activated=Date.parse(config.activatedAt);
    if(!Number.isFinite(activated))throw new Error('Date d’activation invalide');
    const previous=Number(props.getProperty('MVT_CURSOR')||0);
    const start=Math.max(activated,previous-WINDOW_MS);
    const now=Date.now();
    const query='-in:spam -in:trash has:attachment {filename:dup filename:pbn filename:dlm} after:'+Math.floor(start/1000);
    const messages=[];
    let next;
    do{
      const page=Gmail.Users.Messages.list('me',{q:query,maxResults:100,pageToken:next});
      for(const item of page.messages||[]){
        const path='gmail-import/inbox/'+item.id+'.json';
        if(github(path))continue; // idempotence même après un redémarrage
        const msg=gmailJson('messages/'+encodeURIComponent(item.id)+'?format=full');
        const received=Number(msg.internalDate);
        if(!Number.isFinite(received)||received<start||received>now)continue;
        messages.push({item,msg,received,path});
      }
      next=page.nextPageToken;
    }while(next);
    // Les fenêtres de doublons doivent être ancrées sur le premier mail reçu.
    messages.sort((a,b)=>a.received-b.received||a.item.id.localeCompare(b.item.id));
    let queued=0;
    report.detected=messages.length;
    for(const {item,msg,received,path} of messages){
        const parts=[];listParts(msg.payload,parts);
        const files=[];
        for(const p of parts){
          if(config.compsOnly===true&&hasSessionDate(p.filename)){
            files.push({name:p.filename,filtered:true});
            continue;
          }
          const body=p.body||{};
          if(Number(body.size)>512000)throw new Error('Pièce jointe trop volumineuse');
          const attachment=body.attachmentId?gmailJson('messages/'+encodeURIComponent(item.id)+'/attachments/'+encodeURIComponent(body.attachmentId)):body;
          const data=attachment.data;
          if(typeof data!=='string'||!data.length)throw new Error('Données Gmail absentes ou type inattendu : '+typeof data);
          // Gmail peut renvoyer du Base64 URL sans remplissage ou du Base64 standard.
          const encoded=data.replace(/\s/g,'').replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
          if(!/^[A-Za-z0-9+/]+$/.test(encoded)||encoded.length%4===1)throw new Error('Encodage de pièce jointe invalide');
          const bytes=Utilities.base64Decode(encoded+'='.repeat((4-encoded.length%4)%4));
          if(body.size!=null && bytes.length!==Number(body.size))throw new Error('Taille de pièce jointe incohérente');
          if(bytes.length>512000)throw new Error('Pièce jointe trop volumineuse');
          files.push({name:p.filename,data:Utilities.base64Encode(bytes)});
        }
        if(!files.length)continue;
        // Réexaminer l’interrupteur avant toute transmission.
        const current=privateJson('gmail-import/config.json');
        if(!current||current.enabled!==true||current.activatedAt!==config.activatedAt||(current.compsOnly===true)!==(config.compsOnly===true)){report.status='interrupted';return;}
        const payload=JSON.stringify({id:item.id,received,files});
        if(payload.length>950000)throw new Error('Message trop volumineux pour la file privée');
        github(path,'put',{message:'MVT : message entrant '+item.id,branch:'main',content:Utilities.base64Encode(Utilities.newBlob(payload).getBytes())});
        queued++;
        files.forEach((f,i)=>{
          report.recent.push({key:item.id+':'+i,name:f.name,received,filtered:f.filtered===true});
          if(f.filtered)report.filtered++;else report.queued++;
        });
    }
    props.setProperty('MVT_CURSOR',String(now));
    console.log('Messages à importer : '+messages.length+' ; transmis à GitHub : '+queued);
    return 'checked';
  }catch(e){if(report){report.status='error';report.error='Échec de la vérification Gmail (voir le journal Apps Script).';}throw e;}
  finally{
    if(report){report.checkedAt=Date.now();try{writeMonitor(report);}catch(e){console.warn('Suivi MVT indisponible : '+e.message);}}
    lock.releaseLock();
  }
}
function installMvtTrigger(){
  const config=privateJson('gmail-import/config.json');
  if(!config)throw new Error('Configuration privée absente');
  if(Gmail.Users.getProfile('me').emailAddress.toLowerCase()!==config.email.toLowerCase())throw new Error('Connecte le compte Gmail prévu');
  resetMvtTrigger();
}
function mvtPeriodicTriggers(){
  return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollMvt');
}
function createMvtPeriodicTrigger(){
  ScriptApp.newTrigger('pollMvt').timeBased().everyMinutes(5).create();
  PropertiesService.getScriptProperties().setProperty('MVT_NEXT_AUTO_CHECK',String(Date.now()+CHECK_INTERVAL_MS));
}
function ensureMvtTrigger(){
  if(mvtPeriodicTriggers().length)return false;
  createMvtPeriodicTrigger();
  return true;
}
function resetMvtTrigger(){
  const old=mvtPeriodicTriggers();
  // Réinstallation explicite seulement ; créer avant de supprimer l'ancien.
  createMvtPeriodicTrigger();
  for(const trigger of old)ScriptApp.deleteTrigger(trigger);
}

// Web app: execute as the dedicated Gmail account; authenticate POSTs
// independently of Google login with a timestamped HMAC. No mail data or
// recipient is accepted from the caller.
function mvtWebhookSignature(timestamp,runId,secret,action='notify',requestedAt=''){
  const payload='mvt-'+action+'-v1\n'+timestamp+'\n'+runId+(action==='check'?'\n'+requestedAt:'');
  return Utilities.computeHmacSha256Signature(payload,secret,Utilities.Charset.UTF_8)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}
function mvtWebhookEqual(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
function mvtWebhookAuthorized(request,secret,now){
  if(typeof secret!=='string'||secret.length<32||!request||!['notify','check'].includes(request.action)||typeof request.timestamp!=='string'||!/^\d{13}$/.test(request.timestamp)||typeof request.runId!=='string'||!/^\d{1,30}$/.test(request.runId)||typeof request.signature!=='string'||!/^[a-f0-9]{64}$/.test(request.signature))return false;
  if(Math.abs(now-Number(request.timestamp))>5*60000)return false;
  if(request.action==='check'&&(typeof request.requestedAt!=='string'||!/^\d{13}$/.test(request.requestedAt)||Math.abs(now-Number(request.requestedAt))>5*60000))return false;
  return mvtWebhookEqual(request.signature,mvtWebhookSignature(request.timestamp,request.runId,secret,request.action,request.requestedAt));
}
function mvtWebhookResponse(ok,status){
  return ContentService.createTextOutput(JSON.stringify({ok,status})).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e){
  let request;
  try{
    const body=e?.postData?.contents;
    if(typeof body!=='string'||body.length>1024)return mvtWebhookResponse(false,'invalid');
    request=JSON.parse(body);
    const secret=PropertiesService.getScriptProperties().getProperty('MVT_WEBHOOK_SECRET');
    if(!mvtWebhookAuthorized(request,secret,Date.now()))return mvtWebhookResponse(false,'unauthorized');
  }catch(err){return mvtWebhookResponse(false,'invalid');}
  if(request.action==='check'){
    try{
      const status=pollMvt(Number(request.requestedAt));
      return mvtWebhookResponse(['checked','already-checked','disabled'].includes(status),status||'interrupted');
    }catch(err){
      console.warn('Vérification manuelle MVT : échec.');
      return mvtWebhookResponse(false,'failed');
    }
  }
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(20000))return mvtWebhookResponse(false,'busy');
  try{
    const config=privateJson('gmail-import/config.json');
    if(!config||config.enabled!==true)return mvtWebhookResponse(true,'disabled');
    if(Gmail.Users.getProfile('me').emailAddress.toLowerCase()!==config.email.toLowerCase())return mvtWebhookResponse(false,'account');
    // Same lock and receipt ledger as pollMvt: retry/replay is idempotent.
    notifyMvt(config);
    return mvtWebhookResponse(true,'checked');
  }catch(err){
    console.warn('Notification immédiate MVT : échec (secours périodique maintenu).');
    return mvtWebhookResponse(false,'failed');
  }finally{lock.releaseLock();}
}
// Run once in the editor. Never log the secret; copy it only from Script properties.
function initMvtWebhookSecret(){
  const props=PropertiesService.getScriptProperties();
  if(!props.getProperty('MVT_WEBHOOK_SECRET')){
    props.setProperty('MVT_WEBHOOK_SECRET',Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,''));
  }
}
