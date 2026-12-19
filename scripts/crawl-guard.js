/* ============================================================
   CRAWL GUARD
   The crawled trades live only as release assets, each run downloads them, adds to
   them and uploads them over the old ones, and GitHub keeps no earlier versions. So a run
   that started without a season's file rebuilt it from nothing and saved that over the real
   one: 2026 fell from 1.43 million trades to 3,126 on 2026-11-04, and 2021-23 from about 1.5
   million to 540,000 a few days earlier. This stops the run instead.

   node scripts/crawl-guard.js check          after download: every season the last published
                                              stats list is here and hasn't shrunk (fails the job)
   node scripts/crawl-guard.js mark <file>    write runner-local key receipts
   node scripts/crawl-guard.js same <file>    before upload: preserve every original key
   node scripts/crawl-guard.js merge <dir>    add a restore folder's seasons to the local files,
                                              keeping every trade from both (see crawl-sleeper.yml)
   ============================================================ */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'sleeper-trades');
const STATS = path.join(ROOT, 'data', 'market-history', 'crawl-stats.json');
const KEEP = 0.95; // stats are a run old, so a small drop isn't damage, but nothing should shrink much

const read = f => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8'));
const fail = msg => { console.error(`crawl guard: ${msg}`); process.exit(1); };
const sections=['trades','leagues','drafts'];
const [mode, arg] = process.argv.slice(2);
// The two largest archives each expand to millions of JS arrays. The
// default ~2 GiB heap can fail before the guard has checked all seasons.
// Set a bounded ceiling and collect BETWEEN files, never per transaction.
if(['mark','same','check','merge'].includes(mode)&&!global.gc){
  const result=require('node:child_process').spawnSync(process.execPath,
    ['--expose-gc','--max-old-space-size=4608',__filename,...process.argv.slice(2)],{stdio:'inherit'});
  if(result.error)throw result.error;
  process.exit(result.status??1);
}
const receipt=(year,section)=>arg+'.'+year+'.'+section;
function inspect(){
  const now={};
  for(const file of fs.readdirSync(OUT).filter(f=>/^\d{4}\.json\.gz$/.test(f))){
    global.gc();
    const year=file.slice(0,4);
    console.log('crawl guard:',mode,year);
    let doc=read(path.join(OUT,file));
    if(String(doc?.season)!==year)fail(`wrong season in ${file}`);
    const totals=now[year]={};
    for(const section of sections){
      const rows=section==='drafts'&&!Object.hasOwn(doc,section)?{}:doc[section];
      if(!rows||typeof rows!=='object'||Array.isArray(rows))fail(`invalid ${section} in ${year}`);
      const keys=Object.keys(rows);
      totals[section]=keys.length;
      // Runner temp only. Never put raw keys in logs, caches or artifacts.
      if(mode==='mark')fs.writeFileSync(receipt(year,section),JSON.stringify(keys),{mode:0o600});
    }
    doc=null;
  }
  return now;
}
if (mode === 'check') {
  const stats=JSON.parse(fs.readFileSync(STATS,'utf8'));
  if(!stats.seasons||!Object.keys(stats.seasons).length)fail('missing prior season receipt');
  const now=inspect();
  for(const [year,prior] of Object.entries(stats.seasons)){
    for(const section of sections){
      const n=prior[section==='drafts'?'rookieDrafts':section];
      if(n>0&&(!now[year]||now[year][section]<n*KEEP))
        fail(`${year} missing or below prior ${section} threshold, refusing publication`);
    }
  }
  console.log('crawl guard: all seasons here',JSON.stringify(now));
} else if (mode === 'mark') {
  fs.writeFileSync(arg,JSON.stringify(inspect()),{mode:0o600});
} else if (mode === 'same') {
  const before=JSON.parse(fs.readFileSync(arg,'utf8'));
  for(const [year,counts] of Object.entries(before)){
    if(!/^\d{4}$/.test(year))fail('invalid season receipt');
    global.gc();
    console.log('crawl guard:',mode,year);
    let doc=read(path.join(OUT,year+'.json.gz'));
    if(String(doc?.season)!==year)fail('season changed during collection');
    for(const section of sections){
      const keys=JSON.parse(fs.readFileSync(receipt(year,section),'utf8'));
      if(!Array.isArray(keys)||keys.length!==counts[section]||
          keys.some(k=>!Object.hasOwn(doc[section]||{},k)||doc[section][k]==null))
        fail(`${year} lost existing ${section} keys, refusing publication`);
    }
    doc=null;
  }
  console.log('crawl guard: every previous key remains');
} else if (mode === 'merge') {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(arg).filter(x => /^\d{4}\.json\.gz$/.test(x))) {
    const file = path.join(OUT, f), add = read(path.join(arg, f)), doc = fs.existsSync(file) ? read(file) : { season: add.season, leagues: {}, trades: {} };
    const before = Object.keys(doc.trades).length;
    // What's already here wins: it's the newer read of any trade in both.
    doc.trades = { ...add.trades, ...doc.trades };
    doc.leagues = { ...add.leagues, ...doc.leagues };
    if (add.drafts || doc.drafts) doc.drafts = { ...(add.drafts || {}), ...(doc.drafts || {}) };
    fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(doc), { level: 9 }));
    console.log(`crawl guard: ${f.slice(0, 4)} ${before} -> ${Object.keys(doc.trades).length} trades`);
  }
} else fail('use check, mark, same or merge');
