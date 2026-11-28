'use strict';
// Research-only decision utility. Never a calibrated production grade.
// Inputs must be independent, directional, normalized evidence in [-1,1].
// Missing evidence is unknown, not zero. Both teams use the same function.
const AXES=Object.freeze(['value','roster','timeline']);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const inRange=x=>finite(x)&&Math.abs(x)<=1;
function normalize(raw,scale) {
  if(raw==null)return null;
  if(!finite(raw)||!finite(scale)||scale<=0)throw new RangeError('Finite raw evidence and positive scale required');
  return raw/(Math.abs(raw)+scale);
}
function parse(x) {
  if(x==null)return {estimate:null,lower:-1,upper:1};
  if(inRange(x))return {estimate:x,lower:x,upper:x};
  if(!x||!inRange(x.estimate)||!inRange(x.lower)||!inRange(x.upper)||
    x.lower>x.estimate||x.estimate>x.upper)throw new RangeError('Invalid normalized evidence or bounds');
  return {estimate:x.estimate,lower:x.lower,upper:x.upper};
}
function assess(signals,{power=2,sensitivity=1.5}={}) {
  if(!signals||!finite(power)||power<1||power>4||!finite(sensitivity)||sensitivity<=0)
    throw new RangeError('Invalid grade candidate parameters');
  const evidence=Object.fromEntries(AXES.map(k=>[k,parse(signals[k])]));
  const transform=x=>Math.sign(x)*Math.pow(Math.abs(x),power);
  const score=x=>50+50*Math.tanh(sensitivity*x);
  const contributions=Object.fromEntries(AXES.map(k=>[k,evidence[k].estimate===null?null:transform(evidence[k].estimate)]));
  const observed=AXES.filter(k=>contributions[k]!==null);
  const sum=observed.reduce((s,k)=>s+contributions[k],0);
  const magnitude=observed.reduce((s,k)=>s+Math.abs(contributions[k]),0);
  const shares=Object.fromEntries(AXES.map(k=>[k,contributions[k]===null||!magnitude?null:Math.abs(contributions[k])/magnitude]));
  const maximum=Math.max(0,...observed.map(k=>Math.abs(contributions[k])));
  const dominant=maximum?observed.filter(k=>Math.abs(contributions[k])===maximum):[];
  const low=AXES.reduce((s,k)=>s+transform(evidence[k].lower),0);
  const high=AXES.reduce((s,k)=>s+transform(evidence[k].upper),0);
  const complete=observed.length===AXES.length;
  return {status:complete?'research-candidate':'incomplete',score:complete?score(sum):null,
    scoreRange:[score(low),score(high)],evidence,contributions,shares,dominant,
    missing:AXES.filter(k=>!observed.includes(k)),
    conflicting:observed.some(k=>contributions[k]>0)&&observed.some(k=>contributions[k]<0),
    // This is not a probability, a letter grade, or an empirically fitted utility.
    calibrated:false,parameters:{power,sensitivity}};
}
module.exports={AXES,normalize,assess};
