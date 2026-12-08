#!/usr/bin/env node
'use strict';
// Public research only. Git-blob hashes are content identities, not signatures.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=path.join(__dirname,'..','..','data','market-history'),files={};
for(const [prefix,folder] of [['archive','archive-lookup'],['comparable','comparables']]){
 const root=path.join(dir,folder);if(!fs.existsSync(root))continue;
 for(const name of fs.readdirSync(root).filter(n=>/^20[0-9]{2}\.json$/.test(n)&&Number(n.slice(0,4))>=2024)){
  const bytes=fs.readFileSync(path.join(root,name));if(bytes.length>8*1024*1024)continue;
  const hash=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  files[prefix+'-'+name.slice(0,4)]={hash};
 }
}
for(const [key,name] of [['team-outcomes','team-outcomes.json']]){
 const p=path.join(dir,name);if(!fs.existsSync(p))continue;const bytes=fs.readFileSync(p);if(bytes.length>8*1024*1024)continue;
 files[key]={hash:crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
}
const dest=path.join(dir,'public-manifest.json'),json=JSON.stringify({schema:1,algorithm:'git-blob-sha1',files});
if(fs.existsSync(dest)&&fs.readFileSync(dest,'utf8')===json){console.log('Public manifest unchanged');process.exit(0)}
fs.writeFileSync(dest+'.tmp',json);fs.renameSync(dest+'.tmp',dest);console.log('Public manifest: '+Object.keys(files).length+' research assets');
