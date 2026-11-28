'use strict';
const assert=require('node:assert/strict');
const {assess,normalize,AXES}=require('../research/dynamic-trade-grade');
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
const score=(v,r,t,opts)=>assess({value:v,roster:r,timeline:t},opts).score;
approx(score(0,0,0),50);
approx(normalize(100,100),.5);
approx(normalize(-100,100),-.5);
assert.equal(normalize(null,100),null);
assert.throws(()=>normalize(1,0));
for(const axis of AXES){
  const input={value:-.2,roster:-.2,timeline:-.2,[axis]:.9};
  const r=assess(input);
  assert.ok(r.score>85,axis+' can independently dominate');
  assert.deepEqual(r.dominant,[axis]);
  assert.ok(r.shares[axis]>.9);
  assert.ok(r.conflicting);
}
assert.ok(score(-.9,.2,.2)<15,'a severe overpay is not erased by small gains');
assert.ok(score(-.2,.85,.5)>85,'major roster upgrade can justify modest cost');
assert.ok(score(-.2,-.15,.9)>85,'large timeline benefit can justify modest cost');
approx(score(.9,-.9,0),50);
assert.ok(score(.6,.6,.6)>score(.6,0,0));
for(const v of [-1,-.5,0,.5,1])for(const r of [-1,-.5,0,.5,1])for(const t of [-1,-.5,0,.5,1]){
  approx(score(v,r,t)+score(-v,-r,-t),100);
  for(const k of AXES){
    const x={value:v,roster:r,timeline:t},a=assess(x).score;
    x[k]=Math.min(1,x[k]+.1);
    assert.ok(assess(x).score>=a-1e-10,'monotonic '+k);
  }
}
const incomplete=assess({value:.9,roster:.2,timeline:null});
assert.equal(incomplete.score,null);
assert.deepEqual(incomplete.missing,['timeline']);
assert.ok(incomplete.scoreRange[0]<=score(.9,.2,0)&&incomplete.scoreRange[1]>=score(.9,.2,0));
const interval=assess({value:{estimate:.6,lower:.3,upper:.8},roster:0,timeline:0});
assert.ok(interval.scoreRange[0]<interval.score&&interval.score<interval.scoreRange[1]);
assert.throws(()=>assess({value:2,roster:0,timeline:0}));
assert.throws(()=>assess({value:{estimate:.5,lower:.6,upper:.8}}));
assert.equal(assess({value:0,roster:0,timeline:0}).calibrated,false);
console.log('PASS dynamic dominance for all three axes, opposition, monotonicity, reversal, uncertainty and invalid inputs');
