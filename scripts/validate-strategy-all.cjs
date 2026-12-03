#!/usr/bin/env node
'use strict';
// One read-only local validation entry point. Never deploys or uploads data.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const [league,output,expected]=process.argv.slice(2);
if(!/^\d+$/.test(league||'')||!output||!/^[a-f0-9]{40}$/i.test(expected||'')){
 console.error('Usage: node scripts/validate-strategy-all.cjs LEAGUE_ID REPORT_PATH EXPECTED_COMMIT');process.exit(2);
}
const dest=path.resolve(output);
if(dest===root||dest.startsWith(root+path.sep)){console.error('Report must be outside the checkout');process.exit(2);}
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const report={kind:'vault-combined-strategy-validation',schema:1,generated:new Date().toISOString(),league,expectedCommit:expected,commit:null,checks:[],historicalAudit:null,coverage:null,passed:false};
let tmp;
function save(){fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(report,null,2)+'\n');console.log('Combined report: '+dest);}
function run(name,script,args=[],timeout=120000){
 console.log('\n=== '+name+' ===');
 const start=Date.now();
 const result=spawnSync(process.execPath,[path.join(root,'scripts',script),...args],{cwd:root,encoding:'utf8',timeout,maxBuffer:32*1024*1024,windowsHide:true});
 const check={name,script,passed:result.status===0&&!result.error,exitCode:result.status,signal:result.signal,error:result.error?.message??null,durationMs:Date.now()-start,stdout:result.stdout||'',stderr:result.stderr||''};
 report.checks.push(check);
 console.log(check.passed?'PASS':'FAIL');if(check.stdout)console.log(check.stdout);if(check.stderr)console.error(check.stderr);
 return check;
}
try{
 report.commit=git('rev-parse','HEAD');
 if(report.commit!==expected)throw Error('Wrong commit: '+report.commit);
 if(git('status','--porcelain','--untracked-files=no'))throw Error('Tracked files differ from the verified commit');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vault-strategy-'));
 run('Historical strategy regression','check-historical-strategy.cjs');
 run('Site-wide shared grading regression','check-sitewide-grading.cjs');
 const auditPath=path.join(tmp,'league-audit.json');
 const auditCheck=run('Real league browser audit','audit-local-roster-timeline.cjs',[league,auditPath],900000);
 if(fs.existsSync(auditPath)){
  const a=JSON.parse(fs.readFileSync(auditPath,'utf8'));
  report.historicalAudit=a;
  const sides=a.rows.flatMap(r=>r.sides).filter(s=>s.gradeBasis==='estimated strategy');
  const sameCommit=a.commit===expected&&a.league===league;
  const consistent=a.gradedTrades===a.rows.length&&a.gradedTrades*2===a.strategicSides+a.priceOnlySides&&a.strategicSides===sides.length;
  const windows=sides.every(s=>s.windowBasis!=='historical production-only proxy'||Array.isArray(s.windowMargins)&&s.windowMargins.length===5);
  const rank=sides.every(s=>!s.standing||Object.hasOwn(s.standing,'draftRank'));
  const phases=!!a.phaseCoverage&&Number.isInteger(a.phaseCoverage.draftRewindTrades)&&Number.isInteger(a.phaseCoverage.portfolioTrades)&&Number.isInteger(a.phaseCoverage.rookieProxyTrades);
  report.checks.push({name:'Report integrity',passed:sameCommit&&consistent&&windows&&rank&&phases&&a.missingRoster===0&&a.missingTimeline===0&&Array.isArray(a.errors)&&!a.errors.length&&Array.isArray(a.violations)&&!a.violations.length,details:{sameCommit,consistent,windows,rank,phases}});
  report.coverage={recorded:a.recordedTradeCount,priceGraded:a.gradedTrades,strategyGradedTrades:a.rows.filter(r=>r.sides.every(s=>s.gradeBasis==='estimated strategy')).length,priceOnlySides:a.priceOnlySides,partialStrategySides:a.partialEvidence,verifiedPickTransfers:a.verifiedPickTransfers,unavailableReasons:a.unavailableReasons,windowPatterns:a.windowPatterns,missingRoster:a.missingRoster,missingTimeline:a.missingTimeline,phaseCoverage:a.phaseCoverage,modelCalibration:'not established'};
  if(league==='1313454100225990656'){
   const baseline={recorded:29,priceGraded:24,strategyGradedTrades:13,priceOnlySides:22,partialStrategySides:25,verifiedPickTransfers:11};
   report.v5Comparison={baseline,delta:Object.fromEntries(Object.entries(baseline).map(([k,v])=>[k,report.coverage[k]-v])),baselineCommit:'6a5b6a1eb93289ecb309684a00b998df398ae542',note:'Coverage comparison only; new transactions may change totals.'};
  }
 }else{report.checks.push({name:'Report integrity',passed:false,error:'No browser audit report produced'});}
 report.passed=report.checks.length===4&&report.checks.every(c=>c.passed);
}catch(e){report.error=e.stack||String(e);}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});save();}
process.exitCode=report.passed?0:1;
