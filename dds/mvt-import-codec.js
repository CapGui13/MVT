/* Strict local equivalent of automation/convert_deals.py (manual import).
 * Reads only the chosen file and emits the same enriched PBN schema.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MvtImportCodec=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
'use strict';
const RANKS='AKQJT98765432',SEATS='NESW',SUITS='SHDC';
const VULS=['None','NS','EW','All','NS','EW','All','None','EW','All','None','NS','All','None','NS','EW'];
const fail=msg=>{throw Error(msg);};
const decode=raw=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(raw);}catch(_){return new TextDecoder('iso-8859-1').decode(raw);}};
const ascii=raw=>String.fromCharCode(...raw);
const digit=s=>/^\d+$/.test(s);
function validDeal(raw){
  const m=String(raw).trim().toUpperCase().match(/^([NESW]):\s*(.+)$/);
  if(!m)fail('Format Deal invalide');
  const hands=m[2].split(/\s+/),cards=new Set();
  if(hands.length!==4)fail('Quatre mains requises');
  const normalized=hands.map(h=>{
    const suits=h.split('.').map(s=>s==='-'?'':s);
    if(suits.length!==4)fail('Quatre couleurs requises');
    if(suits.reduce((n,s)=>n+s.length,0)!==13)fail('Treize cartes par main requises');
    suits.forEach((s,i)=>{for(const r of s){const k=SUITS[i]+r;if(!RANKS.includes(r)||cards.has(k))fail('Carte invalide ou dupliquée');cards.add(k);}});
    return suits.map(s=>[...RANKS].filter(r=>s.includes(r)).join('')).join('.');
  });
  if(cards.size!==52)fail('Jeu incomplet');
  const start=SEATS.indexOf(m[1]);
  return 'N:'+normalized.map((_,i)=>normalized[(i-start+4)%4]).join(' ');
}
function board(number,deal,dealer,vul){
  if(!Number.isInteger(number)||number<1||number>40)fail('Numéro hors capacité MVT (1 à 40)');
  dealer=dealer?String(dealer).toUpperCase():SEATS[(number-1)%4];
  if(![...SEATS].includes(dealer))fail('Donneur invalide');
  const vm={'-':'None',NONE:'None',LOVE:'None',NS:'NS',EW:'EW',ALL:'All',BOTH:'All'};
  if(vul!=null&&!Object.hasOwn(vm,String(vul).toUpperCase()))fail('Vulnérabilité invalide');
  return {number,deal:validDeal(deal),dealer,vul:vul==null?VULS[(number-1)%16]:vm[String(vul).toUpperCase()]};
}
function validate(boards){
  if(!boards.length||new Set(boards.map(b=>b.number)).size!==boards.length)fail('Aucune donne ou numéros répétés');
  return boards.sort((a,b)=>a.number-b.number);
}
function readPbn(raw){
  const text=decode(raw).replace(/\{[^}]*\}/gs,'').replace(/^\s*%[^\n]*/gm,'');
  const out=[];let current={};
  function flush(){
    if(!Object.keys(current).length)return;
    if(!digit(current.board||'')||!Object.hasOwn(current,'deal'))fail('Donne PBN incomplète');
    out.push(board(Number(current.board),current.deal,current.dealer,current.vulnerable));
  }
  for(const [,name,value] of text.matchAll(/^\s*\[(Board|Deal|Dealer|Vulnerable)\s+"([^"]*)"\s*\]/gim)){
    const k=name.toLowerCase();if(k==='board'&&Object.keys(current).length){flush();current={};}
    if(Object.hasOwn(current,k))fail('Tag PBN répété');current[k]=value.trim();
  }
  flush();
  if([...text.matchAll(/^\s*\[Deal\b/gim)].length!==out.length)fail('Donne PBN non reconnue');
  return validate(out);
}
function cardHand(codes){return [...SUITS].map((_,i)=>[...codes].sort((a,b)=>a-b).filter(c=>Math.floor(c/13)===i).map(c=>RANKS[c%13]).join('')).join('.');}
function trimField(s){return s.replace(/^[ \x00]+|[ \x00]+$/g,'');}
function readDup(raw){
  if(!raw.length||raw.length%156)fail('Format DUP 156 octets non reconnu');
  const records=Array.from({length:raw.length/156},(_,i)=>raw.subarray(i*156,(i+1)*156));
  function number(r,start,end){const f=trimField(ascii(r.subarray(start,end)));if(!f)return null;if(!digit(f))fail('Numérotation DUP invalide');return Number(f);}
  const starts=new Set(records.map(r=>number(r,148,151)).filter(Boolean)),ends=new Set(records.map(r=>number(r,153,156)).filter(Boolean));
  if(starts.size>1||ends.size>1)fail('Numérotation DUP contradictoire');
  const start=[...starts][0]||1,last=[...ends][0];
  if(last!=null&&last!==start+records.length-1)fail(`Nombre de donnes DUP incohérent : ${records.length} présentes, ${last-start+1} annoncées (n° ${start} à ${last})`);
  if(start<1||start+records.length-1>40)fail('Numéro hors capacité MVT (1 à 40)');
  return validate(records.map((record,i)=>{
    const bri=ascii(record.subarray(0,78));if(!digit(bri))fail('Cartes DUP non numériques');
    const codes=bri.match(/../g).map(s=>Number(s)-1);
    if(new Set(codes).size!==39||codes.some(c=>c<0||c>=52))fail('Cartes DUP incohérentes');
    const hands=[0,13,26].map(p=>cardHand(codes.slice(p,p+13)));
    hands.push(cardHand(Array.from({length:52},(_,c)=>c).filter(c=>!codes.includes(c))));
    const deal='N:'+hands.join(' '),dge=ascii(record.subarray(78,146));
    if(trimField(dge)){
      const dgeHands=[];
      for(let pos=0;pos<68;pos+=17){
        const m=dge.slice(pos,pos+17).match(/^\x06([AKQJT98765432]*)\x03([AKQJT98765432]*)\x04([AKQJT98765432]*)\x05([AKQJT98765432]*)$/);
        if(!m)fail('Contrôle DGE invalide');dgeHands.push(m.slice(1).join('.'));
      }
      if(validDeal('N:'+dgeHands.join(' '))!==validDeal(deal))fail('BRI et DGE contradictoires');
    }
    return board(start+i,deal);
  }));
}
function readDlm(raw){
  const text=decode(raw);
  if(!/^\s*\[Document\]\s*$/im.test(text))fail('En-tête DLM non reconnu');
  const field=(name,required=true)=>{
    const matches=[...text.matchAll(new RegExp('^\\s*'+name+'\\s*=\\s*(\\d+)\\s*$','gim'))];
    if(matches.length>1||(required&&!matches.length))fail('Paramètre DLM manquant ou répété');
    return matches.length?Number(matches[0][1]):null;
  };
  const first=field('From board'),last=field('To board'),crypto=field('Crypto key',false);
  if(!(first>=1&&last>=first&&last<=40))fail('Plage DLM hors capacité MVT (1 à 40)');
  if(crypto!==null&&crypto!==0)fail('DLM chiffré non pris en charge');
  const entries=new Map(),duplicates=new Map(),out=[];
  for(const line of text.split(/\r\n|\n|\r/)){
    const m=line.match(/^\s*(Board|Duplicates)\s+(\d+)\s*=\s*(.*?)\s*$/i);if(!m)continue;
    const n=Number(m[2]);if(n<first||n>last)continue;
    const dest=m[1].toLowerCase()==='board'?entries:duplicates;
    if(dest.has(n))fail('Donne ou compteur DLM répété');dest.set(n,m[3]);
  }
  for(let n=first;n<=last;n++){
    const m=(entries.get(n)||'').match(/^([a-p]{26})(\d{3})$/),dup=duplicates.get(n)||'';
    if(!m||!digit(dup))fail('Donne DLM incomplète ou illisible');
    let checksum=BigInt(n)^BigInt(dup);const hands=[[],[],[],[]];
    [...m[1]].forEach((ch,i)=>{const v=ch.charCodeAt(0)-97;checksum^=BigInt(v+1);hands[Math.floor(v/4)].push(2*i);hands[v%4].push(2*i+1);});
    if(checksum!==BigInt(m[2]))fail('Checksum de donne DLM invalide');
    out.push(board(n,'N:'+hands.map(cardHand).join(' ')));
  }
  return validate(out);
}
function readBoards(name,raw){
  if(typeof name!=='string'||! /^[^/\\\x00-\x1f]{1,250}\.(pbn|dup|dlm)$/i.test(name))fail('Format non pris en charge');
  if(!(raw instanceof Uint8Array)||!raw.length||raw.length>512*1024)fail('Fichier vide ou supérieur à 512 Ko.');
  return /\.dup$/i.test(name)?readDup(raw):/\.dlm$/i.test(name)?readDlm(raw):readPbn(raw);
}
function analyzedBlock(b,table,parApi){
  // Native DealerParBin stable-sorts the DealerPar text result in NT,S,H,D,C
  // order before conversion to contracts (DDS par.cpp). Preserve this order:
  // MVT chooses the first equivalent sacrifice for the visible PAR field.
  const v=b.vul==='All'?'Both':b.vul,p=parApi.dealerPar(table,b.dealer,v);
  const rows=[];for(const seat of SEATS)for(const d of 'NSHDC'){
    const n=table[d]?.[seat];if(!Number.isInteger(n)||n<0||n>13)fail('Table DDS invalide');
    rows.push(seat+' '+(d==='N'?'NT':d)+' '+n);
  }
  if(!Number.isInteger(p.score)||!p.contracts.length)fail('PAR DDS absent');
  const contracts=p.contracts.filter(c=>!c.passout).sort((a,b)=>'NSHDC'.indexOf(a.strain)-'NSHDC'.indexOf(b.strain));
  const formatted=[];let score='NS 0';
  if(!contracts.length){if(p.score!==0)fail('PAR DDS absent');formatted.push('Pass');}
  else{
    for(const c of contracts){
      if(!['N','S','E','W','NS','EW'].includes(c.declarer)||!['N','S','H','D','C'].includes(c.strain)||!Number.isInteger(c.level)||c.level<1||c.level>7||!Number.isInteger(c.delta))fail('Contrat PAR invalide');
      const side=c.declarer==='NS'||'NS'.includes(c.declarer)?'NS':'EW';
      const valid=[...c.declarer].some(declarer=>table[c.strain][declarer]===c.level+6+c.delta && parApi.duplicateContractScore(table,{...c,declarer},v)===p.score);
      if(!valid)fail('Scores PAR incohérents');
      if(!formatted.length)score=side+' '+(side==='NS'?p.score:-p.score);
      formatted.push(side+' '+c.level+c.strain+c.doubled+(c.delta===0?'=':c.delta>0?'+'+c.delta:String(c.delta)));
    }
  }
  return ['','[Board "'+b.number+'"]','[Dealer "'+b.dealer+'"]','[Vulnerable "'+b.vul+'"]','[Deal "'+b.deal+'"]','[OptimumScore "'+score+'"]','[ParContract "'+[...new Set(formatted)].join('; ')+'"]','[OptimumResultTable "Declarer;Denomination\\2R;Result\\2R"]',...rows].join('\n');
}
async function enrich(boards,solve,parApi,progress=()=>{}){
  const blocks=['% PBN 2.1'];
  for(let i=0;i<boards.length;i++){blocks.push(analyzedBlock(boards[i],await solve(boards[i].deal),parApi));progress(i+1,boards.length);}
  return blocks.join('\n')+'\n';
}
return {readBoards,validDeal,analyzedBlock,enrich};
});
