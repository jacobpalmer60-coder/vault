#!/usr/bin/env node
'use strict';
// Owner-local, optional disk index. Never upload this database or its WAL.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const [command,dbArg,...args]=process.argv.slice(2);
if(!dbArg||!['sync','search','status','summary'].includes(command))throw Error('sync <index.sqlite> <archive-directory> | search <index.sqlite> <asset> <opposite-or-empty> <any|1|2> <report.json> | status <index.sqlite> | summary <index.sqlite> <report.json>');
const dbPath=path.resolve(dbArg),write=command==='sync';
if(!/\.sqlite$/i.test(dbPath))throw Error('Use a dedicated .sqlite index file');
if(!write&&!fs.existsSync(dbPath))throw Error('Index not yet built');
if(write&&!fs.existsSync(dbPath))fs.mkdirSync(path.dirname(dbPath),{recursive:true});
const db=new DatabaseSync(dbPath,{readOnly:!write});
const version=1,APP=0x56414931,asset=x=>typeof x==='string'&&/^(?:[0-9]{1,24}|p20[0-9]{2}-[0-9]{1,2})$/.test(x);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const now=()=>new Date().toISOString();
function canonical(t,leagues){
 if(!Array.isArray(t)||t.length<4)return null;
 const [date,league,a,b]=t,f=leagues[league];
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||!Array.isArray(f)||f.length<4||![1,2].includes(f[0])||!f.slice(1,4).every(Number.isFinite)||!Array.isArray(a)||!Array.isArray(b)||!a.length||!b.length||!a.every(asset)||!b.every(asset))return null;
 const sides=[a.slice().sort(),b.slice().sort()].sort((x,y)=>JSON.stringify(x).localeCompare(JSON.stringify(y)));
 return [date,f.slice(0,4),...sides];
}
function progress(label,total){
 const start=Date.now();let last=0;
 console.log(label+' · starting '+total.toLocaleString()+' records');
 return (n,extra)=>{const t=Date.now();if(n!==total&&t-last<10000)return;last=t;const sec=Math.max(.001,(t-start)/1000),speed=n/sec;console.log(label+' · '+n.toLocaleString()+'/'+total.toLocaleString()+' ('+(100*n/Math.max(1,total)).toFixed(1)+'%) · '+speed.toFixed(0)+'/s · '+sec.toFixed(0)+'s elapsed · ETA '+(speed?((total-n)/speed).toFixed(0)+'s':'unknown')+' · '+extra)};
}
function sync(dir){
 const files=fs.readdirSync(dir).filter(f=>/^20[0-9]{2}\.json\.gz$/.test(f)&&Number(f.slice(0,4))>=2024).sort();
 if(!files.length)throw Error('No 2024+ season archives');
 const existing=db.prepare('SELECT season FROM sources').all().map(x=>x.season);
 if(existing.some(y=>!files.includes(y+'.json.gz')))throw Error('An indexed season is missing from source directory; refusing to silently discard it');
 const getSource=db.prepare('SELECT sha FROM sources WHERE season=?'),get=db.prepare('SELECT signature,row FROM observations WHERE season=? AND id=?');
 const put=db.prepare('INSERT INTO observations(season,id,signature,row,qb) VALUES(?,?,?,?,?) ON CONFLICT(season,id) DO UPDATE SET signature=excluded.signature,row=excluded.row,qb=excluded.qb');
 const deletePosts=db.prepare('DELETE FROM postings WHERE season=? AND id=?'),post=db.prepare('INSERT OR IGNORE INTO postings(asset,side,season,id) VALUES(?,?,?,?)');
 const mark=db.prepare('INSERT OR IGNORE INTO seen_ids(id) VALUES(?)');
 const receipt=db.prepare('INSERT INTO sources(season,sha,updated,valid,invalid) VALUES(?,?,?,?,?) ON CONFLICT(season) DO UPDATE SET sha=excluded.sha,updated=excluded.updated,valid=excluded.valid,invalid=excluded.invalid');
 const assetCount=db.prepare('INSERT INTO asset_counts(season,qb,asset,n) VALUES(?,?,?,?) ON CONFLICT(season,qb,asset) DO UPDATE SET n=n+excluded.n');
 const shapeCount=db.prepare('INSERT INTO shape_counts(season,qb,shape,n) VALUES(?,?,?,?) ON CONFLICT(season,qb,shape) DO UPDATE SET n=n+excluded.n');
 const shape=a=>Math.min(4,a.length)+(a.every(x=>x.startsWith('p'))?'D':a.some(x=>x.startsWith('p'))?'M':'P');
 function adjust(season,payload,delta){
  if(!payload)return;const [,f,a,b]=JSON.parse(payload);
  for(const k of new Set([...a,...b]))assetCount.run(season,f[0],k,delta);
  shapeCount.run(season,f[0],[shape(a),shape(b)].sort().join('|'),delta);
 }
 let totalChanges=0;
 for(const [i,file] of files.entries()){
  const season=Number(file.slice(0,4)),p=path.join(dir,file);
  console.log('['+(i+1)+'/'+files.length+'] hashing '+file);
  const bytes=fs.readFileSync(p),sha=hash(bytes);
  if(getSource.get(season)?.sha===sha){console.log(file+' unchanged; skipped');continue}
  console.log(file+' decoding changed compressed archive');
  const d=JSON.parse(z.gunzipSync(bytes));if(Number(d.season)!==season||!d.trades||!d.leagues)throw Error('Invalid archive '+file);
  const total=Object.keys(d.trades).length,report=progress(file,total);let done=0,valid=0,invalid=0,changed=0,unchanged=0,removed=0;
  db.exec('BEGIN IMMEDIATE; DELETE FROM seen_ids;');
  try{
   for(const id in d.trades){
    done++;const row=canonical(d.trades[id],d.leagues);
    // Keep invalid observations as tombstones so a conflicting duplicate is
    // never silently treated as a valid observation from a different season.
    const payload=row?JSON.stringify(row):null,signature=payload===null?'invalid':hash(payload);
    if(row)valid++;else invalid++;
    mark.run(id);
    const previous=get.get(season,id);
    if(previous?.signature===signature)unchanged++;
    else{
     adjust(season,previous?.row,-1);adjust(season,payload,1);
     deletePosts.run(season,id);put.run(season,id,signature,payload,row?.[1][0]??null);changed++;
     if(row)for(let side=0;side<2;side++)for(const a of new Set(row[2+side]))post.run(a,side,season,id);
    }
    report(done,'changed '+changed+' · unchanged '+unchanged+' · invalid '+invalid);
   }
   for(const old of db.prepare('SELECT row FROM observations WHERE season=? AND NOT EXISTS(SELECT 1 FROM seen_ids WHERE seen_ids.id=observations.id)').iterate(season))adjust(season,old.row,-1);
   removed=Number(db.prepare('DELETE FROM observations WHERE season=? AND NOT EXISTS(SELECT 1 FROM seen_ids WHERE seen_ids.id=observations.id)').run(season).changes);
   db.exec('DELETE FROM asset_counts WHERE n=0; DELETE FROM shape_counts WHERE n=0;');
   if(db.prepare('SELECT COUNT(*) n FROM asset_counts WHERE n<0').get().n||db.prepare('SELECT COUNT(*) n FROM shape_counts WHERE n<0').get().n||db.prepare('SELECT COALESCE(SUM(n),0) n FROM shape_counts WHERE season=?').get(season).n!==valid)throw Error('Incremental aggregate reconciliation failed; season rolled back');
   receipt.run(season,sha,now(),valid,invalid);db.exec('COMMIT');totalChanges+=changed+removed;
   console.log(file+' committed · '+changed+' inserts/corrections · '+removed+' removed · '+unchanged+' unchanged');
  }catch(e){db.exec('ROLLBACK');throw e}
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
 }
 console.log('Sync complete · '+totalChanges+' changed/deleted observations · '+dbPath);
}
function search(a,b='',qb='any',out){
 if(!asset(a)||(b&&!asset(b))||a===b||!['any','1','2'].includes(qb)||!out||!/\.json$/i.test(out))throw Error('Invalid search arguments');
 if(path.resolve(out)===dbPath)throw Error('Report must not overwrite index');
 const sources=db.prepare('SELECT season,updated,valid,invalid FROM sources ORDER BY season').all();
 if(!sources.length)throw Error('Index empty');
 // Only indexed asset candidates are read. ALL observations of a candidate ID
 // are then reconciled, including nonmatching or malformed duplicates.
 const n=db.prepare('SELECT COUNT(DISTINCT id) n FROM postings WHERE asset=?').get(a).n;
 const candidates=db.prepare('SELECT DISTINCT id FROM postings WHERE asset=? ORDER BY id'),observations=db.prepare('SELECT signature,row FROM observations WHERE id=?');
 const report=progress('Indexed search',n);let processed=0,conflicts=0,exact=0,straight=0,duplicates=0,examples=[];
 for(const {id} of candidates.iterate(a)){
  const rs=observations.all(id);processed++;duplicates+=Math.max(0,rs.length-1);
  if(new Set(rs.map(r=>r.signature)).size!==1||!rs[0]?.row){conflicts++;report(processed,'matches '+exact+' · conflicting '+conflicts);continue}
  const row=JSON.parse(rs[0].row),[date,f,x,y]=row;
  if((qb==='any'||f[0]===Number(qb))&&((x.includes(a)&&(!b||y.includes(b)))||(y.includes(a)&&(!b||x.includes(b))))){
   exact++;if(x.length===1&&y.length===1)straight++;examples.push(row);
   if(examples.length>400){examples.sort((p,q)=>q[0].localeCompare(p[0]));examples.length=200}
  }
  report(processed,'matches '+exact+' · conflicting '+conflicts);
 }
 examples.sort((p,q)=>q[0].localeCompare(p[0]));examples.length=Math.min(200,examples.length);
 const result={schema:1,kind:'local-exact-archive-search',builtAt:now(),query:{asset:a,opposite:b||null,qb},coverage:{candidateIds:n,duplicates,conflicts,sources},matchingUniqueTransactions:exact,oneForOne:straight,examples,limitations:['Exact within the committed indexed snapshots; sync first to incorporate source changes. Conflicting or malformed duplicate observations excluded.','Examples capped at 200; no league, manager or transaction identifiers exported.']};
 fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out+'.tmp',JSON.stringify(result));fs.renameSync(out+'.tmp',out);console.log('Wrote '+out+' · '+exact+' matches');
}
try{
 const app=db.prepare('PRAGMA application_id').get().application_id;
 if(app!==APP){
  if(!write||app!==0||db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n)throw Error('Not a dedicated Vault archive index; refusing to modify existing database');
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; BEGIN; CREATE TABLE sources(season INTEGER PRIMARY KEY,sha TEXT NOT NULL,updated TEXT NOT NULL,valid INTEGER NOT NULL,invalid INTEGER NOT NULL); CREATE TABLE observations(season INTEGER NOT NULL,id TEXT NOT NULL,signature TEXT NOT NULL,row TEXT,qb INTEGER,PRIMARY KEY(season,id)) WITHOUT ROWID; CREATE INDEX observations_id ON observations(id); CREATE TABLE postings(asset TEXT NOT NULL,side INTEGER NOT NULL,season INTEGER NOT NULL,id TEXT NOT NULL,PRIMARY KEY(asset,side,season,id),FOREIGN KEY(season,id) REFERENCES observations(season,id) ON DELETE CASCADE) WITHOUT ROWID; CREATE INDEX postings_obs ON postings(season,id); CREATE TABLE asset_counts(season INTEGER NOT NULL,qb INTEGER NOT NULL,asset TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(season,qb,asset)) WITHOUT ROWID; CREATE TABLE shape_counts(season INTEGER NOT NULL,qb INTEGER NOT NULL,shape TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(season,qb,shape)) WITHOUT ROWID; PRAGMA application_id='+APP+'; PRAGMA user_version='+version+'; COMMIT;');
 }
 if(db.prepare('PRAGMA user_version').get().user_version!==version)throw Error('Unsupported index version');
 if(write){db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TEMP TABLE seen_ids(id TEXT PRIMARY KEY) WITHOUT ROWID;');if(!args[0])throw Error('Source directory required');sync(path.resolve(args[0]));}
 else if(command==='search')search(...args);
 else if(command==='summary'){
  const out=args[0];if(!out||!/\.json$/i.test(out))throw Error('Summary output JSON required');
  const sources=db.prepare('SELECT season,updated,valid,invalid FROM sources ORDER BY season').all();
  const result={schema:1,kind:'local-incremental-archive-summary',builtAt:now(),sources,assets:db.prepare('SELECT season,qb,asset,n FROM asset_counts ORDER BY season,qb,asset').all(),shapes:db.prepare('SELECT season,qb,shape,n FROM shape_counts ORDER BY season,qb,shape').all(),scope:'Valid per-season observations, exact counts within each committed season; cross-season duplicates are not reconciled in these descriptive counts. No private identifiers.'};
  fs.mkdirSync(path.dirname(path.resolve(out)),{recursive:true});fs.writeFileSync(out+'.tmp',JSON.stringify(result));fs.renameSync(out+'.tmp',out);console.log('Wrote '+out);
 }
 else console.log(JSON.stringify({database:dbPath,bytes:fs.statSync(dbPath).size,sources:db.prepare('SELECT season,updated,valid,invalid FROM sources ORDER BY season').all()},null,2));
}finally{db.close()}
