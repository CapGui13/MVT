'use strict';
// Dedicated, one-shot Worker. File bytes and calculated results stay in memory
// on the device until the editor's existing explicit publish action.
self.onmessage=async({data:msg})=>{
  if(msg?.type!=='analyze')return;
  try{
    importScripts('./mvt-import-codec.js','./dealer-par.js');
    const boards=MvtImportCodec.readBoards(msg.name,new Uint8Array(msg.bytes));
    self.postMessage({type:'progress',done:0,total:boards.length});
    importScripts('./dds_web_contract_v1.js');
    const response=await fetch('./dds_web_contract_v1.wasm',{cache:'default'});
    if(!response.ok)throw Error('Moteur DDS local indisponible (HTTP '+response.status+').');
    const module=await createDdsModule({wasmBinary:await response.arrayBuffer()});
    const ptr=module._malloc(20*4);
    if(!ptr)throw Error('Mémoire DDS insuffisante.');
    let pbn;
    try{
      pbn=await MvtImportCodec.enrich(boards,deal=>{
        const rc=module.ccall('dds_web_calc_table','number',['string','number'],[deal,ptr]);
        if(rc!==1)throw Error('Calcul DDS impossible ('+rc+').');
        const table={};let k=0;
        for(const strain of 'SHDCN'){
          table[strain]={};
          for(const seat of 'NESW')table[strain][seat]=module.getValue(ptr+4*(k++),'i32');
        }
        return table;
      },PlayDealerPar,(done,total)=>self.postMessage({type:'progress',done,total}));
    }finally{module._free(ptr);}
    self.postMessage({type:'result',count:boards.length,pbn});
  }catch(error){self.postMessage({type:'error',error:String(error?.message||'Calcul local impossible.')});}
};
