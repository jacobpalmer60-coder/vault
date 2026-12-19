'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {loadVault,ROOT} = require('./lib-market');
const {summarize} = require('./build-health-summary.cjs');

async function snapshots(){
  const v=loadVault();
  let reads=0;
  v.fetchLeagueTradeWeeks=async ([{leagueId}])=>{reads++;return new Map([[leagueId,[]]])};
  v.buildLeagueTeams=async (league_id,{liveWeeks})=>{
    assert.ok((await liveWeeks).has(league_id));
    return {league:{league_id},teams:[{assets:[]}]};
  };
  v.fetchSeasonChain=async ()=>{throw Error('claimed')};
  const [a,b]=await Promise.all([v.prepareTradeLoad('101'),v.prepareTradeLoad('101')]);
  a.built.teams[0].assets.push('selected');
  assert.equal(b.built.teams[0].assets.length,0);
  assert.equal(reads,2);
  const use=(prepared,id='101')=>v.fetchAndGradeAllTrades(id,{prepared});
  await assert.rejects(use(a,'102'),/mismatched/);
  await assert.rejects(use(a),/claimed/);
  await assert.rejects(use(a),/Expired/);
  b.at-=60001;
  await assert.rejects(use(b),/Expired/);
  const c=await v.prepareTradeLoad('101');
  const pending=v.prepareTradeLoad('102');
  await v.freshData();
  await assert.rejects(pending,/changed/);
  await assert.rejects(use(c),/Expired/);
}
function diagnostics(){
  const data={
    'ktc-values':{players:[{name:'fixture'}],picks:[]},
    'market-history/recent-sf':{trades:[1,2]},
    'market-history/sf':{trades:{priced:2,crawled:1}},
    'market/sf-2025-01':{days:{'2025-01-11':{n:9}}}
  };
  const read=()=>summarize(k=>data[k],['2025-01']);
  const a=read();
  assert.equal(a.values.prices.players,1);
  assert.equal(a.pricing.sf,null);
  assert.equal(a.trades.total,null);
  assert.equal(a.trades.daily.priced,null);
  assert.ok(!JSON.stringify(a).includes('fixture'));
  data['market-history/recent-oneQB']={trades:[]};
  data['market/oneQB-2025-01']={days:{'2025-01-11':{n:0}}};
  const b=read();
  assert.equal(b.trades.total,2);
  assert.equal(b.trades.daily.priced,9);
  assert.equal(b.trades.daily.days,1);
  assert.deepEqual(b,read());
  const receipt=fs.readFileSync(path.join(ROOT,'data/market-history/health-summary.json'));
  assert.ok(receipt.length<=16384);
  assert.equal(JSON.parse(receipt).schema,1);
}
async function researchCache(){
  const window={},calls=[];
  let release;
  const delayed=new Promise(resolve=>{release=resolve});
  const fetch=async (url,{signal})=>{
    assert.ok(signal instanceof AbortSignal);
    const key=url.split('/').pop(),serial=calls.push(key);
    if(serial===1)await delayed;
    return {ok:true,headers:{get:()=>null},json:async()=>({
      serial,trades:[],names:{},players:{},schema:1,season:key.slice(8),assets:{}
    })};
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,'vault-public-data.js'),'utf8'),
    {window,fetch,AbortController,setTimeout:()=>{}});
  const api=window.VaultPublicData,read=api.read;
  const old=read('players');
  await new Promise(resolve=>setImmediate(resolve));
  await api.clearDeviceResearch();
  const [x,y]=await Promise.all([read('players'),read('players')]);
  assert.equal(x,y);assert.equal(calls.length,2);
  release();await old;
  assert.equal(await read('players'),x);
  await read('recent-sf');await read('recent-oneQB');
  assert.equal(await read('players'),x);
  await read('archive-2024');
  assert.equal(await read('players'),x);
  await read('recent-sf');
  assert.equal(calls.filter(k=>k==='recent-sf').length,2);
}
(async()=>{
  diagnostics();await snapshots();await researchCache();
  console.log('PASS isolated snapshots, incomplete receipts, bounded cache and clear during fetch');
})().catch(e=>{console.error(e);process.exitCode=1});
