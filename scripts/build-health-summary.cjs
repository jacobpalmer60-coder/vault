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
const dateOnly = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x + 'T00:00:00Z'));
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
  const feedValid=feeds.every(d=>d && Array.isArray(d.trades) && stamp(d.updated));
  const feedRows=feedValid?feeds.reduce((n,d)=>n+d.trades.length,0):null;
  const feedDeclared=feedValid&&feeds.every(d=>valid(d.total))?feeds[0].total:null;
  const feedUpdatedSame=feedValid&&feeds[0].updated===feeds[1].updated;
  const tradeDates=feeds.flatMap(d=>Array.isArray(d?.dates)?d.dates:[]).filter(dateOnly).sort();
  // Each slim format file carries the full feed's declared cap in `total`, so
  // completeness is reported as observed rows against that declared cap; the
  // per-format rows sum to the observed feed. A mismatch is disclosed, not hidden.
  const feed=feedUpdatedSame?{
    count:feedRows,declared:feedDeclared,missing:feedDeclared!=null?Math.max(0,feedDeclared-feedRows):null,
    start:tradeDates[0]?.slice(0,10)||null,end:tradeDates.at(-1)?.slice(0,10)||null,updated:stamp(feeds[0].updated),
    formats:qbs.map((q,i)=>({format:q,rows:feeds[i].trades.length,declared:valid(feeds[i].total)?feeds[i].total:null,updated:stamp(feeds[i].updated)}))
  }:null;
  const days=new Set(), matches=[];
  for(const month of months) for(const q of qbs) {
    const file=read('market/'+q+'-'+month);
    if(!file?.days) matches.push(null);
    for(const [d,row] of Object.entries(file?.days||{})){days.add(d);matches.push(row?.n)}
  }
  const recentDocs=qbs.map(q=>market('recent-'+q));
  const recent=recentDocs.map(d=>Array.isArray(d?.trades)?d.trades.length:null);
  const recentDates=recentDocs.flatMap(d=>Array.isArray(d?.trades)?d.trades.map(t=>Array.isArray(t)?t[0]:null).filter(dateOnly):[]).sort();
  // The recent files are capped at 30,000 rows per format, so the observed
  // window can be shorter than the original capture period. Report the real
  // observed dates and cap flags instead of relying on a fixed window label.
  const recentWindow=recentDates.length?{
    start:recentDates[0],end:recentDates.at(-1),days:new Set(recentDates).size,
    capped:recentDocs.map(d=>Array.isArray(d?.trades)?d.trades.length>=30000:null),
    updated:recentDocs.map(d=>stamp(d?.updated))
  }:null;
  const daily=qbs.map(q=>{
    const players=market('daily-'+q)?.players;
    if(!players)return null;
    const keys=Object.keys(players),picks=keys.filter(x=>x.startsWith('k:')).length;
    return {players:keys.length-picks,picks};
  });
  const trades={
    feed,daily:{days:days.size||null,start:stamp([...days].sort()[0]),priced:sum(matches)},recent,total:sum(recent),recentWindow,
    players:daily.map(x=>x?.players??null),playerTotal:sum(daily.map(x=>x?.players)),picks:sum(daily.map(x=>x?.picks))
  };
  // `trade-lab-current` is a dated pricing summary built from the crawl
  // archive, not the crawler census itself. Keep the legacy keys consumed by
  // status.html, and state the source and separately dated archive receipts.
  const current=market('trade-lab-current');
  const datedKeys=['trade-lab','insights','findings','player-history'];
  const research={priced:valid(current?.priced)?current.priced:null,crawled:valid(current?.crawled)?current.crawled:null,
    sourceUpdated:stamp(current?.sourceUpdated),source:'trade-lab-current.json (dated pricing summary; separate from the crawler census)',
    dates:datedKeys.map(k=>stamp(market(k)?.updated)),
    datedSources:datedKeys.map(k=>({file:k+'.json',updated:stamp(market(k)?.updated)}))};
  const pricing=Object.fromEntries(formats.map(f=>{
    const d=market(f), years=Object.keys(d?.years||{}).filter(y=>/^20\d\d$/.test(y)).sort();
    const {priced,crawled}=d?.trades||{};
    return [f,valid(priced)&&valid(crawled)&&priced<=crawled?{priced,crawled,ratePct:crawled>0?Math.round(priced/crawled*1000)/10:null,leagues:d.leagues,updated:stamp(d.updated),years}:null];
  }));
  const crawl=market('crawl-stats');
  let crawlSummary=null;
  if(crawl && typeof crawl==='object'){
    const runs=(Array.isArray(crawl.runs)?crawl.runs:[]).map(r=>r&&stamp(r.at)?{at:r.at,calls:valid(r.calls)?r.calls:null,seconds:valid(r.seconds)?r.seconds:null,newTrades:valid(r.newTrades)?r.newTrades:null,stopped:typeof r.stopped==='string'?r.stopped:'',retries:valid(r.retries)?r.retries:null}:null).filter(Boolean)
      .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    const seasonTotals={};
    for(const [year,row] of Object.entries(crawl.seasons||{})) if(/^20\d\d$/.test(year)&&row&&valid(row.trades)&&valid(row.leagues)) seasonTotals[year]={trades:row.trades,leagues:row.leagues};
    const gapHours=runs.length>=2?Math.round((Date.parse(runs[0].at)-Date.parse(runs[1].at))/3600000*10)/10:null;
    crawlSummary={
      updated:stamp(crawl.updated),trades:valid(crawl.totals?.trades)?crawl.totals.trades:null,
      leagueSeasons:valid(crawl.totals?.leagueSeasons)?crawl.totals.leagueSeasons:null,
      leaguesSeen:valid(crawl.totals?.leaguesSeen)?crawl.totals.leaguesSeen:null,managersSeen:valid(crawl.totals?.managersSeen)?crawl.totals.managersSeen:null,
      queue:crawl.queue&&typeof crawl.queue==='object'?crawl.queue:null,deferredFormats:valid(crawl.deferredFormats)?crawl.deferredFormats:null,
      seasons:seasonTotals,latestRunAt:runs[0]?.at||null,previousRunAt:runs[1]?.at||null,retainedRuns:runs.length,runGapHours:gapHours
    };
  }
  return {schema:1,values,trades,research,pricing,crawl:crawlSummary};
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
