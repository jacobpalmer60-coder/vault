#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
function build(market,grade,recovery,available,now){
 const formats=['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'],count=x=>Number.isSafeInteger(x)&&x>=0,finite=Number.isFinite,rate=(n,d)=>d?Math.round(10000*n/d)/100:null;
 const reasonKeys=['missing_pick_price','missing_player_price','missing_player_metadata','empty_non_negligible_side'];
 const reasons=(row)=>{if(!row||!count(row.crawled)||!count(row.priced)||row.priced>row.crawled||!row.byReason||Object.values(row.byReason).some(n=>!count(n))||Object.values(row.byReason).reduce((a,b)=>a+b,0)!==row.crawled-row.priced)return null;
 return {crawled:row.crawled,priced:row.priced,coverage:rate(row.priced,row.crawled),excluded:row.crawled-row.priced,reasons:Object.fromEntries(reasonKeys.map(k=>[k,Object.entries(row.byReason).reduce((n,[key,v])=>n+(key.split('+').includes(k)?v:0),0)]))}};
 const cohorts=[],priorities=[];
 for(const [year,row] of Object.entries(market?.pricingCoverage?.byYear||{})){
  if(!/^20[0-9]{2}$/.test(year)||Number(year)<2024)continue;const r=reasons(row);if(r)cohorts.push({year:Number(year),format:'all',...r});
 }
 for(const f of formats)for(const [year,row] of Object.entries(market?.pricingCoverage?.formats?.[f]?.byYear||{})){
  if(!/^20[0-9]{2}$/.test(year)||Number(year)<2024)continue;const r=reasons(row);if(r)cohorts.push({year:Number(year),format:f,...r});
 }
 const gradeFormats=formats.map(f=>{
  const t=grade?.formats?.[f],valid=t&&typeof t==='object'&&!Array.isArray(t);
  const entries=valid?Object.entries(t):[],invalid=entries.filter(([k,v])=>!(/^(n:.+|k:20[0-9]{2}-[0-9]+)$/.test(k)&&finite(v)&&v>-100)).length;
  const extremes=entries.filter(([k,v])=>finite(v)&&Math.abs(v)>=100).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
  return {format:f,entries:entries.length,invalid,large:extremes.length,largest:extremes.slice(0,5).map(([asset,premium])=>({asset,premium}))};
 });
 const current=cohorts.filter(r=>r.format==='all');
 const reasonTotals=Object.fromEntries(reasonKeys.map(k=>[k,current.reduce((n,r)=>n+r.reasons[k],0)]));
 const names={missing_player_price:'Recover historical player prices',missing_pick_price:'Recover historical pick prices',missing_player_metadata:'Resolve missing player metadata',empty_non_negligible_side:'Inspect negligible-value side exclusions'};
 for(const k of reasonKeys)if(reasonTotals[k])priorities.push({pillar:'Price',state:'review',title:names[k],detail:reasonTotals[k].toLocaleString('en-US')+' affected trades in 2024+ archive; reasons can overlap.',count:reasonTotals[k]});
 priorities.sort((a,b)=>b.count-a.count);
 for(const f of gradeFormats){if(f.invalid||!f.entries)priorities.unshift({pillar:'Price',state:'invalid',title:'Grade table integrity: '+f.format,detail:f.invalid+' invalid entries; '+f.entries+' total.'});else if(f.large)priorities.push({pillar:'Price',state:'review',title:'Large market premiums: '+f.format,detail:f.large+' absolute adjustments ≥100%; investigate sample support, not a proven pricing error.',count:f.large});}
 const recoveryRows=Object.entries(recovery?.historical||{}).filter(([y,r])=>/^20[0-9]{2}$/.test(y)&&count(r.planned)&&count(r.completed)&&count(r.remainingTarget)&&r.completed+r.remainingTarget===r.planned).map(([year,r])=>({year:Number(year),planned:r.planned,completed:r.completed,remaining:r.remainingTarget}));
 for(const r of recoveryRows)if(r.remaining)priorities.push({pillar:'Roster / Timeline',state:'review',title:'Historical context collection '+r.year,detail:r.remaining.toLocaleString('en-US')+' additional targets outstanding; collection does not prove verified reconstruction.',count:r.remaining});
 for(const [key,pillar,title] of [['comparables','Price','Comparable pricing and market outcomes'],['team','Roster','Observed wins and scoring'],['shadow','Price','Prospective pricing challenger'],['strategy','Roster / Timeline','Strict held-out strategic model audit']]){
  const strategy=key==='strategy'?available.strategyReport:null;
  const emptyStrategy=strategy?.kind==='control-strategy-validation'&&strategy.coverage?.complete===0;
  const team=key==='team'?available.teamReport:null;
  priorities.push({pillar,state:emptyStrategy?'pending':available[key]?'review':'pending',title,detail:emptyStrategy?'Strict scoring evidence not yet eligible: '+strategy.coverage.total+' judgments examined; '+strategy.coverage.unverified+' failed strict provenance or complete-price eligibility. No accuracy claim.':team?.kind==='observed-team-outcomes'&&Array.isArray(team.rows)?team.rows.length+' aggregate outcome cohorts from '+team.years.join(', ')+'; descriptive, not causal or predictive validation.':available[key]?'Evidence file present; inspect its separate validation and coverage results.':'Required research publication is missing. No accuracy claim is possible.'});
 }
 priorities.push({pillar:'Timeline',state:'pending',title:'Future asset utility and competitive window',detail:'Observed scoring or market-price retention does not validate a timeline forecast; separate chronological held-out target required.'});
 return {schema:1,kind:'control-model-priorities',builtAt:now,sourceAt:{market:market?.sourceUpdated||null,grade:grade?.updated||null,recovery:recovery?.generated||null},cohorts,gradeFormats,recovery:recoveryRows,priorities,scope:'Descriptive coverage and diagnostic review leads, not causal effects or proof of model underperformance. Missing inputs are explicit; no formula changes.'};
}
if(require.main===module){
 const root=path.join(__dirname,'..','data'),dir=path.join(root,'market-history');
 const read=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):null;
 const exists=f=>fs.existsSync(path.join(dir,f));
 const now=new Date().toISOString();
 const report=build(read(path.join(dir,'trade-lab-current.json')),read(path.join(root,'grade-values.json')),read(path.join(dir,'historical-recovery-coverage.json')),{comparables:exists('comparables/'+new Date().getUTCFullYear()+'.json'),team:exists('team-outcomes.json'),shadow:exists('control-price-shadow.json'),strategy:exists('control-strategy-validation.json'),strategyReport:read(path.join(dir,'control-strategy-validation.json')),teamReport:read(path.join(dir,'team-outcomes.json'))},now);
 const json=JSON.stringify(report);if(Buffer.byteLength(json)>65536)throw Error('Priority report size cap');
 const out=path.join(dir,'control-model-priorities.json');fs.writeFileSync(out+'.tmp',json);fs.renameSync(out+'.tmp',out);console.log('Published '+report.priorities.length+' review and coverage priorities');
}
module.exports={build};
