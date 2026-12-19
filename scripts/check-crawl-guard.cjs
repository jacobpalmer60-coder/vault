'use strict';
// Private runner receipt. Never touch the checkout's actual release files.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),z=require('node:zlib');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'guard-fixture-'));
try{
 const script=path.join(root,'scripts/crawl-guard.js'),receipt=path.join(root,'receipt.json');
 fs.mkdirSync(path.dirname(script));fs.copyFileSync(path.join(__dirname,'crawl-guard.js'),script);
 fs.mkdirSync(path.join(root,'data/market-history'),{recursive:true});
 fs.writeFileSync(path.join(root,'data/market-history/crawl-stats.json'),JSON.stringify({seasons:{2027:{trades:1,leagues:1,rookieDrafts:1}}}));
 const run=(mode,expected)=>{
  const result=require('node:child_process').spawnSync(process.execPath,[script,mode,receipt],{encoding:'utf8',cwd:root});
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
 console.log('PASS protection of small seasons and preservation of existing trade, format and draft keys');
}finally{fs.rmSync(root,{recursive:true,force:true})}
