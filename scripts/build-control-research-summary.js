#!/usr/bin/env node
'use strict';
// Compact audit summary derived from already-published evidence. No collection.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.join(__dirname,'..','data','market-history'),out=path.join(root,'control-research-summary.json');
const formats=['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'],count=x=>Number.isSafeInteger(x)&&x>=0,finite=Number.isFinite;
const read=f=>{if(!fs.existsSync(f))return null;return JSON.parse(fs.readFileSync(f,'utf8'))};
const years=Array.from({length:Math.max(0,new Date().getUTCFullYear()-2023)},(_,i)=>2024+i),comparables=[],issues=[];
for(const season of years){
 const d=read(path.join(root,'comparables',season+'.json'));if(!d){issues.push('Comparable '+season+' not published');continue}
 if(d.schema!==1||d.season!==season||!Array.isArray(d.audit)||!Array.isArray(d.rows)||!finite(Date.parse(d.builtAt))){issues.push('Comparable '+season+' invalid schema');continue}
 for(const f of formats){
  const a=d.audit.find(x=>x.format===f);if(!a||![a.population,a.sample,a.priced,a.oversize].every(count)||a.sample>a.population-a.oversize||a.priced>a.sample||a.sample>2000||![a.mature,a.observed].every(x=>Array.isArray(x)&&x.length===2&&x.every(count))||a.observed.some((n,i)=>n>a.mature[i]||n>a.priced)||a.mature.some(n=>n>a.sample)){issues.push('Comparable '+season+' '+f+' invalid coverage');continue}
  const weak=(a.groups||[]).flatMap(g=>/^[1-4][PMD]\|[1-4][PMD]$/.test(g.shape)?(g.horizons||[]).filter(h=>[90,365].includes(h.days)&&count(h.n)&&h.n>=30&&finite(h.gapAbsError)).map(h=>({shape:g.shape,days:h.days,n:h.n,error:h.gapAbsError})):[]).sort((x,y)=>y.error-x.error).slice(0,2);
  comparables.push({season,format:f,builtAt:d.builtAt,sample:a.sample,priced:a.priced,mature:a.mature,observed:a.observed,weak});
 }
}
const team=read(path.join(root,'team-outcomes.json'));let teamSummary=null;
if(team){
 if(team.schema!==1||team.kind!=='observed-team-outcomes'||!Array.isArray(team.rows)||!finite(Date.parse(team.builtAt)))issues.push('Team outcomes invalid schema');
 else{
  const valid=team.rows.every(r=>count(r.season)&&formats.includes(r.format)&&[2,4,6,8].includes(r.horizon)&&count(r.sides)&&r.sides>=100&&count(r.leagues)&&r.leagues>=30&&[r.beforePPG,r.afterPPG,r.deltaPPG,r.beforeWinRate,r.afterWinRate,r.deltaWinRate,r.meanWinsBefore,r.meanWinsAfter].every(finite)&&r.beforeWinRate>=0&&r.beforeWinRate<=100&&r.afterWinRate>=0&&r.afterWinRate<=100&&Math.abs(r.afterPPG-r.beforePPG-r.deltaPPG)<.03&&Math.abs(r.afterWinRate-r.beforeWinRate-r.deltaWinRate)<.03);
  if(!valid)issues.push('Team outcomes contain invalid or suppressed rows');
  else teamSummary={builtAt:team.builtAt,cohorts:team.rows.length,allCohorts:team.rows.filter(r=>r.shape==='all').map(r=>({season:r.season,format:r.format,horizon:r.horizon,sides:r.sides,leagues:r.leagues,deltaPPG:r.deltaPPG,deltaWinRate:r.deltaWinRate})),suppressed:count(team.suppressed)?team.suppressed:null};
 }
}
const result={schema:1,kind:'control-research-summary',builtAt:new Date().toISOString(),comparables,team:teamSummary,issues,scope:'Descriptive market retention and team outcomes; no validated roster or timeline predictive accuracy.'};
const json=JSON.stringify(result);if(Buffer.byteLength(json)>65536)throw Error('Control summary size cap');
fs.writeFileSync(out+'.tmp',json);fs.renameSync(out+'.tmp',out);
console.log('Control research summary: '+comparables.length+' format-season cohorts; '+(teamSummary?.cohorts||0)+' team-outcome cohorts; '+issues.length+' issues');
