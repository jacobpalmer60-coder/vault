#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const Evidence=require('../trade-evidence.js');
const known=[{rosterId:1},{rosterId:2},{rosterId:3},{rosterId:4}];
const activity=[
 {transaction_id:'A',roster_ids:[1,2]},
 {transaction_id:'A',roster_ids:[1,2]},
 {transaction_id:'B',roster_ids:[2,3]},
 {transaction_id:'C',roster_ids:[1,4],_ownerAttributionUncertain:true},
 {transaction_id:'D',roster_ids:[1,3]}];
const grade=(id,partial=false,uncertain=false)=>({tx:{transaction_id:id,_ownerAttributionUncertain:uncertain},anyMissingValue:partial,fairness:{overallPct:14}});
const graded=[grade('A'),grade('B',true),grade('C',false,true),grade('D')];
const stats=Evidence.summarize({tradeActivity:activity,allGraded:graded,weekErrors:[{season:'2024',weeks:[2,7]}]});
assert.equal(stats.total,4);
assert.equal(stats.graded,2);
assert.equal(stats.ungraded,2);
assert.equal(stats.ownerUncertain,1);
assert.equal(stats.missingWeeks,2);
assert.deepEqual(stats.reliableGrades.map(g=>g.tx.transaction_id),['A','D']);
assert.equal(Evidence.reliable(grade('B',true)),false);
assert.equal(Evidence.reliable(grade('C',false,true)),false);
const per=Evidence.byManager(activity,known);
assert.deepEqual([...per],[['1',2],['2',2],['3',2],['4',0]]);
assert.ok(Evidence.render(stats,{activityHref:'activity.html?league_id=xyz'}).includes('Recorded trades'));
assert.ok(Evidence.render(stats).includes('counts may be incomplete'));
const empty=Evidence.summarize({tradeActivity:[{transaction_id:'Z',roster_ids:[2,3]}]});
assert.equal(empty.total,1);assert.equal(empty.graded,0);
assert.ok(Evidence.render(empty).includes('cannot receive a trustworthy verdict'));
console.log('PASS trade evidence: all-team parity, missing prices, duplicates, uncertain owners and incomplete seasons');

const archive={season:'2026',sides:[{originalRosterId:'2',assets:[{name:'Player A',value:3000}]},{originalRosterId:'7',assets:[{name:'Player B',value:4000}]}],price:{receivedA:3000,receivedB:4000}};
const archived=Evidence.summarize({tradeActivity:[{transaction_id:'former-owner',roster_ids:[1,null],_ownerAttributionUncertain:true,leagueArchive:archive}]});
assert.equal(archived.total,1);
assert.equal(archived.graded,0);
assert.equal(archived.archivePriced,1);
assert.equal(archived.leagueGraded,1);
assert.equal(archived.leagueUngraded,0);
assert.ok(Math.abs(archived.archivedGrades[0].signedPctDiff-200/7)<1e-9);
assert.equal(archived.archivedGrades[0].teamA.rosterId,null);
assert.equal(archived.archivedGrades[0].tx._ownerAttributionUncertain,true);
assert.equal(archived.reliableGrades.length,0);
assert.deepEqual([...Evidence.byManager(archived.excluded,known)],[['1',0],['2',0],['3',0],['4',0]]);
const html=Evidence.render(archived);
assert.ok(html.includes('Original roster 7 received Player B'));
assert.ok(html.includes('no manager grade or win credit'));
console.log('PASS historical archive price evidence remains separate from current manager grading');

const missingArchive=Evidence.summarize({tradeActivity:[{transaction_id:'missing',_ownerAttributionUncertain:true,leagueArchive:{...archive,sides:[archive.sides[0],{...archive.sides[1],assets:[{name:'Missing',value:null}]}]}}]});
assert.equal(missingArchive.leagueGraded,0);
assert.equal(missingArchive.leagueUngraded,1);
assert.equal(missingArchive.archivedGrades.length,0);
const duplicate=Evidence.summarize({tradeActivity:[activity[0],{...activity[0],leagueArchive:archive}],allGraded:[graded[0]]});
assert.equal(duplicate.leagueGraded,1);assert.equal(duplicate.archivePriced,0);
console.log('PASS league price coverage, archive detail, missing-value exclusion and no double counting');
