'use strict';
const assert=require('node:assert/strict');
const {validate,append}=require('./grade-publication.cjs');
const current=require('../data/grade-values.json');
validate(current);
for(const bad of [null,'10',NaN,Infinity,-100]){
 const data=structuredClone(current);
 data.formats.sf['n:test']=bad;
 assert.throws(()=>validate(data),/premium/);
}
assert.throws(()=>validate({...current,formats:{sf:{'n:test':1}}}),/Incomplete/);
const h={dates:['2026-12-16'],tables:[{'n:test':5}]},table={'n:test':10.4};
assert(append(h,'2027-01-03T13:00:00Z',table));
assert.equal(h.dates.at(-1),'2027-01-04');
assert(!append(h,'2027-01-15',table));
assert(append(h,'2027-01-31',table));
assert(append(h,'2027-02-01',table));
assert.deepEqual(h.dates.slice(-2),['2027-02-01','2027-02-02']);
assert.throws(()=>append({...h,tables:[]},'2027-03-01',table),/Invalid/);
assert.throws(()=>append(h,'2027-03-01',{'n:test':-99.9}),/premium/);
console.log('PASS grade publication integrity, delayed build, rollover and rounding');
