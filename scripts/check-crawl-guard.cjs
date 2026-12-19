'use strict';
// Private runner receipt. Never touch the checkout's actual release files.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),z=require('node:zlib');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'guard-fixture-'));
try{
 const script=path.join(root,'scripts/crawl-guard.js'),receipt=path.join(root,'receipt.json');
 fs.mkdirSync(path.dirname(script));fs.copyFileSync(path.join(__dirname,'crawl-guard.js'),script);
 fs.mkdirSync(path.join(root,'data/market-history'),{recursive:true});
 fs.writeFileSync(path.join(root,'data/market-history/crawl-stats.json'),JSON.stringify({seasons:{2027:{trades:1,leagues:1,rookieDrafts:1}}}));
 const run=(mode,expected,...extra)=>{
  const result=require('node:child_process').spawnSync(process.execPath,[script,mode,receipt,...extra],{encoding:'utf8',cwd:root});
  assert.equal(result.status,expected,result.stderr+result.stdout);
  assert.doesNotMatch(result.stdout+result.stderr,/sentinel/);
 };
 run('check',1);
 const file=path.join(root,'data/sleeper-trades/2027.json.gz');
 fs.mkdirSync(path.dirname(file));
 const initial={season:2027,leagues:{sentinel:[2,0,1,10]},trades:{sentinel:['2026-12-01','sentinel',['1'],['2']]},drafts:{sentinel:['2026-11-01','sentinel',10,[]]}};
 const write=doc=>fs.writeFileSync(file,z.gzipSync(JSON.stringify(doc)));
 write(initial);run('check',0);run('mark',0);run('same',0);
 for(const section of ['trades','leagues','drafts']){
  write({...initial,[section]:{other:initial[section].sentinel}});run('same',1);
  write({...initial,[section]:{}});run('check',1);
 }
 write({...initial,season:2025});run('check',1);
 write({...initial,trades:{...initial.trades,extra:initial.trades.sentinel}});run('same',0);
 const {canRevisit,loadJson,validateLeagueSource}=require('./crawl-sleeper-trades.js');
 const source={league_id:'1',season:'2026',settings:{type:2},roster_positions:['QB'],scoring_settings:{rec:0},total_rosters:12};
 validateLeagueSource('1',source);
 for(const patch of [{league_id:'2'},{season:null},{roster_positions:[]},{scoring_settings:null},{total_rosters:0}])
  assert.throws(()=>validateLeagueSource('1',{...source,...patch}));
 assert(canRevisit(initial,2027,'sentinel'));assert(!canRevisit(initial,2026,'sentinel'));assert(!canRevisit(initial,2027,'other'));
 fs.writeFileSync(file,'truncated');run('same',1);assert.throws(()=>loadJson(file,null));
 const changed={...initial,leagues:{sentinel:[1,0,1,10]}};
 write(changed);run('same',1);
 const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
 const auth=path.join(root,'review.json');
 fs.writeFileSync(auth,JSON.stringify([{year:'2027',section:'leagues',key:'sentinel',before:digest(initial.leagues.sentinel),after:digest(changed.leagues.sentinel),reason:'fixture',reviewer:'fixture',evidence:'fixture'}]));
 run('same',0,auth);write(initial);run('same',1,auth);
 for(const row of [['2026-12-01','sentinel',['1'],['3']],['2026-12-01','sentinel',[],['2']],['2026-02-29','sentinel',['1'],['2']]]){
  write({...initial,trades:{sentinel:row}});run('same',1);
 }
 write({...initial,drafts:{sentinel:['2026-11-01','sentinel',10,[[1,1,'123']]]}});run('same',1);
 write({...initial,trades:{...initial.trades,other:['2026-12-01','other',['1'],['3']]}});run('same',1);
 const orphan={...initial,trades:{...initial.trades,gap:['2026-12-01','gap',['1'],['2']]}};
 write(orphan);run('mark',0);run('same',0);
 const filled={...orphan,leagues:{...initial.leagues,gap:[2,0,1,10]}};
 write(filled);run('same',0);
 write({...filled,trades:{...orphan.trades,replacement:['2027-01-02','new',['1'],['3']]}});run('same',1);
 write({...filled,trades:{...orphan.trades,other:['2028-01-01','gap',['1'],['3']]}});run('same',0);
 write({...filled,trades:{...orphan.trades,other:['2023-01-02','gap',['1'],['3']]}});run('same',1);run('check',1);
 write({...filled,leagues:{...filled.leagues,invalid:[2,null,1,10]}});run('check',1);
 console.log('PASS protection of small seasons and preservation of existing trade, format and draft keys');
}finally{fs.rmSync(root,{recursive:true,force:true})}
const {revisitRange}=require('./crawl-sleeper-trades.js');
assert.deepEqual(revisitRange({week:8,dl:9},9),{from:7,to:9,done:false});
assert.deepEqual(revisitRange({week:9,dl:9},10),{from:8,to:9,done:true});
assert.equal(revisitRange({week:1},2).from,1);
