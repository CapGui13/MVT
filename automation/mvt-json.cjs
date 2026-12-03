// Exécute exactement le parseur MVT, y compris les règles de présentation des PAR.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('function normalizeContract(');
const b=html.indexOf('// ─── GitHub',a);
const start=html.indexOf('function validSessionDate(');
const end=html.indexOf('function storedSessionIdentity(',start);
if(a<0||b<a||start<0||end<start)throw new Error('Parseur MVT introuvable');
const context=vm.createContext({});
vm.runInContext(html.slice(a,b)+'\n'+html.slice(start,end),context);
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const identity=context.sessionIdentity(input.name);
const parsed=context.parsePBN(input.pbn);
if(!identity.base || parsed.count!==input.count)throw new Error('Publication invalide : nombre de donnes différent');
if(Object.values(parsed.data).some(d=>typeof d.ns!=='string'||typeof d.eo!=='string'))throw new Error('Format JSON invalide');
process.stdout.write(JSON.stringify({identity,data:parsed.data}));
