// Installer dans Google Apps Script depuis le compte Gmail dédié.
// Activer le service avancé Gmail API ; enregistrer MVT_GITHUB_TOKEN dans les propriétés du script.
const REPO='CapGui13/MVT-Private';
const API='https://api.github.com/repos/'+REPO+'/contents/';
const WINDOW_MS=15*60*1000;
function github(path, method, body){
  const token=PropertiesService.getScriptProperties().getProperty('MVT_GITHUB_TOKEN');
  if(!token) throw new Error('Propriété MVT_GITHUB_TOKEN manquante');
  const response=UrlFetchApp.fetch(API+path.split('/').map(encodeURIComponent).join('/'), {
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
  if(part.filename && /\.(dup|pbn)$/i.test(part.filename))out.push(part);
  (part.parts||[]).forEach(p=>listParts(p,out));
}
function pollMvt(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  try{
    const config=privateJson('gmail-import/config.json');
    if(!config || config.enabled!==true)return;
    const profile=Gmail.Users.getProfile('me');
    if(profile.emailAddress.toLowerCase()!==config.email.toLowerCase())throw new Error('Compte Gmail incorrect');
    const activated=Date.parse(config.activatedAt);
    if(!Number.isFinite(activated))throw new Error('Date d’activation invalide');
    const props=PropertiesService.getScriptProperties();
    const previous=Number(props.getProperty('MVT_CURSOR')||0);
    const start=Math.max(activated,previous-WINDOW_MS);
    const now=Date.now();
    const query='-in:spam -in:trash has:attachment {filename:dup filename:pbn} subject:"Contrôle fichier" after:'+Math.floor(start/1000);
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
    for(const {item,msg,received,path} of messages){
        const parts=[];listParts(msg.payload,parts);
        const files=[];
        for(const p of parts){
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
        if(!current||current.enabled!==true||current.activatedAt!==config.activatedAt)return;
        const payload=JSON.stringify({id:item.id,received,files});
        if(payload.length>950000)throw new Error('Message trop volumineux pour la file privée');
        github(path,'put',{message:'MVT : message entrant '+item.id,branch:'main',content:Utilities.base64Encode(Utilities.newBlob(payload).getBytes())});
        queued++;
    }
    props.setProperty('MVT_CURSOR',String(now));
    console.log('Messages à importer : '+messages.length+' ; transmis à GitHub : '+queued);
  }finally{lock.releaseLock();}
}
function installMvtTrigger(){
  const config=privateJson('gmail-import/config.json');
  if(!config)throw new Error('Configuration privée absente');
  if(Gmail.Users.getProfile('me').emailAddress.toLowerCase()!==config.email.toLowerCase())throw new Error('Connecte le compte Gmail prévu');
  for(const trigger of ScriptApp.getProjectTriggers()){
    if(trigger.getHandlerFunction()==='pollMvt')ScriptApp.deleteTrigger(trigger);
  }
  ScriptApp.newTrigger('pollMvt').timeBased().everyMinutes(5).create();
}
