#!/usr/bin/env node
// Content-addressed guard for the existing player-history rebuild. Never
// substitutes stale values when any input or engine file has changed.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..'),data=path.join(root,'data'),dest=path.join(data,'market-history','player-history.json'),receipt=path.join(data,'market-history','player-history-build.json');
const digest=async file=>{const h=crypto.createHash('sha256');for await(const c of fs.createReadStream(file))h.update(c);return h.digest('hex')};
async function run(){
 const raw=fs.readdirSync(path.join(data,'sleeper-trades')).filter(f=>/^\d{4}\.json\.gz$/.test(f)).map(f=>'data/sleeper-trades/'+f);
 const histories=fs.readdirSync(path.join(data,'history')).filter(f=>/^players-.*\.json$/.test(f)).map(f=>'data/history/'+f);
 if(!raw.length||!histories.length)throw Error('Required research sources absent');
 const files=[...raw,...histories,'data/sleeper-players.json','data/pick-value-history.json','vault-core.js','scripts/lib-market.js','scripts/market-history/ktc-book.js','scripts/market-history/outcome-values.js','scripts/market-history/build-player-history.js','scripts/market-history/build-player-history-if-changed.cjs'].sort();
 const entries=[];for(const f of files)entries.push([f,await digest(path.join(root,f))]);
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
 let previous;try{previous=JSON.parse(fs.readFileSync(receipt,'utf8'))}catch{}
 if(previous?.fingerprint===fingerprint&&fs.existsSync(dest)&&previous.outputSha256===await digest(dest)){console.log('Player research inputs and output unchanged; no rebuild needed.');return}
 const r=cp.spawnSync(process.execPath,['--max-old-space-size=6144',path.join(__dirname,'build-player-history.js')],{cwd:root,stdio:'inherit'});
 if(r.error||r.status!==0)throw Error('Player research build failed');
 const output=JSON.parse(fs.readFileSync(dest,'utf8'));
 if(!output.players||!Object.keys(output.players).length||!Number.isSafeInteger(output.trades)||output.trades<=0)throw Error('Research output absent');
 const next={schema:1,fingerprint,builtAt:new Date().toISOString(),outputSha256:await digest(dest),inputs:Object.fromEntries(entries),pricedTrades:output.trades};
 fs.writeFileSync(receipt+'.tmp',JSON.stringify(next));fs.renameSync(receipt+'.tmp',receipt);
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
