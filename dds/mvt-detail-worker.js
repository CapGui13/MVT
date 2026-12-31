'use strict';
// Dedicated, interruptible local analysis. Only same-origin static assets.
self.onmessage=async({data})=>{
 try{
  if(!data||typeof data.deal!=='string'||data.deal.length>250||!['S','H','D','C','NT'].includes(data.denom)||!['N','E','S','W'].includes(data.declarer)||!Number.isInteger(data.target)||data.target<0||data.target>13)throw Error('Position DDS invalide.');
  importScripts('./dds_detail_v1.js','./mvt-detail-core.js');
  const response=await fetch('./dds_detail_v1.wasm',{cache:'default'});if(!response.ok)throw Error('DDS indisponible');
  const m=await createDdsDetailModule({wasmBinary:await response.arrayBuffer()});
  const result=MVTLocalDetail.calculate(m,data,(done,total)=>self.postMessage({progress:{done,total}}));self.postMessage({result});
 }catch(e){self.postMessage({error:'Analyse détaillée locale indisponible.'});}
};
