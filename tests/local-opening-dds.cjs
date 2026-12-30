'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=vm.createContext({});const src=fs.readFileSync('mvt-levees-j63.js','utf8');
vm.runInContext(src.replace('globalThis.MVTLeveesJ41.install();',''),root);
const i=src.indexOf(' function localPositions('),j=src.indexOf(' function install(){',i);
const local=new Function('api','root',src.slice(i,j)+'\nreturn {localPositions,checkedLocal};')(root.MVTJ34,root);
(async()=>{
 const m=await require('../dds/dds_web_contract_v1.js')({wasmBinary:fs.readFileSync('dds/dds_web_contract_v1.wasm')});
 const ptr=m._malloc(160),denoms=['S','H','D','C','NT'],seats='NESW';let seed=20261230;
 const deals=['N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432'];
 for(let n=0;n<8;n++){const deck=Array.from({length:52},(_,i)=>i);for(let i=51;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const k=seed%(i+1);[deck[i],deck[k]]=[deck[k],deck[i]];}deals.push('N:'+Array.from({length:4},(_,h)=>Array.from({length:4},(_,s)=>deck.slice(13*h,13*h+13).filter(c=>Math.floor(c/13)===s).sort((a,b)=>a-b).map(c=>'AKQJT98765432'[c%13]).join('')).join('.')).join(' '));}
 const rows=[];for(const deal of deals){
  assert.equal(m.ccall('dds_web_calc_table','number',['string','number'],[deal,ptr]),1);
  const table=Array.from({length:20},(_,i)=>m.getValue(ptr+4*i,'i32'));
  for(const [t,denom] of denoms.entries())for(const [d,declarer] of [...seats].entries()){
   const target=table[t*4+d];assert.equal(m.ccall('dds_web_solve_leads','number',['string','number','number','number'],[deal,t,(d+1)%4,ptr]),1);
   const count=m.getValue(ptr,'i32');assert.equal(count,13);
   const cards=Array.from({length:count},(_,i)=>({card:'SHDC'[m.getValue(ptr+4*(1+3*i),'i32')]+'23456789TJQKA'[m.getValue(ptr+4*(2+3*i),'i32')-2],score:m.getValue(ptr+4*(3+3*i),'i32')}));
   const p={deal,declarer,denom,target},result=local.checkedLocal(p,cards);
   assert(result.j62.optimalOpeningCards.length>0);
   root.MVTJ62.displayOpeningAdvice(result);
   assert.throws(()=>local.checkedLocal(p,cards.slice(1)));assert.throws(()=>local.checkedLocal(p,[...cards.slice(1),cards[1]]));
   rows.push({...p,cards});
  }
 }
 m._free(ptr);
 if(process.env.MVT_OPENING_ORACLE)fs.writeFileSync(process.env.MVT_OPENING_ORACLE,JSON.stringify(rows));
 console.log('PASS '+rows.length+' positions and '+rows.length*13+' individual lead scores, all compared against DDS table maxima; fail-closed invalid outputs.');
})().catch(e=>{console.error(e);process.exit(1)});
