'use strict';
// One unfinished historical league per season, authenticated and encrypted.
// Never writes raw endpoint data or raw league IDs into persistent cache.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const cache=require('./sleeper-endpoint-cache.js');
const MAX_AGE=7*86400000;
function open({file,keyHex,digest,season,id,fetchEndpoint}){
 const enabled=/^[0-9a-f]{64}$/i.test(keyHex||'');
 const key=enabled?Buffer.from(keyHex,'hex'):null;
 let saved=null;
 if(enabled&&fs.existsSync(file)){
  try{
   const b=fs.readFileSync(file);
   if(b.subarray(0,4).toString()!=='VHC1')throw Error('bad header');
   const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(4,16));d.setAuthTag(b.subarray(16,32));
   const x=JSON.parse(Buffer.concat([d.update(b.subarray(32)),d.final()]));
   if(x.digest===digest&&x.season===season&&x.id===id&&Date.now()-x.started>=0&&Date.now()-x.started<=MAX_AGE&&x.responses&&typeof x.responses==='object')saved=x;
  }catch{/* unreadable checkpoint is never counted as coverage */}
 }
 const state=saved||{digest,season,id,started:Date.now(),responses:{}};
 let reused=0;
 const at={};
 async function read(p){
  if(Object.hasOwn(state.responses,p)){reused++;const x=state.responses[p];at[p]=x.at;return x.value;}
  const cached=cache.readEntry(p);
  const value=cached?cached.value:await fetchEndpoint(p);
  if(cached)reused++;
  if(value!==null&&value!==undefined&&(Array.isArray(value)||typeof value==='object')){
   const when=cached?cached.at:Date.now();
   state.responses[p]={at:when,value};at[p]=when;
  }
  return value;
 }
 function persist(){
  if(!enabled||!Object.keys(state.responses).length)return;
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);
  const body=Buffer.concat([c.update(JSON.stringify(state)),c.final()]);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file+'.tmp',Buffer.concat([Buffer.from('VHC1'),iv,c.getAuthTag(),body]),{mode:0o600});fs.renameSync(file+'.tmp',file);
 }
 function clear(){if(enabled)fs.rmSync(file,{force:true});}
 return {read,persist,clear,at,get reused(){return reused;}};
}
// Expose only a pending ID to the in-process scheduler; never log it.
function pending({file,keyHex,digest,season}){
 if(!/^[0-9a-f]{64}$/i.test(keyHex||'')||!fs.existsSync(file))return null;
 try{
  const b=fs.readFileSync(file);if(b.subarray(0,4).toString()!=='VHC1')return null;
  const d=crypto.createDecipheriv('aes-256-gcm',Buffer.from(keyHex,'hex'),b.subarray(4,16));d.setAuthTag(b.subarray(16,32));
  const x=JSON.parse(Buffer.concat([d.update(b.subarray(32)),d.final()]));
  return x.digest===digest&&x.season===season&&Date.now()-x.started>=0&&Date.now()-x.started<=MAX_AGE?x.id:null;
 }catch{return null;}
}
module.exports={open,pending};
