'use strict';
function canonical(keys){
 if(!Array.isArray(keys)||!keys.length)return null;
 const out=keys.map(k=>{k=String(k);if(/^\d+$/.test(k))return k;if(/^p_\d+$/.test(k))return k.slice(2);if(/^p\d{4}-\d+$/.test(k))return k;const m=/^k_(\d{4})-(\d+)-\d+$/.exec(k);return m?'p'+m[1]+'-'+m[2]:null;});
 return out.some(k=>k===null)?null:out.sort().join('|');
}
function orientation(tr,row){
 if(!row||row.league!==tr[1]||row.date!==tr[0]||row.sides?.length!==2)return null;
 const a=canonical(tr[2]),b=canonical(tr[3]);
 if(!a||!b||a===b)return null;
 const [x,y]=row.sides;
 if(canonical(x.got)===a&&canonical(x.gave)===b&&canonical(y.got)===b&&canonical(y.gave)===a)return [x,y];
 if(canonical(y.got)===a&&canonical(y.gave)===b&&canonical(x.got)===b&&canonical(x.gave)===a)return [y,x];
 return null;
}
function observation(sides,signed,format,year,provenance){
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 if(!finite(signed)||!sides.every(s=>finite(s.verdict?.ptsPerWeek)&&finite(s.before?.opt)&&s.before.opt>0))return null;
 return sides.map((s,i)=>{
  const o=sides[1-i],gain=s.verdict.ptsPerWeek/s.before.opt*100;
  const pct=s.before.playoffPct;
  const competitiveness=!finite(pct)||pct<0||pct>100?'unknown':pct<20?'0–20':pct<50?'20–50':pct<80?'50–80':'80–100';
  const need=gain< -5?'loss >5%':gain< -1?'loss 1–5%':gain<=1?'within 1%':gain<=5?'gain 1–5%':'gain >5%';
  return {year,format,provenance,competitiveness,need,priceEdge:i?-signed:signed,relativeGain:gain,mode:s.verdict.mode||'unknown',
   // Projection and age/pick heuristic do not identify duration. Do not substitute.
   duration:null};
 });
}
module.exports={canonical,orientation,observation};
