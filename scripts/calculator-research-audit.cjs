#!/usr/bin/env node
// Owner-only, offline comparison of opted-in calculator evidence. No network,
// no mutation of the grading engine, no private record data in stdout.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const args=process.argv.slice(2);
const input=args[0];
if(!input){console.error('Usage: node scripts/calculator-research-audit.cjs <private-evaluations.jsonl> [--core candidate-vault-core.js] [--completed private-sleeper-transactions.jsonl]');process.exit(2)}
const opt=k=>{const i=args.indexOf(k);return i<0?null:args[i+1]};
const core=opt('--core')||path.resolve(__dirname,'../vault-core.js');
function readRecords(file){
  const raw=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim();
  if(!raw)return [];
  let data;
  try{data=JSON.parse(raw)}catch{data=raw.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))}
  if(Array.isArray(data)&&data.every(x=>Array.isArray(x?.results)))return data.flatMap(x=>x.results);
  if(Array.isArray(data))return data;
  if(Array.isArray(data.result)&&data.result.every(x=>Array.isArray(x?.results)))return data.result.flatMap(x=>x.results);
  if(Array.isArray(data.results))return data.results;
  return [data];
}
function getEngine(file){
  const source=fs.readFileSync(file,'utf8');
  const a=source.indexOf('const VAULT_CONFIG ='),b=source.indexOf('const Vault =');
  const start=source.indexOf('  provisionalTradeScore(price,context){'),end=source.indexOf('  // The live path fails closed.',start);
  if(a<0||b<=a||start<0||end<=start)throw Error('Candidate core does not expose the expected decision method; adapt the replay adapter explicitly.');
  const method=source.slice(start,end).trim().replace(/,$/,'');
  return vm.runInNewContext(source.slice(a,b)+'\n({'+method+'}).provisionalTradeScore',{}, {timeout:1000});
}
const score=getEngine(core), finite=x=>typeof x==='number'&&Number.isFinite(x);
const direction=(x,band)=>!finite(x)?null:x>=band?1:x<=-band?-1:0;
const seen=new Set(), records=[];
for(const item of readRecords(input)){
  const p=typeof item.payload==='string'?JSON.parse(item.payload):item.payload||item;
  if(p?.schema!==1||!Array.isArray(p.sides)||p.sides.length!==2)continue;
  const id=item.id||JSON.stringify(p);if(seen.has(id))continue;seen.add(id);records.push(p);
}
const buckets=new Map();
let replayed=0,excluded=0,mismatch=0;
for(const p of records)for(const side of p.sides){
  const g=side.grade||{}, key=JSON.stringify([p.engine||'unknown',p.priceModel||'unknown',g.mode||'unknown']);
  if(!buckets.has(key))buckets.set(key,{engine:p.engine||'unknown',priceModel:p.priceModel||'unknown',mode:g.mode||'unknown',sides:0,scored:0,priceComparison:0,priceDisagreements:0,replayed:0,candidateChanges:0,candidateUnavailable:0});
  const x=buckets.get(key);x.sides++;
  if(finite(g.score))x.scored++;
  const pd=direction(g.pricePct,14),sd=direction(g.score,6);
  if(pd!==null&&sd!==null){x.priceComparison++;if(pd!==sd)x.priceDisagreements++}
  if(![2,3].includes(p.auditVersion)||g.ordinal!==true||!g.provisional?.profile||!finite(g.pricePct)||!finite(g.score)){excluded++;continue}
  let candidate=null;
  try{candidate=score(g.pricePct,g.provisional)}catch{}
  if(!candidate||!finite(candidate.score)||candidate.ordinal!==true){x.candidateUnavailable++;excluded++;continue}
  replayed++;x.replayed++;
  const changed=Math.abs(candidate.score-g.score)>1e-8||candidate.decision!==g.decision||
    ['rosterCredit','timelineCredit'].some(k=>finite(candidate[k])!==finite(g[k])||(finite(candidate[k])&&Math.abs(candidate[k]-g[k])>1e-7));
  if(changed){mismatch++;x.candidateChanges++}
}
function packageKey(sides){
  return JSON.stringify(sides.map(s=>[String(s.id),s.keys.map(String).sort()]).sort((a,b)=>a[0].localeCompare(b[0])));
}
function evaluationKey(p){return p.league+'|'+packageKey(p.sides.map(s=>({id:s.id,keys:s.received.map(a=>a.key)})))}
function tradeKey(tx){
  const ids=tx.roster_ids?.map(String);
  if(tx.status!=='complete'||tx.type!=='trade'||ids?.length!==2||!tx.league_id)return null;
  const sides=ids.map(id=>({id,keys:Object.entries(tx.adds||{}).filter(([,v])=>String(v)===id).map(([p])=>'p_'+p)}));
  for(const pk of tx.draft_picks||[]){const s=sides.find(s=>s.id===String(pk.owner_id));if(!s||!pk.season||!pk.round||pk.roster_id==null)return null;s.keys.push('k_'+pk.season+'-'+pk.round+'-'+pk.roster_id)}
  if(sides.some(s=>!s.keys.length))return null;
  if(sides.reduce((n,s)=>n+s.keys.length,0)!==Object.keys(tx.adds||{}).length+(tx.draft_picks||[]).length)return null;
  return String(tx.league_id)+'|'+packageKey(sides);
}
let matching=null;
const completed=opt('--completed');
if(completed){
  const byPackage=new Map(),eligible=new Set();
  for(const p of records){const k=evaluationKey(p);if(!byPackage.has(k))byPackage.set(k,[]);byPackage.get(k).push(p)}
  const distinct=new Set();let checked=0,matched=0,ambiguous=0;
  const verified=readRecords(completed).filter(t=>t?.transaction_id!=null&&t.status==='complete'&&t.type==='trade').sort((a,b)=>Number(a.status_updated)-Number(b.status_updated));
  for(const tx of verified){
    const id=String(tx.league_id)+'|'+String(tx.transaction_id);if(distinct.has(id))continue;distinct.add(id);
    const key=tradeKey(tx),at=Number(tx.status_updated);if(!key||!Number.isSafeInteger(at)||at<=0)continue;
    checked++;
    const possible=(byPackage.get(key)||[]).filter(p=>!eligible.has(p)&&Number.isFinite(p.at)&&p.at<=at&&at-p.at<=7*86400000).sort((a,b)=>b.at-a.at);
    if(!possible.length)continue;
    matched++;if(possible.length>1)ambiguous++;
    // All eligible revisions belong to this observed package; don't match them again.
    for(const p of possible)eligible.add(p);
  }
  matching={checkedCompletedTrades:checked,matchedCompletedTrades:matched,matchedWithMultiplePriorRevisions:ambiguous,eligibleEvaluationRecords:eligible.size,unmatchedEvaluationRecords:records.length-eligible.size};
}
console.log(JSON.stringify({schema:1,evaluations:records.length,sides:records.length*2,replayed,excluded,candidateDifferences:mismatch,groups:[...buckets.values()],matching,notes:[
  'Calculator submissions are unverified intent evidence, never counted as market trades.',
  'Candidate differences are regression signals, not demonstrated accuracy improvements.',
  'Same-engine replay requires frozen source/version; this script compares decision inputs, not the entire valuation calculation.',
  'Completed-trade matching requires exact league/package and a verified completion time within seven days; unmatched does not mean rejected.'
]},null,2));
