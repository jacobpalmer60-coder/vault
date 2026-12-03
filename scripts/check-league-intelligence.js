'use strict';
const assert=require('node:assert/strict');
const {profileLeague}=require('../league-intelligence');
const date='2026-11-24';
const rows=[
 {rosterId:1,complete:true,starterPpg:150,playerValue:90,pickValue:10,weightedAge:29},
 {rosterId:2,complete:true,starterPpg:130,playerValue:80,pickValue:20,weightedAge:26},
 {rosterId:3,complete:true,starterPpg:100,playerValue:50,pickValue:30,weightedAge:25},
 {rosterId:4,complete:true,starterPpg:70,playerValue:40,pickValue:40,weightedAge:24}
];
const a=profileLeague(rows,date);
assert.equal(a.teams[0].archetype,'aging-contender');
assert.equal(a.teams[3].archetype,'rebuild-position');
assert.equal(a.teams[0].ranks.starterPpg,1);
assert.deepEqual(profileLeague([...rows].reverse(),date).teams.reverse(),a.teams);
assert.deepEqual(profileLeague(rows.map(r=>({...r,isUser:r.rosterId===3})),date).teams,a.teams);
const partial=profileLeague(rows.map((r,i)=>i===0?{...r,complete:false}:r),date);
assert.equal(partial.teams[0].starterPpg,null);
assert.ok(partial.teams.every(t=>t.archetype==='unknown'));
const tied=profileLeague(rows.map(r=>({...r,starterPpg:100})),date);
assert.ok(tied.teams.every(t=>t.ranks.starterPpg===.5));
assert.throws(()=>profileLeague([rows[0],rows[0]],date),/Unique/);
assert.throws(()=>profileLeague(rows,'2026-02-30'),/valid/);
assert.equal(profileLeague(rows.slice(0,3),date).teams[0].archetype,'unknown');
console.log('PASS symmetric, tie-aware, complete-league-only descriptive intelligence; no inferred missing data or user bias');

const {managerScouting}=require('../league-intelligence');
const now=Date.parse('2026-12-03T00:00:00Z'),aTeam={rosterId:1},bTeam={rosterId:2};
const deals=Array.from({length:5},(_,i)=>({tx:{transaction_id:'t'+i},created:now-864e5*(i+1),teamA:aTeam,teamB:bTeam,toA:[{type:'player',value:3000}],toB:[{type:'player',value:1000},{type:'pick',value:2500}],valuedAt:'trade',signedPctDiff:15,anyMissingValue:false,historicalStrategy:{A:{mode:'contend',healthyDelta:5},B:{mode:'rebuild',healthyDelta:-5}}}));
const activity=deals.map(g=>({transaction_id:g.tx.transaction_id,created:g.created,roster_ids:[1,2]}));
const profile=(records=deals,tx=activity,errors=[])=>managerScouting([aTeam,bTeam,{rosterId:3},{rosterId:4}],records,tx,now,errors,new Map([['1',{weeks:5,head:1,median:.5,points:20}]]));
const first=profile()[0],dim=Object.fromEntries(first.dimensions.map(d=>[d.id,d.value]));
assert.equal(dim.activity,'High activity');assert.equal(dim.strategy,'Contending context');assert.equal(dim.construction,'Consolidates');assert.equal(dim.capital,'Spends draft capital');assert.equal(dim.pricing,'Often pays more');assert.equal(dim.projection,'Often improves lineup');assert.equal(first.outcome.wins,1.5);
assert.equal(profile()[1].dimensions.find(d=>d.id==='pricing').value,'Often receives more');assert.equal(profile()[2].outcome,null);
assert.equal(profile(deals.slice(0,2),activity.slice(0,2))[0].dimensions.find(d=>d.id==='construction').value,'Limited evidence');
assert.equal(profile(deals,activity,[{weeks:[1]}])[0].dimensions.find(d=>d.id==='construction').value,'Limited evidence');
const unpriced=profile(deals.map(g=>({...g,valuedAt:null,anyMissingValue:true})));
assert.equal(unpriced[0].dimensions.find(d=>d.id==='construction').value,'Consolidates');assert.equal(unpriced[0].dimensions.find(d=>d.id==='pricing').value,'Limited evidence');
console.log('PASS independent manager behavior dimensions, limited/partial history guards, unpriced package evidence and separate outcomes');
