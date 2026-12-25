'use strict';
// Only aggregates from already-published data. Stable output avoids a new
// Pages build when the scheduled source-receipt job finds no change.
const fs = require('node:fs');
const path = require('node:path');
const { atomicWriteFileSync } = require('./lib-atomic-write.cjs');
const formats = ['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'];
const count = x => x && typeof x === 'object' ? Object.keys(x).length : null;
const stamp = x => typeof x === 'string' && Number.isFinite(Date.parse(x)) ? x : null;
const valid = x => Number.isSafeInteger(x) && x >= 0;
const sum = xs => xs.length && xs.every(valid) ? xs.reduce((a,b)=>a+b,0) : null;
function summarize(read, months) {
  const market = name => read('market-history/'+name);
  const ktc=read('ktc-values'), proj=read('projections'), hist=read('history/players-sf');
  const picks=read('pick-value-history')?.snapshots, grade=read('grade-values');
  const dates=read('grade-values-history/sf')?.dates;
  const injury=read('injury-details'), seasons=read('player-history');
  const values={
    prices:{players:ktc?.players?.length,picks:ktc?.picks?.length,updated:stamp(ktc?.updated)},
    projections:{players:proj?.count ?? count(proj?.players),season:proj?.season,updated:stamp(proj?.updated)},
    history:{players:count(hist?.players),days:hist?.dates?.length,start:stamp(hist?.dates?.[0]),end:stamp(hist?.dates?.at(-1)),
      pickDays:picks?.length,pickStart:stamp(picks?.[0]?.date)},
    injury:{players:count(injury?.players),updated:stamp(injury?.updated)},
    totals:{players:count(seasons?.players),season:seasons?.seasons?.at(-1),updated:stamp(seasons?.generatedAt)},
    sleeper:count(read('sleeper-players')),
    grades:{sf:count(grade?.formats?.sf),oneQB:count(grade?.formats?.oneQB),updated:stamp(grade?.updated),start:stamp(dates?.[0]),end:stamp(dates?.at(-1))}
  };
  const qbs=['sf','oneQB'];
  const feeds=qbs.map(q=>read('ktc-trades-'+q));
  const tradeDates=feeds.flatMap(d=>d?.dates||[]).filter(stamp).sort();
  const totals=feeds.map(d=>d?.trades?.length);
  const complete=feeds.every(d=>d && valid(d.total) && d.total===sum(totals) && d.updated===feeds[0]?.updated);
  const days=new Set(), matches=[];
  for(const month of months) for(const q of qbs) {
    const file=read('market/'+q+'-'+month);
    if(!file?.days) matches.push(null);
    for(const [d,row] of Object.entries(file?.days||{})){days.add(d);matches.push(row?.n)}
  }
  const recent=qbs.map(q=>market('recent-'+q)?.trades?.length ?? null);
  const daily=qbs.map(q=>{
    const players=market('daily-'+q)?.players;
    if(!players)return null;
    const keys=Object.keys(players),picks=keys.filter(x=>x.startsWith('k:')).length;
    return {players:keys.length-picks,picks};
  });
  const trades={
    feed:complete?{count:sum(totals),start:tradeDates[0]?.slice(0,10),end:tradeDates.at(-1)?.slice(0,10),updated:stamp(feeds[0].updated)}:null,
    daily:{days:days.size||null,start:stamp([...days].sort()[0]),priced:sum(matches)},recent,total:sum(recent),
    players:daily.map(x=>x?.players??null),playerTotal:sum(daily.map(x=>x?.players)),picks:sum(daily.map(x=>x?.picks))
  };
  const current=market('trade-lab-current');
  const research={priced:current?.priced,crawled:current?.crawled,sourceUpdated:stamp(current?.sourceUpdated),
    dates:['trade-lab','insights','findings','player-history'].map(k=>stamp(market(k)?.updated))};
  const pricing=Object.fromEntries(formats.map(f=>{
    const d=market(f), years=Object.keys(d?.years||{}).filter(y=>/^20\d\d$/.test(y)).sort();
    const {priced,crawled}=d?.trades||{};
    return [f,valid(priced)&&valid(crawled)&&priced<=crawled?{priced,crawled,leagues:d.leagues,updated:stamp(d.updated),years}:null];
  }));
  return {schema:1,values,trades,research,pricing};
}
function build(root) {
  const read=name=>{
    try{return JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8'))}
    catch(err){if(err.code==='ENOENT')return null;throw err}
  };
  let marketFiles=[];
  try{marketFiles=fs.readdirSync(path.join(root,'market'))}catch(err){if(err.code!=='ENOENT')throw err}
  const months=[...new Set(marketFiles.map(f=>f.match(/^(?:sf|oneQB)-(20\d\d-\d\d)\.json$/)?.[1]).filter(Boolean))].sort();
  return summarize(read,months);
}
function validateHealthSummary(summary) {
  if (!summary || summary.schema !== 1) throw Error('Health summary schema missing');
  if (!(summary.values?.prices?.players > 0) || !summary.values?.prices?.updated) throw Error('Health summary missing known-good KTC prices');
  if (!(summary.values?.projections?.players > 0) || !summary.values?.projections?.updated) throw Error('Health summary missing known-good projections');
  if (!summary.values?.sleeper || summary.values.sleeper <= 0) throw Error('Health summary missing Sleeper player dictionary');
  return summary;
}
function publishHealthSummary(root){
  const summary=validateHealthSummary(build(root));
  const json=JSON.stringify(summary);
  if(Buffer.byteLength(json)>16384)throw Error('Health summary exceeds budget');
  JSON.parse(json);
  atomicWriteFileSync(path.join(root,'market-history/health-summary.json'),json+'\n');
  return summary;
}
if(require.main===module) publishHealthSummary(path.join(__dirname,'../data'));
module.exports={summarize,build,validateHealthSummary,publishHealthSummary};
