'use strict';
// Exact equivalence with the existing Python/endplay engine, not just
// a parser round-trip. Synthetic, deterministic public test corpus only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const codec=require('../dds/mvt-import-codec'),par=require('../dds/dealer-par');
const createDdsModule=require('../dds/dds_web_contract_v1');
const root=path.resolve(__dirname,'..');
function oracle(name,bytes){
 const script='import sys,base64; from automation.convert_deals import read_boards,enrich; print(enrich(read_boards(sys.argv[1],base64.b64decode(sys.stdin.read()))),end="")';
 const r=spawnSync(process.env.PYTHON||'python',['-c',script,name],{cwd:root,input:bytes.toString('base64'),encoding:'utf8',maxBuffer:1024*1024});
 if(r.status!==0)throw Error('Oracle Python: '+r.stderr);return r.stdout;
}
const ranks='AKQJT98765432',suits='SHDC';
function synthetic(){
 let state=8234187;const rand=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)%n);
 const blocks=[];
 for(let b=1;b<=40;b++){
  const cards=Array.from({length:52},(_,i)=>i);
  if(b>1)for(let i=51;i>0;i--){const j=rand(i+1);[cards[i],cards[j]]=[cards[j],cards[i]];}
  const hands=[0,13,26,39].map(start=>[...suits].map((s,k)=>[...ranks].filter((r,j)=>cards.slice(start,start+13).includes(k*13+j)).join('')).join('.'));
  const rotated=hands.slice((b-1)%4).concat(hands.slice(0,(b-1)%4));
  blocks.push('[Board "'+b+'"]\n[Deal "'+'NESW'[(b-1)%4]+':'+rotated.join(' ')+'"]');
 }
 return Buffer.from(blocks.join('\n\n'));
}
async function run(){
 const module=await createDdsModule({wasmBinary:fs.readFileSync(path.join(root,'dds/dds_web_contract_v1.wasm'))});
 const ptr=module._malloc(80);assert(ptr);
 const solve=deal=>{
  const rc=module.ccall('dds_web_calc_table','number',['string','number'],[deal,ptr]);assert.equal(rc,1);
  let k=0;const table={};for(const strain of 'SHDCN'){table[strain]={};for(const seat of 'NESW')table[strain][seat]=module.getValue(ptr+4*(k++),'i32');}
  return table;
 };
 const dup=Buffer.from(Array.from({length:39},(_,i)=>String(i+1).padStart(2,'0')).join('')+' '.repeat(78));
 const dlm=Buffer.from('[Document]\nFrom board=1\nTo board=1\nCrypto key=0\nDuplicates 01=0\nBoard 01=kigmklemgefppblonmfdgiimeb015\n');
 const pbn=synthetic();
 const datasets=[['synthetic.pbn',pbn],['synthetic.dup',dup],['synthetic.dlm',dlm]];
 if(process.env.MVT_LOCAL_TEST_DUP)datasets.push(['private.dup',fs.readFileSync(process.env.MVT_LOCAL_TEST_DUP)]);
 for(const [name,bytes] of datasets){
  const expected=oracle(name,bytes),start=Date.now(),progress=[];
  const boards=codec.readBoards(name,bytes);
  const local=await codec.enrich(boards,solve,par,(done,total)=>progress.push([done,total]));
  assert(local===expected,name+' exact PBN mismatch');
  assert.deepEqual(progress,boards.map((_,i)=>[i+1,boards.length]));
  console.log(name,boards.length+' boards, '+(20*boards.length)+' exact DD cells, exact PAR text and scores, '+(Date.now()-start)+'ms');
 }
 module._free(ptr);
 const dupRange=Buffer.from(dup.subarray(0,146).toString('ascii')+'YN1  1 22 ');
 const invalid=[
 ['bad.dup',dup.subarray(0,155)],['bad.dup',Buffer.from('00'+dup.subarray(2).toString('ascii'))],
 ['bad.dup',Buffer.concat([dupRange,dupRange])],['bad.dup',Buffer.concat([dup.subarray(0,78),Buffer.alloc(68,65),dup.subarray(146)])],
 ['bad.dlm',Buffer.from(dlm.toString().replace('015','016'))],['bad.dlm',Buffer.from(dlm.toString().replace('Crypto key=0','Crypto key=1'))],
 ['bad.dlm',Buffer.from(dlm.toString().replace('To board=1','To board=2'))],
 ['bad.pbn',Buffer.from('[Board "41"]\n[Deal "N:AKQJT98765432... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"]')],
 ['bad.pbn',Buffer.from('[Board "1"]\n[Deal "N:AKQJT9876543A... .AKQJT98765432.. ..AKQJT98765432. ...AKQJT98765432"]')],
 ['bad.pbn',Buffer.concat([pbn,pbn])]
 ];
 for(const [name,raw] of invalid)assert.throws(()=>codec.readBoards(name,raw));
 console.log('10 malformed files safely rejected before DDS.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
