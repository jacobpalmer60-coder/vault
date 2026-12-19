// Two-phase per-file promotion under the existing single-writer workflow.
// Only uploaded YYYY.json.gz assets are reader-visible. A rename is NOT a
// multi-file transaction. Never advance the checkpoint on partial success.
'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const season=/^20\d\d\.json\.gz$/;
const sha=file=>'sha256:'+crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function requireThat(ok){if(!ok)throw Error('Archive publication conflict or incomplete transfer')}
function checked(a){requireThat(a?.state==='uploaded'&&a.size>0&&/^sha256:[0-9a-f]{64}$/.test(a.digest));return a}
function canonical(assets){
 const out={};
 for(const a of assets)if(season.test(a.name)){
  requireThat(!out[a.name]);out[a.name]=checked(a).digest;
 }
 return out;
}
function recover(api){
 const assets=api.list();
 for(const a of assets){
  if(!a.name.endsWith('.previous'))continue;
  const name=a.name.slice(0,-9);
  if(!season.test(name)||assets.some(x=>x.name===name))continue;
  api.rename(checked(a).id,name);
  requireThat(canonical(api.list())[name]===a.digest);
 }
}
function promote(api,name,file,expected,digest){
 requireThat(season.test(name));
 const stage=name+'.pending',prev=name+'.previous';
 const before=api.list(),find=(a,n)=>a.find(x=>x.name===n);
 requireThat(canonical(before)[name]===expected);
 if(digest===expected)return false;
 const leftover=find(before,stage);
 // Never overwrite an interrupted candidate whose origin is unknown.
 if(leftover)requireThat(checked(leftover).digest===digest);
 else api.upload(file,stage);
 const prepared=api.list(),candidate=checked(find(prepared,stage));
 requireThat(candidate.digest===digest&&canonical(prepared)[name]===expected);
 const old=find(prepared,name),prior=find(prepared,prev);
 if(prior){
  requireThat(old&&checked(prior)&&checked(old));
  // Only rotate the previous copy after a verified, guarded successor is staged.
  api.remove(prior.id);
 }
 if(old)api.rename(old.id,prev);
 try{
  api.rename(candidate.id,name);
  requireThat(canonical(api.list())[name]===digest);
 }catch(e){
  recover(api);
  throw e;
 }
 return true;
}
// A single asset timestamp can be fresh even when another season was
// interrupted. Bind a completion label to the whole verified canonical set.
function completion(assets,day){
 const files=canonical(assets),names=Object.keys(files).sort();
 requireThat(names.length&&!assets.some(a=>/^20\d\d\.json\.gz\.pending$/.test(a.name)));
 const hash=crypto.createHash('sha256').update(JSON.stringify(names.map(n=>[n,files[n]]))).digest('hex');
 const anchor=assets.find(a=>a.name===names[0]);
 const label='vault-backup-'+day+'-'+hash;
 return {anchor,label,complete:anchor.label===label};
}
module.exports={canonical,promote,recover,completion};
if(require.main===module){
 const [mode,tag,receipt]=process.argv.slice(2);
 requireThat(['sleeper-trades','sleeper-trades-backup'].includes(tag));
 const dir=mode==='check'&&process.argv[5]||'data/sleeper-trades',repo=process.env.GITHUB_REPOSITORY;
 const gh=(...args)=>cp.execFileSync('gh',args,{encoding:'utf8',timeout:180000});
 const endpoint=id=>'repos/'+repo+'/releases/assets/'+id;
 const api={
  list:()=>JSON.parse(gh('api','repos/'+repo+'/releases/tags/'+tag)).assets,
  rename:(id,name)=>gh('api','-X','PATCH',endpoint(id),'-f','name='+name,'--silent'),
  remove:id=>gh('api','-X','DELETE',endpoint(id),'--silent'),
  upload:(file,name)=>{
   const tmp=path.join(process.env.RUNNER_TEMP,name);
   fs.copyFileSync(file,tmp);
   for(let i=0;i<3;i++){
    try{gh('release','upload',tag,tmp);return}
    catch(e){
     if(api.list().some(a=>a.name===name))return;
     if(i===2)throw e;
     Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15000*(1+i));
    }
   }
  }
 };
 if(mode==='due'){
  requireThat(tag==='sleeper-trades-backup');
  recover(api);
  const assets=api.list();
  const done=!assets.some(a=>/^20\d\d\.json\.gz\.pending$/.test(a.name))&&
      completion(assets,new Date().toISOString().slice(0,10)).complete;
  console.log(done?'complete':'due');
 }else if(mode==='pin'){
  recover(api);
  fs.writeFileSync(receipt,JSON.stringify(canonical(api.list())),{mode:0o600});
 }else{
  const before=JSON.parse(fs.readFileSync(receipt)),local={};
  if(mode==='one'){
   const file=process.argv[5];requireThat(before[path.basename(file)]===sha(file));process.exit(0);
  }
  for(const name of fs.readdirSync(dir).filter(n=>season.test(n)))local[name]=sha(path.join(dir,name));
  requireThat(Object.keys(before).every(n=>local[n])&&Object.keys(local).length);
  if(mode==='check'){
   for(const [n,d] of Object.entries(before))requireThat(local[n]===d);
  }else{
   requireThat(mode==='publish');
   for(const [n,d] of Object.entries(local))if(before[n]!==d){
    promote(api,n,path.join(dir,n),before[n],d);
    console.log('Verified',tag,n,d);
   }
   const assets=api.list(),final=canonical(assets);
   requireThat(Object.keys(final).length===Object.keys(local).length&&Object.keys(local).every(n=>local[n]===final[n]));
   if(tag==='sleeper-trades-backup'){
    const day=new Date().toISOString().slice(0,10);
    const {anchor,label}=completion(assets,day);
    requireThat(!anchor.label||anchor.label.startsWith('vault-backup-'));
    gh('api','-X','PATCH',endpoint(anchor.id),'-f','label='+label,'--silent');
    requireThat(completion(api.list(),day).complete);
    console.log('Verified daily backup',day,Object.keys(final).length,'seasons');
   }
   fs.writeFileSync(receipt,JSON.stringify(final),{mode:0o600});
  }
 }
}
