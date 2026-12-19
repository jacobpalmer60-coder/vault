'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const {loadVault} = require('./lib-market');
const V = loadVault();
const verify = require('./projection-coverage.cjs');
const snapshot = (wk,gp) => ({season:2026,fromWeek:2,players:{a:{wk,stats:{gp}}}});
const prior = snapshot('111',2);
assert.deepEqual(verify(prior,prior,3),[1,1,1]);
assert.throws(()=>verify(snapshot('101',1),prior,3),/collapsed in week 2/);
assert.throws(()=>verify(snapshot('111',3),prior,3),/denominator/);
assert.throws(()=>verify(snapshot('1x1',1),prior,3),/availability/);
assert.throws(()=>verify(snapshot('111',0),prior,3),/stats/);
assert.deepEqual(verify(snapshot('100',1),null,3),[1,0,0]);

const teams = Array.from({length:12},(_,i)=>({playoffTeams:4,opt:160-i*10,record:{wins:1,losses:1,ties:0}}));
assert.equal(V.playoffLine(teams).playoffLine,130);
assert.equal(V.playoffLine(teams.map(t=>({...t,playoffTeams:'6'}))).playoffLine,110);
const settings={league_average_match:1,start_week:3,playoff_week_start:6};
const weeks=[{week:4},{week:5}];
V.validateSeasonCoverage(teams,settings,weeks);
assert.throws(()=>V.validateSeasonCoverage(teams,settings,weeks.slice(1)),/Missing/);
teams[0].record.wins++;
assert.throws(()=>V.validateSeasonCoverage(teams,settings,weeks),/Incomplete/);
const league={settings:{playoff_teams:4,playoff_round_type:'2',playoff_week_start:'14'}};
assert.equal(V.lineupWeeks(league,[]).at(-1),17);
const data={players:{a:{name:'Alpha',stats:{gp:2,rec:2}},b:{name:'Beta',stats:{gp:-1,rec:6}},c:{name:'C',stats:{gp:1,rec:Infinity}},d:{}}};
for(const map of [V.buildProjectedPpgMapById(data,{rec:1}),V.buildProjectedPpgMapByName(data,{rec:1})])
  assert.deepEqual([...map.values()],[1]);

async function retry() {
  const rows=[1,2,3,4].map(roster_id=>({roster_id,matchup_id:Math.ceil(roster_id/2),points:12,custom_points:roster_id===1?0:null}));
  const mock={nfl:{season:'2026',week:2,season_type:'regular'},test:{season:'2026',league_id:'test',settings:{}},users:[],rosters:rows,1:rows.slice(0,2)};
  let requests=0;
  const fetch=async url=>{
    if(url.includes('matchups'))requests++;
    return {ok:!url.includes('/schedule/'),status:503,json:async()=>mock[url.split('/').pop()]};
  };
  V.fetchSleeperPlayers=async()=>({});
  vm.runInNewContext(fs.readFileSync(require.resolve('../season-report.js'),'utf8'),{Vault:V,fetch});
  const r=await V.seasonReport('test',{allowScoreOnly:true});
  await assert.rejects(r.readScores(1),/Incomplete/);
  mock[1]=rows.map(m=>({...m,matchup_id:null}));
  await assert.rejects(r.readScores(1),/Incomplete/);
  mock[1]=rows;
  await r.readScores(1);
  await r.readScores(1);
  assert.equal(requests,3);
  assert.equal(r.teams[0].weeks.length,1);
  assert.equal(r.teams[1].weeks[0].oppPts,0);
}
retry().then(()=>console.log('PASS weekly retry, coverage, projections, playoff thresholds and season clock')).catch(e=>{console.error(e);process.exitCode=1});
