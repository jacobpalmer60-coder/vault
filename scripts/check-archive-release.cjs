'use strict';
const assert=require('node:assert/strict');
const {canonical,promote,recover}=require('./archive-release.cjs');
const name='2026.json.gz',a='sha256:'+'1'.repeat(64),b='sha256:'+'2'.repeat(64);
function fixture(){
 let id=0;
 const rows=[],upload=(digest,name)=>rows.push({id:++id,name,digest,state:'uploaded',size:100});
 upload(a,name);
 return {upload,list:()=>structuredClone(rows),remove:i=>rows.splice(rows.findIndex(x=>x.id===i),1),
  rename(i,n){assert(!rows.some(x=>x.name===n));rows.find(x=>x.id===i).name=n}};
}
let api=fixture();
assert.throws(()=>promote(api,name,b,b,b));
assert.throws(()=>promote(api,name,'bad',a,b));
assert.equal(canonical(api.list())[name],a);
api=fixture();
const rename=api.rename;
api.rename=(id,n)=>{if(id===2)throw Error('interrupted');rename(id,n)};
assert.throws(()=>promote(api,name,b,a,b),/interrupted/);
assert.equal(canonical(api.list())[name],a);
api.rename=rename;
assert(promote(api,name,b,a,b));
assert(!promote(api,name,b,b,b));
assert.equal(api.list().length,2);
assert(promote(api,name,a,b,a));assert.equal(api.list().length,2);
api.rename(api.list().find(x=>x.name===name).id,name+'.pending');
recover(api);assert.equal(canonical(api.list())[name],b);
assert.throws(()=>canonical([{name,state:'starter',size:0}]));
console.log('PASS verified promotion, interrupted rename recovery, bounded rotation, stale writer, idempotence');
const check=require('./checkpoint-inputs.cjs');
const market={seenLeagues:{a:1},seenUsers:{},leagues:[],users:[]},league={done:[],known:[]};
assert.doesNotThrow(()=>check(market,league));
for(const bad of [null,{},[]]){
 assert.throws(()=>check(bad,league));assert.throws(()=>check(market,bad));
}
const {completion}=require('./archive-release.cjs');
const day='2026-12-21';
api=fixture();
api.upload(b,'2025.json.gz');
const batch=api.list();
const receipt=completion(batch,day);
assert(!receipt.complete);
receipt.anchor.label=receipt.label;
assert(completion([...batch].reverse(),day).complete);
assert(!completion(batch,'2026-12-22').complete);
assert(!completion(batch.slice(1),day).complete);
batch[0].digest=b;
assert(!completion(batch,day).complete);
assert.throws(()=>completion([...batch,{name:name+'.pending'}],day));
console.log('PASS daily completion requires all canonical digests with no pending candidate');
