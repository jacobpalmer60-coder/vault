'use strict';
// Runner-local sharing only. Raw responses never enter the persistent Actions cache.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const dir=process.env.SLEEPER_ENDPOINT_CACHE;
const allowed=p=>/^\/league\/\d+(?:\/(?:transactions\/(?:[1-9]|1[0-8])|drafts|users))?$/.test(p)||/^\/draft\/\d+\/picks$/.test(p);
const valid=(p,v)=>p.match(/^\/league\/\d+$/)?v&&typeof v==='object'&&!Array.isArray(v)&&String(v.league_id)===p.split('/')[2]:Array.isArray(v);
function file(p){return path.join(dir,crypto.createHash('sha256').update(p).digest('hex')+'.json');}
function write(p,v){if(!dir||!allowed(p)||!valid(p,v))return;try{fs.mkdirSync(dir,{recursive:true,mode:0o700});const f=file(p);fs.writeFileSync(f+'.tmp',JSON.stringify({at:Date.now(),value:v}),{mode:0o600});fs.renameSync(f+'.tmp',f);}catch{/* cache optional */}}
function readEntry(p){if(!dir||!allowed(p))return null;try{const x=JSON.parse(fs.readFileSync(file(p),'utf8'));if(Date.now()-x.at>3600000||!valid(p,x.value))return null;return x;}catch{return null;}}
function read(p){return readEntry(p)?.value??null;}
module.exports={read,readEntry,write};
