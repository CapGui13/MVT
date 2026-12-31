'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),file=fs.readFileSync(path.join(root,'mvt-session-cache.js'));
(async()=>{
 const server=http.createServer((req,res)=>{if(req.url==='/MVT/mvt-session-cache.js'){res.setHeader('content-type','application/javascript');res.end(file);}else{res.setHeader('content-type','text/html');res.end('<script src="./mvt-session-cache.js"></script>');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/MVT/';
 const browser=await chromium.launch({executablePath:process.env.PW_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const c=await browser.newContext(),p=await c.newPage();await p.goto(url);
 const result=await p.evaluate(async()=>{
  const token='synthetic-secret',owner='capgui13',repo='MVT-Private',a='a'.repeat(40),b='b'.repeat(40),d='d'.repeat(40),e='e'.repeat(40),f='f'.repeat(40);
  localStorage.setItem('gh_token',token);
  const api=window.MVTPrivateCache,write=(p,s)=>api.write(owner,repo,token,p,s,{private:'fixture-'+p}),read=async(p,s)=>!!await api.read(owner,repo,token,p,s),reconcile=xs=>api.reconcile(owner,repo,token,xs);
  const pbn=n=>'donnes-nom-'+n+'.pbn',json=n=>'donnes-nom-'+n+'.json',pair=(n,p,j)=>[[pbn(n),p],[json(n),j]];
  const paths=[
   ['levees-j62/'+a+'.json',a],
   ['levees-j75/'+a+'-'+b+'.json',a],
   ['local-detail/'+a+'-'+b+'/position1',a+'-'+b],
   ['difficulty-v55/'+pbn('1')+'/'+a+'-'+b,a+'-'+b],
   ['difficulty-v55/'+pbn('2')+'/'+a+'-'+b,a+'-'+b],
   ['levees-j62/'+d+'.json',d],
   ['levees-j75/'+d+'-'+e+'.json',d],
   ['local-detail/'+d+'-'+e+'/position2',d+'-'+e]
  ];
  const putAll=async()=>Promise.all(paths.map(([p,s])=>write(p,s))),readAll=async()=>Promise.all(paths.map(([p,s])=>read(p,s)));
  const noProof=await write(...paths[0]); // cannot store before an authoritative catalogue
  await reconcile([...pair('1',a,b),...pair('2',a,b),...pair('3',d,e)]);
  const stored=await putAll();
  const first=await readAll();
  await reconcile([...pair('2',a,b),...pair('3',d,f)]); // delete name1; modify JSON only for name3
  const deletion=await readAll(),staleWrite=await write(...paths[3]),stalePair=await write(...paths[6]);
  const newPath=['levees-j75/'+d+'-'+f+'.json',d],newStored=await write(...newPath);
  await reconcile([...pair('2',a,b)]); // remove remaining d source
  const second=await readAll(),newGone=await read(...newPath);
  // A pair split across different sessions is not admissible for derived data.
  await reconcile([...pair('2',a,f),...pair('4',d,b)]);
  const splitReject=await write(...paths[1]);
  // opaque metadata only; no source path/hash strings.
  const meta=await new Promise((ok,fail)=>{const r=indexedDB.open('MVT-private-session-cache-v1');r.onerror=fail;r.onsuccess=()=>{const db=r.result,q=db.transaction('meta').objectStore('meta').getAll();q.onsuccess=()=>{ok(q.result);db.close();};q.onerror=fail;};});
  const metadata=JSON.stringify(meta);
  return {noProof,stored,first,deletion,staleWrite,stalePair,newStored,second,newGone,splitReject,metadataContainsPrivate:metadata.includes('donnes-nom')||metadata.includes(a)||metadata.includes(token)};
 });
 assert.deepEqual(result,{noProof:false,stored:Array(8).fill(true),first:Array(8).fill(true),deletion:[true,true,true,false,true,true,false,false],staleWrite:false,stalePair:false,newStored:true,second:[true,true,true,false,true,false,false,false],newGone:false,splitReject:false,metadataContainsPrivate:false});
 console.log('PASS report purge exact pairs, shared PBN retained, named difficulty deleted, stale writes refused, cross-session SHA mismatch blocked, opaque catalogue');
 await c.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
