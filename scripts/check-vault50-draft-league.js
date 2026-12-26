#!/usr/bin/env node
'use strict';
/* Vault 5.0 Milestone 8 independent reference checks.
   Draft and league intelligence: current pick capital flows/concentration,
   roster positional supply and selection outcome decomposition.
   Hand-computed reference values are independent of the engine. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const LI = require('../league-intelligence.js');
let checks = 0;
const ok = (v, m) => { assert.ok(v, m || 'expected truthy'); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const close = (a, b, eps = 1e-9, m = '') => { assert.ok(Number.isFinite(a) && Math.abs(a - b) <= eps, (m || 'close') + ' expected ' + b + ', got ' + a); checks++; };

/* ---- 1. Pick ownership flows, concentration and missing prices ---- */
const teams = [
  { rosterId: 'A', teamName: 'Alpha', picks: [
    { season: 2027, round: 1, original: 'A', value: 1000 },
    { season: 2027, round: 2, original: 'B', value: 300 }
  ] },
  { rosterId: 'B', teamName: 'Beta', picks: [
    { season: 2027, round: 1, original: 'B', value: 1200 },
    { season: 2027, round: 2, original: 'A', value: 200 }
  ] },
  { rosterId: 'C', teamName: 'Gamma', picks: [
    { season: 2028, round: 1, original: 'C', value: null }
  ] }
];
const flows = LI.draftCapitalFlows(teams);
eq(flows.modelVersion, 1);
eq(flows.league.rights, 5);
eq(flows.league.unresolved, 0);
eq(flows.league.inventoryKnownTeams, 3);
eq(flows.league.missingInventoryTeams, 0);
eq(flows.league.allInventoryKnown, true);
eq(flows.league.movedRights, 2);
eq(flows.league.movedValue, 500);
eq(flows.league.movedValueUnpriced, 0);
eq(flows.league.unpricedRights, 1);
eq(flows.league.pricedTeams, 2);
eq(flows.league.totalPricedPickValue, 2700);
close(flows.league.pickCountHhi, 9 / 25, 1e-12);
close(flows.league.firstRoundCountHhi, 1 / 3, 1e-12);
close(flows.league.pickValueHhi, (1300 / 2700) ** 2 + (1400 / 2700) ** 2, 1e-12);
eq(flows.league.topHolder, { rosterId: 'B', value: 1400, sharePct: 100 * 1400 / 2700 });
const A = flows.teams.find(t => t.rosterId === 'A'), B = flows.teams.find(t => t.rosterId === 'B'), C = flows.teams.find(t => t.rosterId === 'C');
eq([A.heldPicks, A.firstsHeld, A.heldPickValue], [2, 1, 1300]);
eq([A.originalRights, A.originalFirsts, A.acquiredPicks, A.sentPicks], [2, 1, 1, 1]);
eq([A.netPicksVsOriginal, A.netPickValueVsOriginal, A.acquiredPickValue, A.sentPickValue], [0, 100, 300, 200]);
eq([B.heldPicks, B.heldPickValue, B.netPicksVsOriginal, B.netPickValueVsOriginal], [2, 1400, 0, -100]);
eq([C.heldPicks, C.heldPickValue, C.unpricedHeldPicks, C.netPickValueVsOriginal], [1, null, 1, null]);
eq(C.originalRights, 1);
eq(flows.flows.map(f => [f.season, f.round, f.from, f.to, f.value]), [
  [2027, 2, 'A', 'B', 200],
  [2027, 2, 'B', 'A', 300]
]);
eq(flows.league.bySeason.map(s => [s.season, s.rights, s.firsts, s.moved, s.unpriced, s.pricedValue]), [
  [2027, 4, 2, 2, 0, 2700],
  [2028, 1, 1, 0, 1, null]
]);
/* Unpriced moved right withholds the moved-value total rather than counting zero. */
const anyUnpriced = LI.draftCapitalFlows(teams.map(t => t.rosterId === 'B' ? { ...t, picks: t.picks.map(p => p.original === 'A' ? { ...p, value: null } : p) } : t));
eq(anyUnpriced.league.movedValue, null);
eq(anyUnpriced.league.movedValueUnpriced >= 1, true);
/* Conflicting duplicate right is excluded and counted as unresolved. */
const conflict = LI.draftCapitalFlows([
  { rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }] },
  { rosterId: 'B', picks: [{ season: 2027, round: 1, original: 'A', value: 1100 }] }
]);
eq(conflict.league.unresolved, 1);
eq(conflict.league.rights, 0);
eq(conflict.flows.length, 0);
/* Malformed pick and missing inventory list are disclosed, not zero inventory. */
const messy = LI.draftCapitalFlows([
  { rosterId: 'A', teamName: 'Alpha', picks: [{ season: 2027, round: 0, original: 'A', value: 100 }, { season: 2027, round: 1, original: 'Z', value: 100 }, { season: 2027, round: 1, original: 'A', value: 800 }] },
  { rosterId: 'B', teamName: 'Beta' }
]);
eq(messy.league.unresolved, 2);
eq(messy.league.rights, 1);
eq(messy.league.missingInventoryTeams, 1);
eq(messy.league.allInventoryKnown, false);
eq(messy.teams.find(t => t.rosterId === 'B').heldPicks, null);
eq(messy.teams.find(t => t.rosterId === 'A').originalValue === undefined, true, 'no undocumented value key');
eq(messy.teams.find(t => t.rosterId === 'A').netPickValueVsOriginal, null);
assert.throws(() => LI.draftCapitalFlows([{ rosterId: 'A', picks: [] }, { rosterId: 'A', picks: [] }]), /Unique/);
/* Zero-pick teams are legitimate zero pick value, not missing. */
const zero = LI.draftCapitalFlows([{ rosterId: 'A', picks: [] }, { rosterId: 'B', picks: [] }, { rosterId: 'C', picks: [] }]);
eq(zero.league.pricedTeams, 3);
eq(zero.league.totalPricedPickValue, 0);
eq(zero.league.pickValueHhi, null);
eq(zero.league.pickCountHhi, null);
ok(!JSON.stringify(zero).includes('NaN'));

/* ---- 2. League-relative positional supply ---- */
const supplyTeams = [
  { rosterId: 'A', plist: [
    { id: 'q1', pos: 'QB', value: 500 }, { id: 'r1', pos: 'RB', value: 300 }, { id: 'r2', pos: 'RB', value: 200 },
    { id: 'w1', pos: 'WR', value: 400 }, { id: 'w2', pos: 'WR', value: null }, { id: 't1', pos: 'TE', value: 100 }
  ] },
  { rosterId: 'B', plist: [
    { id: 'q2', pos: 'QB', value: 600 }, { id: 'r3', pos: 'RB', value: 100 },
    { id: 'w3', pos: 'WR', value: 900 }, { id: 'w4', pos: 'WR', value: 300 }, { id: 'w5', pos: 'WR', value: 200 },
    { id: 'k1', pos: 'K', value: 50 }, { id: 'x1', pos: 'LB', value: 75 }
  ] },
  { rosterId: 'C' }
];
const supply = LI.rosterPositionSupply(supplyTeams, ['QB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN', 'IR']);
eq(supply.demand, { QB: 1, RB: 1, WR: 2, TE: 1, K: 0, DEF: 0 });
eq(supply.flexSlotCount, 2);
eq(supply.teamsWithRoster, 2);
eq(supply.rosterPlayers, 13);
eq(supply.pricedPlayers, 11);
eq(supply.unpricedPlayers, 1);
eq(supply.unknownPositionPlayers, 1);
const pos = k => supply.positions.find(p => p.pos === k);
eq([pos('QB').rosteredCount, pos('QB').demand, pos('QB').bodiesPerBaseStarterSlot, pos('QB').teamsWith], [2, 1, 2, 2]);
eq([pos('RB').rosteredCount, pos('RB').bodiesPerBaseStarterSlot], [3, 3]);
eq([pos('WR').rosteredCount, pos('WR').demand, pos('WR').bodiesPerBaseStarterSlot], [5, 2, 2.5]);
eq([pos('TE').rosteredCount, pos('TE').bodiesPerBaseStarterSlot], [1, 1]);
eq([pos('K').rosteredCount, pos('K').demand, pos('K').bodiesPerBaseStarterSlot], [1, 0, null]);
eq(pos('K').pricedValue, 50);
eq(pos('DEF').rosteredCount, 0);
eq(pos('WR').pricedCount, 4);
eq(pos('WR').pricedValue, 1800);
close(pos('WR').pricedValueSharePct, 100 * 1800 / 3650, 1e-12);
close(pos('QB').pricedValueSharePct, 100 * 1100 / 3650, 1e-12);
eq(pos('TE').pricedCount, 1);
close(pos('TE').pricedValueSharePct, 100 * 100 / 3650, 1e-12);
eq(pos('WR').minPerTeam, 2); eq(pos('WR').maxPerTeam, 3); eq(pos('WR').medianPerTeam, 2.5);
ok(supply.teams.find(t => t.rosterId === 'C').counts.WR === null);
ok(!JSON.stringify(supply).includes('NaN'));

/* ---- 3. Selection analysis independent reference ---- */
const selRows = [
  { draftKind: 'startup', round: 1, selectingRosterId: 'A', originalRosterId: 'A', coveredWeeks: 10, starts: 4, starterPoints: 40, selectionValue: 1000, currentValue: 1500, sameAsset: true, currentOnRoster: true, assetId: 'player:p1', descendants: [{ key: 'player:p1', value: 1500 }, { key: 'pick:2028-1-A', value: 400 }] },
  { draftKind: 'rookie', round: 1, selectingRosterId: 'A', originalRosterId: 'B', coveredWeeks: 5, starts: 1, starterPoints: 8, selectionValue: 300, currentValue: 100, sameAsset: true, currentOnRoster: false, assetId: 'player:p2', descendants: [{ key: 'player:p3', value: 200 }] },
  { draftKind: 'rookie', round: 2, selectingRosterId: 'B', originalRosterId: 'B', coveredWeeks: null, starts: null, starterPoints: null, selectionValue: null, currentValue: null, currentOnRoster: false, assetId: 'player:p4', descendants: [{ key: 'pick:2028-1-A', value: 400 }] },
  { draftKind: 'rookie', round: 1, selectingRosterId: 'C', originalRosterId: 'B', coveredWeeks: 4, starts: 4, starterPoints: 60, selectionValue: 200, currentValue: 1200, sameAsset: true, currentOnRoster: true, assetId: 'player:p5' },
  { draftKind: 'rookie', round: 3, selectingRosterId: 'D', originalRosterId: 'D', coveredWeeks: 4, starts: 1, starterPoints: 10, selectionValue: 100, currentValue: 150, sameAsset: true, currentOnRoster: true, assetId: 'player:p6' },
  { selectingRosterId: 'E', originalRosterId: 'E', coveredWeeks: 2, starts: 0, starterPoints: 0, selectionValue: 50, currentValue: 40, sameAsset: true, currentOnRoster: true, assetId: 'player:p7' }
];
const sel = LI.draftSelectionAnalysis(selRows);
eq(sel.selections, 6);
eq(sel.production.coveredRows, 5); eq(sel.production.coveredWeeks, 25); eq(sel.production.starts, 10);
close(sel.production.starterRatePct, 100 * 10 / 25);
eq(sel.production.scoredRows, 5); eq(sel.production.pointsPerStart, 118 / 10);
eq(sel.production.rowsMissingCoverage, 1); eq(sel.production.rowsMissingStarts, 1); eq(sel.production.rowsMissingPoints, 1);
eq(sel.market.pricedSelections, 5); eq(sel.market.selectionValue, 1650); eq(sel.market.currentValue, 2990);
eq(sel.market.change, 1340); close(sel.market.returnPct, 100 * 1340 / 1650);
eq([sel.market.positive, sel.market.negative, sel.market.unchanged], [3, 2, 0]);
eq(sel.market.rowsMissingSelectionValue, 1); eq(sel.market.rowsMissingCurrentValue, 1);
/* By kind: startup 1 row; rookie 4 rows; unspecified 1 row. */
eq(sel.byDraftKind.startup.selections, 1);
close(sel.byDraftKind.startup.production.starterRatePct, 40);
eq(sel.byDraftKind.startup.production.pointsPerStart, 10);
eq(sel.byDraftKind.startup.market.returnPct, 50);
eq(sel.byDraftKind.rookie.selections, 4);
eq(sel.byDraftKind.rookie.production.coveredWeeks, 13); eq(sel.byDraftKind.rookie.production.starts, 6);
close(sel.byDraftKind.rookie.production.starterRatePct, 100 * 6 / 13);
eq(sel.byDraftKind.rookie.production.pointsPerStart, 78 / 6);
eq(sel.byDraftKind.rookie.market.selectionValue, 600); eq(sel.byDraftKind.rookie.market.currentValue, 1450);
close(sel.byDraftKind.rookie.market.returnPct, 100 * 850 / 600);
eq(sel.byDraftKind.unspecified.selections, 1);
eq(sel.byDraftKind.unspecified.production.coveredWeeks, 2);
eq(sel.byDraftKind.unspecified.production.starterRatePct, 0);
/* Provenance: 6 known; own 4, acquired 2. */
eq(sel.provenance.knownProvenance, 6); eq(sel.provenance.unknownProvenance, 0);
eq(sel.provenance.own.selections, 4); eq(sel.provenance.acquired.selections, 2);
eq([sel.provenance.acquired.retained, sel.provenance.acquired.departed, sel.provenance.acquired.retentionUnknown], [1, 1, 0]);
eq(sel.provenance.acquired.production.coveredWeeks, 9);
eq(sel.provenance.acquired.production.starts, 5);
close(sel.provenance.acquired.production.starterRatePct, 100 * 5 / 9);
eq(sel.provenance.acquired.market.selectionValue, 500); eq(sel.provenance.acquired.market.currentValue, 1300);
eq(sel.provenance.acquired.market.returnPct, 160);
eq(sel.provenance.own.production.coveredWeeks, 16); eq(sel.provenance.own.production.starts, 5);
eq(sel.provenance.own.market.selectionValue, 1150); eq(sel.provenance.own.market.currentValue, 1690);
/* Descendants: 4 rows supply lists; unique keys p1, pick2028, p3 = 3; shared pick key 1. */
eq(sel.descendants.status, 'complete');
eq(sel.descendants.rowsWithDescendants, 3);
eq(sel.descendants.uniqueDescendants, 3);
eq(sel.descendants.sharedDescendants, 1);
eq(sel.descendants.sharedKeys, ['pick:2028-1-A']);
eq(sel.descendants.uniqueDescendantValue, 2100);
eq(sel.descendants.overlapsSelectionAssetRefs, 1);
/* Market vs production split: 5 paired rows; medians value 675, rate .325 (4/?? no, 5 values .4,.2,1,.25,0 -> sorted 0,.2,.25,.4,1 median .25). */
eq(sel.marketVsProduction.selections, 5);
eq(sel.marketVsProduction.marketMedian, 150);
close(sel.marketVsProduction.starterRateMedianPct, 25);
eq([sel.marketVsProduction.highMarketLowStarter, sel.marketVsProduction.highMarketHighStarter, sel.marketVsProduction.lowMarketHighStarter, sel.marketVsProduction.lowMarketLowStarter], [0, 2, 1, 2]);
/* Unsupported questions explicit for missing evidence. */
const sparse = LI.draftSelectionAnalysis([{}]);
eq(sparse.selections, 1);
eq(sparse.production.starterRatePct, null);
eq(sparse.market.pricedSelections, 0);
eq(sparse.provenance.unknownProvenance, 1);
eq(sparse.descendants.status, 'unavailable');
ok(sparse.unsupported.some(x => x.includes('provenance missing')));
ok(sparse.unsupported.some(x => x.includes('market value missing')));
ok(sparse.unsupported.some(x => x.includes('descendants were not supplied')));
ok(sparse.unsupported.some(x => x.includes('not inferred')));
ok(!JSON.stringify(sparse).includes('NaN'));
/* Conflicting descendant valuation and explicit unpriced descendant -> partial. */
const descConflict = LI.draftSelectionAnalysis([
  { descendants: [{ key: 'pick:1', value: 100 }] },
  { descendants: [{ key: 'pick:1', value: 120 }, { key: 'pick:2', value: null }] }
]);
eq(descConflict.descendants.status, 'partial');
eq(descConflict.descendants.uniqueDescendants, 2);
eq(descConflict.descendants.sharedDescendants, 1);
eq(descConflict.descendants.uniqueDescendantValue, null);
eq(descConflict.descendants.valueConflicts, 1);
/* sameAsset:false disqualifies market pairing. */
const diffAsset = LI.draftSelectionAnalysis([{ selectionValue: 500, currentValue: 900, sameAsset: false }]);
eq(diffAsset.market.pricedSelections, 0);
eq(diffAsset.market.rowsMissingCurrentValue, 1);
/* Fewer than four paired rows gives insufficient rather than fabricated quadrants. */
eq(LI.draftSelectionAnalysis([{ currentValue: 100, coveredWeeks: 2, starts: 1 }]).marketVsProduction.status, 'insufficient');

/* ---- 4. Draft Center integration wiring and existing evidence parity ---- */
const html = fs.readFileSync(path.join(ROOT, 'draft.html'), 'utf8');
ok(html.includes('src="league-intelligence.js'));
ok(html.includes('id="draftIntelligence"') && html.includes('id="draftIntelBody"'));
const center = fs.readFileSync(path.join(ROOT, 'draft-center.js'), 'utf8');
ok(center.includes('LI.draftCapitalFlows(teams)'));
ok(center.includes('LI.rosterPositionSupply(teams'));
ok(center.includes('LI.draftSelectionAnalysis(draftRows)'));
ok(center.includes('renderDraftIntelligence();'));
/* Draft order slot parity with existing draft-rules engine remains unchanged. */
const D = require('../draft-rules.js');
const dTeams = Array.from({ length: 4 }, (_, i) => ({ rosterId: i + 1, teamName: 'T' + (i + 1), picks: [{ season: 2027, round: 1, original: i + 1, value: 100 }] }));
const order = D.build({ teams: dTeams, rosters: [], bracket: [], league: { settings: { playoff_teams: 2 } }, settings: { manualSlots: { 1: 1, 2: 2 } } });
eq(order.complete, false);
eq(D.orderInRound(1, 2, 12, 'snake'), 12);
eq(D.orderInRound(1, 2, 12, 'linear'), 1);
/* League summary remains unchanged and finite on a live-evidence fixture. */
const fakeTeams = ['A', 'B', 'C', 'D'].map((id, i) => ({ rosterId: id, teamName: 'T' + id, plist: [{ id: 'p' + i, pos: 'WR', value: 100 * (i + 1), age: 25, ppg: 10 }], picks: [{ season: 2027, round: 1, original: id, value: 300 }], lineup: [{ id: 'p' + i, ppg: 10 }], opt: 10 }));
const summary = LI.leagueSummary(LI.liveEvidence(fakeTeams), fakeTeams);
eq(summary.teamCount, 4);
ok(!JSON.stringify(summary).includes('NaN'));


/* ---- 5. Matched populations and historical provenance ---- */
const unmatched = LI.draftSelectionAnalysis([{ starts:10 }, { coveredWeeks:2, starts:1, starterPoints:-3 }]);
eq(unmatched.production.starts,11); eq(unmatched.production.pairedStarts,1);
eq(unmatched.production.pairedWeeks,2); eq(unmatched.production.starterRatePct,50);
eq(unmatched.production.pointsPerStart,-3);
eq(LI.draftSelectionAnalysis([{coveredWeeks:1,starts:2}]).production.starterRatePct,null);
eq(LI.draftSelectionAnalysis([{descendants:[{key:'player:p',value:100},{key:'player:p',value:100}]}]).descendants.sharedDescendants,0);
const hKey='pick:2027-1-A', badKey='pick:2028-2-A', time=Date.UTC(2026,5,1);
const event=(id,key,from,to,at=time)=>({id,kind:'transaction',eventType:'trade',applied:true,at,season:2026,tx:{draftPicks:[{key,previousOwnerHandle:from,ownerHandle:to}]}});
const out=(id,from,to,extra={})=>({owner:from,dispositionType:'trade',dispositionEventId:id,dispositionToHandle:to,...extra});
const incoming=(id,to,extra={})=>({owner:to,acquisitionType:'trade',acquisitionEventId:id,...extra});
const e1=event('tx:1',hKey,'A','B'),e2=event('tx:2',hKey,'B','A',time+1),e3=event('tx:3',badKey,'A','B',time+2);
const history={events:[e1,e2,e3],assets:{
  [hKey]:{ownershipPeriods:[out(e1.id,'A','B'),incoming(e1.id,'B'),out(e2.id,'B','A'),incoming(e2.id,'A')]},
  [badKey]:{ownershipPeriods:[out(e3.id,'A','B',{closureInferred:true}),incoming(e3.id,'B',{provenanceIncomplete:true})]}
}};
const ledger=LI.historicalPickTransfers(history);
eq(ledger.status,'partial');eq(ledger.grossTransfers,2);eq(ledger.uniqueRights,1);
eq(ledger.rejected.length,1);eq(ledger.teams.map(x=>[x.rosterId,x.in,x.out,x.net,x.firstsIn,x.firstsOut]),[['A',1,1,0,1,1],['B',1,1,0,1,1]]);
eq(ledger.teams.reduce((a,x)=>a+x.net,0),0);
eq(LI.historicalPickTransfers(null),null);
const quote=value=>({status:'dated',value});
const root={spellId:'root',assetKey:'player:p',owner:'A',acquisitionEventId:'draft:1',acquisitionMarketValue:quote(100),production:{covered:2,starts:1,points:-3,pointWeeks:1},status:'closed'};
const terminal={spellId:'end',assetKey:'player:q',owner:'A',status:'open',snapshotVerified:true,currentMarketValue:quote(300)};
const current={spellId:'current',assetKey:'player:p',owner:'B',status:'open',snapshotVerified:true,currentMarketValue:quote(150)};
const selectionRows=[{selectionKey:'first',draftKind:'rookie',season:2027,selectingHandle:'A',originalHandle:'A',pickKey:hKey,usedAcquiredPick:true,playerSpellId:'root',currentAsset:'player:p',draftEventId:'draft:1'}];
const spells={root,end:terminal,current};
const hModel={franchises:{A:{draftCapital:{selectionRows}}},assets:{[hKey]:{ownershipPeriods:[{owner:'A',dispositionEventId:'draft:1',acquisitionType:'trade'}]},'player:p':{currentSpellId:'current'}},graph:{edgesByFrom:{root:['end']}}};
const api={getSpellById:(m,id)=>spells[id]||null};
const hRows=LI.lifecycleDraftSelections(hModel,api);
eq(hRows.length,1);eq(hRows[0].pickProvenance,'acquired');eq(hRows[0].currentOnRoster,false);
eq(hRows[0].selectionValue,100);eq(hRows[0].currentValue,150);
eq(hRows[0].descendants,[{key:'player:q',value:300}]);
const hReport=LI.draftSelectionAnalysis(hRows);
eq(hReport.provenance.acquired.selections,1);eq(hReport.market.change,50);eq(hReport.descendants.uniqueDescendantValue,300);
eq(hReport.production.pointsPerStart,-3);
selectionRows[0].approximateTiming=true;
eq(LI.lifecycleDraftSelections(hModel,api)[0].selectionValue,null);
current.snapshotVerified=false;
eq(LI.lifecycleDraftSelections(hModel,api)[0].currentValue,null);
eq(LI.lifecycleDraftSelections(hModel,api)[0].currentOnRoster,null);
eq(LI.draftSelectionAnalysis([{draftKind:'startup',pickProvenance:null,originalRosterId:'A',selectingRosterId:'A'}]).provenance.unknownProvenance,1);
ok(center.includes('LI.lifecycleDraftSelections(draftLifecycleModel'));
ok(center.includes('LI.historicalPickTransfers(draftLifecycleModel)'));

const receipt = {
  generatedAt: new Date().toISOString(),
  modelVersion: 1,
  checks,
  reference: {
    capitalFlows: flows.league,
    movingRights: flows.flows,
    positionalSupply: supply.positions.map(p => ({ pos: p.pos, rostered: p.rosteredCount, demand: p.demand, bodiesPerSlot: p.bodiesPerBaseStarterSlot, pricedValueSharePct: p.pricedValueSharePct })),
    selectionByKind: Object.fromEntries(Object.entries(sel.byDraftKind).map(([k, v]) => [k, { selections: v.selections, production: v.production, market: v.market }])),
    acquiredRights: sel.provenance.acquired,
    descendants: sel.descendants,
    marketVsProduction: sel.marketVsProduction,
    historicalTransferFixture: ledger,
    matchedPopulationFixture: unmatched.production,
    selectionProvenanceFixture: hReport.provenance
  },
  limitations: [
    'Fixtures are synthetic; no real-league/browser rendering ran.',
    'Draft Center adapts existing lifecycle evidence on demand; historical selection and transfer coverage remains limited to the loaded observations.',
    'No future selection prediction; historical transfer counts are observed matched spells only, not inferred missing histories.'
  ]
};
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/draft-league.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log('PASS Vault 5.0 draft and league intelligence checks (' + checks + ' assertions); wrote docs/audit/vault50/draft-league.json');
