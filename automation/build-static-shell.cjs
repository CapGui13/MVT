'use strict';
// Run AFTER finalizing all public assets, before every publication.
// Usage: node automation/build-static-shell.cjs 20261231-r1
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version=process.argv[2];
if(!/^[A-Za-z0-9.-]+$/.test(version||''))throw Error('Indiquer une nouvelle version unique de shell');
const files=['index.html','manifest.webmanifest','mvt-icon-192.png','mvt-icon-512.png','mvt-levees-j63.js','mvt-perf.js','mvt-gmail-local.js','mvt-gmail-bulk.js','mvt-session-cache.js','dds/mvt-import-codec.js','dds/mvt-import-worker.js','dds/mvt-opening-worker.js','dds/dealer-par.js','dds/dds_web_contract_v1.js','dds/dds_web_contract_v1.wasm'];
const detail=['dds/dds_detail_v1.js','dds/dds_detail_v1.wasm','dds/mvt-detail-core.js','dds/mvt-detail-worker.js'];
if(detail.some(f=>fs.existsSync(path.join(root,f)))){if(!detail.every(f=>fs.existsSync(path.join(root,f))))throw Error('Actifs DDS détail incomplets');files.push(...detail);}
const hashes=Object.fromEntries(files.map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex')]));
const sw=path.join(root,'mvt-static-sw.js');let source=fs.readFileSync(sw,'utf8');
if(!/const VERSION='[^']+';/.test(source)||!/^const ASSET_HASHES=.*;$/m.test(source))throw Error('Gabarit SW inconnu');
source=source.replace(/const VERSION='[^']+';/,"const VERSION='"+version+"';").replace(/^const ASSET_HASHES=.*;$/m,'const ASSET_HASHES='+JSON.stringify(hashes)+';');
fs.writeFileSync(sw,source);console.log('Manifest SHA256',version,files.length,'actifs publics');
