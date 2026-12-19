'use strict';
// Synthetic isolated leagues. No network access or dependency on the wall-clock season.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {loadVault} = require('./lib-market');
const html = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0,10);

async function chart(superflex, count) {
  const v = loadVault();
  const league = {league_id:'audit',season:day(0).slice(0,4),roster_positions:['QB',...(superflex?['SUPER_FLEX']:[])],scoring_settings:{}};
  const rosters = Array.from({length:count},(_,i)=>({roster_id:i+1,players:[String(i+1)]}));
  const players = Object.fromEntries(rosters.map(r=>[r.roster_id,{first_name:'Quarter',last_name:'Back'+r.roster_id,position:'QB'}]));
  const snapshot = {league,users:[],rosters,players,traded:[],drafts:[],projData:{players:{}}};
  const weeks = Array.from({length:19},()=>[]);
  const move = {transaction_id:'x',status:'complete',type:'trade',roster_ids:[1,2],created:Date.parse(day(-3))};
  weeks[0].push(move);
  weeks[1].push({...move});
  v.fetchDirectionWeeks = async()=>weeks;
  const entry = x=>({sf:x,oneQB:x});
  const prices = Object.fromEntries(Object.values(players).slice(0,-1).map((p,i)=>[v.normalizeName(p.first_name+' '+p.last_name),entry(i===1?0:2500)]));
  v.fetchPlayerValueHistory = async()=>({snapshots:[
    {date:day(-3),players:prices},
    {date:day(-2),players:{other:entry(1)}},
    {date:day(-1),players:prices}
  ]});
  function grid(year,price) {
    const picks={};
    for (let r=1;r<=4;r++) for (const t of ['early','mid','late']) picks[year+'-'+r+'-'+t]=entry(price);
    return picks;
  }
  const year=Number(league.season);
  v.fetchPickValueHistory = async()=>({snapshots:[
    {date:day(-3),picks:grid(year,100)},
    {date:day(-1),picks:grid(year+1,900)}
  ]});
  const history=()=>v.buildTeamValueHistory('audit',{snapshot});
  const result=await history();
  assert.equal(result.trades.length,1,'week zero and repeat IDs');
  const [a,b,c]=result.snapshots;
  assert.equal(a.teams[0].playerValue,2500);
  assert.equal(a.teams[1].playerValue,0,'explicit 0');
  assert.equal(a.teams.at(-1).total,null,'unpriced roster');
  assert.equal(a.teams[0].optPpg,null,'unavailable projections');
  assert.equal(b.priceAsOf.player,day(-3),'sparse market day');
  assert.equal(b.teams[0].total,a.teams[0].total);
  assert.ok(a.proxyPicks && a.estimatedFields.includes('total'));
  assert.equal(c.teams[0].picksValue,9*a.teams[0].picksValue,'no later draft year quote in earlier totals');
  weeks[0]=null;
  await assert.rejects(history,/Incomplete transaction history/);
  await assert.rejects(v.buildTeamValueHistory('other',{snapshot}),/snapshot changed/);
}

async function recap() {
  const v=loadVault(), league={season:'2026',league_id:'test',settings:{start_week:1,playoff_week_start:15}};
  v.fetchSleeperPlayers=async()=>({});
  const rows = [{roster_id:1,matchup_id:1,points:12,custom_points:0},{roster_id:2,matchup_id:1,points:0}];
  const data={'nfl':{season:'2026',week:3,season_type:'regular'},test:league,users:[],rosters:rows,1:rows,2:[{...rows[0],points:null,custom_points:null},rows[1]]};
  const fetch=async url=>({ok:!url.includes('schedule'),status:503,json:async()=>data[url.split('/').pop()]});
  vm.runInNewContext(html('season-report.js'),{Vault:v,fetch});
  await assert.rejects(v.seasonReport('test'),/503/);
  const r=await v.seasonReport('test',{allowScoreOnly:true});
  assert.equal(r.scoresOnly,true);
  await r.readScores(1);
  assert.equal(r.teams[0].weeks[0].pts,0);
  assert.equal(r.teams[0].weeks[0].oppPts,0);
  assert.equal(r.teams[0].weeks[0].hindsight,undefined);
  await assert.rejects(r.readScores(2),/Missing matchup/);
}

(async()=>{
  for(const [sf,size] of [[true,10],[false,12],[true,16],[false,24]])await chart(sf,size);
  await recap();
  const status=html('status.html');
  const {fresh,ago}=vm.runInNewContext(status.slice(status.indexOf('function ago('),status.indexOf('const dot ='))+';({fresh,ago})');
  assert.equal(fresh(new Date().toISOString(),1),true);
  for(const invalid of ['invalid',null,day(2),day(-1)])assert.equal(fresh(invalid,1),false);
  assert.equal(ago('bad'),'date unavailable');
  console.log('PASS price gaps, pick chronology, recap fallback and freshness');
})().catch(error=>{console.error(error);process.exitCode=1;});
