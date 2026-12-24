const assert = require('node:assert/strict');
const draft = require('../draft-rules.js');
const teams = [1,2,3,4].map(rosterId => ({rosterId}));
const bracket = [{p:1,w:1,l:2},{p:1,w:3,l:4}];
for (const order of [teams, [...teams].reverse()]) {
  const result = draft.build({teams:order, bracket, settings:{playoffCount:4}});
  assert.ok(result.rows.every(row => row.slot === null));
}
assert.equal(draft.orderInRound(3,0,12,'snake'),null);
const outcomes = require('../trade-outcomes.js');
const h = {year:2025,week:1,kind:'head-to-head',phase:'regular',actual:1,without:1};
const m = {...h,kind:'median',actual:.5};
assert.deepEqual(outcomes.opponentDraw([h,h,m,{...h,week:2}]),{weeks:1,delta:.5});
assert.equal(outcomes.opponentDraw([h,m,{...m,actual:0}]),null);
const player = {type:'player',id:'1'};
const mark = {id:'1',base:{value:100}};
assert.equal(outcomes.tradeTiming({toA:[player],toB:[player],marketTiming:{A:[mark],B:[mark]}}),null);
const first = {season:2027,round:1,original:1,value:2000};
const second = {...first,round:2};
const rights = draft.pickInventory([{rosterId:1,picks:[first,first,second]}, {rosterId:2,picks:[second,{...first,original:99}]}]);
assert.deepEqual(rights,{picks:[{year:2027,round:1,original:'1',holder:'1',value:2000}],unresolved:2});
const futureMark = (id,value) => ({id,base:{value:100,date:'2025-01-01'},priorDate:'2024-12-02',prior30:0,horizons:[{days:730,mature:true,value:{value,date:'2026-12-31'}}]});
const paired = outcomes.tradeTiming({toA:[player],toB:[{type:'player',id:'2'}],marketTiming:{A:[futureMark('1',150)],B:[futureMark('2',50)]}});
assert.deepEqual(paired.horizons,[{days:730,mature:true,swing:100}]);
const undatedMark = (id,value) => ({id,base:{value:100},horizons:[{days:730,mature:true,value:{value}}]});
const undatedPaired = outcomes.tradeTiming({toA:[player],toB:[{type:'player',id:'2'}],marketTiming:{A:[undatedMark('1',150)],B:[undatedMark('2',50)]}});
assert.equal(undatedPaired.initial,null);assert.equal(undatedPaired.momentum,null);assert.deepEqual(undatedPaired.horizons,[{days:730,mature:true,swing:null}]);
const credited = {year:2025,s:'A',share:{total:.5},g:{teamA:{rosterId:2},tx:{attribution:[{handle:2,managerId:'m',basis:'creator and prior activity',role:'co-owner'}]}}};
const reports = outcomes.creatorReports([credited,{...credited,g:{...credited.g,tx:{_ownerAttributionUncertain:true,attribution:credited.g.tx.attribution}}}]);
assert.deepEqual(reports[0].seasons.get(2025),{year:2025,trades:1,coManaged:1,covered:1,wins:.5});
const right = round => ({season:2027,round,type:'pick'});
assert.equal(outcomes.draftExchange([right(1)],[right(2)]),'Moved up a round');
assert.equal(outcomes.draftExchange([right(1)],[{...right(2),season:2028}]),'Exchanged draft rights');
assert.equal(outcomes.draftExchange([right(3),right(4)],[right(1)]),'Accumulated picks');
assert.equal(outcomes.draftExchange([player],[right(1)]),'Picks for players');
const {loadVault}=require('./lib-market');
const V=loadVault();
const pk={type:'pick',season:2027,round:3,original:'7',historicalPickSlot:{round:2,tier:'late'}};
const date=Date.parse('2026-12-06T01:00Z');
const pickBook=[['2026-12-05',100],['2026-12-06',999],['2026-12-12',150]].map(([date,v])=>({date,picks:{'2027-2-late':{sf:v}}}));
const g={toA:[pk],toB:[player]};
const lookup=V.tradeTimingIndex([], [g],true,0,date+800*864e5,pickBook);
const series=lookup(pk,date);
assert.equal(series.base.value,100);
assert.equal(series.horizons[0].value.value,150);
assert.equal(series.horizons.at(-1).value,null);
g.marketTiming={B:[{id:player.id,base:{value:100,date:'2026-12-05'},horizons:[{days:7,mature:true,value:{value:100,date:'2026-12-12'}}]}]};
g.pickTiming={A:[{id:'2027-3-7',...series}]};
assert.equal(outcomes.tradeTiming(g).horizons[0].swing,40);
assert.equal(outcomes.tradeTiming({...g,toA:[pk,pk]}),null);

// Integrated draft order: complete bracket, non-playoff MPF order and snake slot mapping.
const draftTeams = [1, 2, 3, 4].map(rosterId => ({ rosterId, teamName: 'Team ' + rosterId, record: { wins: rosterId, losses: 5 - rosterId } }));
const draftRosters = [1, 2, 3, 4].map(rosterId => ({ roster_id: rosterId, settings: { ppts: rosterId * 100 } }));
const completeOrder = draft.build({ teams: draftTeams, rosters: draftRosters, bracket: [{ p: 1, w: 4, l: 3 }], settings: { playoffCount: 2 } });
assert.equal(completeOrder.complete, true);
assert.equal(completeOrder.qualifierSource, 'sleeper-bracket');
assert.deepEqual(completeOrder.rows.map(r => [r.rosterId, r.slot, r.source]), [['1', 1, 'mpf'], ['2', 2, 'mpf'], ['3', 3, 'sleeper-placement'], ['4', 4, 'sleeper-placement']]);
const draftedPicks = draft.applyPicks(draftTeams, 2027, completeOrder, 'snake', draft.pickInventory([
  { rosterId: 1, picks: [{ season: 2027, round: 1, original: 1, value: 10 }] },
  { rosterId: 2, picks: [{ season: 2027, round: 2, original: 2, value: 5 }] }
]));
assert.deepEqual(draftedPicks.map(p => [p.original, p.round, p.baseSlot, p.roundSlot, p.overall, p.source]), [['1', 1, 1, 1, 1, 'mpf'], ['2', 2, 2, 3, 7, 'mpf']]);

// Integrated outcome summaries: conflicting duplicate games dropped, season reset, title game net, portfolio allocation.
const clean = outcomes.cleanGames([
  h, m, { ...h, actual: 0 },
  { year: 2026, week: 1, kind: 'head-to-head', phase: 'playoff', actual: 1, without: 0, championship: true }
]);
assert.equal(clean.length, 2, 'conflicting duplicate h2h evidence is withheld');
const summary = outcomes.summarize(clean);
assert.deepEqual(summary.actual, { w: 1, l: 0, t: 1 }); assert.deepEqual(summary.without, { w: 1, l: 1, t: 0 });
assert.equal(summary.net, 0.5); assert.equal(summary.rescued, 1); assert.equal(summary.lost, 0); assert.equal(summary.regular, 1); assert.equal(summary.playoff, 1);
assert.equal(summary.titleGames, 1); assert.equal(summary.titleNet, 1);
assert.equal(outcomes.summarize([]), null);
const weekly = outcomes.weeklySeries(clean);
assert.equal(weekly.length, 2); assert.equal(weekly[0].cumulative, -0.5); assert.equal(weekly[1].cumulative, 1, 'cumulative net resets in a new season');
const portfolio = outcomes.portfolioGames({ weekly: [{ year: 2026, week: 1, hasMedian: true,
  with: { points: 110, opponent: '2', opponentPoints: 100, head: 1, median: 1, medianTarget: 95 },
  without: { points: 105, opponentPoints: 90, head: 1, median: 0, medianTarget: 106 } }] }, null);
assert.equal(portfolio.length, 2, 'portfolio expands to h2h and median games');
assert.equal(outcomes.summarize(portfolio).net, 1);
assert.deepEqual(outcomes.allocated({ weeks: 2, head: 1, median: 0.5, approxWeeks: 1 }, { weeks: 1, head: 0.5, approxWeeks: 1, titleWeeks: 1, titleHead: 0.5 }),
  { approximate: true, regular: 1.5, playoff: 0.5, total: 2, title: 0.5 });
assert.deepEqual(outcomes.allocated(null, null), { approximate: false, regular: null, playoff: null, total: null, title: null });

// Integrated manager history, verified titles, creator evidence and career report.
const mgrGrade = {
  tx: { transaction_id: 'tr1', season: 2026, attribution: [{ handle: 1, managerId: 'mgr1', basis: 'creator and prior activity', role: 'primary' }] },
  teamA: { rosterId: 1, teamName: 'Alpha' }, teamB: { rosterId: 2, teamName: 'Beta' },
  toA: [{ type: 'player', id: 'a', name: 'Player A', value: 900 }], toB: [{ type: 'player', id: 'b', name: 'Player B', value: 1000 }],
  valuedAt: 'trade', anyMissingValue: false, fairness: { overallPct: -5.26 }, created: Date.UTC(2026, 9, 1),
  competitiveContext: { A: { season: 2026, title: 'runner-up' }, B: { season: 2026, title: 'champion' } },
  gameLedger: { A: { weekly: [
    { year: 2026, week: 5, kind: 'head-to-head', phase: 'regular', actual: 1, without: 0 },
    { year: 2026, week: 6, kind: 'median', phase: 'regular', actual: 1, without: 1 }
  ] } },
  allocatedOutcome: { A: { regular: { weeks: 2, head: 1, median: 0.5, approxWeeks: 1, weekly: [] } } }
};
const mgrRegular = {
  byTrade: { tr1: { weeks: 2, head: 1, median: 0.5, approxWeeks: 1 } },
  weekly: [{ year: 2026, week: 5, hasMedian: true,
    with: { points: 110, opponent: '2', opponentPoints: 100, head: 1, median: 1, medianTarget: 95 },
    without: { points: 105, opponentPoints: 90, head: 1, median: 0, medianTarget: 106 } }]
};
const history = outcomes.managerHistory([mgrGrade], [mgrGrade.tx], 1, mgrRegular, null);
assert.equal(history.rows.length, 1); assert.equal(history.rows[0].result.title, 'runner-up'); assert.equal(history.rows[0].share.total, 1.5);
assert.equal(history.seasons.length, 1); assert.equal(history.seasons[0].year, 2026); assert.equal(history.seasons[0].title, 'runner-up');
assert.equal(history.seasons[0].summary.net, 1); assert.equal(history.seasons[0].summary.games, 2);
const creator = outcomes.creatorReports(history.rows);
assert.equal(creator.length, 1); assert.deepEqual(creator[0].seasons.get(2026), { year: 2026, trades: 1, coManaged: 0, covered: 1, wins: 1.5 });
const careers = outcomes.careerReports([mgrGrade]);
assert.equal(careers.get('mgr1').initiated, 1); assert.equal(careers.get('mgr1').covered, 1); assert.equal(careers.get('mgr1').wins, 1.5); assert.equal(careers.get('mgr1').paired, 1); assert.equal(careers.get('mgr1').sacrifices, 1);
const uncertainGrade = { ...mgrGrade, tx: { ...mgrGrade.tx, transaction_id: 'tr2', _ownerAttributionUncertain: true } };
assert.equal(outcomes.managerHistory([uncertainGrade], [uncertainGrade.tx], 1, null, null).rows.length, 0, 'uncertain attribution is excluded');
assert.equal(outcomes.careerReports([uncertainGrade]).size, 0);
const unverifiedTitle = { ...mgrGrade, competitiveContext: { A: { title: 'runner-up' }, B: {} } };
assert.equal(outcomes.managerHistory([unverifiedTitle], [unverifiedTitle.tx], 1, null, null).rows[0].result.title, null, 'incomplete title context is not credited');
const rendered = outcomes.managerHtml(history, { gradeHref: id => '#trade-' + id, activityHref: (id, y) => y + '#' + id });
assert.ok(rendered.includes('Runner-up') && !/undefined|NaN/.test(rendered));
console.log('Competitive intelligence integrated draft/outcome/manager checks passed.');
