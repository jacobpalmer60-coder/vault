'use strict';
// Reconcile one publication, never a later collector watermark.
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..','data','market-history')+'/';
const read=f=>JSON.parse(fs.readFileSync(root+f+'.json'));
const formats=['oneQB','oneQB_tep','oneQB_tepp','sf','sf_tep','sf_tepp'];
let sums={crawled:0,priced:0},receipt;

for(const fmt of formats){
 const x=read(fmt);
 if(!x.coverage.archiveRouting)throw Error('Older report');
 if(!receipt)receipt=x.coverage.archiveRouting;
 assert.deepEqual(receipt,x.coverage.archiveRouting);
 for(const k in sums)sums[k]+=x.trades[k];
 const n=Object.values(x.coverage.byReason).reduce((a,b)=>a+b,0);
 assert.equal(n+x.trades.priced,x.trades.crawled);
 assert.equal(Object.values(x.coverage.byYear).reduce((s,v)=>s+v.crawled,0),x.trades.crawled);
 assert.equal(Object.values(x.coverage.byYear).reduce((s,v)=>s+v.priced,0),x.trades.priced);
}
const raw=Object.values(receipt).reduce((a,x)=>a+x.total,0),unmapped=Object.values(receipt).reduce((a,x)=>a+x.missingFormat,0);
for(const file of Object.values(receipt)){
 for(const k of ['total','missingFormat','routed'])assert(Number.isSafeInteger(file[k])&&file[k]>=0);
 assert.equal(file.total,file.missingFormat+file.routed);
}
assert.equal(raw-unmapped,sums.crawled);
const lab=read('trade-lab-current');assert.equal(lab.crawled,sums.crawled);assert.equal(lab.priced,sums.priced);
console.log({raw,unmapped,...sums,excluded:sums.crawled-sums.priced});
