'use strict';
// Exact root lead scores, one full position per isolated Worker. No upload.
self.onmessage=async({data})=>{
 try{
  if(!data||typeof data.deal!=='string'||data.deal.length>250||!['S','H','D','C','NT'].includes(data.denom)||!['N','E','S','W'].includes(data.declarer))throw Error('Position DDS invalide.');
  importScripts('./dds_web_contract_v1.js');
  const response=await fetch('./dds_web_contract_v1.wasm',{cache:'default'});
  if(!response.ok)throw Error('Moteur DDS local indisponible.');
  const m=await createDdsModule({wasmBinary:await response.arrayBuffer()});
  const ptr=m._malloc(40*4);
  if(!ptr)throw Error('Mémoire DDS insuffisante.');
  try{
   const first=('NESW'.indexOf(data.declarer)+1)%4;
   if(m.ccall('dds_web_solve_leads','number',['string','number','number','number'],[data.deal,['S','H','D','C','NT'].indexOf(data.denom),first,ptr])!==1)throw Error('Calcul DDS impossible.');
   const count=m.getValue(ptr,'i32');if(count!==13)throw Error('Entames DDS incomplètes.');
   const cards=[];
   for(let i=0;i<count;i++){
    const s=m.getValue(ptr+4*(1+3*i),'i32'),r=m.getValue(ptr+4*(2+3*i),'i32'),score=m.getValue(ptr+4*(3+3*i),'i32');
    if(s<0||s>3||r<2||r>14||score<0||score>13)throw Error('Valeur DDS invalide.');
    cards.push({card:'SHDC'[s]+'23456789TJQKA'[r-2],score});
   }
   self.postMessage({cards});
  }finally{m._free(ptr);}
 }catch(_){self.postMessage({error:'Calcul local de l’entame indisponible.'});}
};
