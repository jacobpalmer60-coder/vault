#!/usr/bin/env node
// Owner-operated, loopback-only archive bridge. Node 20+ and authenticated gh CLI.
// All queued files are encrypted before disk or GitHub writes.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const exec=promisify(execFile);
const repo='jacobpalmer60-coder/vault-trade-archives';
const home=path.join(os.homedir(),'.vault-trade-archive'),queue=path.join(home,'pending');
fs.mkdirSync(queue,{recursive:true,mode:0o700});
function secret(name){
  const file=path.join(home,name);
  try{fs.writeFileSync(file,crypto.randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}
  const b=fs.readFileSync(file);if(b.length!==32)throw Error('Invalid '+name);return b;
}
const key=secret('archive.key'),pair=secret('pair.key').toString('hex');
const origin='https://jacobpalmer60-coder.github.io';
const gh=(args)=>exec('gh',args,{timeout:90000,maxBuffer:1024*1024,windowsHide:true});
function seal(value){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  const b=Buffer.concat([cipher.update(zlib.gzipSync(Buffer.from(JSON.stringify(value)))),cipher.final()]);
  return Buffer.concat([Buffer.from('VTA1'),iv,cipher.getAuthTag(),b]);
}
let uploading=false;
async function flush(){
  if(uploading)return;
  uploading=true;
  try{
    const files=fs.readdirSync(queue).filter(n=>/^scenarios-\d{4}-\d{2}-\d{2}-[a-f0-9]{64}\.bin$/.test(n)).sort();
    if(!files.length)return;
    const v=JSON.parse((await gh(['repo','view',repo,'--json','visibility'])).stdout);
    if(v.visibility!=='PRIVATE')throw Error('Archive repository must be private');
    const groups=new Map();
    for(const f of files){const day=f.slice(10,20);if(!groups.has(day))groups.set(day,[]);groups.get(day).push(f)}
    for(const [day,list] of groups){
      const tag='trade-evaluations-'+day;
      let release;
      try{release=JSON.parse((await gh(['release','view',tag,'--repo',repo,'--json','assets'])).stdout)}
      catch{await gh(['release','create',tag,'--repo',repo,'--title','Trade evaluations '+day,'--notes','Encrypted Vault evaluation batches.']);release={assets:[]}}
      const existing=new Set(release.assets.map(a=>a.name));
      for(const f of list){
        if(!existing.has(f))await gh(['release','upload',tag,path.join(queue,f),'--repo',repo]);
        fs.unlinkSync(path.join(queue,f)); // only after successful upload or matching asset name
      }
      console.log('Archived '+list.length+' encrypted batch(es) for '+day);
    }
  }catch{console.error('GitHub upload unavailable. Encrypted batches retained; retrying automatically.')}
  finally{uploading=false}
}
const MAX=1024*1024;
const server=http.createServer((req,res)=>{
  if(req.headers.host!=='127.0.0.1:5197'||req.headers.origin!==origin){res.writeHead(403);res.end();return}
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Private-Network':'true','Vary':'Origin','Cache-Control':'no-store','Content-Type':'application/json'};
  const reply=(status,data)=>{res.writeHead(status,headers);res.end(JSON.stringify(data))};
  if(req.method==='OPTIONS'){reply(204,{});return}
  if(req.method!=='POST'||req.url!=='/v1/archive'){reply(404,{});return}
  const auth=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+pair);
  if(auth.length!==expected.length||!crypto.timingSafeEqual(auth,expected)){reply(401,{});return}
  if(!String(req.headers['content-type']).startsWith('application/json')){reply(415,{});return}
  let chunks=[],size=0;
  req.on('data',b=>{size+=b.length;if(size>MAX){reply(413,{});req.destroy()}else chunks.push(b)});
  req.on('end',()=>{
    if(size>MAX)return;
    try{
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(input.schema!==1||typeof input.league!=='string'||!/^\d{10,24}$/.test(input.league)||!Array.isArray(input.records)||input.records.length<1||input.records.length>20||!input.records.every(r=>r&&typeof r.key==='string'&&Number.isFinite(r.at)&&Array.isArray(r.sides)&&r.sides.length===2)){reply(400,{});return}
      const hash=crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const day=new Date().toISOString().slice(0,10),file=path.join(queue,'scenarios-'+day+'-'+hash+'.bin');
      if(!fs.existsSync(file)){const temp=file+'.tmp';fs.writeFileSync(temp,seal({...input,receivedAt:new Date().toISOString()}),{mode:0o600});fs.renameSync(temp,file)}
      reply(200,{accepted:input.records.length});
    }catch{reply(400,{error:'Invalid or unsaved batch'})}
  });
});
server.listen(5197,'127.0.0.1',()=>{
  console.log('Vault archive bridge ready. Pairing code (keep private): '+pair);
  console.log('Encryption key: '+path.join(home,'archive.key')+' (back up securely; never upload it)');
  console.log('Encrypted pending batches upload every five minutes to '+repo);
  void flush();setInterval(flush,300000);
});
