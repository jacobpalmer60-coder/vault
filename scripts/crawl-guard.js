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
const OUT = process.argv[2]==='mark'&&process.argv[4]||path.join(ROOT, 'data', 'sleeper-trades');
const STATS = path.join(ROOT, 'data', 'market-history', 'crawl-stats.json');
const crypto=require('node:crypto');

function read(f){
  try{return JSON.parse(zlib.gunzipSync(fs.readFileSync(f)))}
  catch{fail('missing or invalid compressed season')}
}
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
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function fingerprint(section,row){
  // Asset order inside a package has no meaning. Preserve multiplicity,
  // recipient sides, dates, league keys, pick numbers and all draft data.
  const v=section==='trades'?[row[0],row[1],...row.slice(2).map(side=>side.slice().sort())]:row;
  return sha(JSON.stringify(v));
}
function valid(section,r){
  if(!Array.isArray(r)||r.length!==4)return false;
  if(section==='leagues')return [1,2].includes(r[0])&&r.every(Number.isFinite)&&Number.isInteger(r[3])&&r[3]>0;
  if(typeof r[0]!=='string'||!/^20\d\d-\d\d-\d\d$/.test(r[0])||!Number.isFinite(Date.parse(r[0]))||
     new Date(r[0]).toISOString().slice(0,10)!==r[0]||typeof r[1]!=='string'||!r[1])return false;
  if(section==='drafts')return Number.isInteger(r[2])&&r[2]>0&&Array.isArray(r[3])&&r[3].every(
    a=>Array.isArray(a)&&a.length===3&&a.slice(0,2).every(x=>Number.isInteger(x)&&x>0)&&typeof a[2]==='string'&&!!a[2]);
  return r.slice(2).every(a=>Array.isArray(a)&&a.length&&a.every(x=>typeof x==='string'&&!!x));
}
const approved=new Map();
if(mode==='same'&&process.argv[4]){
  const bytes=fs.readFileSync(process.argv[4]);
  for(const a of JSON.parse(bytes)){
    const id=JSON.stringify([a.year,a.section,a.key,a.before,a.after]);
    if(approved.has(id)||!['reason','evidence','reviewer'].every(k=>typeof a[k]==='string'&&a[k].trim()))fail('invalid correction authorization');
    approved.set(id,a);
  }
  console.log('correction manifest',sha(bytes),'entries',approved.size);
}
function inspect(before={}){
  const now={};
  for(const file of fs.readdirSync(OUT).filter(f=>/^20\d{2}\.json\.gz$/.test(f))){
    global.gc();
    const year=file.slice(0,4);
    console.log('crawl guard:',mode,year);
    let doc=read(path.join(OUT,file));
    if(String(doc?.season)!==year)fail('wrong season in '+file);
    const totals=now[year]={};
    for(const section of sections){
      const rows=section==='drafts'&&!Object.hasOwn(doc,section)?{}:doc[section];
      if(!rows||typeof rows!=='object'||Array.isArray(rows))fail('invalid '+section+' in '+year);
      const keys=Object.keys(rows);
      totals[section]=keys.length;

      const part=receipt(year,section);
      const old=before[year];
      let retainedUnknown=0;
      if(mode==='same'&&old){
        const ids=JSON.parse(fs.readFileSync(part)),hashes=fs.readFileSync(part+'.hash');
        if(!Array.isArray(ids)||ids.length!==old[section]||hashes.length!==32*ids.length)fail('incomplete key receipt');
        for(let i=0;i<ids.length;i++){
          const k=ids[i],row=rows[k];
          if(!Object.hasOwn(rows,k)||!valid(section,row))fail(year+' lost or corrupted '+section);
          const a=hashes.toString('hex',i*32,i*32+32),b=fingerprint(section,row);
          // A repaired old gap cannot compensate for a newly orphaned key.
          // The leagues comparison also requires every former format to survive.
          if(section!=='leagues'&&!Object.hasOwn(doc.leagues,row[1])){
            if(a!==b)fail('changed record lacks format evidence');
            retainedUnknown++;
          }
          if(a!==b&&!approved.delete(JSON.stringify([year,section,k,a,b])))fail(year+' changed retained '+section);
        }
      }
      const hashes=mode==='mark'?Buffer.alloc(keys.length*32):null;
      let unknown=0,late=0;
      for(let i=0;i<keys.length;i++){
        const k=keys[i],row=rows[k];
        if(!k||!valid(section,row))fail(year+' malformed '+section);
        if(section!=='leagues'){
          if(!Object.hasOwn(doc.leagues,row[1]))unknown++;
          // Allow offseason trades on either side of the calendar boundary.
          const delta=Number(row[0].slice(0,4))-Number(year);
          if(delta < -1)fail('calendar predates season window');
          // Sleeper may update an archived transaction years after the season.
          // Retain these observations for adjudication. Do not reassign by date.
          if(delta>1)late++;
        }
        if(hashes)hashes.write(fingerprint(section,row),32*i,32,'hex');
      }
      totals[section+'Unknown']=unknown;
      if(late)totals[section+'LateCalendar']=late;
      if(mode==='same'&&(unknown!==retainedUnknown||unknown>(old?.[section+'Unknown']??0)))fail('additional rows without format evidence');
      if(hashes){
        fs.writeFileSync(part,JSON.stringify(keys),{mode:0o600});
        fs.writeFileSync(part+'.hash',hashes,{mode:0o600});
      }
    }
    doc=null;
  }
  if(!Object.keys(now).length||Object.keys(before).some(y=>!now[y]))fail('missing season');
  return now;
}
if(mode==='check'){
  const stats=JSON.parse(fs.readFileSync(STATS));
  if(!stats.seasons||!Object.keys(stats.seasons).length)fail('missing prior season receipt');
  const now=inspect();
  for(const [year,prior] of Object.entries(stats.seasons)){
    for(const section of sections){
      const n=prior[section==='drafts'?'rookieDrafts':section];
      if(!Number.isSafeInteger(n)||n<0||!now[year]||now[year][section]<n)
        fail(year+' missing or below prior '+section+' threshold, refusing publication');
    }
  }
  console.log('crawl guard: all seasons here',JSON.stringify(now));
}else if(mode==='mark'){
  fs.writeFileSync(arg,JSON.stringify(inspect()),{mode:0o600});
}else if(mode==='same'){
  const before=JSON.parse(fs.readFileSync(arg));
  if(!Object.keys(before).length)fail('empty key receipt');
  const now=inspect(before);
  if(approved.size)fail('unused corrections');
  console.log('crawl guard: retained payloads verified',JSON.stringify(now));
} else if (mode === 'merge') {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(arg).filter(x => /^\d{4}\.json\.gz$/.test(x))) {
    const file = path.join(OUT, f), add = read(path.join(arg, f)), doc = fs.existsSync(file) ? read(file) : { season: add.season, leagues: {}, trades: {} };
    if(String(add.season)!==f.slice(0,4)||doc.season!==add.season)fail('restore season mismatch');
    for(const section of sections)for(const [k,row] of Object.entries(add[section]||{})){
      if(!valid(section,row)||Object.hasOwn(doc[section]||{},k)&&fingerprint(section,row)!==fingerprint(section,doc[section][k]))
        fail('restore has invalid or conflicting '+section);
    }
    const before = Object.keys(doc.trades).length;
    // What's already here wins: it's the newer read of any trade in both.
    doc.trades = { ...add.trades, ...doc.trades };
    doc.leagues = { ...add.leagues, ...doc.leagues };
    if (add.drafts || doc.drafts) doc.drafts = { ...(add.drafts || {}), ...(doc.drafts || {}) };
    fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(doc), { level: 9 }));
    console.log(`crawl guard: ${f.slice(0, 4)} ${before} -> ${Object.keys(doc.trades).length} trades`);
  }
} else fail('use check, mark, same or merge');
